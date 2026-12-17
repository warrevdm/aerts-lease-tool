import test from 'node:test';
import assert from 'node:assert/strict';
import { budgetRows, budgetTotals, saveBudget, inView } from '../public/budget.js';
import { queue } from '../public/engine.js';

const today = '2027-11-30';
const tomorrow = '2027-12-01';
const last = '2028-02-29';
const later = '2028-03-01';
function lease(id, period = {}, contract = {}) {
  return {
    id, customerId: 'U', partner: 'Cyclis', seller: 'Marcel', contractNo: id,
    stage: 'active', start: '2027-01-01', end: '2028-12-31', created: '2026-12-15',
    renewal: 'open', history: [], ...contract,
    periods: [{
      id: 'P-' + id, type: 'bedrag', start: '2027-07-01', end: last, status: 'open',
      balance: 42, paid: 0, invoiced: 0, checked: today, owner: 'Krista', ...period,
    }],
  };
}
const sample = (...cases) => ({
  customers: [{ id: 'U', name: 'Testklant', email: 'test@example.com', marketing: true, service: true }],
  cases,
});
function byId(rows, id) {
  const found = rows.filter(r => r.d.id === id);
  assert.equal(found.length, 1, 'Verwacht één budgetrij voor ' + id);
  return found[0];
}

test('De werkvoorraad gebruikt de eerste deadline, inclusief vandaag, dag 14 en drie kalendermaanden', () => {
  const rows = budgetRows(sample(
    lease('nu', { end: today, balance: 10.1 }),
    lease('factuur', { invoiceBy: '2027-12-14', submitBy: '2027-12-15', balance: 20.2 }),
    lease('indienen', { end: later, submitBy: '2027-12-15', balance: 1 }),
    lease('schrikkeldag', { balance: 2 }),
    lease('buiten', { end: later, balance: 4 }),
  ), today);
  assert.equal(byId(rows, 'factuur').limit, '2027-12-14');
  assert.equal(byId(rows, 'indienen').limit, '2027-12-15');
  for (const id of ['nu', 'factuur', 'indienen', 'schrikkeldag']) {
    assert.equal(byId(rows, id).stage, 'contact');
    assert.equal(byId(rows, id).due, true);
  }
  assert.equal(byId(rows, 'buiten').stage, 'later');
  assert.equal(byId(rows, 'buiten').due, false);
  const { available, soon, urgent, due } = budgetTotals(rows);
  assert.deepEqual({ available, soon, urgent, due }, { available: 37.3, soon: 33.3, urgent: 30.3, due: 4 });
});

test('Terugbelacties en afspraken verschijnen op de afgesproken dag en blijven bij achterstand zichtbaar', () => {
  const data = sample(
    lease('bellen', { response: 'attempt', followUp: tomorrow }),
    lease('beurt', { response: 'contact', appointment: tomorrow }),
  );
  for (const [day, expected] of [[today, false], [tomorrow, true], ['2027-12-02', true]]) {
    const rows = budgetRows(data, day);
    for (const [id, stage] of [['bellen', 'callback'], ['beurt', 'planned']]) {
      const row = byId(rows, id);
      assert.equal(row.stage, stage);
      assert.equal(row.owner, 'Krista');
      assert.equal(row.due, expected);
    }
    assert.equal(budgetTotals(rows).due, expected ? 2 : 0);
    assert.equal(budgetTotals(rows).available, 84);
  }
});

test('Een weigering stopt contact, een onbekend saldo vraagt controle en een uitgevoerde beurt vraagt een factuur', () => {
  const rows = budgetRows(sample(
    lease('weigering', { response: 'declined' }),
    lease('onbekend', { balance: null, checked: '' }),
    lease('klaar', { awaitingInvoice: true, workOn: today }),
  ), today);
  assert.equal(byId(rows, 'weigering').stage, 'declined');
  assert.equal(byId(rows, 'weigering').due, false);
  assert.equal(byId(rows, 'onbekend').stage, 'verify');
  assert.equal(byId(rows, 'klaar').stage, 'invoice');
  assert.equal(byId(rows, 'klaar').due, true);
  assert.equal(budgetTotals(rows).available, 84);
});

test('Na contracteinde telt alleen uitdrukkelijk bevestigd budget, zolang de periode geldig is', () => {
  const past = { end: '2027-11-29' };
  const rows = budgetRows(sample(
    lease('geldig', { afterEnd: true, balance: 14.15 }, past),
    lease('onbevestigd', { afterEnd: false }, past),
    lease('vervallen', { afterEnd: true, end: past.end }, past),
    lease('gesloten', { status: 'closed' }),
    lease('overgedragen', { status: 'transferred' }),
    lease('toekomstig', { start: tomorrow, checked: '' }),
    lease('gestopt', {}, { terminated: true }),
    lease('geen contract', {}, { end: '' }),
  ), today);
  assert.equal(byId(rows, 'geldig').balance, 14.15);
  assert.equal(byId(rows, 'geldig').stage, 'contact');
  assert.deepEqual(rows.filter(r => r.stage === 'contact').map(r => r.d.id), ['geldig']);
  assert.equal(budgetTotals(rows).available, 14.15);
  assert.equal(budgetTotals(rows).soon, 14.15);
});

test('Deelfacturen worden apart opgevolgd, ook als het budget op of vervallen is', () => {
  const rows = budgetRows(sample(
    lease('op', { balance: 0, invoiced: 100.1, paid: 80.03 }),
    lease('verlopen', { balance: 0, end: '2027-11-29', invoiced: 55.35, paid: 53.1 }),
    lease('rest', { balance: 7.99, invoiced: 65, paid: 60 }),
    lease('betaald', { balance: 0, invoiced: 110, paid: 110 }),
  ), today);
  assert.equal(byId(rows, 'op').stage, 'payment');
  assert.equal(byId(rows, 'op').owed, 20.07);
  assert.equal(byId(rows, 'verlopen').stage, 'payment');
  assert.equal(byId(rows, 'verlopen').owed, 2.25);
  assert.equal(byId(rows, 'rest').owed, 5);
  assert.equal(budgetTotals(rows).owed, 27.32);
  assert.equal(budgetTotals(rows).available, 7.99);
});

test('De budgetwerkruimte laat brongegevens en hernieuwingstaken intact', () => {
  const data = sample(
    lease('zelfde klant', { end: tomorrow }, { end: '2027-12-20' }),
    lease('andere fiets', { balance: 12, end: '2027-12-02' }, { renewal: 'declined' }),
  );
  const snapshot = structuredClone(data);
  const sales = () => queue(data, today).filter(t => t.tab === 'renew').map(t => t.key);
  const before = sales();
  assert.equal(before.length, 1);
  const rows = budgetRows(data, today);
  assert.equal(budgetTotals(rows).available, 54);
  assert.equal(byId(rows, 'andere fiets').stage, 'contact');
  assert.deepEqual(data, snapshot);
  assert.deepEqual(sales(), before);
  const { available, soon, urgent, owed, due } = budgetTotals([]);
  assert.deepEqual([available, soon, urgent, owed, due], [0, 0, 0, 0, 0]);
});

test('Eigenaar, uitvoerder en verkoper blijven herkenbaar per periode', () => {
  const d = lease('d', {owner:''}, {assign:{'d|budget|2027-11-30|P-d':'Berten'}});
  const data = {...sample(d),budgetOwner:'Marcel'};
  const [before] = budgetRows(data,today);
  assert.equal(before.owner,'Marcel');
  saveBudget(data,before.key,'owner',{owner:'Krista'},today,'Warre');
  assert.equal(d.assign['d|budget|2027-11-30|P-d'],'Krista');
  saveBudget(data,before.key,'contact',{result:'attempt',channel:'Telefoon',date:tomorrow,note:'Na 16 uur'},today,'Berten');
  const [after] = budgetRows(data,today);
  assert.equal(after.owner,'Krista');
  assert.equal(after.stage,'callback');
  assert.equal(after.due,false);
  assert.equal(d.seller,'Marcel');
  assert.deepEqual(d.history.map(e=>[e.by,e.periodId]), [['Warre','P-d'],['Berten','P-d']]);
  assert.match(d.history.at(-1).text,/Na 16 uur/);
});

test('Geen servicemail zonder toestemming, geen contact buiten de termijn en geen taak na weigering', () => {
  const data = sample(lease('d',{submitBy:tomorrow}));
  data.customers[0].service = false;
  const [r] = budgetRows(data,today);
  const contact = v=>saveBudget(data,r.key,'contact',{channel:'Telefoon',result:'contact',date:tomorrow,...v},today,'Krista');
  assert.throws(()=>contact({channel:'E-mail'}),/servicemail/);
  assert.throws(()=>contact({result:'appointment',date:'2027-12-02'}),/datum/);
  assert.equal(r.d.history.length,0);
  contact({result:'declined'});
  const [refused] = budgetRows(data,tomorrow);
  assert.equal(refused.due,false);
  assert.equal(refused.balance,42);
  assert.equal(inView(refused,'declined',tomorrow),true);
});

test('Werkbon, factuur, hercontrole van het saldo en deelbetalingen sluiten op elkaar aan', () => {
  const data = sample(lease('d'));
  const [r] = budgetRows(data,today);
  const save = (kind,v,day=today)=>saveBudget(data,r.key,kind,v,day,'Krista');
  save('contact',{result:'appointment',channel:'Winkel',date:today});
  save('work',{workOn:today,reference:'WB-3'});
  assert.equal(r.p.balance,42);
  assert.equal(r.p.appointment,'');
  assert.equal(r.d.lastService,today);
  assert.equal(budgetRows(data,today)[0].stage,'invoice');
  const invoice = {invoice:'F-1',invoiced:'42',approved:'42',paid:'10,50',submittedOn:today,paymentCheck:tomorrow};
  assert.throws(()=>save('finance',{...invoice,balance:'0'}),/Bevestig/);
  assert.throws(()=>save('finance',{...invoice,submittedOn:'2027-11-29'}),/uitvoering/);
  assert.equal(r.p.awaitingInvoice,true);
  save('finance',{...invoice,balance:'0',checked:true});
  assert.equal(r.p.awaitingInvoice,false);
  const [later] = budgetRows(data,today);
  assert.equal(later.owed,31.5);
  assert.equal(later.balance,0);
  assert.equal(later.due,false);
  assert.equal(budgetRows(data,tomorrow)[0].due,true);
  assert.throws(()=>save('finance',{...invoice,paid:'50'},tomorrow),/overschrijden/);
  assert.equal(r.p.paid,10.5);
  save('finance',{...invoice,paid:'42'},tomorrow);
  assert.equal(r.p.paymentCheck,'');
  assert.equal(budgetRows(data,tomorrow)[0].stage,'done');
});

test('Een betaalcontrole in de toekomst verbergt geen dringend restsaldo of ontbrekende controle', () => {
  const data = sample(lease('d',{end:tomorrow,workOn:today,invoiced:45,paid:40,paymentCheck:last}));
  const row=()=>budgetRows(data,today)[0];
  assert.equal(row().action,'Restsaldo opvolgen');
  assert.equal(row().due,true);
  assert.equal(inView(row(),'payment',today),true);
  assert.equal(budgetTotals([row()]).owed,5);
  saveBudget(data,row().key,'finance',{invoice:'F-2',invoiced:'65',paid:'40',approved:'45',paymentCheck:last},today,'Krista');
  assert.equal(row().balance,null);
  assert.equal(row().stage,'verify');
  assert.throws(()=>saveBudget(data,row().key,'contact',{result:'contact',channel:'Telefoon',date:today},today,'Krista'),/budget/);
  saveBudget(data,row().key,'check',{balance:'22,00',checked:true},today,'Krista');
  assert.equal(row().balance,22);
  assert.equal(row().owed,25);
  assert.equal(row().urgent,true);
});
