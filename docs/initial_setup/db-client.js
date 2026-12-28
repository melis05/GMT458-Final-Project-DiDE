// Database client for the scripts in this folder.
// Uses DATABASE_URL if it is set (for example the External Database URL of Render, over SSL),
// otherwise the PGHOST, PGUSER, PGPASSWORD and PGDATABASE values in .env.
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env'), quiet: true });
const { Client } = require('pg');

module.exports = function createClient() {
  const url = process.env.DATABASE_URL;
  if (!url) return new Client();
  const ssl = /^(1|true|require)$/i.test(process.env.PGSSL || '') || /\.render\.com/i.test(url);
  // Same setting as in index.js: encrypted, certificate not verified
  return new Client({ connectionString: url, ssl: ssl ? { rejectUnauthorized: false } : undefined });
};
