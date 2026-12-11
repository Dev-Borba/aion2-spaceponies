import pg from 'pg';
import { readFile } from 'node:fs/promises';

export async function connect(url) {
  const db = new pg.Pool({
    connectionString: url,
    max: 5,
  });

  let connection;

  try {
    const schemaFiles = [
      './schema.sql',
      './sorteios.sql',
      './shugo-schema.sql',
      './shugo-embed-schema.sql',
      './pt-schema.sql',
      './welcome-schema.sql',
      './ticket-schema.sql',
      './ticket-instance-schema.sql',
      './role-panel-schema.sql',
      './announcement-schema.sql',
      './event-log-schema.sql',
      './moderation-schema.sql',
      './moderation-case-schema.sql',
      './leave-schema.sql',
      './auto-response-schema.sql',
      './dashboard-access-schema.sql',
      './temp-voice-schema.sql',
      './notice-schema.sql',
    ];

    const schemas = await Promise.all(
      schemaFiles.map((file) =>
        readFile(
          new URL(file, import.meta.url),
          'utf8',
        ),
      ),
    );

    connection = await db.connect();

    await connection.query('BEGIN');

    // Evita que o site e o bot alterem
    // a estrutura do banco ao mesmo tempo.
    await connection.query(
      'SELECT pg_advisory_xact_lock(78219201)',
    );

    for (const sql of schemas) {
      await connection.query(sql);
    }

    await connection.query('COMMIT');
  } catch (error) {
    if (connection) {
      await connection
        .query('ROLLBACK')
        .catch(() => {});

      connection.release(true);
      connection = null;
    }

    await db.end().catch(() => {});

    throw error;
  } finally {
    connection?.release();
  }

  return db;
}

export async function mutate(
  db,
  guild,
  actor,
  action,
  detail,
  sql,
  values,
) {
  const connection = await db.connect();

  try {
    await connection.query('BEGIN');

    const result = await connection.query(
      sql,
      values,
    );

    if (!result.rowCount) {
      throw new Error(
        'Evento não encontrado neste servidor.',
      );
    }

    await connection.query(
      `
        INSERT INTO audit (
          guild_id,
          actor,
          action,
          detail
        )
        VALUES ($1, $2, $3, $4)
      `,
      [
        guild,
        actor,
        action,
        JSON.stringify(detail),
      ],
    );

    await connection.query('COMMIT');

    return result;
  } catch (error) {
    await connection
      .query('ROLLBACK')
      .catch(() => {});

    throw error;
  } finally {
    connection.release();
  }
}