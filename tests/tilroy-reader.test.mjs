import assert from 'node:assert/strict';
import test from 'node:test';
import { readTilroy, tilroyStatus } from '../tilroy.mjs';

const config = {
  TILROY_URL: 'https://test.invalid/customers', TILROY_TOKEN: 'only-a-test',
  TILROY_PAGING: 'single', TILROY_LEASE_ONLY: 'true',
};
const one = { id: '001', name: 'Fictief' };
const json = value => async () => Response.json(value);

test('De lezer start alleen bij expliciete selectie en geldige serverconfiguratie', async () => {
  let called = false;
  for (const env of [{}, { ...config, TILROY_URL: 'http://test.invalid' }, { ...config, TILROY_LEASE_ONLY: '' },
    { ...config, TILROY_LEASE_FIELD: 'category' }, { ...config, TILROY_PAGING: '' },
    { ...config, TILROY_PAGING: 'page' }, { ...config, TILROY_AUTH_HEADER: 'Host' }]) {
    assert.equal(tilroyStatus(env).configured, false);
    await assert.rejects(readTilroy(env, async () => { called = true; }));
  }
  assert.equal(called, false);
  assert.equal(tilroyStatus(config).configured, true);
  assert.equal(JSON.stringify(tilroyStatus(config)).includes(config.TILROY_TOKEN), false);
});

test('Geneste selectie, exacte labels, alleen toegelaten velden en alle pagina’s', async () => {
  const env = { ...config, TILROY_LEASE_ONLY: '', TILROY_LEASE_FIELD: 'meta.tags', TILROY_LEASE_VALUE: 'LEASE',
    TILROY_PAGING: 'page', TILROY_PAGE_START: '0', TILROY_PAGE_PARAM: 'p', TILROY_TOTAL_FIELD: 'total',
    TILROY_ITEMS_FIELD: 'data.clients', TILROY_ID_FIELD: 'ref', TILROY_FIRST_FIELD: 'first', TILROY_LAST_FIELD: 'last',
    TILROY_EMAIL_FIELD: 'details.email', TILROY_SERVICE_FIELD: 'contact.ok', TILROY_MARKETING_FIELD: 'contact.news' };
  const rows = [
    [{ ref: '003', meta: { tags: ['LEASE'] }, first: 'Ada', last: 'Test', details: { email: 'a@example.com' },
      secret: 'negeren', contact: { ok: true, news: false } }, { meta: { tags: 'NO-LEASE' } }],
    [{ ref: 42, meta: { tags: 'LEASE' }, last: 'Test', phone: null, marketing: true }],
  ];
  let i = 0;
  const result = await readTilroy(env, async (url, opts) => {
    assert.equal(opts.method, 'GET');
    assert.equal(opts.headers.Authorization, 'Bearer only-a-test');
    assert.equal(opts.redirect, 'error');
    assert.equal(url, config.TILROY_URL + '?p=' + i);
    return Response.json({ total: 3, data: { clients: rows[i++] } });
  });
  assert.deepEqual(result, { scanned: 3, pages: 2, customers: [
    { id: '003', name: 'Ada Test', email: 'a@example.com', service: true, marketing: false },
    { id: '42', name: 'Test', phone: '' },
  ] });
});

test('Vervolgpagina’s blijven bij dezelfde bron en behouden de oorspronkelijke selectie', async () => {
  const env = { ...config, TILROY_URL: config.TILROY_URL + '?group=lease', TILROY_PAGING: 'next',
    TILROY_NEXT_FIELD: 'next', TILROY_ITEMS_FIELD: 'items', TILROY_AUTH_HEADER: 'X-Test', TILROY_AUTH_SCHEME: '' };
  const got = await readTilroy(env, async (url, options) => {
    assert.equal(options.headers['X-Test'], 'only-a-test');
    return Response.json(url === env.TILROY_URL ? { items: [one], next: '?group=lease&cursor=1' } :
      { items: [{ id: '2', name: 'Test' }], next: null });
  });
  assert.equal(got.customers.length, 2);
  for (const next of [undefined, env.TILROY_URL, '?cursor=1', '?group=lease&group=all', 'https://other.invalid/', '/private']) {
    let calls = 0;
    await assert.rejects(readTilroy(env, async () => { calls++; return Response.json({ items: [one], next }); }));
    assert.equal(calls, 1);
  }
});

test('Onvolledige respons, dubbele ID, onbevestigde toestemming of ongeldige koppeling breken de import af', async () => {
  await assert.rejects(readTilroy(config, json([one, one])), /Dubbele/);
  await assert.rejects(readTilroy(config, json([{ id: Number.MAX_SAFE_INTEGER + 2, name: 'Test' }])));
  await assert.rejects(readTilroy(config, json([{ name: 'Test' }])));
  await assert.rejects(readTilroy({ ...config, TILROY_SERVICE_FIELD: 'ok' }, json([{ ...one, ok: 'false' }])));
  await assert.rejects(readTilroy({ ...config, TILROY_LEASE_ONLY: '', TILROY_LEASE_FIELD: 'lease', TILROY_LEASE_VALUE: 'true' }, json([one])));
  const env = { ...config, TILROY_TOTAL_FIELD: 'total', TILROY_ITEMS_FIELD: 'items' };
  await assert.rejects(readTilroy(env, json({ total: 5, items: [one] })), /Onvolledige/);
  await assert.rejects(readTilroy({ ...env, TILROY_PAGING: 'page' }, json({ total: 5, items: [] })), /lege pagina/);
  await assert.rejects(readTilroy(config, async () => new Response('[]', { status: 206 })));
});

test('Geen toegangssleutel, bron-URL of klantgegevens in de foutmelding', async () => {
  for (const fn of [async () => { throw Error(config.TILROY_TOKEN); },
    async () => new Response('Fictief', {status: 401}), async () => new Response('Fictief')]) {
    await assert.rejects(readTilroy(config, fn), err => !/Fictief|test.invalid|only-a-test/.test(err.message));
  }
});
