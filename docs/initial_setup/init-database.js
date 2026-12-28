// init-database.js
// Prepares an empty database: tables, demo users, event types and synthetic events.
// Does nothing if the database already has users, so it is safe to run on every start.
const fs = require('fs');
const path = require('path');
const createClient = require('./db-client');

const ROOT = path.join(__dirname, '..', '..');
const FILES = [
  'docs/initial_setup/1_database_tables.sql',
  'docs/initial_setup/2_example_experts.sql',
  'docker/demo_event_types.sql',
  'docs/initial_setup/5_demo_hotspot_events.sql'
];

async function main() {
  const client = createClient();
  await client.connect();
  try {
    const { rows } = await client.query(`SELECT to_regclass('public.users') IS NOT NULL AS found`);
    if (rows[0].found && (await client.query('SELECT 1 FROM public.users LIMIT 1')).rowCount) {
      console.log('[init] The database is already set up.');
      return;
    }
    for (const file of FILES) {
      await client.query(fs.readFileSync(path.join(ROOT, file), 'utf8'));
      console.log('[init] Done:', file);
    }
  } finally {
    await client.end();
  }
}

main().catch((e) => {
  console.error('[init] Failed:', e.message);
  process.exitCode = 1;
});
