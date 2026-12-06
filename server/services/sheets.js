/**
 * ECHELON'27 — optional Google Sheets mirror
 *
 * Why Google Sheets? It is the simplest *live* spreadsheet your team can open
 * from any phone/laptop with no downloads, and appending a row is one API call.
 * Microsoft Excel + OneDrive needs an Azure app registration, OAuth consent and
 * refresh-token handling — far more moving parts for the same result.
 *
 * This module is completely optional. If the GOOGLE_* variables are unset the
 * app runs normally and only the .xlsx export is maintained.
 *
 * Duplicate protection: before appending, column A (Registration ID) is read
 * and the row is skipped if that ID already exists. Retrying is therefore safe.
 */

'use strict';

const crypto = require('crypto');
const cfg = require('../config');

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/spreadsheets';
const TIMEOUT = 12000;

let cache = { token: null, expiresAt: 0 };

function isConfigured() {
  return Boolean(
    cfg.GOOGLE_SHEET_ID && cfg.GOOGLE_SERVICE_ACCOUNT_EMAIL && cfg.GOOGLE_PRIVATE_KEY
  );
}

const b64url = (input) =>
  Buffer.from(input)
    .toString('base64')
    .replace(/=+$/, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

async function getAccessToken() {
  if (cache.token && Date.now() < cache.expiresAt - 60_000) return cache.token;

  const iat = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64url(
    JSON.stringify({
      iss: cfg.GOOGLE_SERVICE_ACCOUNT_EMAIL,
      scope: SCOPE,
      aud: TOKEN_URL,
      iat,
      exp: iat + 3600,
    })
  );

  const signer = crypto.createSign('RSA-SHA256');
  signer.update(`${header}.${claim}`);
  const signature = b64url(signer.sign(cfg.GOOGLE_PRIVATE_KEY));

  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${header}.${claim}.${signature}`,
    }),
    signal: AbortSignal.timeout(TIMEOUT),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new Error(`Google auth failed: ${data.error_description || data.error || res.status}`);
  }

  cache = {
    token: data.access_token,
    expiresAt: Date.now() + (data.expires_in || 3600) * 1000,
  };
  return cache.token;
}

const baseUrl = () =>
  `https://sheets.googleapis.com/v4/spreadsheets/${cfg.GOOGLE_SHEET_ID}`;
const rangeFor = (a1) => `${baseUrl()}/values/${encodeURIComponent(cfg.GOOGLE_SHEET_TAB + '!' + a1)}`;

async function api(url, options, token) {
  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(options && options.headers),
    },
    signal: AbortSignal.timeout(TIMEOUT),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error?.message || `Google Sheets error ${res.status}`);
  }
  return data;
}

/** Write the header row once, if the sheet is empty. */
async function ensureHeader(token, headers) {
  const existing = await api(rangeFor('A1:A1'), { method: 'GET' }, token);
  if (existing.values && existing.values.length) return;
  await api(
    `${rangeFor('A1')}?valueInputOption=RAW`,
    { method: 'PUT', body: JSON.stringify({ values: [headers] }) },
    token
  );
}

/**
 * Append one registration to the sheet. Returns { appended, skipped }.
 * @param {object} record database record
 * @param {string[]} headers column headers (from excel.COLUMNS)
 * @param {(record: object) => string[]} toValues row mapper
 */
async function appendRegistration(record, headers, toValues) {
  if (!isConfigured()) return { appended: false, skipped: false, reason: 'not configured' };

  const token = await getAccessToken();
  await ensureHeader(token, headers);

  // Idempotency check: has this registration ID already been written?
  const idColumn = await api(rangeFor('A2:A100000'), { method: 'GET' }, token);
  const ids = (idColumn.values || []).map((row) => String(row[0] || '').trim());
  if (ids.includes(record.id)) return { appended: false, skipped: true };

  await api(
    `${rangeFor('A1')}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    { method: 'POST', body: JSON.stringify({ values: [toValues(record)] }) },
    token
  );
  return { appended: true, skipped: false };
}

module.exports = { isConfigured, appendRegistration };
