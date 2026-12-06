/**
 * ECHELON'27 — database layer (SQLite)
 *
 * Uses Node's built-in `node:sqlite`, so there is nothing to install and the
 * data is a single real database file: server/data/echelon.db
 *
 * This file is the ONLY place that talks SQL. Routes and services call these
 * functions instead of writing queries themselves.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const cfg = require('./config');

fs.mkdirSync(path.dirname(cfg.DB_FILE), { recursive: true });

const db = new DatabaseSync(cfg.DB_FILE);

db.exec('PRAGMA journal_mode = WAL');
db.exec('PRAGMA foreign_keys = ON');
db.exec(`
  CREATE TABLE IF NOT EXISTS registrations (
    id             TEXT PRIMARY KEY,
    team_code      TEXT NOT NULL UNIQUE,
    created_at     TEXT NOT NULL,              -- ISO 8601, UTC
    team_name      TEXT NOT NULL,
    institution    TEXT NOT NULL,
    city           TEXT NOT NULL,
    track          TEXT NOT NULL,
    team_size      INTEGER NOT NULL,
    leader_name    TEXT NOT NULL,
    leader_email   TEXT NOT NULL UNIQUE,       -- hard duplicate guard
    leader_phone   TEXT NOT NULL,
    consent        INTEGER NOT NULL DEFAULT 0,
    ip_hash        TEXT,
    source         TEXT NOT NULL DEFAULT 'web',
    -- spreadsheet synchronisation state
    sync_status    TEXT NOT NULL DEFAULT 'pending',   -- pending | synced | failed
    sync_attempts  INTEGER NOT NULL DEFAULT 0,
    sync_error     TEXT,
    synced_at      TEXT,
    -- email state (informational)
    email_status   TEXT NOT NULL DEFAULT 'pending',
    email_detail   TEXT
  );

  CREATE TABLE IF NOT EXISTS members (
    registration_id TEXT NOT NULL REFERENCES registrations(id) ON DELETE CASCADE,
    position        INTEGER NOT NULL,          -- 2, 3, 4 (leader is position 1)
    name            TEXT NOT NULL,
    email           TEXT NOT NULL,
    phone           TEXT,
    PRIMARY KEY (registration_id, position)
  );

  CREATE TABLE IF NOT EXISTS sync_log (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    registration_id TEXT,
    target          TEXT NOT NULL,             -- excel | google_sheets
    ok              INTEGER NOT NULL,
    message         TEXT,
    at              TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_registrations_created ON registrations(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_registrations_track   ON registrations(track);
  CREATE UNIQUE INDEX IF NOT EXISTS idx_registrations_team
    ON registrations(team_name, institution);
  CREATE INDEX IF NOT EXISTS idx_members_email ON members(email);
`);

/* ------------------------------------------------------------------ */
/* helpers                                                             */
/* ------------------------------------------------------------------ */

const now = () => new Date().toISOString();

function logSync(registrationId, target, ok, message) {
  db.prepare(
    'INSERT INTO sync_log (registration_id, target, ok, message, at) VALUES (?, ?, ?, ?, ?)'
  ).run(registrationId || null, target, ok ? 1 : 0, message || null, now());
}

function hydrate(row) {
  if (!row) return null;
  const members = db
    .prepare('SELECT name, email, phone FROM members WHERE registration_id = ? ORDER BY position')
    .all(row.id);
  return {
    id: row.id,
    teamCode: row.team_code,
    createdAt: row.created_at,
    teamName: row.team_name,
    institution: row.institution,
    city: row.city,
    track: row.track,
    teamSize: row.team_size,
    leader: { name: row.leader_name, email: row.leader_email, phone: row.leader_phone },
    members,
    consent: Boolean(row.consent),
    source: row.source,
    sync: {
      status: row.sync_status,
      attempts: row.sync_attempts,
      error: row.sync_error || null,
      syncedAt: row.synced_at || null,
    },
    email: { status: row.email_status, detail: row.email_detail || null },
  };
}

/* ------------------------------------------------------------------ */
/* reads                                                               */
/* ------------------------------------------------------------------ */

function list({ limit = 500, offset = 0, track = null } = {}) {
  const rows = track
    ? db
        .prepare('SELECT * FROM registrations WHERE track = ? ORDER BY created_at DESC LIMIT ? OFFSET ?')
        .all(track, limit, offset)
    : db
        .prepare('SELECT * FROM registrations ORDER BY created_at DESC LIMIT ? OFFSET ?')
        .all(limit, offset);
  return rows.map(hydrate);
}

function all() {
  return db
    .prepare('SELECT * FROM registrations ORDER BY created_at ASC')
    .all()
    .map(hydrate);
}

function byId(id) {
  return hydrate(db.prepare('SELECT * FROM registrations WHERE id = ?').get(id));
}

function byLeaderEmail(email) {
  return hydrate(
    db.prepare('SELECT * FROM registrations WHERE leader_email = ?').get(String(email).toLowerCase())
  );
}

function byTeam(teamName, institution) {
  return hydrate(
    db
      .prepare('SELECT * FROM registrations WHERE team_name = ? AND institution = ?')
      .get(teamName, institution)
  );
}

function count() {
  return db.prepare('SELECT COUNT(*) AS n FROM registrations').get().n;
}

function stats() {
  const total = count();
  const byTrack = db
    .prepare('SELECT track, COUNT(*) AS n FROM registrations GROUP BY track ORDER BY n DESC')
    .all();
  const sync = db
    .prepare('SELECT sync_status AS status, COUNT(*) AS n FROM registrations GROUP BY sync_status')
    .all();
  const last24h = db
    .prepare("SELECT COUNT(*) AS n FROM registrations WHERE created_at >= ?")
    .get(new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()).n;
  const latest = byId(
    db.prepare('SELECT id FROM registrations ORDER BY created_at DESC LIMIT 1').get()?.id
  );
  return {
    total,
    last24h,
    byTrack,
    sync: Object.fromEntries(sync.map((r) => [r.status, r.n])),
    latestAt: latest ? latest.createdAt : null,
  };
}

function pendingSync(limit = 50) {
  return db
    .prepare("SELECT * FROM registrations WHERE sync_status != 'synced' ORDER BY created_at ASC LIMIT ?")
    .all(limit)
    .map(hydrate);
}

function syncFailures(limit = 100) {
  return db
    .prepare('SELECT * FROM sync_log WHERE ok = 0 ORDER BY at DESC LIMIT ?')
    .all(limit);
}

/* ------------------------------------------------------------------ */
/* writes                                                              */
/* ------------------------------------------------------------------ */

/**
 * Insert a validated registration. Throws if the leader email or the
 * team name + institution pair already exists (UNIQUE constraint).
 */
function create(record) {
  const insertReg = db.prepare(`
    INSERT INTO registrations
      (id, team_code, created_at, team_name, institution, city, track, team_size,
       leader_name, leader_email, leader_phone, consent, ip_hash, source)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertMember = db.prepare(
    'INSERT INTO members (registration_id, position, name, email, phone) VALUES (?, ?, ?, ?, ?)'
  );

  db.exec('BEGIN');
  try {
    insertReg.run(
      record.id,
      record.teamCode,
      record.createdAt,
      record.teamName,
      record.institution,
      record.city,
      record.track,
      record.teamSize,
      record.leader.name,
      record.leader.email,
      record.leader.phone,
      record.consent ? 1 : 0,
      record.ipHash || null,
      record.source || 'web'
    );
    record.members.forEach((m, i) => {
      insertMember.run(record.id, i + 2, m.name, m.email, m.phone || '');
    });
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return byId(record.id);
}

function markSynced(id) {
  db.prepare(
    "UPDATE registrations SET sync_status = 'synced', sync_error = NULL, synced_at = ?, sync_attempts = sync_attempts + 1 WHERE id = ?"
  ).run(now(), id);
}

function markSyncFailed(id, message) {
  db.prepare(
    "UPDATE registrations SET sync_status = 'failed', sync_error = ?, sync_attempts = sync_attempts + 1 WHERE id = ?"
  ).run(String(message).slice(0, 500), id);
}

function setEmailStatus(id, status, detail) {
  db.prepare('UPDATE registrations SET email_status = ?, email_detail = ? WHERE id = ?').run(
    status,
    detail ? String(detail).slice(0, 500) : null,
    id
  );
}

module.exports = {
  db,
  list,
  all,
  byId,
  byLeaderEmail,
  byTeam,
  count,
  stats,
  pendingSync,
  syncFailures,
  create,
  markSynced,
  markSyncFailed,
  setEmailStatus,
  logSync,
  now,
};
