import { readTilroy, tilroyStatus } from './tilroy.mjs';
import { validateEntries } from './public/credit.js';
import { mkdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const HOST = '127.0.0.1';
const BODY_LIMIT = 8 * 1024 * 1024;
const FILES = new Map([
  ['/index.html', 'text/html'],
  ['/app.js', 'text/javascript'],
  ['/credit.js', 'text/javascript'],
  ['/sync.js', 'text/javascript'],
  ['/tilroy-ui.js', 'text/javascript'],
  ['/engine.js', 'text/javascript'],
  ['/budget.js', 'text/javascript'],
  ['/desk.js', 'text/javascript'],
  ['/desk.css', 'text/css'],
  ['/demo.js', 'text/javascript'],
  ['/icons.js', 'text/javascript'],
  ['/styles.css', 'text/css'],
  ['/bike.svg', 'image/svg+xml'],
  ['/logo.svg', 'image/svg+xml'],
  ['/favicon.svg', 'image/svg+xml'],
]);

function openStore(dbPath) {
  const file = dbPath === ':memory:' ? dbPath : resolve(import.meta.dirname, dbPath);
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(file);
  // De views lezen steeds dezelfde versie als de app. Er is geen tweede kopie bij te werken.
  db.exec(`
    PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS lease_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      version INTEGER NOT NULL CHECK (version >= 0),
      payload TEXT CHECK (payload IS NULL OR json_valid(payload))
    ) STRICT;
    INSERT OR IGNORE INTO lease_state (id, version, payload) VALUES (1, 0, NULL);

    CREATE VIEW IF NOT EXISTS customers AS
      SELECT c.value ->> '$.id' AS id,
             c.value ->> '$.name' AS name,
             c.value ->> '$.company' AS company,
             c.value ->> '$.email' AS email,
             c.value ->> '$.phone' AS phone,
             c.value ->> '$.service' AS service,
             c.value ->> '$.marketing' AS marketing
      FROM lease_state s, json_each(s.payload, '$.customers') c;

    CREATE VIEW IF NOT EXISTS cases AS
      SELECT d.value ->> '$.id' AS id,
             d.value ->> '$.customerId' AS customer_id,
             d.value ->> '$.company' AS company,
             d.value ->> '$.seller' AS seller,
             d.value ->> '$.stage' AS stage,
             d.value ->> '$.heat' AS heat,
             d.value ->> '$.created' AS created,
             d.value ->> '$.brand' AS brand,
             d.value ->> '$.model' AS model,
             d.value ->> '$.frame' AS frame,
             d.value ->> '$.partner' AS partner,
             d.value ->> '$.contractNo' AS contract_no,
             d.value ->> '$.deliveryBy' AS delivery_by,
             NULLIF(d.value ->> '$.lastService', '') AS last_service,
             NULLIF(d.value ->> '$.previousId', '') AS previous_id,
             d.value ->> '$.renewal' AS renewal,
             NULLIF(d.value ->> '$.start', '') AS start_date,
             NULLIF(d.value ->> '$.end', '') AS end_date
      FROM lease_state s, json_each(s.payload, '$.cases') d;

    CREATE VIEW IF NOT EXISTS lease_credit_entries AS
      SELECT d.value ->> '$.customerId' AS customer_id, d.value ->> '$.id' AS case_id,
             p.value ->> '$.id' AS period_id, e.value ->> '$.kind' AS kind,
             e.value ->> '$.cents' AS cents, e.value ->> '$.reference' AS reference,
             e.value ->> '$.date' AS entry_date, e.value ->> '$.by' AS staff
      FROM lease_state s, json_each(s.payload, '$.cases') d,
           json_each(d.value, '$.periods') p, json_each(p.value, '$.creditEntries') e;
    CREATE VIEW IF NOT EXISTS budget_periods AS
      SELECT d.value ->> '$.id' AS case_id,
             p.value ->> '$.id' AS id,
             NULLIF(p.value ->> '$.start', '') AS start_date,
             NULLIF(p.value ->> '$.end', '') AS end_date,
             NULLIF(p.value ->> '$.invoiceBy', '') AS invoice_by,
             NULLIF(p.value ->> '$.submitBy', '') AS submit_by,
             NULLIF(p.value ->> '$.checked', '') AS checked,
             NULLIF(p.value ->> '$.appointment', '') AS appointment,
             p.value ->> '$.status' AS status,
             p.value ->> '$.afterEnd' AS after_end,
             p.value ->> '$.approved' AS approved,
             p.value ->> '$.invoiced' AS invoiced,
             p.value ->> '$.paid' AS paid,
             p.value ->> '$.balance' AS balance,
             p.value ->> '$.type' AS type
      FROM lease_state s, json_each(s.payload, '$.cases') d, json_each(d.value, '$.periods') p;
  `);
  const read = db.prepare('SELECT version, payload FROM lease_state WHERE id = 1');
  // Eén atomaire schrijfopdracht voorkomt dat een ouder tabblad een nieuwere versie overschrijft.
  const write = db.prepare(`
    UPDATE lease_state SET payload = ?, version = version + 1
    WHERE id = 1 AND version = ? RETURNING version
  `);
  return {
    get() {
      const { version, payload } = read.get();
      return { version, data: JSON.parse(payload) };
    },
    put(version, data) {
      return write.get(JSON.stringify(data), version);
    },
    close: () => db.close(),
  };
}

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

const hasText = value => typeof value === 'string' && value.trim().length > 0;

function validateIds(items, label) {
  if (!Array.isArray(items)) fail(400, `${label} moeten een lijst zijn.`);
  const ids = new Set();
  for (const item of items) {
    if (!hasText(item?.id) || ids.has(item.id)) fail(400, `${label} vereisen unieke ID's.`);
    ids.add(item.id);
  }
  return ids;
}

function validateDates({ start, end }) {
  for (const date of [start, end]) {
    if (date == null || date === '') continue;
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) {
      fail(400, 'Vul een geldige datum in met formaat JJJJ-MM-DD.');
    }
  }
  if (start && end && start > end) fail(400, 'De einddatum valt voor de begindatum.');
}

function validate(body) {
  if (!Number.isSafeInteger(body?.version) || body.version < 0 || body.data?.schema !== 1) {
    fail(400, 'Ongeldige versie of gegevensstructuur.');
  }
  const { customers, cases } = body.data;
  const ids = validateIds(customers, 'Klanten');
  if (customers.some(c => !hasText(c.name))) fail(400, 'Elke klant heeft een naam nodig.');
  const caseIds = validateIds(cases, 'Dossiers');
  const contracts = new Set();
  for (const dossier of cases) {
    if (!ids.has(dossier.customerId)) fail(400, 'Het dossier verwijst naar een onbekende klant.');
    if (dossier.previousId && (dossier.previousId === dossier.id || !caseIds.has(dossier.previousId))) {
      fail(400, 'De verwijzing naar het vorige dossier is ongeldig.');
    }
    if (hasText(dossier.partner) && hasText(dossier.contractNo)) {
      const key = JSON.stringify([dossier.partner, dossier.contractNo.toUpperCase()]);
      if (contracts.has(key)) fail(400, 'Dit contractnummer bestaat al bij deze maatschappij.');
      contracts.add(key);
    }
    validateDates(dossier);
    if (dossier.periods === undefined) continue;
    validateIds(dossier.periods, 'Budgetperiodes per dossier');
    for (const period of dossier.periods) {
      validateDates(period);
      try { validateEntries(period); } catch { fail(400, 'Controleer de bedragen en referenties van de klanttegoeden.'); }
      if (period.balance != null && !Number.isFinite(period.balance)) {
        fail(400, 'Een saldo moet een getal of null zijn.');
      }
    }
  }
}

async function readJson(req) {
  if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    fail(415, 'Stuur gegevens als application/json.');
  }
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > BODY_LIMIT) fail(413, 'De aanvraag is groter dan 8 MiB.');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
  } catch {
    fail(400, 'Ongeldige JSON.');
  }
}

function json(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(value));
}

function checkOrigin(req) {
  const { host, origin } = req.headers;
  const suffix = req.socket.localPort === 80 ? '' : ':' + req.socket.localPort;
  if (host !== HOST + suffix && host !== 'localhost' + suffix) fail(403, 'Ongeldige host.');
  if (origin !== undefined && origin !== 'http://' + host) fail(403, 'Andere herkomst geweigerd.');
  const site = req.headers['sec-fetch-site'];
  const navigation = req.method === 'GET' && req.headers['sec-fetch-mode'] === 'navigate' &&
    ['/', '/index.html'].includes(req.url.split('?', 1)[0]);
  if (!navigation && site && site !== 'same-origin' && site !== 'none') fail(403, 'Andere herkomst geweigerd.');
  if (req.method === 'PUT' && site && !origin) fail(403, 'Herkomst ontbreekt.');
}

async function handle(req, res, store, source) {
  checkOrigin(req);
  const path = req.url.split('?', 1)[0];
  if (path === '/api/tilroy/status') {
    if (req.method !== 'GET') fail(405,'Gebruik GET.');
    return json(res,200,source.status);
  }
  if (path === '/api/tilroy/customers') {
    if (req.method !== 'POST') fail(405,'Gebruik POST.');
    if (req.headers.origin !== 'http://'+req.headers.host) fail(403,'Herkomst ontbreekt.');
    const body=await readJson(req);
    if (!source.status.configured) fail(503,source.status.reason);
    if (body?.version !== store.get().version) fail(409,'Herlaad de pagina voor je de klanten ophaalt.');
    if (source.busy) fail(409,'De klanten worden al opgehaald.');
    source.busy=true;
    try {
      const result=await readTilroy(source.env,source.fetchImpl);
      return json(res,200,result);
    } catch (error) {
      fail(502,error.message);
    } finally {source.busy=false;}
  }
  if (path === '/api/state') {
    if (req.method === 'GET') return json(res, 200, store.get());
    if (req.method !== 'PUT') {
      res.setHeader('Allow', 'GET, PUT');
      fail(405, 'Gebruik GET of PUT.');
    }
    const body = await readJson(req);
    validate(body);
    if(source.status.configured&&body.data.customers.some(c=>c.demo||c.tilroySource==='demo'))
      fail(400,'Gebruik een aparte database voor de Tilroy-API.');
    const result = store.put(body.version, body.data);
    if (!result) fail(409, 'Er is een nieuwere versie. Herlaad de pagina voor je opnieuw opslaat.');
    return json(res, 200, result);
  }

  const asset = path === '/' ? '/index.html' : path;
  if (!FILES.has(asset)) fail(404, 'Bestand niet gevonden.');
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    fail(405, 'Gebruik GET of HEAD.');
  }
  let content = await readFile(new URL('./public' + asset, import.meta.url), 'utf8');
  if (asset === '/index.html') content = content.replace('data-store="local"', 'data-store="sqlite"');
  res.writeHead(200, { 'Content-Type': FILES.get(asset) + '; charset=utf-8' });
  res.end(req.method === 'HEAD' ? undefined : content);
}

export function startServer({ port = 4177, dbPath, env = process.env, fetchImpl=globalThis.fetch } = {}) {
  const source={status:tilroyStatus(env), env, fetchImpl, busy:false};
  dbPath ||= source.status.configured ? 'data/tilroy.sqlite' : 'data/lease.sqlite';
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Ongeldige poort.');
  const store = openStore(dbPath);
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    try {
      await handle(req, res, store, source);
    } catch (error) {
      req.resume();
      if (error.status) return json(res, error.status, { error: error.message });
      if (error.code === 'ENOENT') return json(res, 404, { error: 'Bestand niet gevonden.' });
      console.error('Lokale serverfout', error.code ?? error.name);
      json(res, 500, { error: 'De lokale server kon de aanvraag niet verwerken.' });
    }
  });
  server.once('close', store.close);
  return server.listen(port, HOST);
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const server = startServer({
    port: process.env.PORT ? Number(process.env.PORT) : undefined,
    dbPath: process.env.DB_PATH || undefined,
  });
  server.once('listening', () => console.log(`Aerts Lease Tool · http://${HOST}:${server.address().port}/`));
}
