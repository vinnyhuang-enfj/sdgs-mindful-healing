import { readFile } from 'node:fs/promises';
import { createClient } from '@libsql/client';
import { randomUUID } from 'node:crypto';
import { config } from '../lib/analytics/config.js';

export async function migrate(db) {
  const sql = await readFile(new URL('../migrations/001-visitors.sql', import.meta.url), 'utf8');
  const existing = (await db.execute("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'visitor_%'")).rows;
  if (existing.some(row => row.name === 'visitor_logs')) {
    const columns = (await db.execute('PRAGMA table_info(visitor_logs)')).rows.map(row => row.name);
    if (!['environment', 'visit_id', 'visited_at', 'device_model_raw'].every(column => columns.includes(column))) {
      throw new Error('Legacy visitor schema detected. Prepare an explicit additive compatibility migration before continuing. No data was changed.');
    }
  }
  await db.batch(sql.split(';').map(statement => statement.trim()).filter(Boolean), 'write');
  await db.execute({ sql: 'INSERT OR IGNORE INTO visitor_schema_migrations VALUES(?,?)', args: ['001-visitors', Date.now()] });
}
if (process.argv[1] && new URL(import.meta.url).pathname.replace(/^\//, '').endsWith(process.argv[1].replaceAll('\\', '/'))) {
  const c = config();
  if (!c.databaseUrl.startsWith('file:') && !process.argv.includes('--confirm-additive-schema')) {
    throw new Error('Remote migration requires reviewed approval and --confirm-additive-schema.');
  }
  const db = createClient({ url: c.databaseUrl, authToken: c.databaseToken || undefined });
  try {
    await migrate(db);
    if (process.env.VISITOR_ADMIN_PASSWORD_HASH && process.env.VISITOR_ADMIN_USERNAME) {
      await db.execute({ sql: 'INSERT OR IGNORE INTO visitor_admin_users VALUES(?,?,?,?,?,1,?)', args: [randomUUID(), c.environment, process.env.VISITOR_ADMIN_USERNAME, process.env.VISITOR_ADMIN_PASSWORD_HASH, 'admin', Date.now()] });
    }
    await db.execute({ sql: 'INSERT OR IGNORE INTO visitor_settings VALUES(?,0,?,?)', args: [c.environment, Date.now(), 'migration'] });
    console.log(JSON.stringify({ migration: '001-visitors', environment: c.environment, collectionEnabled: false }));
  } finally { db.close(); }
}
