-- Migration 002: Expand schema for full calculation breakdown, rules engine, and configurable settings
ALTER TABLE calculation_rules ADD COLUMN tsd_bps INTEGER NOT NULL DEFAULT 0;
ALTER TABLE calculation_rules ADD COLUMN csi_bps INTEGER NOT NULL DEFAULT 0;
ALTER TABLE calculation_rules ADD COLUMN si_bps INTEGER NOT NULL DEFAULT 0;

ALTER TABLE fee_calculations ADD COLUMN tsd_paise INTEGER NOT NULL DEFAULT 0;
ALTER TABLE fee_calculations ADD COLUMN csi_paise INTEGER NOT NULL DEFAULT 0;
ALTER TABLE fee_calculations ADD COLUMN si_paise INTEGER NOT NULL DEFAULT 0;
ALTER TABLE fee_calculations ADD COLUMN is_hf INTEGER NOT NULL DEFAULT 0 CHECK (is_hf IN (0, 1));
ALTER TABLE fee_calculations ADD COLUMN is_lease INTEGER NOT NULL DEFAULT 0 CHECK (is_lease IN (0, 1));

-- Ensure default Bigha/Biswa configurable conversion factors and backup retention settings exist
INSERT OR IGNORE INTO application_settings (key, value, updated_at) VALUES
  ('bigha_to_sqft', '27225', '2026-12-17T00:00:00.000Z'),
  ('biswa_to_sqft', '1361.25', '2026-12-17T00:00:00.000Z'),
  ('backup_retention_daily', '7', '2026-12-17T00:00:00.000Z'),
  ('backup_retention_weekly', '4', '2026-12-17T00:00:00.000Z'),
  ('backup_retention_monthly', '12', '2026-12-17T00:00:00.000Z'),
  ('ui_theme', 'light', '2026-12-17T00:00:00.000Z');
