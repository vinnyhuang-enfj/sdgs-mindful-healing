import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createClient } from '@libsql/client';
import { randomUUID } from 'node:crypto';
import { migrate } from '../scripts/migrate.js';
import { config } from '../lib/analytics/config.js';

export const testConfig = overrides => ({ ...config({ VISITOR_ENVIRONMENT: 'test', VISITOR_ANALYTICS_ENABLED: 'true', VISITOR_SESSION_SECRET: 's'.repeat(40), VISITOR_IP_HASH_SECRET: 'h'.repeat(40) }), ...overrides });
export async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(), 'healing-visitors-'));
  const url = 'file:' + join(directory, 'test.db').replaceAll('\\', '/');
  const db = createClient({ url, concurrency: 1 });
  t.after(async () => { db.close(); globalThis.gc?.(); await rm(directory, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 }); });
  await migrate(db);
  return { db, url };
}
export const visit = overrides => ({ visitorId: randomUUID(), requestId: randomUUID(), trusted: true,
  headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36', 'x-vercel-forwarded-for': '203.0.113.12' }, hints: {}, source: {}, ...overrides });
