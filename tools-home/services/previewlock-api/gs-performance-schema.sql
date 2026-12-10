-- GS Live Performance Monitor — R1
-- Relational Database Schema (PostgreSQL / SQLite compatible)
-- All timestamps stored in UTC; displayed in America/Chicago (Central Time).
-- Cumulative counters use BIGINT to support large view/watch-time values.

CREATE TABLE IF NOT EXISTS accounts (
  account_id TEXT PRIMARY KEY,
  platform TEXT NOT NULL, -- facebook | instagram | youtube | tiktok | nextdoor | printify | metricool
  display_name TEXT NOT NULL,
  external_account_id TEXT NOT NULL,
  connection_status TEXT NOT NULL DEFAULT 'awaiting_owner_auth', -- connected | awaiting_owner_auth | unavailable | manual_only | error
  timezone TEXT NOT NULL DEFAULT 'America/Chicago',
  source_provider TEXT,
  last_checked_at_utc TEXT,
  created_at_utc TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS productions (
  production_id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  category TEXT NOT NULL, -- Fatherhood | Affirmations | Comedy | Grilling | Table to Farm | Patriotic | Blue Angels | Veteran advocacy | VA educational content
  parent_production_id TEXT REFERENCES productions(production_id),
  asset_version TEXT NOT NULL DEFAULT 'Original',
  duration_seconds REAL,
  release_status TEXT NOT NULL DEFAULT 'published',
  creative_notes TEXT,
  created_at_utc TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS publications (
  publication_id TEXT PRIMARY KEY,
  production_id TEXT NOT NULL REFERENCES productions(production_id),
  internal_asset_version_id TEXT,
  account_id TEXT NOT NULL REFERENCES accounts(account_id),
  platform TEXT NOT NULL,
  platform_account_id TEXT NOT NULL,
  native_publication_id TEXT NOT NULL,
  publication_url TEXT,
  publication_title TEXT NOT NULL,
  published_at_utc TEXT,
  duration_seconds REAL,
  content_category TEXT NOT NULL,
  version_label TEXT NOT NULL DEFAULT 'Original',
  designation TEXT NOT NULL DEFAULT 'original', -- original | derivative | duplicate | cross_post
  paid_promotion_status TEXT NOT NULL DEFAULT 'organic', -- organic | paid | mixed | unknown
  data_source TEXT NOT NULL,
  collection_status TEXT NOT NULL DEFAULT 'active', -- active | dormant | manual_only | paused
  thumbnail_url TEXT,
  assumed_avg_watch_seconds REAL DEFAULT 20,
  UNIQUE(platform, platform_account_id, native_publication_id)
);

CREATE TABLE IF NOT EXISTS metric_snapshots (
  snapshot_id TEXT PRIMARY KEY,
  publication_id TEXT NOT NULL REFERENCES publications(publication_id),
  observation_timestamp_utc TEXT NOT NULL,
  provider_reporting_timestamp_utc TEXT,
  source TEXT NOT NULL,
  metric_name TEXT NOT NULL,
  metric_value BIGINT NOT NULL,
  metric_scope TEXT NOT NULL DEFAULT 'platform_native', -- platform_native | cross_post_combined | organic | paid | manual_reported
  unit TEXT NOT NULL DEFAULT 'count',
  quality_status TEXT NOT NULL DEFAULT 'verified_live', -- verified_live | manual_reported | estimated | counter_revision | stale
  dedup_key TEXT NOT NULL UNIQUE
);

CREATE INDEX IF NOT EXISTS idx_metric_snapshots_pub_time
  ON metric_snapshots(publication_id, metric_name, observation_timestamp_utc);

CREATE TABLE IF NOT EXISTS account_snapshots (
  snapshot_id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(account_id),
  observation_timestamp_utc TEXT NOT NULL,
  provider_timestamp_utc TEXT,
  metric_name TEXT NOT NULL,
  metric_value BIGINT NOT NULL,
  source TEXT NOT NULL,
  dedup_key TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS collection_runs (
  run_id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  execution_timestamp_utc TEXT NOT NULL,
  completion_timestamp_utc TEXT,
  request_count INTEGER NOT NULL DEFAULT 0,
  result_status TEXT NOT NULL, -- success | partial | rate_limited | auth_expired | error
  error_category TEXT,
  error_detail TEXT,
  next_eligible_collection_time_utc TEXT
);

CREATE TABLE IF NOT EXISTS orders (
  order_id TEXT PRIMARY KEY,
  external_order_id TEXT NOT NULL UNIQUE,
  order_timestamp_utc TEXT NOT NULL,
  product_name TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  revenue_cents BIGINT NOT NULL,
  production_cost_cents BIGINT,
  shipping_cost_cents BIGINT,
  estimated_profit_cents BIGINT,
  actual_profit_cents BIGINT,
  fulfillment_status TEXT NOT NULL,
  refund_status TEXT NOT NULL DEFAULT 'none',
  source TEXT NOT NULL, -- printify_api | gmail_order_notification | simulated_test
  first_sale_notified INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS alerts (
  alert_id TEXT PRIMARY KEY,
  target_id TEXT NOT NULL, -- publication_id or order_id or source
  target_kind TEXT NOT NULL, -- publication | order | source
  alert_type TEXT NOT NULL, -- first_confirmed_sale | breakout | milestone | renewed_distribution | collection_failure
  triggering_measurement TEXT NOT NULL,
  created_at_utc TEXT NOT NULL,
  delivery_status TEXT NOT NULL DEFAULT 'pending', -- pending | sent | suppressed_quiet_hours | failed
  dedup_key TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS manual_imports (
  import_id TEXT PRIMARY KEY,
  source_platform TEXT NOT NULL,
  screenshot_timestamp_utc TEXT NOT NULL,
  publication_id TEXT NOT NULL REFERENCES publications(publication_id),
  entered_metrics_json TEXT NOT NULL,
  verification_status TEXT NOT NULL DEFAULT 'manual_reported',
  source_reference TEXT,
  imported_at_utc TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS resonance_profiles (
  profile_id TEXT PRIMARY KEY,
  publication_id TEXT NOT NULL REFERENCES publications(publication_id),
  platform TEXT NOT NULL,
  reporting_scope TEXT NOT NULL,
  total_views BIGINT NOT NULL,
  total_likes BIGINT NOT NULL,
  sample_size BIGINT NOT NULL,
  duration_seconds REAL NOT NULL,
  bins_json TEXT NOT NULL, -- [{startSec, endSec, retentionFraction, likeCount, likeShare, resonanceIndex, lowConfidence}]
  source TEXT NOT NULL,
  recorded_at_utc TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS creative_annotations (
  annotation_id TEXT PRIMARY KEY,
  publication_id TEXT NOT NULL REFERENCES publications(publication_id),
  timestamp_seconds REAL NOT NULL,
  beat_type TEXT NOT NULL, -- opening_hook | lesson_reveal | musical_accent | vocal_emphasis | camera_movement | b_roll_transition | emotional_climax | comedic_punchline | closing_sequence
  label TEXT NOT NULL,
  notes TEXT,
  created_at_utc TEXT NOT NULL
);
