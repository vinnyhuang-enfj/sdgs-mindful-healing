// Isolated local preview only. Never reads deployment credentials or the target Turso database.
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createClient } from '@libsql/client';
import { randomUUID } from 'node:crypto';
import { migrate } from './migrate.js';
import { passwordHash } from '../lib/analytics/security.js';

const directory = join(import.meta.dirname, '..', '.local');
await mkdir(directory, { recursive: true });
Object.assign(process.env, {
  TURSO_DATABASE_URL: 'file:' + join(directory, 'preview.db').replaceAll('\\', '/'), TURSO_AUTH_TOKEN: '',
  VISITOR_ENVIRONMENT: 'development', VISITOR_ANALYTICS_ENABLED: 'true', VISITOR_PUBLIC_ORIGIN: 'http://127.0.0.1:8080',
  VISITOR_SESSION_SECRET: 'local-preview-session-secret-do-not-deploy-000', VISITOR_IP_HASH_SECRET: 'local-preview-ip-hash-secret-do-not-deploy-000',
  VISITOR_STORE_RAW_IP: 'false', VISITOR_DATA_REGION_NOTICE: '本機隔離驗收資料庫；不連接正式 Turso。'
});
delete process.env.VERCEL; delete process.env.VERCEL_ENV;
const db = createClient({ url: process.env.TURSO_DATABASE_URL, concurrency: 1 });
await migrate(db);
await db.execute({ sql: 'INSERT OR IGNORE INTO visitor_admin_users VALUES(?,?,?,?,?,1,?)', args: [randomUUID(), 'development', 'preview-admin', passwordHash('Local-preview-only-2026'), 'admin', Date.now()] });
await db.execute({ sql: 'INSERT OR IGNORE INTO visitor_settings VALUES(?,1,?,?)', args: ['development', Date.now(), 'isolated-preview'] });
db.close();
await import('./dev-server.js');
