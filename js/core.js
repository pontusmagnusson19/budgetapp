// Ren räknelogik utan DOM eller nätverk. Alla belopp är heltal i ören, alla datum 'ÅÅÅÅ-MM-DD'.
// En period heter som månaden den betalas: '2027-01' = köp 15 dec–14 jan, betalas 25 jan.

export const DEFAULT_CATS = [
  { id: 'mat', n: 'Mat hemma' }, { id: 'ute', n: 'Äta/dricka ute' }, { id: 'transport', n: 'Transport' },
  { id: 'noje', n: 'Nöje' }, { id: 'shopping', n: 'Shopping' },
];
export const defaultSettings = today => ({
  id: 'settings', t: 'settings', u: 1, breakDay: 14, payDay: 25,
  start: periodOf(today, 14), bufferStart: 0, savingStart: 0, cats: DEFAULT_CATS,
});

// ---- Datum och perioder
const pad = n => String(n).padStart(2, '0');
export const localDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toMs = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
const fromMs = ms => new Date(ms).toISOString().slice(0, 10);
export const addDays = (s, n) => fromMs(toMs(s) + n * 864e5);
export const daysBetween = (a, b) => Math.round((toMs(b) - toMs(a)) / 864e5);
export function addP(p, n) {
  const i = +p.slice(0, 4) * 12 + +p.slice(5, 7) - 1 + n;
  return `${Math.floor(i / 12)}-${pad(i % 12 + 1)}`;
}
const monthsBetween = (a, b) => (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + +b.slice(5, 7) - +a.slice(5, 7);
export function periodOf(date, breakDay) {
  const m = date.slice(0, 7);
  return +date.slice(8, 10) > breakDay ? addP(m, 1) : m;
}
const dayIn = (p, day) => {
  const last = new Date(Date.UTC(+p.slice(0, 4), +p.slice(5, 7), 0)).getUTCDate();
  return `${p}-${pad(Math.min(day, last))}`;
};
export const periodRange = (s, p) => [`${addP(p, -1)}-${pad(s.breakDay + 1)}`, `${p}-${pad(s.breakDay)}`];
// Lönefönstret: från lönedagen till dagen före nästa.
export const payWindow = (s, p) => [dayIn(p, s.payDay), addDays(dayIn(addP(p, 1), s.payDay), -1)];
// Perioden vars lönefönster datumet ligger i. Före appens första lön räknas det till första perioden.
export function payPeriodOf(s, date) {
  const m = date.slice(0, 7), p = date >= dayIn(m, s.payDay) ? m : addP(m, -1);
  return p < s.start ? s.start : p;
}
// Lön på en helg kommer fredagen före.
export function salaryDate(s, p) {
  const d = dayIn(p, s.payDay), wd = new Date(toMs(d)).getUTCDay();
  return wd === 6 ? addDays(d, -1) : wd === 0 ? addDays(d, -2) : d;
}
export function latestPaid(s, today) {
  const m = addP(today.slice(0, 7), 1);
  for (let p = m; ; p = addP(p, -1)) if (salaryDate(s, p) <= today) return p;
}

// ---- Data: { records: { id: {id, t, u, ...} } }. Nyast "u" vinner per post, så två enheter kan slås ihop.
export const emptyState = () => ({ v: 1, records: {} });
export function merge(a, b) {
  const records = { ...a.records };
  for (const [id, r] of Object.entries(b.records)) {
    const o = records[id];
    if (!o || r.u > o.u || (r.u === o.u && JSON.stringify(r) > JSON.stringify(o))) records[id] = r;
  }
  return { v: 1, records };
}
export function sameState(a, b) {
  const ka = Object.keys(a.records);
  return ka.length === Object.keys(b.records).length &&
    ka.every(k => b.records[k] && JSON.stringify(a.records[k]) === JSON.stringify(b.records[k]));
}
export const all = (st, t) => Object.values(st.records).filter(r => r.t === t && !r.del);
const get = (st, id) => { const r = st.records[id]; return r && !r.del ? r : null; };
export const settings = (st, today = localDate()) => get(st, 'settings') || defaultSettings(today);

// ---- Tolkning av belopp
export function parseAmount(raw) {
  const str = String(raw ?? '').replace(/−/g, '-').trim();
  const foreign = /[^\d\s.,\-:]/.test(str.replace(/kr\.?|sek/gi, ''));
  const digits = str.replace(/kr\.?/gi, '').replace(/[^\d.,-]/g, '');
  const neg = digits.includes('-');
  let d = digits.replace(/-/g, '');
  const m = d.match(/[.,](\d{1,2})$/);
  const dec = m ? m[1].padEnd(2, '0') : '00';
  if (m) d = d.slice(0, -m[0].length);
  d = d.replace(/[.,]/g, '');
  if (!d && !m) return { ore: null, foreign };
  const ore = +(d || 0) * 100 + +dec;
  return { ore: neg ? -ore : ore, foreign };
}

// ---- Budget (senaste sparade budget gäller tills en ny sparas)
export function budgetFor(st, p) {
  const b = all(st, 'budget').filter(b => b.p <= p).sort((x, y) => x.p < y.p ? 1 : -1)[0];
  const cats = { ...(b?.cats || {}) }, extra = {};
  for (const a of all(st, 'alloc')) if (a.kind === 'extra' && addP(a.p, 1) === p) extra[a.cat] = (extra[a.cat] || 0) + a.amount;
  for (const c in extra) cats[c] = (cats[c] || 0) + extra[c];
  // pots: { kategori: perioden då potten startade }. Beloppet i cats är snittet per period.
  const pots = b?.pots || {}, total = sum(Object.values(cats));
  return { cats, base: b?.cats || {}, extra, pots, swish: b?.swish || 0, total,
    monthly: total - sum(Object.keys(pots).map(c => cats[c] || 0)), set: !!b };
}
const sum = xs => xs.reduce((a, b) => a + b, 0);

// ---- Utgifter
export const owedSum = x => sum((x.friends || []).map(f => f.a));
export const net = tx => tx.amount - owedSum(tx);
export const catPeriod = (s, tx) => periodOf(tx.date, s.breakDay);
export const txIn = (st, p) => { const s = settings(st); return all(st, 'tx').filter(x => catPeriod(s, x) === p); };
export const cardTx = (st, p) => { const s = settings(st); return all(st, 'tx').filter(x => x.m === 'card' && catPeriod(s, x) === p); };

// ---- Potter: kategorier med budget över tre perioder. Oanvända pengar läggs undan från varje lön tills potten börjar om.
export const POT = 3;
export function pot(st, id, p, today) {
  const s = settings(st), anchor = budgetFor(st, p).pots[id];
  if (!anchor) return null;
  const from = addP(anchor, Math.floor(monthsBetween(anchor, p) / POT) * POT), to = addP(from, POT - 1);
  let size = 0, saved = 0, spent = 0;
  for (let q = from; q <= to; q = addP(q, 1)) {
    const b = budgetFor(st, q);
    if (b.pots[id] !== anchor) continue;
    size += b.cats[id] || 0;
    if (q <= p) { saved += b.cats[id] || 0; spent += sum(txIn(st, q).filter(x => x.cat === id).map(net)); }
  }
  const start = periodRange(s, from)[0], end = periodRange(s, to)[1];
  return { id, from, to, start, end, size, spent, left: size - spent,
    // Undanlagt efter lönen för p. När pottens sista period är slut frigörs resten.
    reserve: p === to && today > end ? 0 : Math.max(0, saved - spent),
    frac: Math.min(1, Math.max(0, daysBetween(start, today) / (daysBetween(start, end) + 1))) };
}
export const potsIn = (st, p, today) => Object.keys(budgetFor(st, p).pots).map(id => pot(st, id, p, today));
const reserved = (st, p, today) => p < settings(st).start ? 0 : sum(potsIn(st, p, today).map(x => x.reserve));

export function overview(st, p, today) {
  const s = settings(st), b = budgetFor(st, p), txs = txIn(st, p), byCat = {};
  for (const x of txs) byCat[x.cat || ''] = (byCat[x.cat || ''] || 0) + net(x);
  const spent = sum(txs.map(net)), monthlySpent = sum(txs.filter(x => !b.pots[x.cat]).map(net)), debt = debtAfter(st, addP(p, -1), today);
  const [from, to] = periodRange(s, p);
  const daysLeft = today > to ? 0 : daysBetween(today < from ? from : today, to) + 1;
  const left = b.monthly - monthlySpent - debt; // potterna redovisas för sig
  return { budget: b, byCat, spent, debt, left, daysLeft, perDay: daysLeft ? Math.max(0, Math.floor(left / daysLeft)) : 0, from, to,
    days: daysBetween(from, to) + 1 };
}

// ---- Återkommande poster (inkomster och fasta kostnader) med versioner, så historiken inte ändras
export function versionAt(rec, p) {
  if (rec.end && p >= rec.end) return null;
  const v = rec.versions.filter(v => v.from <= p).sort((a, b) => a.from < b.from ? 1 : -1)[0];
  if (!v) return null;
  if (v.every === 0) return v.from === p ? v : null; // engångsbelopp
  const every = v.every || 1;
  return monthsBetween(v.from, p) % every ? null : v;
}
export function setVersion(rec, p, v) {
  // Ny version från p. Senare versioner ersätts också, annars skulle ändringen inte "gälla framåt".
  return { ...rec, versions: [...rec.versions.filter(x => x.from < p), { ...v, from: p }] };
}
export function recurring(st, t, p) {
  const s = settings(st), out = [];
  for (const r of all(st, t)) {
    const v = versionAt(r, p); if (!v) continue;
    const act = get(st, `act-${r.id}-${p}`);
    const amount = act?.amount ?? v.amount, friends = v.friends || [];
    out.push({ rec: r, v, act, amount, friends, got: act?.got || {}, confirmed: !!act?.ok,
      net: amount - sum(friends.map(f => f.a)),
      date: v.date || dayIn(v.day >= s.payDay ? p : addP(p, 1), v.day) });
  }
  return out.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.v.name.localeCompare(b.v.name, 'sv'));
}

// ---- Kortfaktura och skuld
export const invoiceRec = (st, p) => get(st, `inv-${p}`);
const allocs = (st, p, kind) => all(st, 'alloc').filter(a => a.p === p && (!kind || a.kind === kind));
export function debtAfter(st, p) {
  const s = settings(st);
  if (p < s.start) return 0;
  const inv = invoiceRec(st, p);
  // Utan inskriven faktura antas hela beloppet betalas.
  if (!inv) return 0;
  return Math.max(0, inv.total - (inv.paid ?? inv.total) - sum(allocs(st, p, 'debt').map(a => a.amount)));
}
export function invoice(st, p, today) {
  const s = settings(st), inv = invoiceRec(st, p), logged = sum(cardTx(st, p).map(x => x.amount));
  const carried = debtAfter(st, addP(p, -1)), closed = today > periodRange(s, p)[1];
  const b = budgetFor(st, p);
  const expected = carried + (closed ? logged : Math.max(logged, Math.max(0, b.monthly - b.swish) + sum(cardTx(st, p).filter(x => b.pots[x.cat]).map(x => x.amount))));
  const total = inv ? inv.total : expected;
  const fees = inv?.fees || 0;
  // now = vad fakturan faktiskt är uppe i, utan prognos för resten av perioden.
  return { rec: inv, now: inv ? inv.paid ?? inv.total : carried + logged, logged, carried, closed, total, fees, paid: inv ? inv.paid ?? inv.total : total,
    // Nya köp enligt fakturan minus loggade köp. Positivt = köp saknas i appen.
    diff: inv ? inv.total - carried - fees - logged : 0, after: debtAfter(st, p) };
}

// ---- Lönedag
export function payday(st, p, today) {
  const s = settings(st), incomes = recurring(st, 'income', p), fixed = recurring(st, 'fixed', p);
  const inv = invoice(st, p, today), b = budgetFor(st, p), [wFrom, wTo] = payWindow(s, p);
  const swishUsed = sum(all(st, 'tx').filter(x => x.m === 'swish' && x.date >= wFrom && x.date <= wTo).map(net));
  const swishDone = today > wTo;
  const swish = swishDone ? swishUsed : Math.max(b.swish, swishUsed);
  const income = sum(incomes.map(i => i.amount));
  const fixedNet = sum(fixed.map(f => f.net));
  const friendsBack = sum(cardTx(st, p).map(owedSum));
  const extraIn = p > s.start ? sum(allocs(st, addP(p, -1), 'extra').map(a => a.amount)) : 0;
  // Positivt: läggs undan till potterna. Negativt: tas från det undanlagda.
  const potSet = reserved(st, p, today) - reserved(st, addP(p, -1), today);
  const surplus = income + extraIn + friendsBack - inv.paid - fixedNet - swish - potSet;
  const carry = p > s.start ? payday(st, addP(p, -1), today).unallocated : 0;
  const al = allocs(st, p), allocated = sum(al.map(a => a.amount));
  return { p, incomes, fixed, inv, income, fixedNet, friendsBack, extraIn, potSet, swish, swishUsed, swishDone, swishBudget: b.swish,
    surplus, carry, allocs: al, allocated, unallocated: surplus + carry - allocated, wFrom, wTo, date: salaryDate(s, p) };
}
export function balances(st) {
  const s = settings(st), of = k => sum(all(st, 'alloc').filter(a => a.kind === k).map(a => a.amount));
  return { buffer: s.bufferStart + of('buffer'), saving: s.savingStart + of('saving') };
}

// ---- Vänner: allt som ska swishas tillbaka
export function friendItems(st, today) {
  const s = settings(st), out = [], lp = latestPaid(s, today), last = lp > s.start ? lp : s.start;
  for (let p = s.start; p <= last; p = addP(p, 1))
    for (const f of recurring(st, 'fixed', p)) f.friends.forEach((fr, i) =>
      out.push({ name: fr.n, amount: fr.a, paid: !!f.got[fr.n], what: f.v.name, date: f.date, ref: `f:${f.rec.id}:${p}:${i}` }));
  for (const x of all(st, 'tx')) (x.friends || []).forEach((fr, i) =>
    out.push({ name: fr.n, amount: fr.a, paid: !!fr.paid, what: x.note || 'Utgift', date: x.date, ref: `t:${x.id}:${i}` }));
  return out.sort((a, b) => a.date < b.date ? 1 : -1);
}

// ---- Kort sammanfattning som Genvägar visar som notis
export function summary(st, today) {
  const s = settings(st), o = overview(st, periodOf(today, s.breakDay), today), n = needsAttention(st).length;
  const kr = ore => `${String(Math.round(Math.abs(ore) / 100)).replace(/\B(?=(\d{3})+$)/g, ' ')} kr`;
  const cats = s.cats.filter(c => !c.off && (o.budget.cats[c.id] || o.byCat[c.id])).map(c => {
    const left = pot(st, c.id, periodOf(today, s.breakDay), today)?.left ?? (o.budget.cats[c.id] || 0) - (o.byCat[c.id] || 0);
    return `${c.n} ${kr(left)} ${left < 0 ? 'över' : 'kvar'}`;
  });
  return { title: o.left < 0 ? `Över budgeten: ${kr(o.left)}` : `Kvar att spendera: ${kr(o.left)}`,
    text: [...cats, ...(n ? [`${n} köp att kategorisera`] : [])].join(' · ') };
}

// ---- Apple Pay-köp som Genvägar lagt som ärenden: titel "KÖP", text "belopp|butik"
const norm = s => (s || '').toLowerCase().replace(/[\d*#]+/g, ' ').replace(/\s+/g, ' ').trim();
export function guessCat(st, note) {
  const n = norm(note); if (!n) return null;
  const cats = new Set(settings(st).cats.filter(c => !c.off).map(c => c.id));
  const hit = all(st, 'tx').filter(x => cats.has(x.cat) && norm(x.note) === n).sort((a, b) => b.u - a.u)[0];
  return hit ? hit.cat : null;
}
export function importIssue(st, issue, now) {
  if (issue.pull_request || !/^\s*k[öo]p\s*$/i.test(issue.title.normalize('NFC'))) return null;
  const id = `gh-${issue.number}`;
  if (st.records[id]) return { id, rec: null }; // redan importerad (även om du raderat den)
  const [a, ...rest] = (issue.body || '').split('|');
  const { ore, foreign } = parseAmount(a), note = rest.join('|').trim().slice(0, 80);
  const at = new Date(issue.created_at), date = localDate(at), amount = ore || 0;
  const dup = amount !== 0 && all(st, 'tx').some(x => x.m === 'card' && x.amount === amount &&
    (x.at ? Math.abs(at - new Date(x.at)) < 3e5 : Math.abs(daysBetween(x.date, date)) <= 1));
  const chk = foreign ? `Utländsk valuta (${a.trim().slice(0, 20)}). Fyll i beloppet i kronor.`
    : amount === 0 ? 'Beloppet saknades. Fyll i det eller radera köpet.' : dup ? 'Möjlig dubblett. Behåll eller radera.' : null;
  return { id, rec: { id, t: 'tx', u: now, date, at: issue.created_at, amount: foreign ? 0 : amount, note, m: 'card', cat: guessCat(st, note), ...(chk && { chk }) } };
}
export const needsAttention = st => all(st, 'tx').filter(x => !x.cat || x.chk).sort((a, b) => a.date < b.date ? 1 : -1);
