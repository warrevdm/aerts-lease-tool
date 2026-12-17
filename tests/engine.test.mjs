import test from 'node:test';
import assert from 'node:assert/strict';
import { seed } from '../public/demo.js';
import {
  calendar, canMail, confirmOrder, contractTiming, createCase, days, deadline, delivery, diff,
  eligible, findCustomer, live, message, months, queue, uniqueContract, validatePeriod,
} from '../public/engine.js';

const today = '2026-02-23';
const both = { client: true, partner: true };
const handover = {
  start: today, end: '2029-02-22', deliveryBy: 'Krista', frame: 'TEST123', contractNo: 'TEST-1',
};

function fixture() {
  const data = seed(today);
  const d = data.cases.find(item => item.id === 'D-1042');
  const u = findCustomer(data, d);
  const tasks = (date = today) => queue({ customers: [u], cases: [d] }, date);
  const codes = (tab, date) => tasks(date).filter(t => t.tab === tab).map(t => t.code);
  return { data, d, u, p: d.periods[0], tasks, codes };
}

function order() {
  const { data, d: previous, u } = fixture();
  const d = createCase('TEST', u, previous, days(today, -10));
  data.cases.push(d);
  d.offers.push({ number: 'OF-TEST', sent: days(today, -8) });
  d.stage = 'offer';
  return { data, d, previous };
}

test('Kalendermaanden, schrikkeldag en zomeruur verschuiven de daggrenzen correct', () => {
  assert.equal(months('2028-05-31', -3), '2028-02-29');
  assert.equal(months('2028-02-29', 12), '2029-02-28');
  assert.equal(months('2026-01-31', 1), '2026-02-28');
  assert.equal(days('2026-03-28', 2), '2026-03-30');
  assert.equal(diff('2026-10-24', '2026-10-26'), 2);
  assert.equal(diff('2026-01-01', '2025-12-31'), -1);
});

test('Demodossiers blijven uniek en gekoppeld, ook bij meerdere fietsen per klant', () => {
  for (const date of [today, '2026-12-31', '2028-02-29']) {
    const data = seed(date);
    for (const records of [data.customers, data.cases, data.cases.flatMap(d => d.periods)]) {
      assert.equal(new Set(records.map(r => r.id)).size, records.length);
    }
    assert.ok(data.customers.length < data.cases.length);
    for (const d of data.cases) {
      assert.equal(findCustomer(data, d).company, d.company);
      assert.ok(uniqueContract(data, d));
      assert.ok(d.history.every(h => h.date >= d.created && h.date <= date));
      d.periods.forEach(validatePeriod);
    }
    assert.equal(diff(date, data.cases[0].end), 28);
    data.cases[0].periods[0].balance = 999;
    assert.equal(seed(date).cases[0].periods[0].balance, 0);
  }
});

test('Aankondiging drie kalendermaanden voor afloop, herinnering zeven dagen na verzending', () => {
  const { d, codes } = fixture();
  d.end = '2028-05-31';
  d.announced = '';
  assert.deepEqual(codes('renew', '2028-02-28'), []);
  assert.deepEqual(codes('renew', '2028-02-29'), ['renew']);
  d.announced = '2028-03-02';
  assert.deepEqual(codes('renew', '2028-03-08'), []);
  assert.deepEqual(codes('renew', '2028-03-09'), ['follow']);
  d.responded = true;
  assert.deepEqual(codes('renew', '2028-03-10'), []);
  d.renewal = 'interested';
  d.responseOn = '2028-03-11';
  assert.deepEqual(codes('renew', '2028-03-11'), ['contact']);
});

test('De persoonlijke verkooptaak vervangt de eerdere opvolging vanaf dag 28, ook bij nulsaldo', () => {
  const { d, p, codes, tasks } = fixture();
  assert.equal(d.announced, '2025-12-23');
  assert.equal(p.balance, 0);
  assert.deepEqual(codes('renew', '2026-02-22'), ['follow']);
  assert.deepEqual(codes('renew'), ['alarm']);
  assert.equal(tasks().find(t => t.code === 'alarm').when, today);
  assert.deepEqual(codes('renew', '2026-03-22'), ['alarm']);
  assert.deepEqual(codes('renew', '2026-03-23'), ['end']);
  assert.deepEqual(codes('renew', '2026-03-24'), ['end']);
});

test('Afwijzing, gestopte werkgever en vervolgdossier stoppen enkel de commerciële hernieuwing', () => {
  const { d, p, codes } = fixture();
  p.end = d.end;
  p.balance = 50;
  for (d.renewal of ['declined', 'stopped', 'linked']) {
    assert.deepEqual(codes('renew'), []);
    assert.deepEqual(codes('renew', d.end), []);
    assert.deepEqual(codes('service'), ['budget']);
  }
  d.terminated = true;
  assert.deepEqual(codes('service'), []);
  assert.equal(eligible(d, p, today), false);
});

test('Een geldig positief saldo na contracteinde blijft zichtbaar bij B2Bike en Cyclis', () => {
  const data = seed(today);
  const expired = data.cases.filter(d => d.end && d.end < today);
  assert.deepEqual(expired.map(d => d.partner).sort(), ['B2Bike', 'Cyclis']);
  for (const d of expired) {
    const p = d.periods[0];
    assert.ok(p.balance > 0);
    assert.equal(live(d, today), false);
    assert.equal(eligible(d, p, today), true);
    assert.equal(eligible(d, p, p.end), true);
    assert.equal(eligible(d, p, days(p.end, 1)), false);
    const service = () => queue(data, today).filter(t => t.d.id === d.id && t.tab === 'service');
    assert.deepEqual(service().map(t => t.code), ['budget']);
    assert.equal(service()[0].owner, 'Berten');
    p.afterEnd = false;
    assert.equal(eligible(d, p, today), false);
    assert.deepEqual(service().map(t => t.code), ['verify']);
  }
});

test('Vroegste indien-, factuur- of einddatum bepaalt de onderhoudstermijn', () => {
  const { p, d, codes } = fixture();
  d.end = '2027-01-31';
  Object.assign(p, { balance: 50, end: d.end, invoiceBy: '2026-06-15', submitBy: '2026-05-23' });
  assert.equal(deadline(p), '2026-05-23');
  assert.deepEqual(codes('service', '2026-02-22'), []);
  assert.deepEqual(codes('service'), ['budget']);
  assert.deepEqual(codes('service', '2026-05-23'), ['budget']);
  assert.deepEqual(codes('service', '2026-05-24'), ['expired']);
  for (p.status of ['closed', 'transferred']) {
    assert.equal(eligible(d, p, today), false);
    assert.deepEqual(codes('service'), []);
  }
});

test('Nulsaldo verhindert geen jaaronderhoud of betalingsopvolging. Een afspraak vervangt de budgettaak', () => {
  const { p, d, codes } = fixture();
  d.lastService = '2025-02-23';
  p.end = d.end;
  assert.deepEqual(codes('service', '2026-02-22'), []);
  assert.deepEqual(codes('service'), ['annual']);
  p.invoiced = 70;
  assert.deepEqual(codes('service'), ['bill', 'annual']);
  p.paid = 70;
  p.balance = 20;
  assert.deepEqual(codes('service'), ['budget']);
  p.appointment = '2026-02-25';
  assert.deepEqual(codes('service'), []);
  assert.deepEqual(codes('service', p.appointment), ['appointment']);
});

test('Onbekend saldo en pakket zijn afzonderlijke taken, toekomstige periodes wachten', () => {
  const { p, d, tasks } = fixture();
  Object.assign(p, { balance: null, end: d.end });
  d.periods.push(
    { ...p, id: 'PAKKET', type: 'pakket' },
    { ...p, id: 'LATER', start: days(today, 1) },
  );
  const budgets = () => tasks().filter(t => t.code === 'budget');
  const list = budgets();
  assert.equal(list.length, 2);
  const amount = list.find(t => t.p.id === p.id);
  assert.match(amount.name, /saldo/i);
  assert.match(list.find(t => t.p.id === 'PAKKET').name, /dekking/i);
  d.done = { [amount.key]: today };
  assert.deepEqual(budgets().map(t => t.p.id), ['PAKKET']);
});

test('Budgetcontrole weigert ongeldige bedragen, datums en afspraken buiten de termijn', () => {
  const { p } = fixture();
  for (const patch of [
    { start: '' }, { end: days(p.start, -1) }, { invoiceBy: days(p.start, -1) },
    { submitBy: days(p.start, -1) }, { balance: -0.01 }, { balance: NaN }, { balance: '125' },
    { approved: -1 }, { invoiced: -1 }, { paid: -1 }, { invoiced: 50, paid: 50.01 },
    { appointment: days(p.start, -1) }, { invoiceBy: today, appointment: days(today, 1) },
  ]) assert.throws(() => validatePeriod({ ...p, ...patch }), Error);
  for (const type of ['pakket', 'onbeperkt']) {
    assert.equal(validatePeriod({ ...p, type, balance: 100 }).balance, null);
  }
  assert.equal(validatePeriod({ ...p, invoiceBy: today, appointment: today }).appointment, today);
});

test('Nieuwe aanvraag wordt pas op de aanmaakdatum opgevolgd en stopt bij verlies', () => {
  const { data, d, u } = fixture();
  const lead = createCase('TEST', u, d, today);
  const inbox = date => queue({ ...data, cases: [lead] }, date).map(t => t.code);
  assert.equal(lead.stage, 'lead');
  assert.equal(lead.customerId, u.id);
  assert.deepEqual(inbox(days(today, -1)), []);
  assert.deepEqual(inbox(today), ['lead']);
  lead.stage = 'lost';
  assert.deepEqual(inbox(today), []);
});

test('De laatste offerte telt vanaf dag zeven, behalve na antwoord of klantakkoord', () => {
  const { data, d } = order();
  const pending = date => queue(data, date).some(t => t.d.id === d.id && t.code === 'offer');
  assert.equal(pending(today), true);
  d.offers.push({ number: 'OF-TEST2', sent: today });
  assert.equal(pending(days(today, 6)), false);
  assert.equal(pending(days(today, 7)), true);
  d.offers.at(-1).replied = true;
  assert.equal(pending(days(today, 8)), false);
  d.offers.at(-1).replied = false;
  confirmOrder(data, d, { client: true, partner: false }, today);
  assert.equal(pending(days(today, 8)), false);
});

test('Zonder offerte of beide akkoorden is aflevering geblokkeerd. Dubbele aflevering blijft onmogelijk', () => {
  const { data, d } = order();
  assert.throws(() => confirmOrder(data, { ...d, offers: [] }, both, today), /offerte/i);
  for (const client of [true, false]) {
    confirmOrder(data, d, { client, partner: !client }, today);
    assert.equal(d.stage, 'offer');
    assert.throws(() => delivery(data, d, handover, today), /akkoord/i);
  }
  confirmOrder(data, d, both, today);
  assert.equal(d.stage, 'confirmed');
  for (const start of ['', days(d.created, -1), days(today, 1)]) {
    assert.throws(() => delivery(data, d, { ...handover, start }, today), /datum/i);
  }
  assert.throws(() => delivery(data, d, { ...handover, end: today }, today), /datum/i);
  assert.equal(d.stage, 'confirmed');
  delivery(data, d, handover, today);
  assert.equal(d.stage, 'active');
  assert.throws(() => delivery(data, d, { ...handover, frame: 'TWEE' }, today));
  assert.equal(d.frame, handover.frame);
});

test('Bij een ontbrekende contracteinddatum moet de winkel de geldigheid eerst nakijken', () => {
  const { d, p, codes } = fixture();
  d.end = '';
  assert.equal(eligible(d, p, today), false);
  assert.ok(codes('sales').includes('missing'));
  assert.deepEqual(codes('renew'), []);
  assert.deepEqual(codes('service'), ['verify']);
});

test('Vorige lease blokkeert bevestiging en vervroegde aflevering tot en met de dag vóór de einddatum', () => {
  const { data, d, previous } = order();
  d.previousId = previous.id;
  const end = previous.end;
  previous.end = '';
  assert.throws(() => confirmOrder(data, d, both, today), /vorige lease/i);
  previous.end = end;
  assert.throws(() => confirmOrder(data, d, both, days(end, -1)), /vorige lease/i);
  assert.equal(d.stage, 'offer');
  confirmOrder(data, d, both, end);
  assert.throws(() => delivery(data, d, { ...handover, start: days(end, -1) }, end), /vorige lease/i);
  delivery(data, d, { ...handover, start: end }, end);
  assert.equal(d.start, end);
});

test('Contractnummer is hoofdletterongevoelig en uniek per maatschappij', () => {
  const { data, d, previous } = order();
  confirmOrder(data, d, both, today);
  const fields = { ...handover, contractNo: previous.contractNo.toLowerCase() };
  assert.throws(() => delivery(data, d, fields, today), /contractnummer/i);
  assert.equal(d.contractNo, '');
  d.partner = 'B2Bike';
  delivery(data, d, fields, today);
  assert.equal(uniqueContract(data, d), true);
});

test('Marketing en service vereisen elk hun eigen toestemming én een mailadres', () => {
  const { u, d } = fixture();
  for (const marketing of [true, false]) for (const service of [true, false]) {
    const contact = { ...u, marketing, service };
    assert.equal(canMail(contact, 'renew'), marketing);
    assert.equal(canMail(contact, 'survey'), service);
    assert.equal(canMail(contact, 'service'), service);
  }
  assert.equal(canMail({ ...u, marketing: 'ja' }, 'renew'), false);
  assert.equal(canMail({ ...u, email: '' }, 'renew'), false);
  assert.equal(canMail(undefined, 'service'), false);
  assert.equal(canMail({ ...u, email: '  ', marketing: true }, 'renew'), false);
  const text = message(u, d, 'renew');
  assert.match(text, /Dag Noor/);
  assert.ok(text.includes('23/03/2026') && text.includes('SCOTT Addict Gravel 20'));
  assert.match(text, /Marcel/);
});

test('Ontbrekende of ongeldige invoer maakt geen bruikbaar contract of budget', () => {
  const { d, p } = fixture();
  assert.equal(live({...d, start:''}, today), false);
  assert.equal(eligible({...d, stage:'lost'}, {...p, afterEnd:true}, days(d.end,1)), false);
  assert.throws(()=>validatePeriod({...p,approved:NaN}));
});

test('Tevredenheidsvraag op dag zeven verdwijnt zodra de verzending geregistreerd is', () => {
  const data = seed(today);
  const d = data.cases.find(c => c.start === days(today, -7));
  const due = date => queue(data, date).some(t => t.d.id === d.id && t.code === 'survey');
  assert.equal(due(days(today, -1)), false);
  assert.equal(due(today), true);
  d.survey = today;
  assert.equal(due(days(today, 1)), false);
});

test('Toewijzing en afvinken blijven behouden, een volgende termijn krijgt een eigen taak', () => {
  const { d, tasks, codes } = fixture();
  const alarm = tasks().find(t => t.code === 'alarm');
  assert.equal(alarm.owner, 'Marcel');
  d.assign = { [alarm.key]: 'Krista' };
  assert.equal(tasks(days(today, 1)).find(t => t.code === 'alarm').owner, 'Krista');
  d.done = { [alarm.key]: today };
  assert.deepEqual(codes('renew', days(today, 2)), []);
  assert.deepEqual(codes('renew', d.end), ['end']);
});

test('Kalender toont zes maanden over de jaargrens en enkel nog lopende contracten', () => {
  const date = '2026-11-18';
  const data = seed(date);
  const plan = calendar(data, date);
  assert.deepEqual(plan.map(m => m.start), [
    '2026-11-01', '2026-12-01', '2027-01-01', '2027-02-01', '2027-03-01', '2027-04-01',
  ]);
  const expected = data.cases.filter(d => d.stage === 'active' && d.end >= date && d.end < '2027-05-01');
  assert.deepEqual(plan.flatMap(m => m.items.map(d => d.id)).sort(), expected.map(d => d.id).sort());
  for (const month of plan) assert.ok(month.items.every(d => d.end.slice(0, 7) === month.start.slice(0, 7)));
});

test('De resterende tijd volgt elke kalenderdag en eindigt op de juiste datum', () => {
  const end = '2027-01-14';
  for (const n of [28, 27, 12, 2]) {
    assert.equal(contractTiming(end, days(end, -n)), 'Leasecontract eindigt over '+n+' dagen');
  }
  assert.equal(contractTiming(end, days(end, -1)), 'Leasecontract eindigt morgen');
  assert.equal(contractTiming(end, end), 'Leasecontract eindigt vandaag');
  assert.equal(contractTiming(end, days(end, 1)), 'Leasecontract afgelopen');
});

test('De verkooptaak vermeldt de actie voor de volgende leasefiets, zonder vaste afteltekst', () => {
  const { d, u, tasks } = fixture();
  assert.equal(u.name, 'Noor Peeters');
  for (const day of [days(d.end, -28), days(d.end, -12), days(d.end, -1)]) {
    const task = tasks(day).find(t => t.code === 'alarm');
    assert.equal(task.when, days(d.end, -28));
    assert.match(task.name, /leasefiets/i);
    assert.doesNotMatch(task.name, /alarm|(?:\d+|vier)\s*(?:week|weken|dag|dagen)\b/i);
  }
});

test('Zonder toestemming en zonder reactie controleert verkoop de contactvoorkeur', () => {
  const { u, tasks } = fixture();
  u.marketing = false;
  const { name } = tasks().find(t => t.code === 'alarm');
  assert.match(name, /contactvoorkeur/i);
  assert.doesNotMatch(name, /mail|\b(?:op)?bel|contacteren|alarm/i);
});

test('Een afspraak of interesse verandert alleen de verkoopactie en laat het onderhoud intact', () => {
  const { d, p, tasks } = fixture();
  Object.assign(p, { balance: 60, end: d.end });
  const service = () => tasks().filter(t => t.tab === 'service')
    .map(({ key, name, owner, when }) => ({ key, name, owner, when }));
  const initial = service();
  assert.equal(initial.length, 1);
  for (const [renewal, action] of [['appointment', /afspraak/i], ['interested', /vervolgdossier/i]]) {
    Object.assign(d, { renewal, renewalVisit: '', responded: true, responseOn: today });
    const { name } = tasks().find(t => t.code === 'alarm');
    assert.match(name, action);
    assert.doesNotMatch(name, /alarm|(?:\d+|vier)\s*(?:week|weken|dag|dagen)\b/i);
    assert.deepEqual(service(), initial);
  }
});
