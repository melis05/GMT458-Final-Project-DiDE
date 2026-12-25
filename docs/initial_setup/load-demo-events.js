// load-demo-events.js
// Loads the synthetic events in 5_demo_hotspot_events.sql into the database set in .env.
// Old "[DEMO]" events are removed first, so it can be run again safely. Other events are not touched.
//
//   node docs/initial_setup/load-demo-events.js            -> load
//   node docs/initial_setup/load-demo-events.js --remove   -> only remove
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env'), quiet: true });
const { Client } = require('pg');

async function main() {
  const client = new Client();   // PGHOST, PGUSER, PGPASSWORD, PGDATABASE
  await client.connect();
  try {
    const count = async (sql) => (await client.query(`SELECT count(*)::int AS n FROM ${sql}`)).rows[0].n;
    console.log('Database    :', client.database);
    console.log('Users       :', await count('public.users'));
    console.log('Event types :', await count('public.event_type WHERE active'));

    const removed = await client.query(`DELETE FROM public.event WHERE description LIKE '[DEMO]%'`);
    console.log('Demo removed:', removed.rowCount);

    if (!process.argv.includes('--remove')) {
      await client.query(fs.readFileSync(path.join(__dirname, '5_demo_hotspot_events.sql'), 'utf8'));
      console.log('Demo loaded :', await count(`public.event WHERE description LIKE '[DEMO]%'`));
    }
    console.log('Other events:', await count(`public.event WHERE COALESCE(description, '') NOT LIKE '[DEMO]%'`));
  } finally {
    await client.end();
  }
}

main().catch((e) => {
  console.error('Failed:', e.message);
  process.exitCode = 1;
});
