/**
 * ECHELON'27 — web server + registration API
 *
 * One Node process serves two things:
 *   1. the static site (index.html, /domains/*, assets, css, js)
 *   2. the JSON API under /api/*
 *
 * Start:  node server/server.js        (PORT defaults to 3000)
 *
 * Layers:
 *   server.js            HTTP, routing, rate limiting, static files
 *   validate.js          server-side validation of the submitted form
 *   db.js                SQLite database (source of truth)
 *   services/sync.js     keeps the spreadsheet in step with the database
 *   services/excel.js    rebuilds registrations.xlsx / .csv from the database
 *   services/sheets.js   optional live Google Sheet mirror
 *   mail.js              optional confirmation emails
 *   config.js            all environment variables in one place
 */

'use strict';

const http = require('http');
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const crypto = require('crypto');

const cfg = require('./config');
const db = require('./db');
const { validate } = require('./validate');
const mail = require('./mail');
const excel = require('./services/excel');
const sheets = require('./services/sheets');
const sync = require('./services/sync');

const ROOT = path.resolve(__dirname, '..');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.csv': 'text/csv; charset=utf-8',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

// Never served as static files, whatever the URL says.
const PRIVATE_PREFIXES = ['/server', '/node_modules', '/.git', '/.env', '/tools', '/content', '/files', '/package'];

/* ------------------------------------------------------------------ */
/* helpers                                                             */
/* ------------------------------------------------------------------ */

function json(res, status, body, extraHeaders = {}) {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(data),
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(data);
}

function readBody(req, limit = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error('Payload too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const clientIp = (req) => {
  const forwarded = req.headers['x-forwarded-for'];
  const ip = (Array.isArray(forwarded) ? forwarded[0] : forwarded || '')
    .split(',')[0]
    .trim() || req.socket.remoteAddress || 'unknown';
  return ip;
};

// The database never needs to know the raw IP; a short hash is enough to spot abuse.
const hashIp = (ip) => crypto.createHash('sha256').update(`echelon:${ip}`).digest('hex').slice(0, 20);

function timingSafeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

/* ------------------------------------------------------------------ */
/* rate limiting (in-memory, per IP)                                   */
/* ------------------------------------------------------------------ */

const WINDOW_MS = 60 * 60 * 1000; // 1 hour
const MAX_PER_WINDOW = 10;        // registrations per IP per hour
const hits = new Map();

function rateLimited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  if (list.length >= MAX_PER_WINDOW) {
    hits.set(ip, list);
    return true;
  }
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) {
    for (const [key, times] of hits) {
      if (!times.some((t) => now - t < WINDOW_MS)) hits.delete(key);
    }
  }
  return false;
}

/* ------------------------------------------------------------------ */
/* CORS — only needed when the frontend is hosted on another domain    */
/* ------------------------------------------------------------------ */

function applyCors(req, res) {
  const origin = req.headers.origin;
  if (!origin) return false;
  const allowed = cfg.ALLOWED_ORIGINS.includes(origin);
  if (allowed) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-admin-key');
    res.setHeader('Access-Control-Max-Age', '86400');
  }
  return allowed;
}

/* ------------------------------------------------------------------ */
/* admin auth                                                          */
/* ------------------------------------------------------------------ */

function isAdmin(req, url) {
  if (!cfg.ADMIN_KEY) return false; // admin API disabled until a key is set
  const headerKey = req.headers['x-admin-key'];
  const queryKey = url.searchParams.get('key');
  const provided = headerKey || queryKey;
  return Boolean(provided) && timingSafeEqual(provided, cfg.ADMIN_KEY);
}

/* ------------------------------------------------------------------ */
/* static files                                                        */
/* ------------------------------------------------------------------ */

async function sendFile(res, filePath, extraHeaders = {}) {
  const stat = await fsp.stat(filePath);
  res.writeHead(200, {
    'Content-Type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
    'Content-Length': stat.size,
    ...extraHeaders,
  });
  fs.createReadStream(filePath).pipe(res);
}

async function serveStatic(req, res) {
  const urlPath = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);

  if (PRIVATE_PREFIXES.some((p) => urlPath === p || urlPath.startsWith(p + '/'))) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }

  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const filePath = path.join(ROOT, rel);

  // keep every path inside the project root
  if (!filePath.startsWith(ROOT + path.sep)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  // clean URLs: /domains/ai -> domains/ai.html
  const cleanPath = path.extname(filePath) ? null : filePath + '.html';

  try {
    const stat = await fsp.stat(filePath);
    if (stat.isDirectory()) throw new Error('directory');
    return await sendFile(res, filePath);
  } catch {
    if (cleanPath) {
      try {
        return await sendFile(res, cleanPath);
      } catch {
        /* fall through to 404 */
      }
    }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  }
}

/* ------------------------------------------------------------------ */
/* legacy migration: server/data/registrations.json -> SQLite          */
/* ------------------------------------------------------------------ */

async function migrateLegacyJson() {
  const legacy = path.join(cfg.DATA_DIR, 'registrations.json');
  if (db.count() > 0) return;
  try {
    const parsed = JSON.parse(await fsp.readFile(legacy, 'utf8'));
    if (!Array.isArray(parsed) || !parsed.length) return;
    let imported = 0;
    for (const r of parsed) {
      try {
        db.create({
          id: r.id,
          teamCode: r.teamCode,
          createdAt: r.createdAt,
          teamName: r.teamName,
          institution: r.institution,
          city: r.city,
          track: r.track,
          teamSize: r.teamSize,
          leader: r.leader,
          members: r.members || [],
          consent: r.consent === true,
          source: 'legacy-json',
        });
        imported += 1;
      } catch (err) {
        console.error('[echelon] legacy row skipped:', err.message);
      }
    }
    console.log(`[echelon] imported ${imported} registration(s) from registrations.json`);
  } catch {
    /* no legacy file — nothing to do */
  }
}

/* ------------------------------------------------------------------ */
/* server                                                              */
/* ------------------------------------------------------------------ */

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const { pathname } = url;

  try {
    /* ---------- health ---------- */
    if (pathname === '/api/health') {
      return json(res, 200, {
        ok: true,
        registrations: db.count(),
        database: 'sqlite',
        excel: await excel.exists(),
        googleSheets: sheets.isConfigured(),
        emailConfigured: mail.isConfigured(),
      });
    }

    /* ---------- register ---------- */
    if (pathname === '/api/register') {
      if (req.method === 'OPTIONS') {
        applyCors(req, res);
        res.writeHead(204);
        return res.end();
      }
      if (req.method !== 'POST') return json(res, 405, { ok: false, error: 'Use POST' });
      applyCors(req, res);

      const ip = clientIp(req);
      if (rateLimited(hashIp(ip))) {
        return json(res, 429, {
          ok: false,
          error: 'Too many registration attempts from this connection. Please try again later.',
        });
      }

      let body;
      try {
        body = JSON.parse(await readBody(req));
      } catch (err) {
        return json(res, err.status || 400, { ok: false, error: 'Invalid request body' });
      }

      const { errors, payload, emails, isBot } = validate(body);

      // Silent success for bots filling the honeypot: nothing is stored.
      if (isBot) {
        return json(res, 201, { ok: true, id: 'ECH-PENDING', teamCode: 'ECH-PENDING', emailsSent: 0 });
      }

      if (errors.length) return json(res, 422, { ok: false, error: errors[0], errors });

      // Duplicate protection (in addition to the UNIQUE indexes in SQLite).
      if (db.byLeaderEmail(payload.leader.email)) {
        return json(res, 409, {
          ok: false,
          error: 'This email has already registered a team. Each team leader can register once.',
        });
      }
      if (db.byTeam(payload.teamName, payload.institution)) {
        return json(res, 409, {
          ok: false,
          error: 'A team with this name already exists at this institution. If this is a mistake, contact the organisers.',
        });
      }

      const id = 'ECH-' + crypto.randomBytes(4).toString('hex').toUpperCase();
      const teamCode =
        'ECH-' +
        crypto.randomBytes(3).toString('hex').toUpperCase() +
        crypto.randomBytes(2).toString('hex').toUpperCase();

      let record;
      try {
        record = db.create({
          id,
          teamCode,
          createdAt: new Date().toISOString(),
          ...payload,
          ipHash: hashIp(ip),
          source: 'web',
        });
      } catch (err) {
        // The database is the source of truth: no success response without it.
        console.error('[echelon] database insert failed:', err.message);
        return json(res, 503, {
          ok: false,
          error: 'We could not save your registration right now. Please try again in a moment.',
        });
      }

      // Spreadsheet sync runs after the insert and never blocks a saved team.
      let syncResult = { excel: 'pending', googleSheets: 'skipped' };
      try {
        syncResult = await sync.syncOne(record);
      } catch (err) {
        console.error('[echelon] spreadsheet sync error:', err.message);
      }

      // Confirmation emails (optional).
      let emailResult = { sent: 0, failed: [], recipients: emails };
      try {
        emailResult = await mail.sendConfirmation(record);
        db.setEmailStatus(
          record.id,
          emailResult.sent ? 'sent' : 'skipped',
          emailResult.failed.length ? JSON.stringify(emailResult.failed).slice(0, 400) : null
        );
      } catch (err) {
        db.setEmailStatus(record.id, 'failed', err.message);
      }

      const saved = db.byId(record.id);

      return json(res, 201, {
        ok: true,
        id: saved.id,
        teamCode: saved.teamCode,
        createdAt: saved.createdAt,
        recipients: emailResult.recipients,
        emailsSent: emailResult.sent,
        emailsPending: emailResult.failed.length,
        sync: syncResult,
        note: emailResult.failed.length ? 'Email delivery is not configured yet' : undefined,
      });
    }

    /* ---------- admin ---------- */
    if (pathname.startsWith('/api/admin/')) {
      if (req.method === 'OPTIONS') {
        applyCors(req, res);
        res.writeHead(204);
        return res.end();
      }
      applyCors(req, res);

      if (!cfg.ADMIN_KEY) {
        return json(res, 503, { ok: false, error: 'Admin API disabled: set ADMIN_KEY on the server.' });
      }
      if (!isAdmin(req, url)) {
        return json(res, 401, { ok: false, error: 'Unauthorized' });
      }

      if (pathname === '/api/admin/stats') {
        return json(res, 200, {
          ok: true,
          ...db.stats(),
          spreadsheet: { excel: await excel.exists(), googleSheets: sheets.isConfigured() },
          recentSyncFailures: db.syncFailures(10),
        });
      }

      if (pathname === '/api/admin/registrations') {
        const format = url.searchParams.get('format');
        const records = db.all();

        if (format === 'csv') {
          const buf = await excel.readCsvBuffer();
          const data = buf || Buffer.from(excel.toCsv(records), 'utf8');
          res.writeHead(200, {
            'Content-Type': MIME['.csv'],
            'Content-Length': data.length,
            'Content-Disposition': `attachment; filename="echelon-registrations-${new Date().toISOString().slice(0, 10)}.csv"`,
            'Cache-Control': 'no-store',
          });
          return res.end(data);
        }

        if (format === 'xlsx') {
          const data = await excel.readWorkbookBuffer();
          if (!data) return json(res, 404, { ok: false, error: 'Workbook not generated yet' });
          res.writeHead(200, {
            'Content-Type': MIME['.xlsx'],
            'Content-Length': data.length,
            'Content-Disposition': `attachment; filename="echelon-registrations-${new Date().toISOString().slice(0, 10)}.xlsx"`,
            'Cache-Control': 'no-store',
          });
          return res.end(data);
        }

        const limit = Math.min(Number(url.searchParams.get('limit')) || 200, 1000);
        const offset = Math.max(Number(url.searchParams.get('offset')) || 0, 0);
        return json(res, 200, {
          ok: true,
          total: records.length,
          registrations: db.list({
            limit,
            offset,
            track: url.searchParams.get('track') || null,
          }),
        });
      }

      const match = pathname.match(/^\/api\/admin\/registrations\/([^/]+)$/);
      if (match) {
        const record = db.byId(decodeURIComponent(match[1]));
        if (!record) return json(res, 404, { ok: false, error: 'Registration not found' });
        return json(res, 200, { ok: true, registration: record });
      }

      if (pathname === '/api/admin/sync/retry' && req.method === 'POST') {
        const summary = await sync.retryPending();
        return json(res, 200, { ok: true, ...summary });
      }

      if (pathname === '/api/admin/sync/failures') {
        return json(res, 200, { ok: true, failures: db.syncFailures(100) });
      }

      return json(res, 404, { ok: false, error: 'Not found' });
    }

    if (pathname.startsWith('/api/')) return json(res, 404, { ok: false, error: 'Not found' });

    return serveStatic(req, res);
  } catch (err) {
    console.error('[echelon] request error:', err);
    if (!res.headersSent) return json(res, 500, { ok: false, error: 'Server error' });
    res.end();
  }
});

async function boot() {
  await migrateLegacyJson();

  try {
    await excel.rebuild();
    console.log(`[echelon] spreadsheet ready: ${excel.FILE()}`);
  } catch (err) {
    console.error('[echelon] could not build spreadsheet:', err.message);
  }

  // Retry anything that did not reach the spreadsheet on a previous run.
  try {
    const summary = await sync.retryPending();
    if (summary.attempted) console.log('[echelon] spreadsheet retry:', summary);
  } catch (err) {
    console.error('[echelon] spreadsheet retry failed:', err.message);
  }

  server.listen(cfg.PORT, '0.0.0.0', () => {
    console.log(`[echelon] server on http://0.0.0.0:${cfg.PORT}`);
    console.log(`[echelon] database: ${cfg.DB_FILE}`);
    console.log(`[echelon] email: ${mail.isConfigured() ? 'Resend configured' : 'not configured'}`);
    console.log(`[echelon] google sheets: ${sheets.isConfigured() ? 'configured' : 'not configured'}`);
  });
}

boot();
