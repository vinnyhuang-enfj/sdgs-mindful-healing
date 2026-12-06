import { createClient } from '@libsql/client';
import { config } from './config.js';

let client;
export function database() {
  if (!client) {
    const c = config();
    if (!c.databaseUrl) throw Object.assign(new Error('Database unavailable'), { status: 503 });
    client = createClient({ url: c.databaseUrl, authToken: c.databaseToken || undefined, ...(c.databaseUrl.startsWith('file:') ? { concurrency: 1 } : {}) });
  }
  return client;
}

export async function transaction(db, run) {
  for (let attempt = 0; attempt < 3; attempt++) {
    let tx;
    try {
      tx = await db.transaction('write');
      const result = await run(tx);
      await tx.commit();
      return result;
    } catch (error) {
      if (tx && !tx.closed) await tx.rollback().catch(() => {});
      if (attempt === 2 || !/BUSY|LOCKED|TIMEOUT|TRANSACTION|STREAM_EXPIRED/.test(error.code || error.message)) throw error;
      await new Promise(resolve => setTimeout(resolve, 40 * 2 ** attempt));
    } finally {
      tx?.close();
    }
  }
}
