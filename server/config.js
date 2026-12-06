/**
 * ECHELON'27 — configuration
 * Central place that reads environment variables. Nothing secret is hard-coded.
 * Copy `.env.example` to `.env` for local development (or set the variables in
 * your hosting dashboard in production).
 */

'use strict';

const path = require('path');

// Small .env loader so `node server/server.js` works without any extra package.
// (Hosting providers inject the variables directly, so this is a no-op there.)
function loadEnvFile() {
  try {
    const fs = require('fs');
    const file = path.join(__dirname, '..', '.env');
    if (!fs.existsSync(file)) return;
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      let value = trimmed.slice(eq + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      // Real environment variables always win over the file.
      if (process.env[key] === undefined) process.env[key] = value;
    }
  } catch {
    /* a broken .env should never stop the server from booting */
  }
}

loadEnvFile();

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');

module.exports = {
  PORT: Number(process.env.PORT || 3000),

  // Everything the app writes lives here. Gitignored: it holds personal data.
  DATA_DIR,
  DB_FILE: process.env.DB_FILE || path.join(DATA_DIR, 'echelon.db'),
  EXPORT_DIR: process.env.EXPORT_DIR || path.join(DATA_DIR, 'exports'),

  // Optional. When set, /api/admin/* requires it (header `x-admin-key`).
  ADMIN_KEY: process.env.ADMIN_KEY || '',

  // Optional. Comma-separated origins allowed to call the API from another domain.
  ALLOWED_ORIGINS: (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),

  // Transactional email (optional).
  RESEND_API_KEY: process.env.RESEND_API_KEY || '',
  MAIL_FROM: process.env.MAIL_FROM || "ECHELON'27 <onboarding@resend.dev>",

  // Optional live Google Sheet mirror (see README).
  GOOGLE_SERVICE_ACCOUNT_EMAIL: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || '',
  GOOGLE_PRIVATE_KEY: (process.env.GOOGLE_PRIVATE_KEY || '').replace(/\\n/g, '\n'),
  GOOGLE_SHEET_ID: process.env.GOOGLE_SHEET_ID || '',
  GOOGLE_SHEET_TAB: process.env.GOOGLE_SHEET_TAB || 'Registrations',
};
