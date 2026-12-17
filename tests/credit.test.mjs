import test from 'node:test';
import assert from 'node:assert/strict';
import { budgetRows, budgetTotals, saveBudget } from '../public/budget.js';

import { queue } from '../public/engine.js';

const today = '2027-11-30';
const tomorrow = '2027-12-01';

function fixture(period = {}) {
  const data = {
    customers: [{ id: 'T-010', name: 'Testklant', email: 'klant@example.com', marketing: false, service: false }],
    cases: [{
      id: 'D1', customerId: 'T-010', partner: 'Cyclis', seller: 'Marcel', contractNo: 'C1',
      stage: 'active', start: '2027-01-01', end: '2028-12-31', lastService: '2027-08-15',
      history: [], periods: [{
        id: 'P1', type: 'bedrag', start: '2027-07-01', end: '2027-12-31', status: 'open',
        balance: 42.21, checked: today, owner: 'Krista', invoiced: 50, paid: 50, ...period,
      }],
    }],
  };
  const row = (day = today) => budgetRows(data, day)[0];
  const key = row().key;
  const save = (kind, amount, reference, day = today, extra = {}) => saveBudget(
    data, key, kind, { amount, reference, confirmed: true, note: '', ...extra }, day, 'Berten',
  );
  return { data, row, save };
}

function amounts({ claimed, received, credited, inTransit, toBook }) {
  return [claimed, received, credited, inTransit, toBook];
}

test('Inning en klanttegoed laten onderhoud, facturen en communicatievoorkeuren ongemoeid', () => {
  const { data, row, save } = fixture();
  const original = structuredClone(data.customers[0]);
  save('claim', '40', 'A-1');
  assert.equal(row().balance, 2.21);
  assert.deepEqual(amounts(row()), [40, 0, 0, 40, 0]);
  save('receipt', '20,10', 'O-1');
  assert.deepEqual(amounts(row()), [40, 20.1, 0, 19.9, 20.1]);
  save('credit', '10.05', 'T-1');
  assert.deepEqual(amounts(row()), [40, 20.1, 10.05, 19.9, 10.05]);
  save('receipt', '19.90', 'O-2');
  save('credit', '29,95', 'T-2');
  const { p, d } = row();
  assert.deepEqual(amounts(row()), [40, 40, 40, 0, 0]);
  assert.equal(p.balance, 2.21);
  assert.equal(p.invoiced, 50);
  assert.equal(p.paid, 50);
  assert.equal(d.lastService, '2027-08-15');
  assert.ok(!p.appointment && !p.workOn && !p.awaitingInvoice);
  assert.deepEqual(data.customers[0], original);
  assert.deepEqual(d.history.map(e => e.kind), ['claim', 'receipt', 'credit', 'receipt', 'credit']);
  assert.ok(d.history.every(e => e.by === 'Berten' && e.date === today && e.periodId === 'P1'));
  assert.match(d.history.at(-1).text, /T-2/);
});

test('Alleen een geldig positief saldo zonder afspraak of open werkbon kan aangevraagd worden', () => {
  for (const period of [
    { balance: null }, { balance: 0 }, { status: 'closed' }, { end: '2027-11-29' },
    { appointment: tomorrow }, { awaitingInvoice: true, workOn: today },
  ]) {
    const { data, save } = fixture(period);
    const before = structuredClone(data);
    assert.throws(() => save('claim', '1', 'A-2'));
    assert.deepEqual(data, before);
  }
  const { save } = fixture();
  assert.throws(() => save('claim', '1', 'A-3', today, { confirmed: false }));
});

test('Geen dubbele verwerking, te hoge bedragen of ongeldige bedragen per stap', () => {
  const { data, save } = fixture();
  const reject = (kind, amount, ref) => {
    const before = structuredClone(data);
    assert.throws(() => save(kind, amount, ref));
    assert.deepEqual(data, before);
  };
  reject('receipt', '1', 'O-0');
  reject('credit', '1', 'T-0');
  reject('claim', '42.22', 'A-0');
  for (const [kind, value, ref] of [['claim', '20', 'A-4'], ['receipt', '10', 'O-4'], ['credit', '5', 'T-4']]) {
    for (const invalid of ['', '0', '-1', '1.234', 'NaN', 'Infinity']) reject(kind, invalid, ref);
    reject(kind, value, '');
    save(kind, value, ref);
    reject(kind, '1', ref);
  }
  reject('receipt', '10.01', 'O-5');
  reject('credit', '5.01', 'T-5');
});

test('Na de vervaldag blijven openstaande inningen en tegoeden zichtbaar en verwerkbaar', () => {
  const { data, row, save } = fixture({ end: today });
  save('claim', '42.21', 'A-6');
  assert.equal(row().balance, 0);
  assert.equal(row(tomorrow).inTransit, 42.21);
  save('receipt', '42.21', 'O-6', tomorrow);
  assert.equal(row(tomorrow).toBook, 42.21);
  const totals = budgetTotals(budgetRows(data, tomorrow));
  assert.equal(totals.available, 0);
  assert.deepEqual(amounts(totals), [42.21, 42.21, 0, 0, 42.21]);
  save('credit', '42.21', 'T-6', tomorrow);
  assert.deepEqual(amounts(row(tomorrow)), [42.21, 42.21, 42.21, 0, 0]);
});

test('Twee fietsen op één Tilroy-fiche houden hun eigen bedragen tot op de cent', () => {
  const { data, save } = fixture({ balance: 0.1 });
  const other = structuredClone(data.cases[0]);
  Object.assign(other, { id: 'D2', contractNo: 'C2' });
  Object.assign(other.periods[0], { id: 'P2', balance: 0.2 });
  data.cases.push(other);
  save('claim', '0,10', 'A-7');
  const second = budgetRows(data, today).find(r => r.d.id === 'D2');
  assert.equal(second.balance, 0.2);
  assert.equal(second.claimed, 0);
  saveBudget(data, second.key, 'claim', { amount: '0.20', reference: 'A-8', confirmed: true }, today, 'Krista');
  assert.deepEqual(amounts(budgetTotals(budgetRows(data, today))), [0.3, 0, 0, 0.3, 0]);
});

test('Bij een gedeeltelijke weigering moet het restsaldo opnieuw gecontroleerd worden', () => {
  const { row, save } = fixture();
  save('claim','42.21','A-15');
  save('receipt','20','R-15');
  save('rejected','22.21','W-15');
  assert.equal(row().balance,null);
  assert.equal(row().inTransit,0);
  assert.equal(row().toBook,20);
  assert.equal(row().rejected,22.21);
  save('credit','20','C-15');
  assert.equal(row().stage,'verify');
  assert.equal(row().credited,20);
  assert.throws(()=>save('claim','10','A-16'));
});

test('Ontvangst en boeking blijven aparte taken na de vervaldag en sluiten per registratie', () => {
  const { data, save }=fixture({end:today});
  const tasks=()=>queue(data,tomorrow).filter(t=>['receipt','credit'].includes(t.code)).map(t=>t.code).sort();
  save('claim','42.21','A-17');
  assert.deepEqual(tasks(),['receipt']);
  save('receipt','20','R-17',tomorrow);
  assert.deepEqual(tasks(),['credit','receipt']);
  save('receipt','22.21','R-18',tomorrow);
  assert.deepEqual(tasks(),['credit']);
  save('credit','42.21','C-17',tomorrow);
  assert.deepEqual(tasks(),[]);
});
