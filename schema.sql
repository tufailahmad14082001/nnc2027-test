CREATE TABLE IF NOT EXISTS registrations(
 id TEXT PRIMARY KEY, code TEXT UNIQUE NOT NULL, mobile TEXT NOT NULL,
 name TEXT, email TEXT, province TEXT, city TEXT, institution TEXT, father TEXT,
 gender TEXT, cnic TEXT, designation TEXT, pnc TEXT, category TEXT, period TEXT,
 fee INTEGER, txn_id TEXT, txn_norm TEXT, method TEXT,
 status TEXT NOT NULL DEFAULT 'pending',
 qr_token TEXT UNIQUE, claimed_line TEXT UNIQUE, matched_line TEXT, note TEXT,
 used_at TEXT, created_at TEXT, decided_at TEXT);
CREATE UNIQUE INDEX IF NOT EXISTS uq_txn ON registrations(txn_norm) WHERE status != 'rejected';
CREATE INDEX IF NOT EXISTS ix_status ON registrations(status);
CREATE TABLE IF NOT EXISTS rate(k TEXT PRIMARY KEY, n INTEGER, reset_at INTEGER);
-- Added in the review fixes (safe to run again on an existing database):
CREATE UNIQUE INDEX IF NOT EXISTS uq_mobile ON registrations(mobile) WHERE status != 'rejected';
CREATE INDEX IF NOT EXISTS ix_rate_reset ON rate(reset_at);
