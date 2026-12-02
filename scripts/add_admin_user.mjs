// Create a per-person login for the NNC 2027 TEST finance dashboard.
// Usage: node scripts/add_admin_user.mjs "<Full Name>" admin|viewer
//   admin  — can approve / reject / import (the two team members running the dashboard)
//   viewer — read-only (the President: sees the board and graphs, changes nothing)
// The script generates a key, stores ONLY its SHA-256 hash in the test D1
// (admin_users table; Node crypto SHA-256 hex matches the Worker's crypto.subtle
// SHA-256 hex), and prints the key ONCE. The key is never written to any file —
// give it to the person directly. Run it again for each new person.
// The D1 write goes through the Cloudflare API via cf.py (same helper as deploys).
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const ACCOUNT = '4eda4abe7d362e5d3a8f4dcc4bc20b84'; // test project account (tufailahmad14082001@gmail.com)
const DB = 'b79a2b10-31fc-4de9-a603-1d93bc3ff4f3'; // nnc2027-test-db — TEST ONLY, never the live db
const CF = path.join(process.env.HOME || '/home/hatch', 'workspace/custom-connectors/custom.cloudflare/bin/cf.py');
const AL = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const [,, name, role] = process.argv;
if (!name || !['admin', 'viewer'].includes(role)) {
  console.error('usage: node scripts/add_admin_user.mjs "<Full Name>" admin|viewer');
  process.exit(2);
}

// The key the person types at the dashboard login. Same alphabet as the system's
// own random codes (no 0/O/1/I, so it cannot be misread).
const key = 'NNC27-' + [...randomBytes(16)].map(b => AL[b % 32]).join('');
const hash = createHash('sha256').update(key, 'utf8').digest('hex');

function d1(sql, params = []) {
  const out = execFileSync('python3', [CF, 'POST',
    `/client/v4/accounts/${ACCOUNT}/d1/database/${DB}/query`,
    JSON.stringify({ sql, params })], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const res = JSON.parse(out);
  if (!res.success) throw new Error('D1 error: ' + JSON.stringify(res.errors || res));
  return res.result;
}

// Make sure the tables exist (idempotent — safe to run on every new user).
d1(`CREATE TABLE IF NOT EXISTS admin_users(
  id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'admin',
  key_hash TEXT UNIQUE NOT NULL, created_at TEXT)`);
d1(`CREATE TABLE IF NOT EXISTS sessions(
  token TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at TEXT, expires_at TEXT)`);

d1('INSERT INTO admin_users(id,name,role,key_hash,created_at) VALUES(?,?,?,?,?)',
  [randomUUID(), name, role, hash, new Date().toISOString()]);

console.log('Created ' + role + ' login for ' + name + ' (TEST system only).');
console.log('Give this key to them — it is shown once and stored nowhere:');
console.log(key);
