/**
 * ECHELON'27 — Excel export
 *
 * The database is the source of truth. This module rebuilds a real .xlsx
 * workbook FROM the database every time it runs, which makes it safe to retry:
 * rows cannot be duplicated because the file is regenerated, not appended to.
 */

'use strict';

const fs = require('fs/promises');
const path = require('path');
const ExcelJS = require('exceljs');
const cfg = require('../config');

const FILE = () => path.join(cfg.EXPORT_DIR, 'registrations.xlsx');
const CSV_FILE = () => path.join(cfg.EXPORT_DIR, 'registrations.csv');

const COLUMNS = [
  { header: 'Registration ID', key: 'id', width: 20 },
  { header: 'Team Code', key: 'teamCode', width: 16 },
  { header: 'Registered At (UTC)', key: 'createdAt', width: 24 },
  { header: 'Registered At (IST)', key: 'createdAtIst', width: 24 },
  { header: 'Team Name', key: 'teamName', width: 24 },
  { header: 'Institution', key: 'institution', width: 30 },
  { header: 'City', key: 'city', width: 16 },
  { header: 'Domain', key: 'track', width: 26 },
  { header: 'Team Size', key: 'teamSize', width: 10 },
  { header: 'Leader Name', key: 'leaderName', width: 22 },
  { header: 'Leader Email', key: 'leaderEmail', width: 30 },
  { header: 'Leader Phone', key: 'leaderPhone', width: 18 },
  { header: 'Member 2 Name', key: 'm2Name', width: 22 },
  { header: 'Member 2 Email', key: 'm2Email', width: 30 },
  { header: 'Member 2 Phone', key: 'm2Phone', width: 18 },
  { header: 'Member 3 Name', key: 'm3Name', width: 22 },
  { header: 'Member 3 Email', key: 'm3Email', width: 30 },
  { header: 'Member 3 Phone', key: 'm3Phone', width: 18 },
  { header: 'Member 4 Name', key: 'm4Name', width: 22 },
  { header: 'Member 4 Email', key: 'm4Email', width: 30 },
  { header: 'Member 4 Phone', key: 'm4Phone', width: 18 },
  { header: 'Consent', key: 'consent', width: 10 },
  { header: 'Spreadsheet Sync', key: 'syncStatus', width: 16 },
  { header: 'Sync Error', key: 'syncError', width: 40 },
];

const istFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

/** Turn database records into flat spreadsheet rows (one row per team). */
function toRows(records) {
  return records.map((r) => {
    const row = {
      id: r.id,
      teamCode: r.teamCode,
      createdAt: r.createdAt,
      createdAtIst: istFormatter.format(new Date(r.createdAt)).replace(',', ''),
      teamName: r.teamName,
      institution: r.institution,
      city: r.city,
      track: r.track,
      teamSize: r.teamSize,
      leaderName: r.leader.name,
      leaderEmail: r.leader.email,
      leaderPhone: r.leader.phone,
      consent: r.consent ? 'Yes' : 'No',
      syncStatus: r.sync.status,
      syncError: r.sync.error || '',
    };
    r.members.forEach((m, i) => {
      row[`m${i + 2}Name`] = m.name;
      row[`m${i + 2}Email`] = m.email;
      row[`m${i + 2}Phone`] = m.phone || '';
    });
    return row;
  });
}

function toCsv(records) {
  const rows = toRows(records);
  const esc = (v) => {
    const s = v === undefined || v === null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [COLUMNS.map((c) => esc(c.header)).join(',')];
  for (const row of rows) lines.push(COLUMNS.map((c) => esc(row[c.key])).join(','));
  return lines.join('\r\n') + '\r\n';
}

/** Rebuild both the .xlsx and .csv files from the given records. */
async function write(records) {
  await fs.mkdir(cfg.EXPORT_DIR, { recursive: true });

  const wb = new ExcelJS.Workbook();
  wb.creator = "ECHELON'27";
  wb.created = new Date();

  const ws = wb.addWorksheet('Registrations', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  ws.columns = COLUMNS;

  const header = ws.getRow(1);
  header.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
  header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0A1A2F' } };
  header.alignment = { vertical: 'middle' };
  header.height = 22;

  toRows(records).forEach((row) => ws.addRow(row));
  ws.autoFilter = { from: 'A1', to: { row: 1, column: COLUMNS.length } };

  // Highlight teams whose spreadsheet sync failed so they are easy to spot.
  ws.eachRow((row, index) => {
    if (index === 1) return;
    const status = row.getCell('syncStatus').value;
    if (status === 'failed') {
      row.getCell('syncStatus').fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF5A1F1F' },
      };
      row.getCell('syncStatus').font = { color: { argb: 'FFFFE0E0' } };
    }
  });

  // A small summary tab: total registrations and the per-domain split.
  const summary = wb.addWorksheet('Summary');
  summary.columns = [
    { header: 'Metric', key: 'k', width: 32 },
    { header: 'Value', key: 'v', width: 28 },
  ];
  summary.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  summary.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0A1A2F' } };

  const byTrack = new Map();
  records.forEach((r) => byTrack.set(r.track, (byTrack.get(r.track) || 0) + 1));
  const failed = records.filter((r) => r.sync.status === 'failed').length;

  summary.addRow({ k: 'Total registrations', v: records.length });
  summary.addRow({ k: 'Spreadsheet sync failures', v: failed });
  summary.addRow({ k: 'Generated at (UTC)', v: new Date().toISOString() });
  summary.addRow({});
  summary.addRow({ k: 'Registrations by domain', v: '' });
  [...byTrack.entries()]
    .sort((a, b) => b[1] - a[1])
    .forEach(([track, n]) => summary.addRow({ k: track, v: n }));

  // Write to a temporary file first, then rename: readers never see a half file.
  const tmp = `${FILE()}.${process.pid}.tmp`;
  await wb.xlsx.writeFile(tmp);
  await fs.rename(tmp, FILE());
  await fs.writeFile(CSV_FILE(), toCsv(records), 'utf8');

  return FILE();
}

/** Read every registration from the database and refresh the workbook. */
async function rebuild() {
  const db = require('../db'); // late require avoids a circular import
  return write(db.all());
}

async function readWorkbookBuffer() {
  try {
    return await fs.readFile(FILE());
  } catch {
    return null;
  }
}

async function readCsvBuffer() {
  try {
    return await fs.readFile(CSV_FILE());
  } catch {
    return null;
  }
}

async function exists() {
  try {
    await fs.access(FILE());
    return true;
  } catch {
    return false;
  }
}

module.exports = {
  write,
  rebuild,
  toRows,
  toCsv,
  COLUMNS,
  readWorkbookBuffer,
  readCsvBuffer,
  exists,
  FILE,
  CSV_FILE,
};
