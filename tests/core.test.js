import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../js/core.js';
const eq = assert.deepEqual, S = C.defaultSettings('2026-12-25');
const kr = n => n * 100;
function mk(...recs) { const st = C.emptyState(); st.records.settings = S; let i = 0; for (const r of recs) { const id = r.id || 'r' + i++; st.records[id] = { u: 5, ...r, id }; } return st; }
const tx = (date, a, o = {}) => ({ t: 'tx', date, amount: kr(a), m: 'card', cat: 'mat', ...o });
const inc = (a, from = '2027-01') => ({ id: 'lon', t: 'income', versions: [{ from, name: 'Lön', amount: kr(a), day: 25 }] });
const fix = (a, o = {}) => ({ id: 'hyra', t: 'fixed', versions: [{ from: '2027-01', name: 'Hyra', amount: kr(a), day: 28, ...o }] });

test('perioder: 14:e är sista köpdag', () => {
  eq(S.start, '2027-01');
  eq(C.periodOf('2027-01-14', 14), '2027-01'); eq(C.periodOf('2027-01-15', 14), '2027-02'); eq(C.periodOf('2026-12-31', 14), '2027-01');
  eq(C.periodRange(S, '2027-02'), ['2027-01-15', '2027-02-14']);
  eq(C.payWindow(S, '2027-02'), ['2027-02-25', '2027-03-24']);
});
test('lön på helg kommer fredagen före', () => {
  eq(C.salaryDate(S, '2027-04'), '2027-04-23'); // 25 april 2027 är en söndag
  eq(C.latestPaid(S, '2027-04-23'), '2027-04'); eq(C.latestPaid(S, '2027-04-22'), '2027-03'); eq(C.latestPaid(S, '2026-12-25'), '2026-12');
});
test('belopp tolkas i olika format', () => {
  for (const [s, o] of [['249,00 kr', 24900], ['1 249,50 kr', 124950], ['SEK 1,249.50', 124950], ['1.249,5', 124950], ['89', 8900], ['1.249 kr', 124900], ['-50', -5000], [',50', 50], ['99 kr.', 9900]])
    eq(C.parseAmount(s), { ore: o, foreign: false }, s);
  eq(C.parseAmount('€12.50').foreign, true); eq(C.parseAmount('').ore, null);
});
test('exemplet i planen: 30 000 − 9 000 − 14 000 − 1 000 = 6 000, oanvänd Swish tillkommer', () => {
  const st = mk(inc(30000), fix(14000), { t: 'budget', p: '2027-01', cats: { mat: kr(10000) }, swish: kr(1000) },
    tx('2027-01-10', 9000), tx('2027-01-20', 4000), tx('2027-02-03', 400, { m: 'swish' }));
  eq(C.payday(st, '2027-01', '2027-01-25').surplus, kr(6000));
  eq(C.payday(st, '2027-01', '2027-02-24').surplus, kr(6000));
  eq(C.payday(st, '2027-01', '2027-02-25').surplus, kr(6600));
});
test('swish räknas i kategorin efter köpdatum och på lönen efter betaldatum', () => {
  const st = mk({ t: 'budget', p: '2027-01', cats: { mat: kr(1000) }, swish: 0 }, tx('2027-02-05', 200, { m: 'swish' }));
  eq(C.overview(st, '2027-02', '2027-02-05').byCat.mat, kr(200));
  eq(C.payday(st, '2027-01', '2027-02-05').swish, kr(200)); eq(C.payday(st, '2027-02', '2027-02-05').swishUsed, 0);
});
test('rullande skuld minskar kvar att spendera och nästa lön, utan dubbelräkning', () => {
  const st = mk(inc(20000), { t: 'budget', p: '2027-01', cats: { mat: kr(9000) }, swish: 0 }, tx('2027-01-10', 9000),
    { id: 'inv-2027-01', t: 'inv', p: '2027-01', total: kr(9000), paid: kr(6000), fees: 0 }, tx('2027-02-01', 1000));
  eq(C.payday(st, '2027-01', '2027-01-26').surplus, kr(14000));
  eq(C.overview(st, '2027-02', '2027-02-01').left, kr(9000 - 1000 - 3000));
  eq(C.invoice(st, '2027-02', '2027-02-20').total, kr(4000));
  st.records['inv-2027-02'] = { id: 'inv-2027-02', t: 'inv', u: 1, p: '2027-02', total: kr(4100), fees: kr(50), paid: kr(4100) };
  eq(C.invoice(mk({ t: 'budget', p: '2027-01', cats: { mat: kr(9000) }, swish: 0 }, tx('2027-01-10', 700)), '2027-01', '2027-01-10').now, kr(700));
  const i = C.invoice(st, '2027-02', '2027-02-20'); eq(i.now, kr(4100)); eq(i.diff, kr(50)); eq(i.after, 0);
  st.records.a = { id: 'a', t: 'alloc', u: 1, p: '2027-01', kind: 'debt', amount: kr(3000) };
  eq(C.debtAfter(st, '2027-01'), 0); eq(C.payday(st, '2027-01', '2027-01-26').unallocated, kr(11000));
});
test('fördelning: buffert, uttag, extra budget och ofördelat följer med', () => {
  const st = mk(inc(10000), { t: 'budget', p: '2027-01', cats: { mat: 0 }, swish: 0 },
    { t: 'alloc', p: '2027-01', kind: 'buffer', amount: kr(3000) }, { t: 'alloc', p: '2027-01', kind: 'extra', cat: 'noje', amount: kr(500) },
    { t: 'alloc', p: '2027-02', kind: 'buffer', amount: kr(-1000) });
  eq(C.balances(st).buffer, kr(2000)); eq(C.payday(st, '2027-01', '2027-01-25').unallocated, kr(6500));
  eq(C.budgetFor(st, '2027-02').cats.noje, kr(500)); eq(C.budgetFor(st, '2027-03').cats.noje, undefined);
  // Februari: 10 000 lön + 500 reserverat − 500 väntad faktura + 6 500 från förra + 1 000 från bufferten
  eq(C.payday(st, '2027-02', '2027-02-01').unallocated, kr(17500));
});
test('delade kostnader: bara min andel räknas', () => {
  const st = mk(inc(1000), fix(200, { friends: [{ n: 'Kim', a: kr(100) }] }), tx('2027-01-10', 500, { friends: [{ n: 'Alex', a: kr(300) }] }));
  eq(C.payday(st, '2027-01', '2027-01-25').surplus, kr(1000 - 100 - 200));
  eq(C.overview(st, '2027-01', '2027-01-10').spent, kr(200)); eq(C.friendItems(st, '2027-01-25').length, 2);
});
test('prisändring ändrar inte historiken, avslut och kvartalsbetalning', () => {
  let r = C.setVersion(fix(100), '2027-03', { name: 'Hyra', amount: kr(150), day: 28 });
  const st = mk(r); eq(C.recurring(st, 'fixed', '2027-02')[0].amount, kr(100)); eq(C.recurring(st, 'fixed', '2027-03')[0].amount, kr(150));
  st.records.hyra = { ...st.records.hyra, end: '2027-04' }; eq(C.recurring(st, 'fixed', '2027-04').length, 0); eq(C.recurring(st, 'fixed', '2027-03').length, 1);
  const q = mk(fix(300, { every: 3 })); eq(['01', '02', '03', '04'].map(m => C.recurring(q, 'fixed', '2027-' + m).length), [1, 0, 0, 1]);
  eq(C.recurring(mk(fix(1, { day: 1 })), 'fixed', '2027-01')[0].date, '2027-02-01');
});
test('bara datumet avgör fakturan, även för gamla köp med flyttmarkering', () => {
  const st = mk(tx('2027-01-14', 100, { shift: 1 }), tx('2027-01-15', 30));
  eq(C.invoice(st, '2027-01', '2027-01-20').logged, kr(100)); eq(C.invoice(st, '2027-02', '2027-01-20').logged, kr(30));
});
test('engångsinkomst räknas bara en gång, i rätt lönefönster', () => {
  eq(['2026-12-28', '2027-01-24', '2027-01-25', '2027-02-24', '2027-02-25'].map(d => C.payPeriodOf(S, d)), ['2027-01', '2027-01', '2027-01', '2027-01', '2027-02']);
  const st = mk(inc(1000), { t: 'income', versions: [{ from: '2027-02', name: 'Bonus', amount: kr(500), date: '2027-03-03', day: 3, every: 0 }] });
  eq(['01', '02', '03'].map(m => C.payday(st, '2027-' + m, '2027-01-01').income), [kr(1000), kr(1500), kr(1000)]);
  eq(C.recurring(st, 'income', '2027-02').find(i => i.v.name === 'Bonus').date, '2027-03-03');
});
test('import från Genvägar', () => {
  const st = mk(tx('2027-01-02', 50, { note: 'ICA Maxi 123' })), iss = (number, body, title = 'KÖP') => ({ number, body, title, created_at: '2027-01-05T12:00:00Z' });
  const a = C.importIssue(st, iss(1, '249,00 kr|Ica Maxi 77'), 9).rec; eq([a.amount, a.cat, a.chk, a.date], [24900, 'mat', undefined, '2027-01-05']);
  st.records[a.id] = a; eq(C.importIssue(st, iss(1, '249,00 kr|x'), 9).rec, null);
  assert.match(C.importIssue(st, iss(2, '249,00 kr|ICA'), 9).rec.chk, /dubblett/); assert.match(C.importIssue(st, iss(3, '€12.50|Bar'), 9).rec.chk, /valuta/);
  assert.match(C.importIssue(st, iss(4, ''), 9).rec.chk, /saknades/); eq(C.importIssue(st, iss(5, 'x', 'Annat'), 9), null);
});
test('pott över tre perioder: reserverar, används, frigörs och börjar om', () => {
  const st = mk(inc(10000), { t: 'budget', p: '2027-01', cats: { mat: kr(1000), shopping: kr(500) }, pots: { shopping: '2027-01' }, swish: 0 },
    tx('2027-02-01', 1200, { cat: 'shopping' }));
  const late = '2027-06-30', s = (m, t = late) => C.payday(st, '2027-' + m, t).surplus / 100;
  // jan: 500 läggs undan. feb: 1 200 köpt, 500 var undanlagt. mars: inget kvar att lägga undan när potten är slut. april: ny pott.
  eq([s('01'), s('02'), s('03'), s('04')], [9500, 9300, 10000, 9500]);
  eq([C.pot(st, 'shopping', '2027-02', '2027-02-02').left, C.pot(st, 'shopping', '2027-04', '2027-04-01').left], [kr(300), kr(1500)]);
  eq([C.pot(st, 'shopping', '2027-02', '2027-02-02').start, C.pot(st, 'shopping', '2027-02', '2027-02-02').end], ['2026-12-15', '2027-03-14']);
  // Kvar att spendera påverkas inte av potten, prognosen räknar köpet ovanpå månadsbudgeten.
  eq(C.overview(st, '2027-02', '2027-02-02').left, kr(1000)); eq(C.invoice(st, '2027-02', '2027-02-02').total, kr(2200));
  assert.match(C.summary(st, '2027-02-02').text, /Shopping 300 kr kvar/);
  // Det som är kvar är reserverat tills sista köpdagen har passerat.
  eq(s('03', '2027-03-14') < s('03', '2027-03-15'), true);
});
test('pott: summan av överskotten är alltid lön minus utgifter, även om potten stängs av', () => {
  const st = mk(inc(1000), { t: 'budget', p: '2027-01', cats: { shopping: kr(500) }, pots: { shopping: '2027-01' }, swish: 0 },
    { t: 'budget', p: '2027-02', cats: { shopping: kr(100) }, pots: {}, swish: 0 }, tx('2027-02-01', 70, { cat: 'shopping' }));
  const sum = ['01', '02', '03'].reduce((a, m) => a + C.payday(st, '2027-' + m, '2027-06-30').surplus, 0); eq(sum, kr(3000 - 70));
});
test('notisens sammanfattning', () => {
  const st = mk({ t: 'budget', p: '2027-01', cats: { mat: kr(4000), noje: kr(500) }, swish: 0 }, tx('2026-12-20', 1250), tx('2026-12-21', 700, { cat: 'noje' }), tx('2026-12-22', 50, { cat: null }));
  eq(C.summary(st, '2026-12-27'), { title: 'Kvar att spendera: 2 500 kr', text: 'Mat hemma 2 750 kr kvar · Nöje 200 kr över · 1 köp att kategorisera' });
});
test('sammanslagning: nyast vinner, raderat förblir raderat', () => {
  const a = mk({ id: 'x', t: 'tx', u: 1 }), b = mk({ id: 'x', t: 'tx', u: 2, del: true }, { id: 'y', t: 'tx', u: 1 });
  assert.ok(C.sameState(C.merge(a, b), C.merge(b, a))); eq(C.all(C.merge(a, b), 'tx').map(x => x.id), ['y']);
});
