import test from 'node:test';
import assert from 'node:assert/strict';
import { planSync, applySync } from '../public/sync.js';
import { seed } from '../public/demo.js';

const date = '2026-12-17';
const actor = 'Krista';
const empty = () => ({ schema: 1, cases: [], customers: [] });
const user = {
  id: '000001', name: 'Fien Test', email: 'fien@example.com', phone: '0400 00 00 00',
  company: 'Testbedrijf', service: true, marketing: false
};
const fixture = () => ({
  ...empty(), customers: [{ ...user, credits: [{ amount: 140 }] }],
  cases: [{ customerId: user.id, periods: [{ balance: 40 }] }, { customerId: user.id, periods: [] }]
});
const apply = (data, rows) => applySync(data, planSync(data, rows), 'api', date, actor);

test('De Tilroy-import bewaart een klant zonder ongevraagde rechten en maakt geen contract aan', () => {
  const data = empty();
  const incoming = [{ id: 'A', name: 'Nieuw', marketing: 'true', service: 1, total: 345 }];
  const next = apply(data, incoming);
  assert.deepEqual(next.customers, [{
    id: 'A', name: 'Nieuw', email: '', phone: '', company: '', marketing: false, service: false, tilroySource: 'api'
  }]);
  assert.deepEqual(next.cases, []);
  assert.deepEqual(data, empty());
  assert.deepEqual(next.lastSync, { source: 'api', date, actor, added: 1, updated: 0, same: 0, conflicts: 0 });
});

test('Een exacte match actualiseert alleen doorgegeven fichevelden en bewaart de krediet- en leasehistoriek', () => {
  const data = fixture();
  const rows = [{ id: user.id, name: user.name, company: 'Nieuwe werkgever', service: false, credits: [] }];
  const plan = planSync(data, rows, 'api');
  assert.deepEqual(plan[0].fields, ['company', 'service']);
  const next = applySync(data, plan, 'api', date, actor);
  assert.deepEqual(next.customers[0], {
    ...data.customers[0], company: 'Nieuwe werkgever', service: false, tilroySource: 'api'
  });
  assert.equal(next.lastSync.updated, 1);
  assert.deepEqual(next.cases, data.cases);
  next.customers[0].credits[0].amount = 0;
  next.cases[0].periods[0].balance = 0;
  assert.deepEqual(data, fixture());
});

test('Dubbele ID’s, afwijkende hoofdletters en onvolledige klanten worden als conflict overgeslagen', () => {
  const data = fixture();
  data.customers.push({ id: 'AA', name: 'Voorbeeld' });
  const plan = planSync(data, [
    { ...user, id: 'aa' }, { ...user, id: 'B' }, { ...user, id: 'b' },
    { ...user, id: '' }, { ...user, name: '' }, null, { ...user, id: ' 000001' },
    { id: 'C', name: 'Nieuw' }
  ]);
  assert.ok(plan.slice(0, -1).every(row => row.status === 'conflict' && !row.customer && row.fields.length === 1));
  const next = applySync(data, plan, 'api', date, actor);
  assert.equal(next.lastSync.conflicts, 7);
  assert.equal(next.lastSync.added, 1);
  assert.deepEqual(next.customers.slice(0, 2), data.customers);
  data.customers.push({ ...user });
  assert.equal(planSync(data, [user])[0].status, 'conflict');
});

test('Een gedeeld mailadres koppelt nooit automatisch twee ID’s en een naamsconflict vraagt controle', () => {
  const data = fixture();
  const incoming = [
    { ...user, name: 'Andere persoon', email: 'anders@example.com' },
    { ...user, id: '000002', name: 'Familielid' }
  ];
  const plan = planSync(data, incoming);
  assert.deepEqual(plan.map(r => r.status), ['conflict', 'new']);
  const next = applySync(data, plan, 'api', date, actor);
  assert.deepEqual(next.customers[0], data.customers[0]);
  assert.equal(next.customers[1].id, '000002');
  const renamed = { ...user, name: 'Fien Nieuw', phone: '0400000000' };
  assert.equal(planSync(data, [renamed])[0].status, 'update');
});

test('Bij een gewijzigd mailadres verhuist toestemming alleen met expliciete bevestiging', () => {
  const data = fixture();
  const next = apply(data, [{ id: user.id, name: user.name, email: 'nieuw@example.com' }]);
  assert.equal(next.customers[0].service, false);
  assert.equal(next.customers[0].marketing, false);
  assert.equal(apply(next, [user]).customers[0].service, true);
});

test('Herhaling maakt geen dubbels en behoudt klanten die in een latere import ontbreken', () => {
  const data = empty();
  const rows = [user, { id: '2', name: 'Tweede' }];
  const plan = planSync(data, rows);
  const first = applySync(data, plan, 'api', date, actor);
  const second = applySync(first, plan, 'api', date, actor);
  assert.deepEqual(second.customers, first.customers);
  assert.equal(second.lastSync.same, 2);
  const later = apply(second, [user]);
  assert.equal(later.lastSync.same, 1);
  assert.deepEqual(later.customers, first.customers);
});

test('API en demo kunnen elkaars gegevens niet aanvullen of overschrijven', () => {
  const demo = seed(date);
  assert.throws(() => planSync(demo, [user], 'api'), /aparte databases/);
  assert.throws(() => applySync(demo, planSync(demo, [user]), 'api', date, actor), /aparte databases/);
  const real = apply(empty(), [user]);
  assert.throws(() => planSync(real, [user], 'demo'), /aparte databases/);
  const demoPlan = planSync(empty(), [user], 'demo');
  assert.throws(() => applySync(empty(), demoPlan, 'api', date, actor), /gewijzigd/);
  assert.equal(applySync(empty(), demoPlan, 'demo', date, actor).customers[0].tilroySource, 'demo');
});
