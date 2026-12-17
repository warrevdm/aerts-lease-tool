import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { startServer } from '../server.mjs';
import { seed } from '../public/demo.js';

function fixture() {
  return {
    schema: 1,
    customers: [{ id: '00042', name: 'Testklant', company: 'Demo', email: 'demo@example.invalid' }],
    cases: [
      {
        id: 'D-1042', customerId: '00042', company: 'Demo', seller: 'Verkoper A',
        brand: 'Test', model: 'Stad', partner: 'Partner A', contractNo: 'FICTIEF-1',
        start: '2026-03-01', end: '2029-02-28',
        periods: [
          { id: 'P1', end: '2027-02-28', balance: 115.25, type: 'jaar' },
          { id: 'P2', end: '', balance: null, type: 'jaar' },
        ],
      },
      { id: 'D-1043', customerId: '00042', note: 'Offerte zonder contract' },
    ],
    extra: { example: true },
  };
}

async function open(t, dbPath = ':memory:') {
  const server = startServer({ port: 0, dbPath });
  await once(server, 'listening');
  const { address, port } = server.address();
  assert.equal(address, '127.0.0.1');
  const origin = `http://${address}:${port}`;
  const api = origin + '/api/state';
  const close = async () => {
    if (!server.listening) return;
    server.close();
    await once(server, 'close');
  };
  t.after(close);
  return {
    origin, api, port, close,
    get: async () => (await fetch(api)).json(),
    put: (version, data, headers = {}) => fetch(api, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json; charset=utf-8', Origin: origin, ...headers },
      body: JSON.stringify({ version, data }),
    }),
  };
}

test('De gegevens en SQL-views blijven na een herstart gelijk aan de laatst opgeslagen versie', async t => {
  const path = join(tmpdir(), 'aerts-test-' + randomUUID() + '.sqlite');
  try {
    const first = await open(t, path);
    assert.deepEqual(await first.get(), { version: 0, data: null });
    const data = fixture();
    assert.deepEqual(await (await first.put(0, data)).json(), { version: 1 });
    await first.close();
    const second = await open(t, path);
    assert.deepEqual(await second.get(), { version: 1, data });

    const db = new DatabaseSync(path, { readOnly: true });
    try {
      const read = db.prepare(`
        SELECT c.id, d.contract_no, p.balance, p.end_date
        FROM customers c JOIN cases d ON d.customer_id = c.id
        JOIN budget_periods p ON p.case_id = d.id ORDER BY p.id
      `);
      assert.deepEqual(read.all().map(row => ({ ...row })), [
        { id: '00042', contract_no: 'FICTIEF-1', balance: 115.25, end_date: '2027-02-28' },
        { id: '00042', contract_no: 'FICTIEF-1', balance: null, end_date: null },
      ]);
      data.cases[0].periods = [{ id: 'P3', end: '2028-02-29', balance: 0 }];
      assert.deepEqual(await (await second.put(1, data)).json(), { version: 2 });
      assert.equal(read.all().length, 1);
      assert.equal(read.get().balance, 0);
    } finally {
      db.close();
      await second.close();
    }
  } finally {
    await rm(path, { force: true });
  }
});

test('Bij gelijktijdige wijzigingen lukt één opslag en krijgt de andere versie HTTP 409', async t => {
  const app = await open(t);
  const options = [fixture(), { ...fixture(), extra: { example: false } }];
  const writes = await Promise.all(options.map(data => app.put(0, data)));
  assert.deepEqual(writes.map(r => r.status).sort(), [200, 409]);
  const winner = writes.findIndex(r => r.ok);
  assert.deepEqual(await app.get(), { version: 1, data: options[winner] });
});

test('Alle velden uit de demo blijven behouden, ook bij dossiers zonder contract', async t => {
  const app = await open(t);
  const data = seed('2026-02-23');
  assert.equal((await app.put(0, data)).status, 200);
  assert.deepEqual(await app.get(), { version: 1, data });
});

test('Een ongeldige wijziging bewaart de vorige versie volledig', async t => {
  const app = await open(t);
  assert.equal((await app.put(0, fixture())).status, 200);
  for (const change of [
    d => { d.schema = 2; },
    d => { d.customers[0].name = ' '; },
    d => { d.customers.push(d.customers[0]); },
    d => { d.cases[1].customerId = 'onbekend'; },
    d => { d.cases[1].previousId = 'onbekend'; },
    d => { d.cases[1].previousId = d.cases[1].id; },
    d => { d.cases[1].partner = 'Partner A'; d.cases[1].contractNo = 'fictief-1'; },
    d => { d.cases.push(d.cases[1]); },
    d => { d.cases[0].end = '2029-02-29'; },
    d => { d.cases[0].end = '2025-03-01'; },
    d => { d.cases[0].periods[1].id = 'P1'; },
    d => { d.cases[0].periods[0].balance = '115,25'; },
    d => { d.cases[0].periods = {}; },
  ]) {
    const data = fixture();
    change(data);
    assert.equal((await app.put(1, data)).status, 400, String(change));
  }
  assert.equal((await app.put('1', fixture())).status, 400);
  assert.deepEqual(await app.get(), { version: 1, data: fixture() });
});

// Gebruik de onbewerkte HTTP-route zodat de client ../ en Host niet normaliseert.
function rawStatus(port, path, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path, headers }, res => {
      res.resume();
      resolve(res.statusCode);
    });
    req.on('error', reject);
    req.end();
  });
}

test('Verkeerde host, vreemde herkomst en ongeldige aanvragen geven geen toegang', async t => {
  const app = await open(t);
  assert.equal(await rawStatus(app.port, '/api/state', { Host: 'voorbeeld.invalid' }), 403);
  assert.equal(await rawStatus(app.port, '/api/state', { Host: '127.0.0.1:99999' }), 403);
  for (const origin of ['null', 'https://voorbeeld.invalid', app.origin + '.invalid']) {
    assert.equal((await app.put(0, fixture(), { Origin: origin })).status, 403);
  }
  assert.equal((await app.put(0, fixture(), { 'Sec-Fetch-Site': 'cross-site' })).status, 403);
  assert.equal((await app.put(0, fixture(), { 'Content-Type': 'text/plain' })).status, 415);
  const malformed = await fetch(app.api, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{',
  });
  assert.equal(malformed.status, 400);
  assert.equal((await fetch(app.api, { method: 'POST' })).status, 405);
  assert.deepEqual(await app.get(), { version: 0, data: null });
});

test('Alleen expliciet toegelaten bestanden zijn bereikbaar', async t => {
  const app = await open(t);
  for (const path of [
    '/server.mjs', '/package.json', '/data/lease.sqlite', '/.git/config', '/.env',
    '/../server.mjs', '/%2e%2e/server.mjs', '/..%5cserver.mjs', '/app.js/../server.mjs',
  ]) {
    assert.equal(await rawStatus(app.port, path), 404, path);
  }
});

test('De startpagina gebruikt SQLite en de browser kan modules laden', async t => {
  const app = await open(t);
  const index = await fetch(app.origin + '/');
  assert.equal(index.status, 200);
  assert.match(await index.text(), /<html\b[^>]*data-store="sqlite"/);
  const script = await fetch(app.origin + '/demo.js?v=1', { method: 'HEAD' });
  assert.equal(script.status, 200);
  assert.match(script.headers.get('content-type'), /javascript/);
  assert.equal(await script.text(), '');
});
