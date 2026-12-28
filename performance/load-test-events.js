// load-test-events.js
// Adds synthetic events for the JMeter test to the database set in .env, or removes them again.
// Every row starts with "[LOADTEST]", so other events are never touched.
//
//   node performance/load-test-events.js 5000      -> 5000 test events (older test events are replaced)
//   node performance/load-test-events.js --remove  -> remove them
const createClient = require('../docs/initial_setup/db-client');

async function main() {
  const arg = process.argv[2];
  const n = arg === '--remove' ? 0 : Number(arg);
  if (!Number.isInteger(n) || n < 0 || n > 100000) {
    throw new Error('Usage: node performance/load-test-events.js <number of events> | --remove');
  }
  if (process.env.DATABASE_URL) throw new Error('DATABASE_URL is set. The load test is only for the local database.');
  const client = createClient();
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query(`DELETE FROM public.event WHERE description LIKE '[LOADTEST]%'`);
    await client.query('SELECT setseed(0.458)');
    // Two thirds around 40 random centres (about 15 m spread), one third scattered over the campus
    const { rowCount } = await client.query(
      `WITH centres AS MATERIALIZED (
         SELECT c, 39.8655 + (random() - 0.5) * 0.010 AS lat, 32.7350 + (random() - 0.5) * 0.010 AS lng
           FROM generate_series(0, 39) AS c
       ),
       pts AS MATERIALIZED (
         SELECT i, i % 3 = 0 AS scattered, random() AS a, random() AS b, random() AS s
           FROM generate_series(1, $1::int) AS i
       ),
       xy AS (
         SELECT i, s,
                CASE WHEN scattered THEN 39.8655 + (a - 0.5) * 0.012
                     ELSE c.lat + sqrt(-2 * ln(1 - a)) * sin(2 * pi() * b) * 15 / 111320.0 END AS lat,
                CASE WHEN scattered THEN 32.7350 + (b - 0.5) * 0.012
                     ELSE c.lng + sqrt(-2 * ln(1 - a)) * cos(2 * pi() * b) * 15 / 85450.0 END AS lng
           FROM pts JOIN centres c ON c.c = pts.i % 40
       )
       INSERT INTO public.event
         (latitude, longitude, event_type, description, geom, created_by_name, created_by_role_name,
          created_by_id, active, photo_urls, video_urls, last_agreed_date, severity)
       SELECT lat, lng, (SELECT min(event_type_id) FROM public.event_type WHERE active),
              '[LOADTEST] ' || i, ST_SetSRID(ST_MakePoint(lng, lat), 4326),
              u.username, u.role, u.id, true, '[]', '[]', now(),
              CASE WHEN s < 0.5 THEN 1 WHEN s < 0.8 THEN 2 ELSE 3 END
         FROM xy CROSS JOIN (SELECT username, role, id FROM public.users WHERE username = 'cbs1') u`,
      [n]
    );
    await client.query('COMMIT');
    const total = await client.query('SELECT count(*)::int AS n FROM public.event WHERE COALESCE(active, true)');
    console.log(`Test events: ${rowCount}   All active events: ${total.rows[0].n}`);
  } finally {
    await client.end();
  }
}

main().catch((e) => {
  console.error('Failed:', e.message);
  process.exitCode = 1;
});
