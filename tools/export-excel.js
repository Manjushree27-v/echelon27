#!/usr/bin/env node
/**
 * Rebuild the Excel export from the database.
 *
 *   npm run export
 *
 * Useful after restoring a database backup or when you want a fresh copy of
 * server/data/exports/registrations.xlsx without starting the web server.
 */

'use strict';

const db = require('../server/db');
const excel = require('../server/services/excel');

excel
  .rebuild()
  .then((file) => {
    console.log(`Wrote ${file} (${db.count()} registration(s))`);
  })
  .catch((err) => {
    console.error('Export failed:', err.message);
    process.exit(1);
  });
