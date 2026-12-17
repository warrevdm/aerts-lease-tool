// Een configureerbare, uitsluitend lezende klantbron. Alleen de Node-server laadt deze module.
const MAX_PAGES = 500, MAX_ROWS = 50_000, MAX_BYTES = 4 * 1024 * 1024;
class SourceError extends Error {}
function fail(message) { throw new SourceError(message); }

function config(env) {
  const get = key => env['TILROY_' + key]?.trim() || '';
  if (!get('URL') || !get('TOKEN')) fail('Stel de Tilroy-URL en de leessleutel in op de server.');
  const url = new URL(get('URL'));
  if (url.protocol !== 'https:' || url.username || url.password || url.hash)
    fail('Gebruik een HTTPS-adres zonder aanmeldgegevens of fragment.');
  const header = get('AUTH_HEADER') || 'Authorization';
  const scheme = (env.TILROY_AUTH_SCHEME ?? 'Bearer').trim();
  if (!/^[a-z][a-z0-9-]*$/i.test(header) ||
      /^(host|connection|content-length|transfer-encoding|accept|cookie|origin|referer|proxy-.*|sec-.*)$/i.test(header) ||
      !/^[a-z0-9_-]*$/i.test(scheme) || !/^[\x21-\x7e]+$/.test(get('TOKEN')))
    fail('Controleer de authenticatie-instellingen voor Tilroy.');
  const headers = { Accept: 'application/json', [header]: [scheme, get('TOKEN')].filter(Boolean).join(' ') };
  const paths = {};
  for (const key of ['ITEMS','ID','NAME','FIRST','LAST','EMAIL','PHONE','COMPANY','SERVICE','MARKETING','LEASE','NEXT','TOTAL']) {
    const path = get(key + '_FIELD');
    if (path && !/^[\w$-]+(?:\.[\w$-]+)*$/.test(path)) fail('Controleer de Tilroy-veldpaden op de server.');
    paths[key] = path;
  }
  if (paths.NAME && (paths.FIRST || paths.LAST)) fail('Kies een volledig naamveld of afzonderlijke naamvelden.');
  const lease = get('LEASE_VALUE');
  const prefiltered = get('LEASE_ONLY') === 'true';
  if (prefiltered ? paths.LEASE || lease : !paths.LEASE || !lease)
    fail('Stel een leasingfilter in of bevestig dat de bron alleen leasingklanten bevat.');
  const paging = get('PAGING'), param = get('PAGE_PARAM') || 'page', start = get('PAGE_START') || '1';
  if (!['single','page','next'].includes(paging)) fail('Stel de paginering van de Tilroy-bron expliciet in.');
  if (paging === 'page' && (!paths.TOTAL || !/^[\w.-]+$/.test(param) || !/^[01]$/.test(start)))
    fail('Controleer het totaalveld, de paginaparameter en het eerste paginanummer.');
  if ((paging === 'next') !== !!paths.NEXT) fail('Kies voor vervolgpagina’s de modus next en het bijbehorende veld.');
  return { url, headers, paths, lease, paging, param, start: Number(start) };
}

function safeReason(err) {
  return err instanceof SourceError ? err.message : 'Controleer de Tilroy-configuratie op de server.';
}
export function tilroyStatus(env = process.env) {
  try {
    config(env);
    return { configured: true, reason: 'Ingesteld. De verbinding wordt bij het ophalen gecontroleerd.' };
  } catch (err) {
    return { configured: false, reason: safeReason(err) };
  }
}

function getField(record, path) {
  if (!path) return record;
  for (const key of path.split('.')) {
    if (record == null || !Object.hasOwn(record, key)) return undefined;
    record = record[key];
  }
  return record;
}

function leasingCustomer(row, { paths, lease }) {
  if (!paths.LEASE) return true;
  const value = getField(row, paths.LEASE);
  if (value === undefined) fail('Het leasingveld ontbreekt. Controleer de selectie van klanten.');
  const flags = Array.isArray(value) ? value : [value];
  return flags.some(flag => {
    if (flag === null) return false;
    if (!['string','number','boolean'].includes(typeof flag)) fail('Onbekend formaat van het leasingveld.');
    return String(flag).trim() === lease;
  });
}

function mapCustomer(row, paths) {
  function field(path) {
    const value = getField(row, path);
    if (value == null) return value;
    if (typeof value !== 'string' && !Number.isSafeInteger(value)) fail('Een klantveld heeft een onverwacht formaat.');
    const text = String(value).trim();
    if (text.length > 512 || /[\x00-\x1f]/.test(text)) fail('Een klantveld is te lang of bevat stuurtekens.');
    return text;
  }
  const id = field(paths.ID || 'id');
  const name = paths.FIRST || paths.LAST
    ? [paths.FIRST, paths.LAST].filter(Boolean).map(field).filter(Boolean).join(' ')
    : field(paths.NAME || 'name');
  if (!id || !name) fail('Een leasingklant heeft geen bruikbare Tilroy-ID of naam. Controleer de veldkoppeling.');
  const result = { id, name };
  for (const key of ['email', 'phone', 'company']) {
    const value = field(paths[key.toUpperCase()] || key);
    if (value !== undefined) result[key] = value ?? '';
  }
  for (const key of ['marketing', 'service']) {
    const path = paths[key.toUpperCase()];
    if (!path) continue;
    const value = getField(row, path);
    if (value === undefined) continue;
    if (typeof value !== 'boolean') fail('Een communicatievoorkeur in Tilroy is geen booleaanse waarde.');
    result[key] = value;
  }
  return result;
}

async function getPage(fetchImpl, url, headers, session) {
  const signal = AbortSignal.any([session.signal, AbortSignal.timeout(15_000)]);
  const response = await fetchImpl(url.toString(), { method: 'GET', headers, redirect: 'error', signal });
  if (response.status !== 200 || !response.body) {
    await response.body?.cancel();
    fail('Tilroy levert geen volledige klantenlijst. Controleer de toegang en probeer opnieuw.');
  }
  const chunks = [];
  let bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.length;
    session.bytes += chunk.length;
    if (bytes > MAX_BYTES || session.bytes > MAX_BYTES * 8) fail('De Tilroy-bron is te groot. Beperk de velden en de paginagrootte.');
    chunks.push(chunk);
  }
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
}

function nextUrl(value, current, { url: base, paths }) {
  if (value === null || value === '') return null;
  if (typeof value !== 'string' || !value.trim()) fail('De verwijzing naar de volgende Tilroy-pagina ontbreekt.');
  const next = new URL(value, current);
  if (next.origin !== base.origin || next.pathname !== base.pathname || next.username || next.password || next.hash)
    fail('Ongeldige vervolgpagina. Controleer het ingestelde Tilroy-adres.');
  if (!paths.LEASE) {
    for (const [key, val] of base.searchParams) {
      if (!next.searchParams.has(key, val) || next.searchParams.getAll(key).length !== base.searchParams.getAll(key).length)
        fail('De vervolgpagina behoudt de oorspronkelijke bronselectie niet.');
    }
  }
  return next;
}

export async function readTilroy(env = process.env, fetchImpl = globalThis.fetch) {
  let cfg;
  try { cfg = config(env); } catch (err) { throw Error(safeReason(err)); }
  const { paths, paging, param, start } = cfg;
  const session = { signal: AbortSignal.timeout(60_000), bytes: 0 };
  const customers = [], ids = new Set(), urls = new Set();
  let url = new URL(cfg.url), pages = 0, scanned = 0, total;
  try {
    while (url) {
      if (paging === 'page') url.searchParams.set(param, String(start + pages));
      if (pages >= MAX_PAGES || urls.has(url.href)) fail('Te veel of herhaalde Tilroy-pagina’s. Controleer de paginering.');
      urls.add(url.href);
      const payload = await getPage(fetchImpl, url, cfg.headers, session);
      const rows = getField(payload, paths.ITEMS);
      if (!Array.isArray(rows)) fail('De klantenlijst ontbreekt. Controleer het lijstveld in de Tilroy-configuratie.');
      pages++;
      scanned += rows.length;
      if (scanned > MAX_ROWS) fail('Te veel klantrecords. Beperk de bron tot leasingklanten.');
      if (paths.TOTAL) {
        const n = getField(payload, paths.TOTAL);
        if (!Number.isSafeInteger(n) || n < scanned || n > MAX_ROWS || (total !== undefined && n !== total))
          fail('Het aantal klanten klopt niet of is gewijzigd. Controleer de bron en probeer opnieuw.');
        total = n;
      }
      for (const row of rows) {
        if (!row || typeof row !== 'object' || Array.isArray(row)) fail('Ongeldig klantrecord in de Tilroy-bron.');
        if (!leasingCustomer(row, cfg)) continue;
        const customer = mapCustomer(row, paths);
        const key = customer.id.toLowerCase();
        if (ids.has(key)) fail('Dubbele Tilroy-ID. Controleer de klantgegevens en de paginering.');
        ids.add(key);
        customers.push(customer);
      }
      if (paging === 'next') url = nextUrl(getField(payload, paths.NEXT), url, cfg);
      else if (paging === 'single' || scanned === total) url = null;
      if (url && !rows.length) fail('Tilroy meldt meer klanten na een lege pagina.');
    }
    if (total !== undefined && scanned !== total) fail('Onvolledige Tilroy-lijst. Controleer de paginering.');
    return { customers, pages, scanned };
  } catch (err) {
    // URL, HTTP-antwoord en onbewerkte fout kunnen klantgegevens of sleutels bevatten.
    if (err instanceof SourceError) throw err;
    throw Error('Ophalen bij Tilroy mislukt. Controleer de verbinding, de responstijd en het JSON-formaat.');
  }
}
