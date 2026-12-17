-- PropertyDesk Initial Relational Schema (All 22 Core Tables)
-- Integer money stored as paise (1 INR = 100 paise)
-- Integer rates stored as basis points (1% = 100 bps)
-- Timestamps stored as UTC ISO-8601 strings

CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS application_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by INTEGER NULL
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'operator')),
  password_hash TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT NULL,
  last_login_at TEXT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS customers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name TEXT NOT NULL,
  guardian_name TEXT NOT NULL DEFAULT '',
  mobile TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT 'Rajasthan',
  district TEXT NOT NULL DEFAULT '',
  pin_code TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  source_tag TEXT NOT NULL DEFAULT 'manual',
  version INTEGER NOT NULL DEFAULT 1,
  archived_at TEXT NULL,
  created_by INTEGER NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_customers_name ON customers(full_name);
CREATE INDEX IF NOT EXISTS idx_customers_mobile ON customers(mobile);

CREATE TABLE IF NOT EXISTS customer_identifiers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  id_type TEXT NOT NULL,
  masked_value TEXT NOT NULL,
  encrypted_value TEXT NOT NULL,
  collection_purpose TEXT NOT NULL,
  created_by INTEGER NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS properties (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  property_type TEXT NOT NULL CHECK (property_type IN ('Plot', 'House', 'Flat', 'Agricultural', 'Commercial')),
  address TEXT NOT NULL,
  district TEXT NOT NULL DEFAULT '',
  tehsil TEXT NOT NULL DEFAULT '',
  village_locality TEXT NOT NULL DEFAULT '',
  ward_zone TEXT NOT NULL DEFAULT '',
  khasra_no TEXT NOT NULL DEFAULT '',
  plot_no TEXT NOT NULL DEFAULT '',
  survey_no TEXT NOT NULL DEFAULT '',
  area_input TEXT NOT NULL,
  area_unit TEXT NOT NULL,
  area_sq_ft_hundredths INTEGER NOT NULL DEFAULT 0,
  conversion_factor_used TEXT NOT NULL DEFAULT '1',
  boundary_north TEXT NOT NULL DEFAULT '',
  boundary_south TEXT NOT NULL DEFAULT '',
  boundary_east TEXT NOT NULL DEFAULT '',
  boundary_west TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  ownership_info TEXT NOT NULL DEFAULT '',
  dlc_reference TEXT NOT NULL DEFAULT '',
  source_tag TEXT NOT NULL DEFAULT 'manual',
  version INTEGER NOT NULL DEFAULT 1,
  archived_at TEXT NULL,
  created_by INTEGER NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_properties_plot_khasra ON properties(plot_no, khasra_no);

CREATE TABLE IF NOT EXISTS reference_counters (
  financial_year TEXT PRIMARY KEY,
  last_sequence INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  reference_no TEXT NOT NULL UNIQUE,
  financial_year TEXT NOT NULL,
  deed_category TEXT NOT NULL,
  internal_status TEXT NOT NULL CHECK (
    internal_status IN (
      'Draft',
      'Information Pending',
      'Ready for Review',
      'Approved',
      'Documents Generated',
      'On Hold',
      'Closed',
      'Cancelled'
    )
  ),
  govt_status TEXT NOT NULL DEFAULT 'Not Submitted' CHECK (
    govt_status IN (
      'Not Submitted',
      'Submitted Externally',
      'Under Process',
      'Objection Raised',
      'Registered',
      'Rejected'
    )
  ),
  assigned_operator_id INTEGER NULL REFERENCES users(id),
  consideration_paise INTEGER NOT NULL DEFAULT 0,
  approval_valid INTEGER NOT NULL DEFAULT 0 CHECK (approval_valid IN (0, 1)),
  approved_at TEXT NULL,
  approved_by INTEGER NULL REFERENCES users(id),
  notes TEXT NOT NULL DEFAULT '',
  is_demo INTEGER NOT NULL DEFAULT 1 CHECK (is_demo IN (0, 1)),
  source_tag TEXT NOT NULL DEFAULT 'manual',
  version INTEGER NOT NULL DEFAULT 1,
  archived_at TEXT NULL,
  created_by INTEGER NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_transactions_ref ON transactions(reference_no);
CREATE INDEX IF NOT EXISTS idx_transactions_statuses ON transactions(internal_status, govt_status);

CREATE TABLE IF NOT EXISTS transaction_parties (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  transaction_id INTEGER NOT NULL REFERENCES transactions(id) ON DELETE RESTRICT,
  customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  party_role TEXT NOT NULL,
  ownership_share TEXT NOT NULL DEFAULT '100%',
  representative_info TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS transaction_properties (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  transaction_id INTEGER NOT NULL REFERENCES transactions(id) ON DELETE RESTRICT,
  property_id INTEGER NOT NULL REFERENCES properties(id) ON DELETE RESTRICT,
  sort_order INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS calculation_rules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  rule_name TEXT NOT NULL,
  rule_version INTEGER NOT NULL DEFAULT 1,
  deed_category TEXT NOT NULL,
  property_type TEXT NOT NULL DEFAULT 'ALL',
  party_category TEXT NOT NULL DEFAULT 'General',
  effective_from TEXT NOT NULL,
  effective_to TEXT NULL,
  rate_bps INTEGER NOT NULL DEFAULT 0,
  stamp_duty_bps INTEGER NOT NULL DEFAULT 0,
  registration_fee_bps INTEGER NOT NULL DEFAULT 0,
  registration_cap_paise INTEGER NULL,
  surcharge_bps INTEGER NOT NULL DEFAULT 0,
  base_rate_per_sqft_paise INTEGER NOT NULL DEFAULT 0,
  rounding_mode TEXT NOT NULL DEFAULT 'nearest_rupee',
  source_reference TEXT NOT NULL,
  verified_at TEXT NULL,
  verified_by INTEGER NULL REFERENCES users(id),
  is_sample INTEGER NOT NULL DEFAULT 1 CHECK (is_sample IN (0, 1)),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS fee_calculations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  transaction_id INTEGER NOT NULL REFERENCES transactions(id) ON DELETE RESTRICT,
  rule_id INTEGER NULL REFERENCES calculation_rules(id),
  rule_version INTEGER NOT NULL DEFAULT 1,
  is_sample_rate INTEGER NOT NULL DEFAULT 1 CHECK (is_sample_rate IN (0, 1)),
  base_value_paise INTEGER NOT NULL DEFAULT 0,
  applicable_rate_paise INTEGER NOT NULL DEFAULT 0,
  calculated_valuation_paise INTEGER NOT NULL DEFAULT 0,
  stamp_duty_paise INTEGER NOT NULL DEFAULT 0,
  registration_fee_paise INTEGER NOT NULL DEFAULT 0,
  surcharge_paise INTEGER NOT NULL DEFAULT 0,
  other_fees_paise INTEGER NOT NULL DEFAULT 0,
  total_payable_paise INTEGER NOT NULL DEFAULT 0,
  official_portal_figure_paise INTEGER NULL,
  breakdown_json TEXT NOT NULL,
  manual_adjustment_reason TEXT NULL,
  calculated_by INTEGER NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS document_templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  deed_category TEXT NOT NULL,
  template_version INTEGER NOT NULL DEFAULT 1,
  file_uuid TEXT NOT NULL,
  sha256_hash TEXT NOT NULL,
  paper_size TEXT NOT NULL DEFAULT 'A4' CHECK (paper_size IN ('A4', 'Legal')),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_by INTEGER NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS generated_documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  transaction_id INTEGER NOT NULL REFERENCES transactions(id) ON DELETE RESTRICT,
  template_id INTEGER NULL REFERENCES document_templates(id),
  template_version INTEGER NOT NULL DEFAULT 1,
  doc_version INTEGER NOT NULL DEFAULT 1,
  paper_size TEXT NOT NULL DEFAULT 'A4' CHECK (paper_size IN ('A4', 'Legal')),
  docx_vault_uuid TEXT NOT NULL,
  pdf_vault_uuid TEXT NULL,
  docx_sha256 TEXT NOT NULL,
  pdf_sha256 TEXT NULL,
  approval_status TEXT NOT NULL DEFAULT 'Draft' CHECK (approval_status IN ('Draft', 'Approved', 'Superseded')),
  approved_at TEXT NULL,
  approved_by INTEGER NULL REFERENCES users(id),
  is_demo INTEGER NOT NULL DEFAULT 1 CHECK (is_demo IN (0, 1)),
  mismatch_warning TEXT NULL,
  generated_by INTEGER NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS transaction_documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  transaction_id INTEGER NOT NULL REFERENCES transactions(id) ON DELETE RESTRICT,
  generated_document_id INTEGER NOT NULL REFERENCES generated_documents(id) ON DELETE RESTRICT,
  is_current INTEGER NOT NULL DEFAULT 1 CHECK (is_current IN (0, 1)),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS transaction_snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  transaction_id INTEGER NOT NULL REFERENCES transactions(id) ON DELETE RESTRICT,
  snapshot_version INTEGER NOT NULL DEFAULT 1,
  payload_json TEXT NOT NULL,
  payload_sha256 TEXT NOT NULL,
  is_valid INTEGER NOT NULL DEFAULT 1 CHECK (is_valid IN (0, 1)),
  invalidated_reason TEXT NULL,
  created_by INTEGER NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS government_tracking (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  transaction_id INTEGER NOT NULL UNIQUE REFERENCES transactions(id) ON DELETE RESTRICT,
  portal_name TEXT NOT NULL DEFAULT 'Rajasthan e-Panjiyan',
  crn_number TEXT NOT NULL DEFAULT '',
  application_ref TEXT NOT NULL DEFAULT '',
  submitted_at TEXT NULL,
  govt_status TEXT NOT NULL DEFAULT 'Not Submitted',
  last_checked_at TEXT NULL,
  acknowledgement_attachment_id INTEGER NULL,
  operator_notes TEXT NOT NULL DEFAULT '',
  updated_by INTEGER NULL REFERENCES users(id),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS transaction_status_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  transaction_id INTEGER NOT NULL REFERENCES transactions(id) ON DELETE RESTRICT,
  status_domain TEXT NOT NULL CHECK (status_domain IN ('internal', 'government')),
  from_status TEXT NOT NULL,
  to_status TEXT NOT NULL,
  reason TEXT NULL,
  changed_by INTEGER NULL REFERENCES users(id),
  changed_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  transaction_id INTEGER NOT NULL REFERENCES transactions(id) ON DELETE RESTRICT,
  payment_type TEXT NOT NULL,
  amount_paise INTEGER NOT NULL,
  payment_date TEXT NOT NULL,
  payment_mode TEXT NOT NULL,
  challan_grn_ref TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  recorded_by INTEGER NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS attachments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  transaction_id INTEGER NULL REFERENCES transactions(id) ON DELETE RESTRICT,
  customer_id INTEGER NULL REFERENCES customers(id) ON DELETE RESTRICT,
  category TEXT NOT NULL,
  original_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  vault_uuid TEXT NOT NULL,
  sha256_hash TEXT NOT NULL,
  uploaded_by INTEGER NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_time TEXT NOT NULL,
  user_id INTEGER NULL REFERENCES users(id),
  username TEXT NOT NULL DEFAULT 'system',
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL DEFAULT '',
  details_json TEXT NOT NULL DEFAULT '{}',
  prev_hash TEXT NOT NULL,
  entry_hash TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS backup_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  backup_type TEXT NOT NULL CHECK (backup_type IN ('manual', 'scheduled', 'pre_migration', 'pre_restore', 'on_close')),
  file_path_hint TEXT NOT NULL,
  manifest_sha256 TEXT NOT NULL,
  verified_ok INTEGER NOT NULL DEFAULT 0 CHECK (verified_ok IN (0, 1)),
  record_summary_json TEXT NOT NULL DEFAULT '{}',
  created_by INTEGER NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
