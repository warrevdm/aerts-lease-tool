import test from 'node:test';
import assert from 'node:assert/strict';
import { seed } from '../public/demo.js';
import {
  expiringContracts, expiringBudgets, budgetOverview, budgetAction, queue,
  updateService, recordService, reconcilePeriod, validatePeriod,
} from '../public/engine.js';

const today = '2027-11-30';
const last = '2028-02-29';
const later = '2028-03-01';
const period = (id, end, extra = {}) => ({
  id, type: 'bedrag', start: '2027-06-01', end, status: 'open', balance: 42, ...extra,
});
const lease = (id, end, periods, extra = {}) => ({
  id, customerId: 'U', stage: 'active', start: '2027-01-01', end, periods, renewal: 'open', ...extra,
});
const sample = (...cases) => ({ customers: [{ id: 'U', name: 'Test' }], cases });

test('Drie kalendermaanden omvatten vandaag en de laatste dag, ook in een schrikkeljaar', () => {
  const data = sample(...[later, last, '2027-11-29', today].map(date =>
    lease(date, date, [period(date, date)])));
  const contracts = day => expiringContracts(data, day).map(d => d.end);
  const budgets = day => expiringBudgets(data, day).map(row => row.limit);
  for (const dates of [contracts, budgets]) {
    assert.deepEqual(dates(today), [today, last]);
    assert.deepEqual(dates('2027-12-01'), [last, later]);
    assert.deepEqual(dates('2028-03-02'), []);
  }
});

test('Een dossier kan apart in verkoop of onderhoud staan, of in beide lijsten', () => {
  const data = sample(
    lease('beide', last, [period('beide', last)]),
    lease('verkoop', today, [period('later', later, { balance: 0, afterEnd: true })], { renewal: 'linked' }),
    lease('onderhoud', later, [period('nu', today)]),
    lease('zonder-budget', '2027-12-20', []),
    lease('gestopt', last, [period('stop', last)], { terminated: true }),
    lease('offerte', last, [], { stage: 'offer' }),
  );
  assert.deepEqual(expiringContracts(data, today).map(d => d.id), ['verkoop', 'zonder-budget', 'beide']);
  assert.deepEqual(expiringBudgets(data, today).map(row => row.d.id), ['onderhoud', 'beide']);
});

test('Aftersales krijgt per periode de vroegste verval-, indien- of factuurdatum in volgorde', () => {
  const data = sample(lease('lang', later, [
    period('indienen', later, { invoiceBy: later, submitBy: last }),
    period('einde', '2028-01-15', { invoiceBy: last }),
    period('factuur', later, { invoiceBy: today, submitBy: last }),
    period('te laat', later, { submitBy: '2027-11-29' }),
    period('later', last, { start: '2027-12-01' }),
    period('gesloten', last, { status: 'closed' }),
    period('overgedragen', last, { status: 'transferred' }),
  ]));
  assert.deepEqual(expiringBudgets(data, today).map(({ p, limit }) => [p.id, limit]), [
    ['factuur', today], ['einde', '2028-01-15'], ['indienen', last],
  ]);
});

test('Na contracteinde blijft alleen uitdrukkelijk geldig budget zichtbaar tot het verstrijkt', () => {
  const data = sample(lease('oud', today, [
    period('geldig', last, { afterEnd: true }),
    period('onbevestigd', last, { afterEnd: false }),
  ]));
  assert.equal(expiringBudgets(data, today).length, 2);
  assert.deepEqual(expiringContracts(data, last), []);
  assert.deepEqual(expiringBudgets(data, last).map(row => row.p.id), ['geldig']);
  assert.deepEqual(expiringBudgets(data, later), []);
});

test('Alleen bekende positieve restsaldi tellen mee, ook na een afspraak of een deelfactuur', () => {
  const data = sample(lease('bedragen', later, [
    period('afspraak', last, { balance: 10.1, appointment: '2027-12-10' }),
    period('rest', last, { balance: 20.2, invoiced: 50, paid: 15 }),
    period('op', last, { balance: 0 }),
    period('opvragen', last, { balance: null }),
    period('pakket', last, { type: 'pakket', balance: null }),
    period('onbeperkt', last, { type: 'onbeperkt', balance: null }),
    period('buiten', later, { balance: 250 }),
  ]));
  const rows = expiringBudgets(data, today);
  assert.deepEqual(rows.map(row => row.p.id).sort(), ['afspraak', 'onbeperkt', 'op', 'opvragen', 'pakket', 'rest']);
  const totals = list => {
    const { available, count, unknown } = budgetOverview(list);
    return [available, count, unknown];
  };
  assert.deepEqual(totals(rows), [30.3, 2, 1]);
  assert.deepEqual(totals([]), [0, 0, 0]);
});

test('De demo toont zowel hernieuwing zonder saldo als bruikbaar saldo na de lease', () => {
  const data = seed(today);
  const contracts = expiringContracts(data, today);
  const budgets = expiringBudgets(data, today);
  assert.ok(contracts.some(d => d.periods.some(p => p.balance === 0)));
  assert.ok(budgets.some(({ d, p }) => d.end < today && p.afterEnd && p.balance > 0));
  assert.ok(budgetOverview(budgets).available > 0);
});

function serviceFixture() {
  const p = period('budget', last, { checked: today, appointment: '', approved: 0, invoiced: 0, paid: 0 });
  const d = lease('contract', last, [p], { created: '2026-01-01' });
  const data = sample(d);
  const work = day => queue(data, day).filter(t => t.p === p);
  const register = values => updateService(d, p, {
    owner: 'Krista', response: 'contact', appointment: '', followUp: '', contactNote: 'Test', ...values,
  }, today);
  return { d, p, data, work, register };
}

test('Terugbellen, afspraak en uitvoering behouden het saldo tot de portaalcontrole', () => {
  const { d, p, work, register } = serviceFixture();
  assert.equal(budgetAction(d, p, today), 'Inning controleren');
  register({ response: 'attempt', followUp: '2027-12-01' });
  assert.deepEqual(work(today), []);
  assert.equal(work('2027-12-01')[0].name, 'Opnieuw contacteren');
  assert.equal(work('2027-12-01')[0].owner, 'Krista');
  register({ appointment: '2027-12-04', followUp: '2027-12-01' });
  assert.equal(p.followUp, '');
  assert.deepEqual(work('2027-12-01'), []);
  assert.equal(work('2027-12-04')[0].code, 'appointment');
  recordService(d, '2027-12-04');
  assert.equal(work('2027-12-04')[0].code, 'invoice');
  assert.equal(p.balance, 42);
  assert.throws(() => reconcilePeriod({ ...p, invoiced: 30 }, p, false), /restsaldo/);
  const rest = reconcilePeriod({ ...p, invoiced: 30, balance: 12 }, p, true);
  assert.equal(rest.awaitingInvoice, false);
  assert.equal(budgetAction(d, rest, '2027-12-04'), 'Restsaldo opvolgen');
  Object.assign(p, rest);
  assert.deepEqual(work('2027-12-04').map(t => t.code), ['budget', 'bill']);
  p.paid = 30;
  assert.deepEqual(work('2027-12-04').map(t => t.code), ['budget']);
  assert.equal(p.balance, 12);
});

test('Een factuur zonder nieuw portaalbedrag levert een saldocontrole op', () => {
  const { d, p, data } = serviceFixture();
  Object.assign(p, reconcilePeriod({ ...p, invoiced: 30, balance: null }, p, false));
  assert.equal(budgetAction(d, p, today), 'Saldo opvragen');
  assert.deepEqual(budgetOverview(expiringBudgets(data, today)), { available: 0, count: 0, unknown: 1 });
});

test('Geen onderhoud gewenst stopt alleen de contacttaak, het contract en het budget blijven zichtbaar', () => {
  const { d, p, data, work, register } = serviceFixture();
  register({ response: 'declined' });
  assert.deepEqual(work(today), []);
  assert.equal(expiringContracts(data, today).length, 1);
  assert.equal(budgetOverview(expiringBudgets(data, today)).available, 42);
  assert.equal(budgetAction(d, p, today), 'Geen onderhoud gewenst');
  assert.throws(() => register({ response: 'declined', appointment: last }));
});

test('Geen afspraak of terugbeltaak buiten de geldige periode', () => {
  const { d, p, register } = serviceFixture();
  for (const date of ['2027-11-29', later]) {
    assert.throws(() => register({ followUp: date }));
    assert.throws(() => register({ appointment: date }));
  }
  d.end = today;
  assert.throws(() => register({ appointment: last }), /contracteinde/);
  assert.throws(() => validatePeriod({ ...p, followUp: last }, d), /contracteinde/);
  p.afterEnd = true;
  register({ appointment: last });
  assert.equal(p.appointment, last);
});
