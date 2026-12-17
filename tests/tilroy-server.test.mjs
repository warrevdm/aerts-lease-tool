import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { startServer } from '../server.mjs';

const config = {
  TILROY_URL: 'https://tilroy-test.invalid/fictieve-bron',
  TILROY_TOKEN: 'server-only-test-key',
  TILROY_PAGING: 'single',
  TILROY_LEASE_FIELD: 'category',
  TILROY_LEASE_VALUE: 'lease',
};
const fixture = [
  { id: '0052', name: 'Fictieve klant', category: 'lease', internal: 'nooit-meesturen' },
  { id: '0053', name: 'Andere klant', category: 'retail' },
];

async function open(t, env = config, respond = () => Response.json(fixture)) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    return respond();
  };
  const server = startServer({ port: 0, dbPath: ':memory:', env, fetchImpl });
  await once(server, 'listening');
  t.after(async () => {
    server.close();
    await once(server, 'close');
  });
  const base = 'http://127.0.0.1:' + server.address().port;
  const headers = { 'Content-Type': 'application/json', Origin: base };
  return {
    calls, base, headers,
    status: () => fetch(base + '/api/tilroy/status'),
    state: async () => (await fetch(base + '/api/state')).json(),
    preview: (version, customHeaders = headers) => fetch(base + '/api/tilroy/customers', {
      method: 'POST', headers: customHeaders, body: JSON.stringify({ version }),
    }),
    put: data => fetch(base + '/api/state', {
      method: 'PUT', headers, body: JSON.stringify({ version: 0, data }),
    }),
  };
}

async function checkedJson(response, expected) {
  assert.equal(response.status, expected);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const text = await response.text();
  assert.doesNotMatch(text + JSON.stringify([...response.headers]), /server-only-test-key|tilroy-test\.invalid|nooit-meesturen/);
  return JSON.parse(text);
}

test('De Tilroy-status blijft lokaal en de proefophaling wijzigt geen bestaande klant of versie', async t => {
  const app = await open(t);
  const status = await checkedJson(await app.status(), 200);
  assert.equal(status.configured, true);
  assert.equal(app.calls.length, 0);
  const data = { schema: 1, cases: [], customers: [{ id: '0052', name: 'Oorspronkelijke naam' }] };
  await checkedJson(await app.put(data), 200);
  const result = await checkedJson(await app.preview(1), 200);
  assert.deepEqual(result, { pages: 1, scanned: 2, customers: [{ id: '0052', name: 'Fictieve klant' }] });
  assert.deepEqual(await app.state(), { version: 1, data });
  assert.equal(app.calls.length, 1);
  assert.equal(app.calls[0].url, config.TILROY_URL);
  assert.equal(app.calls[0].options.method, 'GET');
  assert.equal(app.calls[0].options.headers.Authorization, 'Bearer ' + config.TILROY_TOKEN);
  for (const path of ['/.env.local', '/tilroy.mjs']) assert.equal((await fetch(app.base + path)).status, 404);
});

test('Een bron zonder leasingselectie blijft uitgeschakeld, ook bij een geldige versie en herkomst', async t => {
  const app = await open(t, { ...config, TILROY_LEASE_FIELD: '', TILROY_LEASE_VALUE: '' });
  assert.equal((await checkedJson(await app.status(), 200)).configured, false);
  await checkedJson(await app.preview(0), 503);
  assert.equal(app.calls.length, 0);
  assert.deepEqual(await app.state(), { version: 0, data: null });
});

test('De server weigert verkeerde versie, herkomst, methode en inhoudstype vóór contact met Tilroy', async t => {
  const app = await open(t);
  const foreign = { ...app.headers, Origin: 'https://ander.invalid' };
  await checkedJson(await app.preview(0, foreign), 403);
  await checkedJson(await app.preview(0, { 'Content-Type': 'application/json' }), 403);
  await checkedJson(await app.preview(0, { ...app.headers, 'Content-Type': 'text/plain' }), 415);
  await checkedJson(await fetch(app.base + '/api/tilroy/status', { headers: foreign }), 403);
  await checkedJson(await fetch(app.base + '/api/tilroy/status', { method: 'POST', headers: app.headers }), 405);
  await checkedJson(await fetch(app.base + '/api/tilroy/customers'), 405);
  await checkedJson(await app.put({ schema: 1, customers: [], cases: [] }), 200);
  for (const version of [0, '1', undefined]) await checkedJson(await app.preview(version), 409);
  assert.equal(app.calls.length, 0);
});

test('Een fout bij Tilroy lekt geen broninformatie en blokkeert een nieuwe poging niet', async t => {
  let first = true;
  const app = await open(t, config, () => {
    if (first) {
      first = false;
      throw Error(config.TILROY_URL + ' ' + config.TILROY_TOKEN + ' nooit-meesturen');
    }
    return Response.json(fixture);
  });
  const failure = await checkedJson(await app.preview(0), 502);
  assert.ok(failure.error);
  await checkedJson(await app.preview(0), 200);
  assert.equal(app.calls.length, 2);
  assert.deepEqual(await app.state(), { version: 0, data: null });
});

test('Twee gelijktijdige proefophalingen veroorzaken slechts één Tilroy-verzoek', async t => {
  const started = Promise.withResolvers(), complete = Promise.withResolvers();
  const app = await open(t, config, () => {
    if (app.calls.length > 1) return Response.json(fixture);
    started.resolve();
    return complete.promise;
  });
  const first = app.preview(0);
  try {
    await Promise.race([started.promise, first.then(() => assert.fail('Geen Tilroy-verzoek'))]);
    await checkedJson(await app.preview(0), 409);
    assert.equal(app.calls.length, 1);
  } finally {
    complete.resolve(Response.json(fixture));
    await checkedJson(await first, 200);
  }
});
