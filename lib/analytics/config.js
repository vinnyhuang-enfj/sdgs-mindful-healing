export function config(env = process.env) {
  const bounded = (key, fallback, max) => Math.max(1, Math.min(max, Number(env[key]) || fallback));
  return {
    environment: env.VERCEL_ENV || env.VISITOR_ENVIRONMENT || 'development',
    enabled: env.VISITOR_ANALYTICS_ENABLED === 'true',
    sessionSecret: env.VISITOR_SESSION_SECRET || '',
    hashSecret: env.VISITOR_IP_HASH_SECRET || '',
    modelEnabled: env.VISITOR_DEVICE_MODEL_ENABLED !== 'false',
    rawIp: env.VISITOR_STORE_RAW_IP === 'true',
    ipKey: env.VISITOR_IP_ENCRYPTION_KEY || '',
    ipKeyVersion: env.VISITOR_IP_KEY_VERSION || 'v1',
    sessionMs: bounded('VISITOR_SESSION_TIMEOUT_MINUTES', 30, 120) * 60000,
    dedupMs: bounded('VISITOR_DEDUP_RETENTION_HOURS', 24, 48) * 3600000,
    logDays: bounded('VISITOR_LOG_RETENTION_DAYS', 90, 365),
    rawDays: bounded('VISITOR_IP_RETENTION_DAYS', 30, 30),
    minCell: bounded('VISITOR_MIN_AGGREGATE_CELL', 5, 100),
    origin: env.VISITOR_PUBLIC_ORIGIN || 'https://sdgs-mindful-healing.vercel.app',
    regionNotice: env.VISITOR_DATA_REGION_NOTICE || '資料儲存位置尚待管理者確認。',
    privacyEmail: env.VISITOR_PRIVACY_CONTACT_EMAIL || 'vinnyhuang.enfj@gmail.com',
    databaseUrl: env.TURSO_DATABASE_URL || '',
    databaseToken: env.TURSO_AUTH_TOKEN || ''
  };
}

export function collectionReady(c) {
  return c.enabled && c.sessionSecret.length >= 32 && c.hashSecret.length >= 32 &&
    !!c.regionNotice && !/尚待|尚未/.test(c.regionNotice) &&
    (!c.rawIp || Buffer.from(c.ipKey, 'base64').length === 32);
}
