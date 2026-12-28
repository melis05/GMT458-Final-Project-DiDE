// End-to-end checks against a running DiDE with the demo users and demo events.
//   docker compose -f docker-compose.app.yml up -d --build --wait
//   npm test
// Another address: BASE_URL=http://localhost:3000 npm test
const test = require('node:test');
const assert = require('node:assert/strict');

const BASE_URL = process.env.BASE_URL || 'http://localhost:8080';
let token;

async function api(method, path, body, auth = true) {
  const res = await fetch(BASE_URL + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${token}` } : {}) },
    body: body && JSON.stringify(body)
  });
  return { status: res.status, data: await res.json().catch(() => null) };
}

test.before(async () => {
  const { status, data } = await api('POST', '/api/auth/login', { usernameOrEmail: 'cbs1', password: '12345Aa!.' }, false);
  assert.equal(status, 200, 'the demo user cbs1 can sign in');
  token = data.token;
});

test('the site and its database are up', async () => {
  assert.equal((await fetch(BASE_URL + '/health')).status, 200);
  assert.equal((await fetch(BASE_URL + '/')).status, 200);
});

test('an event keeps its severity, can be filtered by it and can be changed', async (t) => {
  const types = (await api('GET', '/api/event_types')).data;
  const created = await api('POST', '/api/submit_olay', {
    event_type: types[0].event_type_id, description: 'automatic test', latitude: 39.8656, longitude: 32.7339, severity: 3
  });
  assert.equal(created.status, 200);
  assert.equal(created.data.severity, 3);
  const id = created.data.event_id;
  t.after(() => api('DELETE', `/api/event/${id}`));

  const ids = async (query) => (await api('GET', '/api/events_all' + query)).data.map((e) => e.event_id);
  assert.ok((await ids('?severity=3')).includes(id));
  assert.ok(!(await ids('?severity=1,2')).includes(id));

  assert.equal((await api('PATCH', `/api/event/${id}`, { severity: 1 })).status, 200);
  assert.ok((await ids('?severity=1')).includes(id));
});

test('invalid severities are rejected', async () => {
  const event = { event_type: 1, description: 'x', latitude: 39.8656, longitude: 32.7339 };
  for (const severity of [0, 4, 1.5, 'high']) {
    assert.equal((await api('POST', '/api/submit_olay', { ...event, severity })).status, 400, `severity ${severity}`);
  }
  assert.equal((await api('GET', '/api/events_all?severity=9')).status, 400);
});

test('hotspots are ranked by priority, not by the number of events', async () => {
  const { status, data } = await api('GET', '/api/hotspots?eps=25&min=5');
  assert.equal(status, 200);
  const spots = data.features.map((f) => f.properties);
  assert.ok(spots.length >= 3, 'the three demo areas are found');

  spots.forEach((s, i) => {
    assert.equal(s.rank, i + 1);
    assert.equal(s.event_count, s.high + s.medium + s.low + s.unspecified);
    assert.equal(s.priority, 3 * s.high + 2 * s.medium + s.low + s.unspecified);
    assert.ok(s.event_count >= 5);
    if (i > 0) assert.ok(spots[i - 1].priority >= s.priority);
  });
  assert.ok(spots[0].event_count < spots[1].event_count, 'fewer but more serious events come first');
});

test('hotspots need sign-in and valid settings', async () => {
  assert.equal((await api('GET', '/api/hotspots', undefined, false)).status, 401);
  for (const query of ['eps=0', 'eps=abc', 'min=1', 'severity=9']) {
    assert.equal((await api('GET', '/api/hotspots?' + query)).status, 400, query);
  }
});
