CREATE TABLE IF NOT EXISTS visitor_schema_migrations (version TEXT PRIMARY KEY, applied_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS visitor_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, visit_id TEXT NOT NULL UNIQUE, visitor_id TEXT NOT NULL,
  environment TEXT NOT NULL, ip_address_encrypted TEXT, ip_hash TEXT, ip_masked TEXT,
  country_code TEXT, country_name TEXT, region_code TEXT, city_raw TEXT, county_city TEXT,
  district TEXT, postal_code TEXT, timezone TEXT, geo_source TEXT, geo_accuracy TEXT,
  device_type TEXT NOT NULL DEFAULT 'unknown', device_brand TEXT, device_family TEXT,
  device_model TEXT, device_model_raw TEXT, os_name TEXT, os_version TEXT,
  browser_name TEXT, browser_version TEXT, browser_context TEXT, device_source TEXT,
  device_precision TEXT, detection_version TEXT, referrer_domain TEXT,
  utm_source TEXT, utm_medium TEXT, utm_campaign TEXT, visit_date TEXT NOT NULL,
  visited_at INTEGER NOT NULL, last_activity_at INTEGER NOT NULL, created_at INTEGER NOT NULL,
  raw_ip_expires_at INTEGER
);
CREATE INDEX IF NOT EXISTS visitor_logs_time ON visitor_logs(environment, visited_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS visitor_logs_date ON visitor_logs(environment, visit_date);
CREATE INDEX IF NOT EXISTS visitor_logs_visitor ON visitor_logs(environment, visitor_id);
CREATE INDEX IF NOT EXISTS visitor_logs_geo ON visitor_logs(environment, county_city, district, visit_date);
CREATE INDEX IF NOT EXISTS visitor_logs_device ON visitor_logs(environment, device_type, device_brand, device_model, visit_date);
CREATE INDEX IF NOT EXISTS visitor_logs_ip ON visitor_logs(environment, ip_hash);
CREATE TABLE IF NOT EXISTS visitor_sessions (
  environment TEXT NOT NULL, visitor_id TEXT NOT NULL, current_visit_id TEXT NOT NULL,
  session_started_at INTEGER NOT NULL, last_activity_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
  PRIMARY KEY(environment,visitor_id)
);
CREATE TABLE IF NOT EXISTS visitor_request_dedup (
  environment TEXT NOT NULL, visitor_id TEXT NOT NULL, request_id TEXT NOT NULL,
  visit_id TEXT NOT NULL, expires_at INTEGER NOT NULL,
  PRIMARY KEY(environment,visitor_id,request_id)
);
CREATE TABLE IF NOT EXISTS visitor_statistics (
  environment TEXT PRIMARY KEY, total_visits INTEGER NOT NULL CHECK(total_visits>=0), updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS visitor_daily_statistics (
  environment TEXT NOT NULL, statistic_date TEXT NOT NULL, total_visits INTEGER NOT NULL CHECK(total_visits>=0), updated_at INTEGER NOT NULL,
  PRIMARY KEY(environment,statistic_date)
);
CREATE TABLE IF NOT EXISTS visitor_region_statistics (
  environment TEXT NOT NULL, statistic_date TEXT NOT NULL, country_code TEXT NOT NULL, county_city TEXT NOT NULL,
  district TEXT NOT NULL, total_visits INTEGER NOT NULL CHECK(total_visits>=0),
  PRIMARY KEY(environment,statistic_date,country_code,county_city,district)
);
CREATE TABLE IF NOT EXISTS visitor_device_statistics (
  environment TEXT NOT NULL, statistic_date TEXT NOT NULL, device_type TEXT NOT NULL, device_brand TEXT NOT NULL,
  device_family TEXT NOT NULL, device_model_key TEXT NOT NULL, total_visits INTEGER NOT NULL CHECK(total_visits>=0),
  PRIMARY KEY(environment,statistic_date,device_type,device_brand,device_family,device_model_key)
);
CREATE TABLE IF NOT EXISTS visitor_software_statistics (
  environment TEXT NOT NULL, statistic_date TEXT NOT NULL, os_name TEXT NOT NULL, os_version TEXT NOT NULL,
  browser_name TEXT NOT NULL, browser_version TEXT NOT NULL, browser_context TEXT NOT NULL,
  total_visits INTEGER NOT NULL CHECK(total_visits>=0),
  PRIMARY KEY(environment,statistic_date,os_name,os_version,browser_name,browser_version,browser_context)
);
CREATE TABLE IF NOT EXISTS visitor_source_statistics (
  environment TEXT NOT NULL, statistic_date TEXT NOT NULL, referrer_domain TEXT NOT NULL, utm_source TEXT NOT NULL,
  utm_medium TEXT NOT NULL, utm_campaign TEXT NOT NULL, total_visits INTEGER NOT NULL CHECK(total_visits>=0),
  PRIMARY KEY(environment,statistic_date,referrer_domain,utm_source,utm_medium,utm_campaign)
);
CREATE TABLE IF NOT EXISTS visitor_hourly_statistics (
  environment TEXT NOT NULL, statistic_date TEXT NOT NULL, statistic_hour INTEGER NOT NULL CHECK(statistic_hour BETWEEN 0 AND 23),
  total_visits INTEGER NOT NULL CHECK(total_visits>=0), PRIMARY KEY(environment,statistic_date,statistic_hour)
);
CREATE TABLE IF NOT EXISTS visitor_admin_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT, environment TEXT NOT NULL, actor_id TEXT NOT NULL,
  action TEXT NOT NULL, target_reference TEXT, occurred_at INTEGER NOT NULL, outcome TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS visitor_rate_limits (
  environment TEXT NOT NULL, key_hash TEXT NOT NULL, window_start INTEGER NOT NULL, count INTEGER NOT NULL,
  expires_at INTEGER NOT NULL, PRIMARY KEY(environment,key_hash,window_start)
);
CREATE INDEX IF NOT EXISTS visitor_dedup_expiry ON visitor_request_dedup(environment,expires_at);
CREATE TABLE IF NOT EXISTS visitor_admin_users (
  id TEXT PRIMARY KEY, environment TEXT NOT NULL, username TEXT NOT NULL, password_hash TEXT NOT NULL, role TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, UNIQUE(environment,username)
);
CREATE TABLE IF NOT EXISTS visitor_admin_sessions (
  token_hash TEXT PRIMARY KEY, environment TEXT NOT NULL, user_id TEXT NOT NULL, csrf_token TEXT NOT NULL,
  created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS visitor_settings (
  environment TEXT PRIMARY KEY, collection_enabled INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL,
  updated_by TEXT NOT NULL
);
