// Tilroy beheert contactgegevens. Budgetten, kredietboekingen en contracten blijven lokaal.
const labels = ['name', 'email', 'phone', 'company', 'marketing', 'service'];
const text = value => typeof value === 'string' ? value.trim() : '';
const norm = value => text(value).normalize('NFC').toLowerCase();
const phone = value => text(value).replace(/[^0-9]/g, '');
const identifier = row => norm(row?.id);

function indexById(rows) {
  const index = new Map();
  for (const row of rows) {
    const key = identifier(row);
    // Een null-waarde reserveert de ID voor alle conflicterende rijen.
    index.set(key, index.has(key) ? null : row);
  }
  return index;
}

function checkSource(data, source) {
  if (source !== 'api' && source !== 'demo') throw Error('Onbekende Tilroy-bron.');
  // Oudere voorbeeldbestanden hebben geen bronveld, wel fictieve framenummers.
  const demo = data.demo || data.customers.some(c => c.demo) ||
    data.cases?.some(d => /^DEMO\d{7}$/.test(d.frame));
  if ((demo && source === 'api') || (data.lastSync && data.lastSync.source !== source) ||
      data.customers.some(c => c.tilroySource && c.tilroySource !== source)) {
    throw Error('Gebruik aparte databases voor de Tilroy-API en de voorbeelddossiers.');
  }
}

function changedIdentity(old, row) {
  if (norm(old.name) === norm(row.name)) return false;
  const checks = [];
  for (const [field, normalize] of [['email', norm], ['phone', phone]]) {
    if (normalize(old[field]) && normalize(row[field])) {
      checks.push(normalize(old[field]) === normalize(row[field]));
    }
  }
  // Bij de eerste koppeling moet een naamswijziging door de contactgegevens bevestigd zijn.
  return old.tilroySource ? checks.length > 0 && !checks.includes(true)
    : !checks.length || checks.includes(false);
}

function merge(old, row) {
  const customer = old ? { ...old } : {
    id: row.id, email: '', phone: '', company: '', marketing: false, service: false
  };
  for (const field of ['name', 'email', 'phone', 'company']) {
    if (text(row[field])) customer[field] = text(row[field]);
  }
  const newAddress = old && norm(old.email) !== norm(customer.email);
  for (const field of ['marketing', 'service']) {
    if (typeof row[field] === 'boolean') customer[field] = row[field];
    else if (newAddress) customer[field] = false;
  }
  return customer;
}

// De optionele bron maakt een bronconflict al zichtbaar voor de voorvertoning.
export function planSync(data, incoming, source) {
  if (source !== undefined) checkSource(data, source);
  const local = indexById(data.customers);
  const remote = indexById(incoming);
  return incoming.map(row => {
    const id = text(row?.id), name = text(row?.name);
    const conflict = reason => ({ id, name, status: 'conflict', fields: [reason], customer: null });
    if (!id || !name) return conflict('Tilroy-ID of klantnaam ontbreekt.');
    if (row.id !== id) return conflict('Controleer de spaties rond de Tilroy-ID.');
    const key = identifier(row);
    const old = local.get(key);
    if (!remote.get(key) || old === null) return conflict('Deze Tilroy-ID komt meermaals voor.');
    if (old && old.id !== id) return conflict('De schrijfwijze van de Tilroy-ID verschilt.');
    if (old && changedIdentity(old, row)) return conflict('Controleer de naam en contactgegevens bij deze ID.');

    const customer = merge(old, row);
    if (source !== undefined) customer.tilroySource = source;
    const fields = labels.filter(field => old ? customer[field] !== old[field]
      : typeof row[field] === 'boolean' || !!text(row[field]));
    return { id, name, status: !old ? 'new' : fields.length ? 'update' : 'same', fields, customer };
  });
}

export function applySync(data, plan, source, date, actor) {
  checkSource(data, source);
  const rows = plan.filter(row => row.status !== 'conflict');
  // Controleer ook bij bewaren de ID's en de bron. Een herhaalde import blijft uniek.
  const checked = planSync(data, rows.map(row => row.customer));
  const result = structuredClone(data);
  const local = indexById(result.customers);
  const summary = { source, date, actor, added: 0, updated: 0, same: 0, conflicts: plan.length - rows.length };
  for (const [i, row] of checked.entries()) {
    const preview = rows[i];
    const changedSource = preview.customer?.tilroySource && preview.customer.tilroySource !== source;
    const changedStatus = row.status !== 'same' && preview.status !== row.status;
    const extraUpdates = row.status === 'update' && row.fields.some(field => !preview.fields.includes(field));
    if (row.status === 'conflict' || row.id !== preview.id || changedSource || changedStatus || extraUpdates) {
      throw Error('De klantgegevens zijn gewijzigd. Haal de lijst opnieuw op.');
    }
    if (row.status === 'new') {
      result.customers.push({ ...row.customer, tilroySource: source });
      summary.added++;
    } else {
      const customer = local.get(identifier(row));
      for (const field of row.fields) customer[field] = row.customer[field];
      customer.tilroySource = source;
      if (row.status === 'same') summary.same++;
      else summary.updated++;
    }
  }
  result.lastSync = summary;
  return result;
}
