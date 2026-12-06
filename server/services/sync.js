/**
 * ECHELON'27 — spreadsheet synchronisation
 *
 * Called after every successful database insert, and again on retry for any
 * registration that did not reach the spreadsheet.
 *
 * Rules:
 *  - A registration is only reported as successful after it is in the database.
 *  - Spreadsheet failures never delete or block a registration: the row is
 *    marked `failed` with the error text and retried later.
 *  - Both targets are idempotent, so retrying cannot create duplicate rows.
 */

'use strict';

const db = require('../db');
const excel = require('./excel');
const sheets = require('./sheets');

let chain = Promise.resolve(); // serialise workbook writes

function queue(task) {
  const run = chain.then(task, task);
  chain = run.catch(() => {});
  return run;
}

function sheetRow(record) {
  const row = excel.toRows([record])[0];
  return excel.COLUMNS.map((c) => row[c.key] ?? '');
}

async function syncOne(record) {
  const results = { excel: 'pending', googleSheets: 'skipped' };

  // 1. Local .xlsx export (always on).
  try {
    await queue(() => excel.rebuild());
    results.excel = 'synced';
    db.logSync(record.id, 'excel', true, null);
  } catch (err) {
    results.excel = 'failed';
    db.logSync(record.id, 'excel', false, err.message);
  }


  // 2. Optional live Google Sheet.
  if (sheets.isConfigured()) {
    try {
      const out = await sheets.appendRegistration(
        record,
        excel.COLUMNS.map((c) => c.header),
        sheetRow
      );
      results.googleSheets = out.skipped ? 'already-present' : 'synced';
      db.logSync(record.id, 'google_sheets', true, out.skipped ? 'already present' : null);
    } catch (err) {
      results.googleSheets = 'failed';
      db.logSync(record.id, 'google_sheets', false, err.message);
    }
  }

  const failures = [results.excel, results.googleSheets].filter((s) => s === 'failed');
  if (failures.length) {
    db.markSyncFailed(
      record.id,
      `excel:${results.excel} sheets:${results.googleSheets}`
    );
  } else {
    db.markSynced(record.id);
  }

  // The workbook is generated from the database, so regenerate it once the
  // sync status has been written — otherwise the sheet would show a stale row.
  try {
    await queue(() => excel.rebuild());
  } catch {
    /* the status above already records the real outcome */
  }

  return results;
}

/** Retry every registration whose spreadsheet row is not confirmed yet. */
async function retryPending() {
  const pending = db.pendingSync(50);
  const summary = { attempted: pending.length, synced: 0, failed: 0 };
  for (const record of pending) {
    const out = await syncOne(record);
    if (out.excel === 'synced' && out.googleSheets !== 'failed') summary.synced += 1;
    else summary.failed += 1;
  }
  return summary;
}

module.exports = { syncOne, retryPending };
