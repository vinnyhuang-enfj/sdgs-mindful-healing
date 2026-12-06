import { count } from './repository.js';
import { clean, taipeiParts, UNKNOWN, counties } from './metadata.js';
import { fail } from './security.js';

export const FILTERS = ['country_code', 'county_city', 'district', 'device_type', 'device_brand', 'device_family', 'device_model', 'os_name', 'os_version', 'browser_name', 'browser_version', 'browser_context', 'referrer_domain', 'utm_source', 'utm_medium', 'utm_campaign', 'device_precision', 'geo_accuracy'];
const groupings = {
  countries: ['visitor_region_statistics', ['country_code']],
  cities: ['visitor_region_statistics', ['county_city']],
  districts: ['visitor_region_statistics', ['county_city', 'district']],
  types: ['visitor_device_statistics', ['device_type']],
  brands: ['visitor_device_statistics', ['device_brand']],
  families: ['visitor_device_statistics', ['device_brand', 'device_family']],
  models: ['visitor_device_statistics', ['device_brand', 'device_family', 'device_model_key']],
  software: ['visitor_software_statistics', ['os_name', 'os_version', 'browser_name', 'browser_version', 'browser_context']],
  contexts: ['visitor_software_statistics', ['browser_context']],
  sources: ['visitor_source_statistics', ['referrer_domain', 'utm_source', 'utm_medium', 'utm_campaign']],
  daily: ['visitor_daily_statistics', ['statistic_date']],
  hourly: ['visitor_hourly_statistics', ['statistic_date', 'statistic_hour']]
};
const tableColumns = {
  visitor_region_statistics: ['country_code', 'county_city', 'district'],
  visitor_device_statistics: ['device_type', 'device_brand', 'device_family', 'device_model_key'],
  visitor_software_statistics: ['os_name', 'os_version', 'browser_name', 'browser_version', 'browser_context'],
  visitor_source_statistics: ['referrer_domain', 'utm_source', 'utm_medium', 'utm_campaign'],
  visitor_daily_statistics: [], visitor_hourly_statistics: []
};
const day = (now, offset = 0) => taipeiParts(now + offset * 86400000).date;
export function filters(query, now = Date.now()) {
  const result = { from: query.from || day(now, -29), to: query.to || day(now) };
  for (const key of ['from', 'to']) {
    const parsed = new Date(`${result[key]}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(result[key]) || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== result[key]) throw fail(400, '日期格式不正確');
  }
  if (result.from > result.to || Date.parse(result.to) - Date.parse(result.from) > 3660 * 86400000) throw fail(400, '日期範圍不正確或超過十年');
  for (const key of FILTERS) if (query[key]) {
    if (query[key] === UNKNOWN) result[key] = UNKNOWN;
    else if (typeof query[key] !== 'string' || query[key].length > 100 || !clean(query[key])) throw fail(400, '篩選條件格式錯誤');
    else result[key] = query[key];
  }
  return result;
}
function where(c, f, dateColumn, aggregate = false) {
  const sql = ['environment=?', `${dateColumn}>=?`, `${dateColumn}<=?`], args = [c.environment, f.from, f.to];
  for (const key of FILTERS) if (f[key]) {
    const column = key === 'device_model' ? (aggregate ? 'device_model_key' : "COALESCE('model:'||device_model,'code:'||device_model_raw)") : key;
    sql.push(`COALESCE(${column},?)=?`);
    args.push(UNKNOWN, f[key]);
  }
  return { sql: sql.join(' AND '), args };
}
export function mergeSmall(rows, keys, minimum, limit = 1000) {
  const kept = [], other = { total: 0 };
  keys.forEach(key => { other[key] = '__other__'; });
  rows.forEach(row => {
    const unknown = keys.every(key => !row[key] || row[key] === UNKNOWN || row[key] === 'unknown');
    if (!unknown && (Number(row.total) < minimum || kept.filter(item => !keys.every(key => item[key] === UNKNOWN)).length >= limit)) other.total += Number(row.total);
    else kept.push({ ...row, total: Number(row.total) });
  });
  if (other.total) kept.push(other);
  return kept;
}
async function grouped(db, c, kind, f, { suppress = true, top = 1000 } = {}) {
  const [table, keys] = groupings[kind];
  const selected = FILTERS.filter(key => f[key]);
  const useLogs = selected.some(key => !tableColumns[table].includes(key === 'device_model' ? 'device_model_key' : key));
  if (useLogs && f.from < day(Date.now(), -c.logDays)) throw fail(422, `此複合篩選僅支援最近 ${c.logDays} 天明細；請縮短日期範圍`);
  const logKey = key => key === 'statistic_date' ? 'visit_date' : key === 'statistic_hour' ? "CAST(strftime('%H',visited_at/1000,'unixepoch','+8 hours') AS INTEGER)" :
    key === 'device_model_key' ? `COALESCE('model:'||device_model,'code:'||device_model_raw,'${UNKNOWN}')` : `COALESCE(${key},'${UNKNOWN}')`;
  const expressions = useLogs ? keys.map(key => `${logKey(key)} AS ${key}`) : keys;
  const condition = where(c, f, useLogs ? 'visit_date' : 'statistic_date', !useLogs);
  const rows = (await db.execute({ sql: `SELECT ${expressions.join(',')},${useLogs ? 'COUNT(*)' : 'SUM(total_visits)'} AS total FROM ${useLogs ? 'visitor_logs' : table} WHERE ${condition.sql} GROUP BY ${keys.join(',')} ORDER BY total DESC`, args: condition.args })).rows.map(row => ({ ...row, total: Number(row.total) }));
  return suppress ? mergeSmall(rows, keys, c.minCell, top) : rows;
}
const sum = rows => rows.reduce((n, row) => n + Number(row.total), 0);
export async function overview(db, c, f, now = Date.now()) {
  const dates = await grouped(db, c, 'daily', f, { suppress: false });
  const all = await count(db, c.environment);
  const current = new Date(`${day(now)}T00:00:00Z`), mondayOffset = (current.getUTCDay() + 6) % 7;
  const period = async (from, to) => sum(await grouped(db, c, 'daily', { ...f, from, to }, { suppress: false }));
  const regions = await grouped(db, c, 'countries', f, { suppress: false });
  const cities = f.country_code && f.country_code !== 'TW' ? [] : await grouped(db, c, 'cities', { ...f, country_code: 'TW' }, { suppress: false });
  const total = sum(regions), taiwan = sum(regions.filter(row => row.country_code === 'TW'));
  const unknown = sum(regions.filter(row => row.country_code === UNKNOWN));
  return { ...all, rangeVisits: sum(dates), today: await period(day(now), day(now)), yesterday: await period(day(now, -1), day(now, -1)),
    week: await period(day(now, -mondayOffset), day(now)), month: await period(day(now).slice(0, 7) + '-01', day(now)),
    taiwan, overseas: total - taiwan - unknown, unknownCountry: unknown,
    countryCount: regions.filter(row => row.country_code !== UNKNOWN && row.total > 0).length,
    taiwanCityCount: cities.filter(row => row.county_city !== UNKNOWN && row.total > 0).length };
}
export async function report(db, c, name, f, query = {}) {
  if (name === 'overview') return overview(db, c, f);
  if (name === 'trends') {
    const daily = (await grouped(db, c, 'daily', f, { suppress: false })).sort((a, b) => a.statistic_date.localeCompare(b.statistic_date));
    const periods = unit => {
      const buckets = new Map();
      for (const row of daily) {
        const d = new Date(row.statistic_date + 'T00:00:00Z');
        if (unit === 'week') d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7);
        const key = unit === 'month' ? row.statistic_date.slice(0, 7) : d.toISOString().slice(0, 10);
        buckets.set(key, (buckets.get(key) || 0) + row.total);
      }
      return [...buckets].map(([period, total]) => ({ period, total }));
    };
    return { daily, weekly: periods('week'), monthly: periods('month'), hourly: await grouped(db, c, 'hourly', f, { suppress: false }) };
  }
  if (name === 'devices') {
    const rows = await grouped(db, c, 'models', f, { suppress: false });
    const total = sum(rows), knownBrand = sum(rows.filter(row => row.device_brand !== UNKNOWN)), model = sum(rows.filter(row => row.device_model_key.startsWith('model:'))), code = sum(rows.filter(row => row.device_model_key.startsWith('code:')));
    return { total, brandRecognitionRate: total ? knownBrand / total : null, modelRecognitionRate: total ? model / total : null,
      rawCodeRate: total ? code / total : null, unknownModelRate: total ? 1 - model / total : null,
      types: await grouped(db, c, 'types', f, { suppress: false }), brands: await grouped(db, c, 'brands', f, { top: 10 }),
      families: await grouped(db, c, 'families', f), models: mergeSmall(rows, groupings.models[1], c.minCell, 10) };
  }
  if (name === 'software') return { rows: await grouped(db, c, name, f), contexts: await grouped(db, c, 'contexts', f, { suppress: false }) };
  if (name === 'cities') return { rows: await grouped(db, c, name, f), counties };
  if (groupings[name]) return { rows: await grouped(db, c, name, f) };
  if (name === 'logs') return logs(db, c, f, query);
  throw fail(404, '找不到報表');
}
const logColumns = ['id', 'visited_at', 'ip_masked', 'country_code', 'country_name', 'county_city', 'district', 'device_type', 'device_brand', 'device_family', 'device_model', 'device_model_raw', 'os_name', 'os_version', 'browser_name', 'browser_version', 'browser_context', 'referrer_domain', 'utm_source', 'utm_medium', 'utm_campaign', 'device_precision', 'geo_accuracy', 'detection_version', 'geo_source', 'device_source'];
export async function logs(db, c, f, query = {}) {
  const page = Math.max(1, Math.min(100000, Number(query.page) || 1)), pageSize = Math.max(1, Math.min(100, Number(query.pageSize) || 25));
  const sort = ['visited_at', 'device_type', 'country_code'].includes(query.sort) ? query.sort : 'visited_at';
  const order = query.order === 'asc' ? 'ASC' : 'DESC';
  const condition = where(c, f, 'visit_date');
  const total = Number((await db.execute({ sql: `SELECT COUNT(*) AS total FROM visitor_logs WHERE ${condition.sql}`, args: condition.args })).rows[0].total);
  const rows = (await db.execute({ sql: `SELECT ${logColumns.join(',')} FROM visitor_logs WHERE ${condition.sql} ORDER BY ${sort} ${order},id ${order} LIMIT ? OFFSET ?`, args: [...condition.args, pageSize, (page - 1) * pageSize] })).rows.map(row => ({ ...row, visited_at: Number(row.visited_at) }));
  return { rows, total, page, pageSize, availableSince: day(Date.now(), -c.logDays) };
}
export async function filterOptions(db, c, f) {
  const available = {};
  for (const key of FILTERS) {
    const related = { ...f };
    delete related[key];
    const condition = where(c, related, 'visit_date');
    const expression = key === 'device_model' ? "COALESCE('model:'||device_model,'code:'||device_model_raw)" : key;
    available[key] = (await db.execute({ sql: `SELECT COALESCE(${expression},?) AS value,COUNT(*) AS total FROM visitor_logs WHERE ${condition.sql} GROUP BY ${expression} HAVING COUNT(*)>=? LIMIT 100`, args: [UNKNOWN, ...condition.args, c.minCell] })).rows.map(row => row.value);
    if (!available[key].includes(UNKNOWN)) available[key].push(UNKNOWN);
  }
  return { options: available, availableSince: day(Date.now(), -c.logDays) };
}
export function csv(rows, metadata = {}) {
  const escape = value => {
    let text = String(value ?? '');
    if (/^[\s\u0000-\u001f]*[=+@-]/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  };
  const fields = rows.length ? Object.keys(rows[0]) : ['說明'];
  return '\ufeff' + [...Object.entries(metadata).map(pair => pair.map(escape).join(',')), fields.map(escape).join(','),
    ...rows.map(row => fields.map(field => escape(row[field])).join(','))].join('\r\n');
}
