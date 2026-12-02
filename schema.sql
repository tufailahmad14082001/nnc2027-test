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
-- Audit log for manual finance/admin decisions (append-only; one row per confirmed action).
-- Written by functions/api/admin/confirm.js (actor "finance-import"). Phase 2 owns decide.js
-- logging; this table definition lives here from Phase 1 so confirm.js has somewhere to write.
CREATE TABLE IF NOT EXISTS decisions(
 id TEXT PRIMARY KEY, reg_id TEXT NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL,
 old_status TEXT, new_status TEXT, reason TEXT, created_at TEXT);
CREATE INDEX IF NOT EXISTS ix_decisions_reg ON decisions(reg_id);
-- Added in the review fixes (safe to run again on an existing database):
CREATE UNIQUE INDEX IF NOT EXISTS uq_mobile ON registrations(mobile) WHERE status != 'rejected';
CREATE INDEX IF NOT EXISTS ix_rate_reset ON rate(reset_at);
