import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createClient } from '@libsql/client';
import { config } from '../lib/analytics/config.js';

const c = config(), directory = join(import.meta.dirname, '..', '.local', 'backups');
const db = createClient({ url: c.databaseUrl, authToken: c.databaseToken || undefined });
try {
  const tables = (await db.execute("SELECT name,sql FROM sqlite_master WHERE type='table' AND name LIKE 'visitor_%' ORDER BY name")).rows;
  const tx = await db.transaction('read');
  const snapshot = { createdAt: new Date().toISOString(), environment: c.environment, tables: [] };
  try {
    for (const table of tables) {
      const quoted = '"' + table.name.replaceAll('"', '""') + '"';
      snapshot.tables.push({ ...table, rows: (await tx.execute('SELECT * FROM ' + quoted)).rows });
    }
    await tx.commit();
  } finally { tx.close(); }
  await mkdir(directory, { recursive: true });
  const path = join(directory, new Date().toISOString().replaceAll(':', '-') + '.json');
  await writeFile(path, JSON.stringify(snapshot, (_, value) => typeof value === 'bigint' ? value.toString() : value), { flag: 'wx', mode: 0o600 });
  console.log(JSON.stringify({ backupFile: path, tables: tables.length }));
} finally { db.close(); }
