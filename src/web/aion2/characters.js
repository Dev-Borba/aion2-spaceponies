const regions = new Set(['naw','nae','eu','la','as']);
const cache = new Map();

export function validRegion(value) {
  return regions.has(value);
}

async function readPlayNC(address, params) {
  const url = new URL(address);
  url.search = new URLSearchParams(params);
  const response = await fetch(url, {
    headers: {
      Accept: 'application/json',
      Referer: 'https://aion2.plaync.com/pt-br/characters/index'
    },
    signal: AbortSignal.timeout(9000)
  });
  if (!response.ok) throw new Error('PlayNC HTTP ' + response.status);
  return response.json();
}

export async function listServers(region) {
  if (!validRegion(region)) throw new Error('Região inválida');
  const cached = cache.get(region);
  if (cached && cached.until > Date.now()) return cached.rows;

  const data = await readPlayNC(
    'https://aion2.plaync.com/pt-br/api/gameinfo/servers',
    {region, lang:'pt-BR'}
  );
  if (!Array.isArray(data.serverList)) throw new Error('Lista de servidores inesperada');
  const unique = new Map();
  for (const s of data.serverList) {
    if (!s || s.serverId == null || !s.serverName) continue;
    const id = String(s.serverId);
    if (!/^\d+$/.test(id)) continue;
    unique.set(id, {id, name:String(s.serverName)});
  }
  const rows = [...unique.values()].sort((a,b) => a.name.localeCompare(b.name,'pt-BR'));
  if (data.serverList.length && !rows.length) throw new Error('Formato de servidor inesperado');
  if (rows.length) cache.set(region,{rows, until:Date.now()+600000});
  return rows;
}

export async function searchCharacters(term, region, serverId) {
  const data = await readPlayNC(
    'https://api-search.plaync.com/aion2global/search/v2/character',
    {keyword:term, region, serverId, localeInfo:'pt-BR'}
  );
  if (!Array.isArray(data.list)) throw new Error('Lista de personagens inesperada');

  const found = new Map();
  for (const c of data.list) {
    if (!c || (c.region && c.region !== region) || String(c.serverId) !== serverId ||
        typeof c.name !== 'string' || !c.characterId) continue;
    const name = c.name.replace(/<\/?strong>/gi,'').trim();
    if (!name) continue;
    const id = JSON.stringify([region, serverId, c.characterId]);
    found.set(id, {
      id, name, region, serverId,
      portraitPath: typeof c.profileImageUrl === 'string' ? c.profileImageUrl : '',
      server:String(c.serverName || serverId), level:c.level ?? null
    });
  }
  const exact = name => Number(name.toLowerCase() === term.toLowerCase());
  return [...found.values()].sort((a,b) =>
    exact(b.name)-exact(a.name) || a.name.localeCompare(b.name,'pt-BR'));
}

// Consulta da configuração pública do personagem na PlayNC.
export async function readPublicBuild(region, serverId, characterId) {
  const params = {region, serverId, characterId, lang:'pt-BR'};
  const [infoResult, equipResult] = await Promise.allSettled([
    readPlayNC('https://aion2.plaync.com/api/character/info', params),
    readPlayNC('https://aion2.plaync.com/api/character/equipment', params)
  ]);
  const info = infoResult.status === 'fulfilled' ? infoResult.value : null;
  const equipment = equipResult.status === 'fulfilled' ? equipResult.value : null;
  const p = info?.profile;
  const hasInfo = Boolean(p?.characterName || p?.characterId);
  const hasGear = Array.isArray(equipment?.equipment?.equipmentList) ||
                  Array.isArray(equipment?.skill?.skillList);
  if (!hasInfo && !hasGear) throw new Error('Perfil público indisponível');

  const list = value => Array.isArray(value) ? value.filter(Boolean) : [];
  const gear = list(equipment?.equipment?.equipmentList);
  const isArcana = item => /arcana/i.test(String(item.slotPosName || '')) ||
    (Number(item.slotPos) >= 41 && Number(item.slotPos) <= 48);
  const art = x => [
    x.icon, x.iconUrl, x.iconPath, x.imageUrl, x.skillIcon,
    x.itemIcon, x.iconName, x.image
  ].flatMap(v => typeof v === 'string' ? [v] : [v?.url, v?.path])
   .find(v => typeof v === 'string' && v.trim()) || '';
  const itemRow = x => ({
    ref: x.id != null && x.slotPos != null ? {
      item:String(x.id), slot:String(x.slotPos),
      enchant:String(x.enchantLevel ?? 0), exceed:String(x.exceedLevel ?? 0)
    } : null,
    name:x.name, icon:art(x),
    detail:[x.slotPosName, x.grade, Number(x.enchantLevel)>0 ? '+'+x.enchantLevel : '']
      .filter(Boolean).join(' · ')
  });
  const flag = x => [true,1,'1','true','Y'].includes(x);
  return {
    partial:!hasInfo || !hasGear,
    profile:{
      name:p?.characterName, level:p?.characterLevel, className:p?.className,
      server:p?.serverName, power:p?.combatPower, title:p?.titleName
    },
    groups:[
      ['Habilidades',list(equipment?.skill?.skillList).map(x=>({
        name:x.name, icon:art(x),
        detail:[x.category, x.skillLevel != null ? 'Nível '+x.skillLevel : '',
          flag(x.equip) ? 'Equipada' : ''].filter(Boolean).join(' · ')
      }))],
      ['Equipamentos',gear.filter(x=>!isArcana(x)).map(itemRow)],
      ['Arcanas',gear.filter(isArcana).map(itemRow)],
      ['Daevanion',list(info?.daevanion?.boardList).map(x=>({
        ref:x.id != null ? {board:String(x.id)} : null,
        name:x.name, icon:art(x),
        detail:x.openNodeCount != null && x.totalNodeCount != null
          ? `${x.openNodeCount}/${x.totalNodeCount} nós` : ''
      }))],
      ['Asas',list([equipment?.petwing?.wing]).map(itemRow)],
      ['Títulos',list(info?.title?.titleList).map(x=>({
        name:x.name || x.titleName, icon:art(x), detail:''
      }))]
    ].map(([name,rows])=>({name,rows:rows.filter(x=>typeof x.name==='string' && x.name.trim())}))
  };
}
export async function readBuildDetail(region,serverId,characterId,q) {
  const params={region,serverId,characterId,lang:'pt-BR'};
  const number=(key)=>{
    const v=q.get(key);
    if(typeof v!=='string'||!/^\d{1,12}$/.test(v)) throw new RangeError('Parâmetro inválido: '+key);
    return v;
  };
  if(q.get('tipo')==='tabuleiro'){
    const boardId=number('board');
    const data=await readPlayNC('https://aion2.plaync.com/api/character/daevanion/detail',{...params,boardId});
    if(!Array.isArray(data?.nodeList)) throw Error('Tabuleiro não publicado');
    return {nodes:data.nodeList,stats:data.openStatEffectList??[],skills:data.openSkillEffectList??[]};
  }
  if(q.get('tipo')==='peca'){
    const data=await readPlayNC('https://aion2.plaync.com/api/character/equipment/item',{
      ...params,id:number('item'),slotPos:number('slot'),
      enchantLevel:number('enchant'),exceedLevel:number('exceed')
    });
    if(!data?.name && !data?.id) throw Error('Detalhes da peça indisponíveis');
    return {item:data};
  }
  throw new RangeError('Tipo inválido');
}
