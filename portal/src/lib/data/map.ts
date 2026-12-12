import "server-only";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { z } from "zod";
import { MAP_LIMITS, markerKinds, type MapMarker, type MapRegion, type MapViewer, type MarkerKind } from "@/content/map";
import { db, dbConfigured, ensurePortalSchema } from "@/lib/db";
import { env } from "@/lib/env";
import { HttpError, requireGuildAccess } from "@/lib/auth/guard";
import { getSession } from "@/lib/auth/session";

/**
 * Mapa da comunidade, aberto: qualquer pessoa que entrar com o Discord marca pontos. A staff do site
 * (quem tem acesso ao painel do servidor da SpacePonies) cuida das regiões e edita ou apaga qualquer ponto.
 * Desenvolvimento usa memória do processo; produção usa portal.map_regions e portal.map_markers.
 */

/* ───────── Entradas ───────── */

export const regionNameSchema = z
  .string()
  .trim()
  .min(MAP_LIMITS.regionName.min, "Nome da região muito curto")
  .max(MAP_LIMITS.regionName.max, "Nome da região muito longo")
  .regex(/^[\p{L}\p{N} '’().,·-]+$/u, "Use letras, números e espaço no nome da região");

const texto = (min: number, max: number, campo: string) =>
  z.string().trim().min(min, `${campo} muito curto`).max(max, `${campo} muito longo`).transform((v) => v.replace(/[\u0000-\u001f\u007f]/g, " "));

const markerFields = {
  kind: z.enum(markerKinds as [MarkerKind, ...MarkerKind[]], { message: "Escolha a categoria" }),
  name: texto(MAP_LIMITS.markerName.min, MAP_LIMITS.markerName.max, "Nome"),
  note: z
    .string()
    .trim()
    .max(MAP_LIMITS.markerNote, "Anotação muito longa")
    .transform((v) => v.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ")),
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
};
export const markerSchema = z.object({ ...markerFields, note: markerFields.note.default("") });
export type MarkerInput = z.infer<typeof markerSchema>;
// Sem valores padrão: só muda o que vier (editar o nome não apaga a anotação).
export const markerPatchSchema = z.object(markerFields).partial().refine((v) => Object.keys(v).length > 0, "Nada para mudar");
export type MarkerPatch = z.infer<typeof markerPatchSchema>;

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function lerId(id: string) {
  if (!UUID.test(id)) throw new HttpError(404, "Não encontrado");
  return id;
}

export type Print = { image: Buffer; preview: Buffer | null; width: number; height: number };

/**
 * Confere e converte o mapa enviado: só PNG, JPG ou WEBP; vira WEBP sem metadados, lado maior até 8192 px.
 * Mapas maiores que 2048 px ganham também uma versão leve, que abre primeiro.
 */
export async function prepararPrint(file: FormDataEntryValue | null): Promise<Print> {
  if (!file || typeof file === "string") throw new HttpError(400, "Escolha o print do mapa.");
  if (file.size > MAP_LIMITS.uploadBytes) throw new HttpError(413, "Imagem grande demais (máximo 30 MB).");
  const entrada = Buffer.from(await file.arrayBuffer());
  try {
    const img = sharp(entrada, { limitInputPixels: 100_000_000 });
    const meta = await img.metadata();
    if (!meta.format || !["png", "jpeg", "webp"].includes(meta.format)) throw new Error("formato");
    const { data, info } = await img
      .clone()
      .rotate()
      .resize({ width: MAP_LIMITS.imageSide, height: MAP_LIMITS.imageSide, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 86 })
      .toBuffer({ resolveWithObject: true });
    if (info.width < 64 || info.height < 64) throw new HttpError(400, "Imagem pequena demais.");
    const preview =
      Math.max(info.width, info.height) > MAP_LIMITS.previewSide
        ? await sharp(data).resize({ width: MAP_LIMITS.previewSide, height: MAP_LIMITS.previewSide, fit: "inside" }).webp({ quality: 80 }).toBuffer()
        : null;
    return { image: data, preview, width: info.width, height: info.height };
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(400, "Envie uma imagem PNG, JPG ou WEBP.");
  }
}

/* ───────── Quem está vendo ───────── */

const ok = (p: Promise<unknown>) => p.then(() => true, () => false);

export async function mapViewer(): Promise<MapViewer & { userId: string | null }> {
  const session = await getSession();
  if (!session) return { loggedIn: false, member: false, staff: false, userId: null };
  // Sem SPACEPONIES_GUILD_ID só em desenvolvimento: qualquer um logado é staff para testar.
  const staff = env.SPACEPONIES_GUILD_ID ? await ok(requireGuildAccess(env.SPACEPONIES_GUILD_ID)) : process.env.NODE_ENV !== "production";
  // O mapa é aberto: estar logado com o Discord basta para marcar pontos.
  return { loggedIn: true, member: true, staff, userId: session.user.id };
}

export async function requireMapMember() {
  const v = await mapViewer();
  if (!v.userId) throw new HttpError(401, "Entre com o Discord para marcar pontos no mapa.");
  if (!v.member) throw new HttpError(403, "Você não pode marcar pontos no mapa.");
  return v as typeof v & { userId: string };
}

export async function requireMapStaff() {
  const v = await mapViewer();
  if (!v.userId) throw new HttpError(401, "Entre com o Discord para continuar.");
  if (!v.staff) throw new HttpError(403, "Só a staff do site pode mexer nas regiões do mapa.");
  return v as typeof v & { userId: string };
}

/* ───────── Repositório ───────── */

export interface MapRepo {
  listRegions(): Promise<MapRegion[]>;
  regionImage(id: string, leve?: boolean): Promise<{ image: Buffer; version: string } | null>;
  createRegion(by: string, name: string, print: Print): Promise<MapRegion>;
  updateRegion(by: string, id: string, change: { name?: string; print?: Print }): Promise<MapRegion>;
  deleteRegion(by: string, id: string): Promise<void>;
  listMarkers(regionId: string, viewerId: string | null): Promise<MapMarker[]>;
  createMarker(by: string, regionId: string, input: MarkerInput): Promise<MapMarker>;
  updateMarker(by: string, id: string, patch: MarkerPatch, staff: boolean): Promise<MapMarker>;
  deleteMarker(by: string, id: string, staff: boolean): Promise<void>;
}

const regionNotFound = () => new HttpError(404, "Região não encontrada.");
const markerNotFound = () => new HttpError(404, "Ponto não encontrado.");
const notYours = () => new HttpError(403, "Só quem marcou ou a staff pode mudar este ponto.");
const tooManyRegions = () => new HttpError(400, `O mapa já tem ${MAP_LIMITS.regions} regiões.`);
const sameName = () => new HttpError(409, "Já existe uma região com esse nome.");
const tooManyMarkers = () => new HttpError(400, `Você já marcou ${MAP_LIMITS.markersPerMember} pontos. Apague algum para marcar outro.`);
const tooFast = () => new HttpError(429, `Você marcou ${MAP_LIMITS.markersPerHour} pontos na última hora. Espere um pouco.`);
const HOUR = 3_600_000;

/* memória (desenvolvimento) */
type RegionRow = { id: string; name: string; image: Buffer; preview: Buffer | null; width: number; height: number; createdBy: string; createdAt: string; updatedAt: string };
type MarkerRow = { id: string; regionId: string; kind: MarkerKind; name: string; note: string; x: number; y: number; createdBy: string; createdAt: string; updatedAt: string };
const g = globalThis as unknown as { __mabelMapa?: { regions: Map<string, RegionRow>; markers: Map<string, MarkerRow> } };
const mem = () => (g.__mabelMapa ??= { regions: new Map(), markers: new Map() });

const regionOut = (r: RegionRow, markers: number): MapRegion => ({
  id: r.id, name: r.name, width: r.width, height: r.height, version: String(new Date(r.updatedAt).getTime()), hasPreview: Boolean(r.preview), markers,
});
const markerOut = (m: MarkerRow, viewerId: string | null): MapMarker => ({
  id: m.id, regionId: m.regionId, kind: m.kind, name: m.name, note: m.note, x: m.x, y: m.y, mine: m.createdBy === viewerId, createdAt: m.createdAt, updatedAt: m.updatedAt,
});

const memoryRepo: MapRepo = {
  async listRegions() {
    const { regions, markers } = mem();
    const conta = (id: string) => [...markers.values()].filter((m) => m.regionId === id).length;
    return [...regions.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map((r) => regionOut(r, conta(r.id)));
  },
  async regionImage(id, leve) {
    const r = mem().regions.get(id);
    return r ? { image: (leve && r.preview) || r.image, version: String(new Date(r.updatedAt).getTime()) } : null;
  },
  async createRegion(by, name, print) {
    const { regions } = mem();
    if (regions.size >= MAP_LIMITS.regions) throw tooManyRegions();
    if ([...regions.values()].some((r) => r.name.toLowerCase() === name.toLowerCase())) throw sameName();
    const now = new Date().toISOString();
    const row: RegionRow = { id: randomUUID(), name, ...print, createdBy: by, createdAt: now, updatedAt: now };
    regions.set(row.id, row);
    return regionOut(row, 0);
  },
  async updateRegion(_by, id, change) {
    const { regions, markers } = mem();
    const row = regions.get(id);
    if (!row) throw regionNotFound();
    if (change.name && [...regions.values()].some((r) => r.id !== id && r.name.toLowerCase() === change.name!.toLowerCase())) throw sameName();
    Object.assign(row, change.name ? { name: change.name } : {}, change.print ?? {}, { updatedAt: new Date().toISOString() });
    return regionOut(row, [...markers.values()].filter((m) => m.regionId === id).length);
  },
  async deleteRegion(_by, id) {
    const { regions, markers } = mem();
    if (!regions.delete(id)) throw regionNotFound();
    for (const [k, m] of markers) if (m.regionId === id) markers.delete(k);
  },
  async listMarkers(regionId, viewerId) {
    const { regions, markers } = mem();
    if (!regions.has(regionId)) throw regionNotFound();
    return [...markers.values()].filter((m) => m.regionId === regionId).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map((m) => markerOut(m, viewerId));
  },
  async createMarker(by, regionId, input) {
    const { regions, markers } = mem();
    if (!regions.has(regionId)) throw regionNotFound();
    const meus = [...markers.values()].filter((m) => m.createdBy === by);
    if (meus.length >= MAP_LIMITS.markersPerMember) throw tooManyMarkers();
    if (meus.filter((m) => Date.now() - new Date(m.createdAt).getTime() < HOUR).length >= MAP_LIMITS.markersPerHour) throw tooFast();
    const now = new Date().toISOString();
    const row: MarkerRow = { id: randomUUID(), regionId, ...input, createdBy: by, createdAt: now, updatedAt: now };
    markers.set(row.id, row);
    return markerOut(row, by);
  },
  async updateMarker(by, id, patch, staff) {
    const row = mem().markers.get(id);
    if (!row) throw markerNotFound();
    if (row.createdBy !== by && !staff) throw notYours();
    Object.assign(row, patch, { updatedAt: new Date().toISOString() });
    return markerOut(row, by);
  },
  async deleteMarker(by, id, staff) {
    const { markers } = mem();
    const row = markers.get(id);
    if (!row) throw markerNotFound();
    if (row.createdBy !== by && !staff) throw notYours();
    markers.delete(id);
  },
};

/* PostgreSQL (produção) */
const isUnique = (e: unknown) => (e as { code?: string })?.code === "23505";

/** Registro no audit do bot para ações da staff (mesmo padrão do resto do portal). */
async function audit(actor: string, action: string, detail: Record<string, unknown>) {
  if (!env.SPACEPONIES_GUILD_ID) return;
  await db()
    .query("insert into audit (guild_id, actor, action, detail) values ($1, $2, $3, $4)", [env.SPACEPONIES_GUILD_ID, actor, action, JSON.stringify({ ...detail, via: "portal" })])
    .catch((e) => console.error("[mapa] audit", e));
}

const REGION_COLS = `r.id, r.name, r.width, r.height, r.updated_at as "updatedAt", r.preview is not null as "hasPreview",
  (select count(*)::int from portal.map_markers m where m.region_id = r.id) as markers`;
const regionFromDb = (r: Record<string, unknown>): MapRegion => ({
  id: r.id as string, name: r.name as string, width: r.width as number, height: r.height as number,
  version: String(new Date(r.updatedAt as string).getTime()), hasPreview: Boolean(r.hasPreview), markers: r.markers as number,
});
const MARKER_COLS = `id, region_id as "regionId", kind, name, note, x, y, created_by as "createdBy", created_at as "createdAt", updated_at as "updatedAt"`;
const markerFromDb = (r: Record<string, unknown>, viewerId: string | null): MapMarker =>
  markerOut(
    { ...(r as unknown as MarkerRow), createdAt: new Date(r.createdAt as string).toISOString(), updatedAt: new Date(r.updatedAt as string).toISOString() },
    viewerId,
  );

const postgresRepo: MapRepo = {
  async listRegions() {
    await ensurePortalSchema();
    const r = await db().query(`select ${REGION_COLS} from portal.map_regions r order by r.created_at`);
    return r.rows.map(regionFromDb);
  },
  async regionImage(id, leve) {
    await ensurePortalSchema();
    const r = await db().query(`select ${leve ? "coalesce(preview, image)" : "image"} as image, updated_at from portal.map_regions where id = $1`, [id]);
    return r.rows[0] ? { image: r.rows[0].image as Buffer, version: String(new Date(r.rows[0].updated_at).getTime()) } : null;
  },
  async createRegion(by, name, print) {
    await ensurePortalSchema();
    const client = await db().connect();
    try {
      await client.query("begin");
      await client.query("select pg_advisory_xact_lock(hashtext('mabel-map-regions'))");
      const n = await client.query("select count(*)::int as n from portal.map_regions");
      if (n.rows[0].n >= MAP_LIMITS.regions) throw tooManyRegions();
      const ins = await client.query(
        "insert into portal.map_regions (name, image, preview, width, height, created_by) values ($1,$2,$3,$4,$5,$6) returning id",
        [name, print.image, print.preview, print.width, print.height, by],
      );
      await client.query("commit");
      await audit(by, "map.region.create", { id: ins.rows[0].id, name });
      const r = await db().query(`select ${REGION_COLS} from portal.map_regions r where r.id = $1`, [ins.rows[0].id]);
      return regionFromDb(r.rows[0]);
    } catch (e) {
      await client.query("rollback").catch(() => {});
      if (isUnique(e)) throw sameName();
      throw e;
    } finally {
      client.release();
    }
  },
  async updateRegion(by, id, change) {
    await ensurePortalSchema();
    try {
      const r = await db().query(
        `update portal.map_regions set name = coalesce($2, name), image = coalesce($3, image), width = coalesce($4, width), height = coalesce($5, height),
                preview = case when $6::boolean then $7::bytea else preview end, updated_at = now()
         where id = $1 returning id`,
        [id, change.name ?? null, change.print?.image ?? null, change.print?.width ?? null, change.print?.height ?? null, Boolean(change.print), change.print?.preview ?? null],
      );
      if (!r.rowCount) throw regionNotFound();
    } catch (e) {
      if (isUnique(e)) throw sameName();
      throw e;
    }
    await audit(by, "map.region.update", { id, name: change.name, image: Boolean(change.print) });
    const r = await db().query(`select ${REGION_COLS} from portal.map_regions r where r.id = $1`, [id]);
    return regionFromDb(r.rows[0]);
  },
  async deleteRegion(by, id) {
    await ensurePortalSchema();
    const r = await db().query(
      `delete from portal.map_regions r where id = $1 returning name, (select count(*)::int from portal.map_markers m where m.region_id = r.id) as markers`,
      [id],
    );
    if (!r.rowCount) throw regionNotFound();
    await audit(by, "map.region.delete", { id, name: r.rows[0].name, markers: r.rows[0].markers });
  },
  async listMarkers(regionId, viewerId) {
    await ensurePortalSchema();
    const ex = await db().query("select 1 from portal.map_regions where id = $1", [regionId]);
    if (!ex.rowCount) throw regionNotFound();
    const r = await db().query(`select ${MARKER_COLS} from portal.map_markers where region_id = $1 order by created_at limit 5000`, [regionId]);
    return r.rows.map((m) => markerFromDb(m, viewerId));
  },
  async createMarker(by, regionId, i) {
    await ensurePortalSchema();
    const client = await db().connect();
    try {
      await client.query("begin");
      // Um de cada vez por membro, para os limites valerem mesmo com cliques repetidos.
      await client.query("select pg_advisory_xact_lock(hashtext('mabel-map-' || $1))", [by]);
      const ex = await client.query("select 1 from portal.map_regions where id = $1", [regionId]);
      if (!ex.rowCount) throw regionNotFound();
      const c = await client.query(
        "select count(*)::int as total, count(*) filter (where created_at > now() - interval '1 hour')::int as hora from portal.map_markers where created_by = $1",
        [by],
      );
      if (c.rows[0].total >= MAP_LIMITS.markersPerMember) throw tooManyMarkers();
      if (c.rows[0].hora >= MAP_LIMITS.markersPerHour) throw tooFast();
      const r = await client.query(
        `insert into portal.map_markers (region_id, kind, name, note, x, y, created_by) values ($1,$2,$3,$4,$5,$6,$7) returning ${MARKER_COLS}`,
        [regionId, i.kind, i.name, i.note, i.x, i.y, by],
      );
      await client.query("commit");
      return markerFromDb(r.rows[0], by);
    } catch (e) {
      await client.query("rollback").catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  },
  async updateMarker(by, id, p, staff) {
    await ensurePortalSchema();
    const cur = await db().query("select created_by from portal.map_markers where id = $1", [id]);
    if (!cur.rowCount) throw markerNotFound();
    const dono = cur.rows[0].created_by as string;
    if (dono !== by && !staff) throw notYours();
    const r = await db().query(
      `update portal.map_markers set kind = coalesce($2, kind), name = coalesce($3, name), note = coalesce($4, note), x = coalesce($5, x), y = coalesce($6, y), updated_at = now()
       where id = $1 returning ${MARKER_COLS}`,
      [id, p.kind ?? null, p.name ?? null, p.note ?? null, p.x ?? null, p.y ?? null],
    );
    if (!r.rowCount) throw markerNotFound();
    if (dono !== by) await audit(by, "map.marker.update", { id, owner: dono, change: p });
    return markerFromDb(r.rows[0], by);
  },
  async deleteMarker(by, id, staff) {
    await ensurePortalSchema();
    const cur = await db().query("select created_by, name, region_id from portal.map_markers where id = $1", [id]);
    if (!cur.rowCount) throw markerNotFound();
    const dono = cur.rows[0].created_by as string;
    if (dono !== by && !staff) throw notYours();
    await db().query("delete from portal.map_markers where id = $1", [id]);
    if (dono !== by) await audit(by, "map.marker.delete", { id, owner: dono, name: cur.rows[0].name, region: cur.rows[0].region_id });
  },
};

export const mapRepo = (): MapRepo => (dbConfigured() ? postgresRepo : memoryRepo);
