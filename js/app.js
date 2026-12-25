import * as C from './core.js';
import { GitHub, sync } from './sync.js';

// ---- Lagring
const KEY = 'budget-data', CONN = 'budget-github', NOTE = 'budget-notis';
const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
let st = read(KEY) || C.emptyState(), conn = read(CONN), today = C.localDate();
let tab = 'home', sub = null, vp = null, syncMsg = '', syncing = null, timer;
const S = () => C.settings(st, today);
const uid = () => crypto.randomUUID().slice(0, 13);
function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(st)); } catch { toast('Kunde inte spara i telefonen. Minnet är fullt.'); }
}
function put(rec, quiet) {
  st.records[rec.id] = { ...rec, u: Math.max(Date.now(), (st.records[rec.id]?.u || 0) + 1) };
  persist(); clearTimeout(timer); timer = setTimeout(doSync, 1200); if (!quiet) render();
}
const remove = r => put({ id: r.id, t: r.t, del: true });

async function doSync() {
  if (!conn) return;
  if (syncing) { await syncing; clearTimeout(timer); timer = setTimeout(doSync, 500); return; }
  syncMsg = 'Synkar…'; paintSync();
  syncing = (async () => {
    try {
      const r = await sync(new GitHub(conn), () => st);
      const next = C.merge(st, r.state), changed = !C.sameState(next, st);
      st = next; persist();
      syncMsg = `Sparat ${new Date().toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' })}`;
      if (changed && !busy()) render();
      if (r.added) toast(r.added === 1 ? '1 nytt köp från Apple Pay' : `${r.added} nya köp från Apple Pay`);
      await saveNote();
      return true;
    } catch (e) { syncMsg = e.status === 0 ? 'Offline' : 'Synkfel'; lastErr = e.message; if (e.status !== 0) toast(e.message); return false; }
  })();
  const ok = await syncing; syncing = null; paintSync(); return ok;
}
// Sparas när siffrorna ändrats, och minst en gång per dag som appen öppnas. Ett fel här får inte stoppa synken.
async function saveNote() {
  if (!st.records.settings) return;
  const day = C.localDate(), n = C.summary(st, day), key = JSON.stringify([conn.repo, day, n]);
  if (localStorage.getItem(NOTE) === key) return;
  const at = new Date().toLocaleString('sv-SE', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  try { await new GitHub(conn).putNote({ title: n.title, text: `${n.text}${n.text ? '\n' : ''}Uppdaterat ${at}` }); localStorage.setItem(NOTE, key); } catch { /* försöker igen vid nästa synk */ }
}
let lastErr = '';
// Rita inte om medan du skriver i ett formulär på sidan.
const busy = () => !!document.activeElement?.closest?.('#view form');
const paintSync = () => { const e = document.querySelector('.sync'); if (e) e.textContent = conn ? syncMsg : 'Endast i telefonen'; };

// ---- Hjälpare
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const nf = new Intl.NumberFormat('sv-SE', { maximumFractionDigits: 0 }), nf2 = new Intl.NumberFormat('sv-SE', { minimumFractionDigits: 2 });
const kr = o => `<span class="num">${nf.format(Math.round(o / 100) || 0)} kr</span>`;
const krx = o => o % 100 ? `<span class="num">${nf2.format(o / 100)} kr</span>` : kr(o);
const inp = o => o == null ? '' : o % 100 ? (o / 100).toFixed(2).replace('.', ',') : String(o / 100);
const MON = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];
const pname = p => { const n = MON[+p.slice(5) - 1]; return n[0].toUpperCase() + n.slice(1) + (p.slice(0, 4) === today.slice(0, 4) || Math.abs(C.daysBetween(today, p + '-01')) < 120 ? '' : ' ' + p.slice(0, 4)); };
const dm = d => `${+d.slice(8)} ${MON[+d.slice(5, 7) - 1].slice(0, 3)}`;
const catName = id => S().cats.find(c => c.id === id)?.n || 'Okategoriserat';
const cur = () => C.periodOf(today, S().breakDay);
const liveCats = () => S().cats.filter(c => !c.off);
function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 3500); }
const back = `<button class="icon" data-act="back" aria-label="Tillbaka">‹</button>`;
const head = (title, extra = '') => `<div class="top"><div style="display:flex;align-items:center">${sub ? back : ''}<h1>${title}</h1></div>${extra}</div>`;
const stepper = (p, max) => `<div class="stepper"><button class="icon" data-act="step" data-n="-1" aria-label="Föregående period" ${p <= S().start ? 'disabled' : ''}>‹</button><button class="icon" data-act="step" data-n="1" aria-label="Nästa period" ${p >= max ? 'disabled' : ''}>›</button></div>`;
const row = (l, r, o = {}) => `<${o.act ? `button data-act="${o.act}" data-id="${esc(o.id)}"` : 'div'} class="row ${o.cls || ''}"><span class="g"><span>${l}</span>${o.s ? `<span class="mut sm">${o.s}</span>` : ''}</span>${r}</${o.act ? 'button' : 'div'}>`;

function meter(name, used, budget, frac, act, until = '') {
  const r = budget > 0 ? used / budget : used > 0 ? 2 : 0, cls = r > 1 ? 'over' : r >= .8 ? 'warn' : '';
  const note = r > 1 ? `<span class="bad">⚠ ${kr(used - budget)} över</span>` : `${kr(budget - used)} kvar${r >= .8 ? ' ⚠' : ''}`;
  return `<button class="meter ${cls}" ${act}><span class="l"><span>${esc(name)}</span><span>${note}</span></span>
    <span class="bar"><i style="width:${Math.max(0, Math.min(100, r * 100))}%"></i>${frac != null ? `<s style="left:${Math.min(99.5, frac * 100)}%"></s>` : ''}</span>
    <span class="mut sm">${kr(used)} av ${kr(budget)}${until}</span></button>`;
}
const txRow = x => row(esc(x.note || catName(x.cat)), `<span>${krx(C.net(x))}</span>`, { act: 'tx', id: x.id,
  s: [x.chk ? '⚠ Kontrollera' : x.cat ? catName(x.cat) : '⚠ Välj kategori', x.m === 'swish' ? 'Swish' : 'Kort', x.friends?.length ? `din del av ${krx(x.amount)}` : ''].filter(Boolean).map(t => t.startsWith('din del') ? t : esc(t)).join(' · ') });

// ---- Vyer
const V = {
  welcome() {
    return `<h1 style="margin:8vh 0 14px;font-size:32px">Koll på pengarna, från köp till lönedag</h1>
    <p>Köp från den 15:e till den 14:e räknas som en period och betalas med lönen den 25:e.</p>
    <p class="mut">Datan sparas i ditt privata GitHub-repo. Du kan prova först och ansluta senare.</p>
    <button class="btn" data-act="connect">Anslut GitHub</button><button class="btn sec" data-act="try">Prova utan att ansluta</button>`;
  },
  home() {
    const s = S(), p = cur(), o = C.overview(st, p, today), lp = C.latestPaid(s, today), todo = [];
    const n = C.needsAttention(st).length;
    if (!o.budget.set) todo.push(['Sätt din budget', 'go', 'budget']);
    if (!C.all(st, 'income').length) todo.push(['Lägg in dina inkomster', 'go', 'income']);
    if (n) todo.push([`${n} köp att kategorisera`, 'go', 'attention']);
    const prev = C.addP(p, -1);
    if (prev >= s.start && !C.invoiceRec(st, prev)) todo.push([`Stäm av fakturan för ${pname(prev).toLowerCase()}`, 'invoice', prev]);
    if (lp >= s.start) {
      const pd = C.payday(st, lp, today);
      if (pd.incomes.some(i => !i.confirmed)) todo.push(['Bekräfta månadens inkomster', 'gopay', lp]);
      else if (pd.unallocated > 99) todo.push([`${kr(pd.unallocated)} att fördela`, 'gopay', lp]);
    }
    const np = lp < s.start ? s.start : C.addP(lp, 1), f = C.payday(st, np, today), frac = 1 - o.daysLeft / o.days, pots = C.potsIn(st, p, today);
    return `<div class="top"><span class="mut">${pname(p)}, ${dm(o.from)}–${dm(o.to)}</span><button class="sync" data-act="sync"></button></div>
    <div class="hero"><span>Kvar att spendera</span><b class="${o.left < 0 ? 'bad' : ''}">${kr(o.left)}</b>
      <p class="mut sm">${o.left < 0 ? 'Du ligger över budgeten.' : `${kr(o.perDay)} per dag i ${o.daysLeft} ${o.daysLeft === 1 ? 'dag' : 'dagar'}.`}${o.debt ? ` Kortskulden på ${kr(o.debt)} är avdragen.` : ''}</p></div>
    ${todo.length ? `<div style="margin-top:12px">${todo.map(([t, a, id]) => `<button class="row todo" data-act="${a}" data-id="${id}"><span class="g"><span>${t}</span></span></button>`).join('')}</div>` : ''}
    <h2>Kategorier</h2>${cats(o, p, frac)}<p class="mut sm">Strecket visar hur långt in i perioden du är.</p>
    ${pots.length ? `<h2>Potter över tre perioder</h2>${pots.map(x => meter(catName(x.id), x.spent, x.size, x.frac, `data-act="cat" data-id="${esc(x.id)}"`, `, till ${dm(x.end)}`)).join('')}<p class="mut sm">Räknas inte in i Kvar att spendera.</p>` : ''}
    <h2>Nästa lönedag, ${dm(f.date)}</h2><div class="card">${payRows(f, true)}</div>
    <button class="btn sec" data-act="gopay" data-id="${np}">Visa hela uträkningen</button>`;
  },
  tx() {
    const p = vp || cur(), o = C.overview(st, p, today), list = C.txIn(st, p).sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : b.u - a.u);
    const f = V.filter, shown = f == null ? list : list.filter(x => (x.cat || '') === f), days = [...new Set(shown.map(x => x.date))];
    return `${head(pname(p), stepper(p, C.addP(cur(), 1)))}<p class="mut">${dm(o.from)}–${dm(o.to)} · ${kr(o.spent)} av ${kr(o.budget.total)}</p>
    ${f != null ? `<button class="btn sec" data-act="nofilter">${esc(catName(f))}, ${kr(shown.reduce((a, x) => a + C.net(x), 0))} · visa alla</button>` : ''}
    ${days.map(d => `<h2>${d === today ? 'Idag' : d === C.addDays(today, -1) ? 'Igår' : dm(d)}</h2><div class="card">${shown.filter(x => x.date === d).map(txRow).join('')}</div>`).join('') || '<p class="mut" style="margin-top:24px">Inga utgifter här än. Tryck på plus för att lägga in en.</p>'}`;
  },
  pay() {
    const s = S(), lp = C.latestPaid(s, today), p = vp || (lp < s.start ? s.start : lp), d = C.payday(st, p, today), b = C.balances(st);
    const KN = { saving: 'Sparande', buffer: 'Buffert', debt: 'Kortskuld', extra: 'Extra budget' }, came = d.date <= today, u = d.unallocated;
    return `${head(`Lön ${dm(d.date)}`, stepper(p, C.addP(cur(), 1)))}
    <p class="mut">Betalar kortköpen ${C.periodRange(s, p).map(dm).join('–')} samt fasta kostnader och Swish ${dm(d.wFrom)}–${dm(d.wTo)}.</p>
    <div class="hero"><span>${u < 0 ? 'Fattas' : came ? 'Att fördela' : 'Väntat överskott'}</span><b class="${u < 0 ? 'bad' : ''}">${kr(Math.abs(u))}</b></div>
    <h2>Så räknas det</h2><div class="card">${payRows(d)}</div>
    <h2>Fördelning</h2><div class="card">${d.allocs.map(a => row(a.amount < 0 ? `Uttag från ${KN[a.kind].toLowerCase()}` : KN[a.kind], kr(Math.abs(a.amount)), { act: 'alloc', id: a.id, s: a.cat ? esc(catName(a.cat)) : '' })).join('')}
      ${row('Kvar att fördela', kr(u), { cls: 'tot' })}</div>
    <button class="btn" data-act="alloc" data-id="new:${p}">Fördela eller ta ut</button>
    <h2>Saldon</h2><div class="card">${row('Buffert', kr(b.buffer))}${row('Sparande', kr(b.saving))}</div>
    <h2>Inkomster</h2><div class="card">${d.incomes.map(i => row(esc(i.v.name), krx(i.amount), { act: 'rec', id: `income:${i.rec.id}:${p}`, s: `${i.v.every === 0 ? `${dm(i.date)} · engångsinkomst · ` : ''}${i.confirmed ? '✓ Bekräftad' : 'Förväntad'}` })).join('') || row('Inga inkomster', '')}</div>
    ${onceBtn}
    ${d.incomes.some(i => !i.confirmed) ? `<button class="btn sec" data-act="confirmAll" data-id="${p}">Bekräfta alla belopp</button>` : ''}`;
  },
  more() {
    return `${head('Mer')}<div class="card">${[['budget', 'Budget'], ['fixed', 'Fasta kostnader'], ['income', 'Inkomster'], ['friends', 'Vänner'], ['history', 'Historik'], ['settings', 'Inställningar']].map(([id, n]) => row(n, '', { act: 'go', id })).join('')}</div>`;
  },
  attention() {
    const l = C.needsAttention(st);
    return `${head('Att kategorisera')}<div class="card">${l.map(txRow).join('') || row('Allt är klart', '✓')}</div>`;
  },
  budget() {
    const p = vp || cur(), b = C.budgetFor(st, p);
    return `${head(`Budget ${pname(p).toLowerCase()}`, stepper(p, C.addP(cur(), 6)))}
    <p class="mut">Gäller från och med den här perioden, tills du ändrar den igen. Köper du något sällan? Skriv snittet per period och välj Över 3 perioder.</p>
    <form data-form="budget" data-p="${p}"><div class="card">${liveCats().map(c => `<div class="inrow bud"><label><span>${esc(c.n)}</span><input name="${esc(c.id)}" inputmode="decimal" placeholder="0" value="${inp(b.base[c.id])}"></label><label class="tog mut sm"><input type="checkbox" name="pot:${esc(c.id)}" ${b.pots[c.id] ? 'checked' : ''}><span data-pot="${esc(c.id)}">${potLabel(b.pots[c.id], b.base[c.id])}</span></label></div>`).join('')}
    <div class="row tot"><span class="g">Totalt per period</span><span id="btot">${kr(Object.values(b.base).reduce((a, c) => a + c, 0))}</span></div></div>
    <label class="f"><span>Varav Swish, som dras direkt från lönen</span><input name="_swish" inputmode="decimal" placeholder="0" value="${inp(b.swish || null)}"></label>
    ${Object.keys(b.extra).length ? `<p class="mut sm" style="margin-top:10px">Extra från överskott tillkommer: ${Object.entries(b.extra).map(([c, a]) => `${esc(catName(c))} ${kr(a)}`).join(', ')}.</p>` : ''}
    <p class="err"></p><button class="btn">Spara budget</button></form>`;
  },
  fixed: () => recList('fixed', 'Fasta kostnader', 'Lägg till fast kostnad'),
  income: () => recList('income', 'Inkomster', 'Lägg till inkomst'),
  friends() {
    const items = C.friendItems(st, today), names = [...new Set(items.map(i => i.name))].sort((a, b) => a.localeCompare(b, 'sv'));
    return `${head('Vänner')}${names.map(n => {
      const l = items.filter(i => i.name === n), open = l.filter(i => !i.paid), done = l.filter(i => i.paid).slice(0, 6), t = open.reduce((a, i) => a + i.amount, 0);
      return `<h2>${esc(n)} · ${t ? `ska betala ${krx(t)}` : 'allt betalt'}</h2><div class="card">${[...open, ...done].map(i => `<button class="row check" data-act="paid" data-id="${esc(i.ref)}" aria-pressed="${i.paid}"><span class="box">${i.paid ? '✓' : ''}</span><span class="g"><span>${esc(i.what)}</span><span class="mut sm">${dm(i.date)}</span></span>${krx(i.amount)}</button>`).join('')}</div>`;
    }).join('') || '<p class="mut">Lägg till vänner på en fast kostnad eller en utgift, så ser du här vem som har betalat.</p>'}`;
  },
  history() {
    const s = S(), ps = []; for (let p = cur(); p >= s.start && ps.length < 24; p = C.addP(p, -1)) ps.push(p);
    const o = ps.map(p => ({ p, ...C.overview(st, p, today) })), max = Math.max(1, ...o.map(x => Math.max(x.spent, x.budget.total)));
    const done = o.slice(1), avg = id => done.reduce((a, x) => a + (x.byCat[id] || 0), 0) / done.length;
    return `${head('Historik')}<h2>Utgifter per period</h2><div class="card">${o.map(x => `<button class="row" data-act="period" data-id="${x.p}"><span class="g"><span class="l" style="display:flex;justify-content:space-between"><span>${pname(x.p)}</span>${kr(x.spent)}</span>
      <span class="bar" style="background:none;overflow:visible;margin:7px 0 6px"><i style="width:${Math.max(0, x.spent / max * 100)}%"></i><s style="left:${Math.min(99.5, x.budget.total / max * 100)}%"></s></span>
      <span class="mut sm">Budget ${kr(x.budget.total)}${x.p < cur() ? ` · överskott ${kr(C.payday(st, x.p, today).surplus)}` : ' · pågår'}</span></span></button>`).join('')}</div><p class="mut sm" style="margin-top:8px">Strecket visar budgeten.</p>
    ${done.length ? `<h2>Snitt per avslutad period</h2><div class="card">${s.cats.filter(c => avg(c.id)).sort((a, b) => avg(b.id) - avg(a.id)).map(c => row(esc(c.n), kr(avg(c.id)))).join('') || row('Inga utgifter', '')}</div>` : ''}`;
  },
  settings() {
    const s = S();
    return `${head('Inställningar')}<h2>Lagring</h2><div class="card">${row(conn ? esc(conn.repo) : 'Inte ansluten', '', { act: 'connect', s: conn ? esc(syncMsg === 'Synkfel' ? lastErr : syncMsg || 'Ansluten') : 'Datan finns bara i den här telefonen' })}</div>
    <button class="btn sec" data-act="export">Exportera säkerhetskopia</button>
    <form data-form="settings"><h2>Kategorier</h2><div class="card">${s.cats.map((c, i) => `<div class="inrow"><input name="cat${i}" aria-label="Kategori ${i + 1}" value="${esc(c.n)}" style="flex:1;text-align:left"><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="on${i}" ${c.off ? '' : 'checked'} style="width:24px;min-height:24px;appearance:auto;-webkit-appearance:auto;accent-color:var(--acc)">Visa</label></div>`).join('')}
      <div class="inrow"><input name="newcat" placeholder="Ny kategori" aria-label="Ny kategori" style="flex:1;text-align:left"></div></div>
    <h2>Perioder</h2><div class="two"><label class="f"><span>Sista köpdag</span><input name="breakDay" inputmode="numeric" value="${s.breakDay}"></label><label class="f"><span>Lönedag</span><input name="payDay" inputmode="numeric" value="${s.payDay}"></label></div>
    <label class="f"><span>Första period i appen</span><input name="start" type="month" value="${s.start}"></label>
    <h2>Saldon när du började</h2><div class="two"><label class="f"><span>Buffert</span><input name="bufferStart" inputmode="decimal" value="${inp(s.bufferStart)}"></label><label class="f"><span>Sparande</span><input name="savingStart" inputmode="decimal" value="${inp(s.savingStart)}"></label></div>
    <p class="err"></p><button class="btn">Spara inställningar</button></form>`;
  },
};
const cats = (o, p, frac) => { const ids = liveCats().map(c => c.id).filter(id => !o.budget.pots[id]); for (const id in o.byCat) if (!ids.includes(id) && o.byCat[id] && !o.budget.pots[id]) ids.push(id);
  return ids.map(id => meter(catName(id), o.byCat[id] || 0, o.budget.cats[id] || 0, frac, `data-act="cat" data-id="${id}"`)).join(''); };
function payRows(d, brief) {
  // Startsidan visar fakturan som den ser ut nu, lönedagssidan prognosen om hela budgeten används.
  const i = d.inv, left = brief ? i.paid - i.now : 0, out = [row('Inkomster', kr(d.income))];
  if (d.extraIn) out.push(row('Reserverat för extra budget', kr(d.extraIn)));
  if (d.friendsBack) out.push(row('Vänners del av kortköp', kr(d.friendsBack)));
  const isub = i.rec ? (i.after ? `${kr(i.after)} rullar vidare` : 'Avstämd') : i.closed ? 'Loggade köp, inte avstämd' : brief ? `Hittills${i.carried ? `, varav ${kr(i.carried)} gammal skuld` : ''}` : `Väntad om budgeten hålls, ${kr(i.now)} hittills`;
  out.push(row('Kortfaktura', kr(-(brief ? i.now : i.paid)), brief ? { s: isub } : { act: 'invoice', id: d.p, s: isub }));
  out.push(row('Fasta kostnader', kr(-d.fixedNet), brief ? {} : { act: 'gofixed', id: d.p, s: 'Din del' }));
  out.push(row('Swish', kr(-d.swish), { s: d.swishDone ? 'Faktiskt utfall' : `${kr(d.swishUsed)} använt hittills` }));
  if (d.potSet) out.push(row(d.potSet > 0 ? 'Läggs undan till potter' : 'Från undanlagt i potter', kr(-d.potSet)));
  if (d.carry) out.push(row('Ofördelat från förra lönen', kr(d.carry)));
  return out.join('') + row(left ? 'Överskott just nu' : 'Överskott', kr(d.surplus + d.carry + left), { cls: 'tot', s: left ? `${kr(d.surplus + d.carry)} om du använder hela budgeten` : '' });
}
const onceBtn = '<button class="btn sec" data-act="once" data-id="new">Lägg till engångsinkomst</button>';
const potLabel = (on, a) => on ? `Över 3 perioder, pott ${kr((a || 0) * C.POT)}` : 'Över 3 perioder';
const EVERY = { 1: 'Varje månad', 3: 'Var tredje månad', 6: 'Var sjätte månad', 12: 'Varje år' };
function recList(t, title, add) {
  const p = vp || cur(), l = C.recurring(st, t, p), other = C.all(st, t).filter(r => !l.some(x => x.rec === r) && !r.end && r.versions.at(-1).every !== 0);
  return `${head(title, stepper(p, C.addP(cur(), 12)))}<p class="mut">Betalas med lönen ${dm(C.salaryDate(S(), p))}</p>
  <div class="card">${l.map(x => row(esc(x.v.name), krx(x.net), { act: 'rec', id: `${t}:${x.rec.id}:${p}`, s: [t === 'fixed' || x.v.every === 0 ? dm(x.date) : x.confirmed ? '✓ Bekräftad' : 'Förväntad', x.v.every === 0 ? 'engångsinkomst' : '', x.friends.length ? `din del av ${krx(x.amount)}` : '', x.act?.amount != null && x.act.amount !== x.v.amount ? 'ändrat för denna period' : ''].filter(Boolean).join(' · ') })).join('')}
  ${row('Totalt', kr(l.reduce((a, x) => a + x.net, 0)), { cls: 'tot' })}</div><button class="btn" data-act="rec" data-id="${t}:new:${p}">${add}</button>${t === 'income' ? onceBtn : ''}
  ${other.length ? `<h2>Inte den här perioden</h2><div class="card">${other.map(r => { const v = r.versions.at(-1); return row(esc(v.name), '', { s: `${EVERY[v.every || 1]}, från ${pname(v.from).toLowerCase()}` }); }).join('')}</div>` : ''}`;
}

const ICON = { home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z', tx: 'M5 6h14M5 12h14M5 18h9', pay: 'M4 7h16v11H4zM4 11h16M8 15h3', more: 'M5 12h.01M12 12h.01M19 12h.01', add: 'M12 5v14M5 12h14' };
function render() {
  today = C.localDate();
  const ready = !!st.records.settings, name = !ready ? 'welcome' : sub || tab;
  $('#view').innerHTML = V[name]();
  const ic = k => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[k]}"/></svg>`, t = (k, n) => `<button data-act="tab" data-id="${k}" ${tab === k ? 'aria-current="page"' : ''}>${ic(k)}${n}</button>`;
  $('#tabs').innerHTML = ready ? t('home', 'Hem') + t('tx', 'Utgifter') + `<button class="add" data-act="tx" data-id="new" aria-label="Ny utgift">${ic('add')}</button>` + t('pay', 'Lönedag') + t('more', 'Mer') : '';
  paintSync();
}
const nav = (t, s = null, p = null) => { tab = t; sub = s; vp = p; V.filter = null; render(); scrollTo(0, 0); };

// ---- Formulär i ark
const sheet = $('#sheet');
let onSave;
function open(title, body, save, del) {
  sheet.innerHTML = `<form data-form="sheet" novalidate><div class="top"><h1>${title}</h1><button type="button" class="icon" data-act="close" aria-label="Stäng">✕</button></div>${body}<p class="err" role="alert"></p><button class="btn">Spara</button>${del ? `<button type="button" class="btn del" data-act="del">${del.label}</button>` : ''}</form>`;
  onSave = save; open.del = del; sheet.showModal(); sheet.scrollTop = 0;
}
const fail = m => { throw new Error(m); };
function money(v, { empty = 0, neg = false, what = 'Beloppet' } = {}) {
  if (!String(v ?? '').trim()) return empty;
  const { ore, foreign } = C.parseAmount(v);
  if (ore == null || foreign || (!neg && ore < 0)) fail(`${what} går inte att läsa. Skriv till exempel 249,50.`);
  return ore;
}
const seg = (name, opts, val) => `<div class="chips">${opts.map(([v, n]) => `<label><input type="radio" name="${name}" value="${esc(v)}" ${v === val ? 'checked' : ''}><span>${esc(n)}</span></label>`).join('')}</div>`;
const friendRow = (f = {}) => `<div class="fr"><input name="fn" placeholder="Namn" aria-label="Vän" value="${esc(f.n)}"><input name="fa" inputmode="decimal" placeholder="Kronor" aria-label="Vännens belopp" value="${inp(f.a)}"><button type="button" class="icon" data-act="rmfriend" aria-label="Ta bort vän">✕</button></div>`;
const friendBox = l => `<fieldset><legend>Vänner som betalar en del</legend><div id="frs">${l.map(friendRow).join('')}</div><button type="button" class="btn sec" style="margin-top:0" data-act="addfriend">Lägg till vän</button></fieldset>`;
function friendsOf(fd, total, old = []) {
  const ns = fd.getAll('fn'), as = fd.getAll('fa');
  const l = ns.map((n, i) => ({ n: n.trim(), a: money(as[i], { what: 'Vännens belopp' }) })).filter(f => f.n || f.a);
  if (l.some(f => !f.n || !f.a)) fail('Fyll i både namn och belopp för varje vän.');
  if (new Set(l.map(f => f.n)).size < l.length) fail('Samma vän finns två gånger.');
  if (l.reduce((a, f) => a + f.a, 0) > Math.abs(total)) fail('Vännernas delar är större än hela beloppet.');
  return l.map(f => ({ ...f, ...(old.find(o => o.n === f.n)?.paid && { paid: true }) }));
}

const F = {
  tx(id) {
    const x = st.records[id], isNew = !x, t = x || { date: today, m: 'card', cat: null }, cs = liveCats();
    if (t.cat && !cs.some(c => c.id === t.cat)) cs.push({ id: t.cat, n: catName(t.cat) });
    open(isNew ? 'Ny utgift' : 'Ändra utgift', `${t.chk ? `<p class="todo" style="padding:12px 14px">${esc(t.chk)}</p>` : ''}
      <input class="big" name="amount" inputmode="decimal" placeholder="0 kr" aria-label="Belopp i kronor" value="${t.amount ? inp(Math.abs(t.amount)) : ''}" autocomplete="off">
      <fieldset><legend>Kategori</legend>${seg('cat', cs.map(c => [c.id, c.n]), t.cat)}</fieldset>
      <fieldset><legend>Betalat med</legend>${seg('m', [['card', 'Kreditkort'], ['swish', 'Swish']], t.m)}</fieldset>
      <div class="two"><label class="f"><span>Butik eller anteckning</span><input name="note" maxlength="80" value="${esc(t.note)}" autocomplete="off"></label><label class="f"><span>Datum</span><input type="date" name="date" value="${t.date}" required></label></div>
      ${friendBox(t.friends || [])}
      <label class="tog"><input type="checkbox" name="refund" ${t.amount < 0 ? 'checked' : ''}>Återbetalning till mig</label>`, fd => {
      let amount = money(fd.get('amount')); if (!amount) fail('Fyll i ett belopp.');
      const cat = fd.get('cat') || fail('Välj en kategori.'), date = fd.get('date') || fail('Välj ett datum.'), refund = fd.get('refund');
      const friends = friendsOf(fd, amount, t.friends); if (refund && friends.length) fail('En återbetalning kan inte delas med vänner.');
      const { chk, ...rest } = t, note = fd.get('note').trim();
      const rec = { ...rest, id: x ? id : uid(), t: 'tx', amount: refund ? -amount : amount, cat, date, note, m: fd.get('m') };
      delete rec.friends; delete rec.shift; // shift: borttaget val i äldre data
      if (friends.length) rec.friends = friends;
      put(rec);
      if (isNew) toast(`Sparat i ${catName(cat)}`);
    }, x && { label: 'Radera utgift', fn: () => remove(x) });
    if (isNew) sheet.querySelector('.big').focus();
  },
  rec(key) {
    const [t, id, p] = key.split(':'), r = st.records[id], x = r && C.recurring(st, t, p).find(i => i.rec.id === id), fixed = t === 'fixed';
    if (x?.v.every === 0) return F.once(id);
    const v = x?.v || { day: S().payDay };
    open(r ? esc(v.name) : fixed ? 'Ny fast kostnad' : 'Ny inkomst', `
      <label class="f"><span>Namn</span><input name="name" maxlength="60" value="${esc(v.name)}" autocomplete="off" placeholder="${fixed ? 'Hyra' : 'Lön'}"></label>
      <div class="two"><label class="f"><span>${fixed ? 'Hela beloppet' : 'Belopp'}</span><input name="amount" inputmode="decimal" value="${x ? inp(x.amount) : ''}"></label><label class="f"><span>Dag i månaden</span><input name="day" inputmode="numeric" value="${v.day}"></label></div>
      <label class="f"><span>Hur ofta</span><select name="every">${Object.entries(EVERY).map(([k, n]) => `<option value="${k}" ${+k === (v.every || 1) ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      ${fixed ? friendBox(x?.friends || []) : ''}
      ${r ? `<fieldset><legend>Ändringen gäller</legend>${seg('scope', [['once', 'Bara beloppet, denna period'], ['on', 'Från och med nu']], fixed ? 'on' : 'once')}</fieldset>` : ''}`, fd => {
      const amount = money(fd.get('amount')), day = +fd.get('day'), name = fd.get('name').trim() || fail('Fyll i ett namn.');
      if (!(Number.isInteger(day) && day >= 1 && day <= 31)) fail('Dagen ska vara mellan 1 och 31.');
      const aid = `act-${id}-${p}`, act = st.records[aid];
      const old = act && !act.del ? act : { id: aid, t: 'act' };
      if (r && fd.get('scope') === 'once') return put({ ...old, amount, ok: true });
      if (!amount) fail('Fyll i ett belopp.');
      const nv = { name, amount, day, every: +fd.get('every') }; if (fixed) nv.friends = friendsOf(fd, amount);
      // En post som inte är månadsvis behåller sin rytm eftersom den bara kan ändras i en period där den infaller.
      put(C.setVersion(r || { id: uid(), t, versions: [] }, p, nv), true);
      if (old.amount != null) { const { amount: _, ...rest } = old; put(rest, true); }
      render();
    }, r && { label: `Avsluta från ${pname(p).toLowerCase()}`, fn: () => put({ ...r, end: p }) });
  },
  once(id) {
    const r = st.records[id], v = r?.versions[0], act = v && st.records[`act-${id}-${v.from}`], amount = act?.amount ?? v?.amount;
    open(r ? esc(v.name) : 'Ny engångsinkomst', `
      <input class="big" name="amount" inputmode="decimal" placeholder="0 kr" aria-label="Belopp i kronor" value="${inp(amount)}" autocomplete="off">
      <div class="two"><label class="f"><span>Namn</span><input name="name" maxlength="60" value="${esc(v?.name)}" autocomplete="off" placeholder="Skatteåterbäring"></label><label class="f"><span>Datum</span><input type="date" name="date" value="${v?.date || today}"></label></div>
      <p class="mut sm" id="oncep" style="margin-top:10px"></p>`, fd => {
      const amount = money(fd.get('amount')) || fail('Fyll i ett belopp.'), name = fd.get('name').trim() || fail('Fyll i ett namn.'), date = fd.get('date') || fail('Välj ett datum.');
      const p = C.payPeriodOf(S(), date), nid = r ? id : uid();
      if (v && v.from !== p && act) put({ id: act.id, t: 'act', del: true }, true);
      // Har datumet passerat är pengarna redan på kontot.
      put({ id: `act-${nid}-${p}`, t: 'act', amount, ok: date <= today }, true);
      put({ id: nid, t: 'income', versions: [{ from: p, name, amount, date, day: +date.slice(8), every: 0 }] });
      if (!r) toast(`Räknas till lönen ${dm(C.salaryDate(S(), p))}`);
    }, r && { label: 'Radera inkomst', fn: () => remove(r) });
    const f = sheet.querySelector('form'), upd = () => { const d = f.elements.date.value; $('#oncep').textContent = d ? `Läggs till överskottet för lönen ${dm(C.salaryDate(S(), C.payPeriodOf(S(), d)))}.` : ''; };
    f.addEventListener('input', upd); upd();
    if (!r) f.elements.amount.focus();
  },
  invoice(p) {
    const i = C.invoice(st, p, today), r = i.rec;
    open(`Faktura ${pname(p).toLowerCase()}`, `<div class="card">${row('Loggade kortköp', krx(i.logged))}${i.carried ? row('Skuld från förra fakturan', krx(i.carried)) : ''}</div>
      <label class="f"><span>Hela skulden enligt fakturan, inte lägsta belopp</span><input name="total" inputmode="decimal" value="${r ? inp(r.total) : ''}"></label>
      <div class="two"><label class="f"><span>Varav ränta och avgifter</span><input name="fees" inputmode="decimal" placeholder="0" value="${r?.fees ? inp(r.fees) : ''}"></label><label class="f"><span>Så mycket betalar jag</span><input name="paid" inputmode="decimal" placeholder="Hela" value="${r?.paid != null ? inp(r.paid) : ''}"></label></div>
      <p id="diff" class="sm" style="margin-top:14px"></p><label class="tog" id="addmiss" hidden><input type="checkbox" name="miss">Lägg till skillnaden som ett köp att kategorisera</label>`, fd => {
      const total = money(fd.get('total'), { empty: null }), fees = money(fd.get('fees')), paid = money(fd.get('paid'), { empty: null });
      if (total == null) fail('Fyll i fakturans belopp.'); if (paid > total) fail('Du kan inte betala mer än hela skulden här.');
      const diff = total - i.carried - fees - i.logged;
      if (fd.get('miss') && diff > 0) put({ id: uid(), t: 'tx', date: C.periodRange(S(), p)[1], amount: diff, m: 'card', cat: null, note: 'Saknade köp från fakturan' }, true);
      put({ id: `inv-${p}`, t: 'inv', p, total, fees, paid });
    }, r && { label: 'Ta bort avstämningen', fn: () => remove(r) });
    const upd = () => { const g = n => C.parseAmount(sheet.querySelector(`[name=${n}]`).value).ore, t = g('total'), d = t == null ? null : t - i.carried - (g('fees') || 0) - i.logged;
      sheet.querySelector('#diff').innerHTML = d == null ? '' : d === 0 ? '✓ Stämmer med dina loggade köp.' : d > 0 ? `⚠ ${krx(d)} på fakturan saknas i appen.` : `⚠ Appen har ${krx(-d)} mer än fakturan. Leta efter dubbletter, eller köp nära brytdagen som banken bokfört senare. Ändra i så fall köpets datum.`;
      sheet.querySelector('#addmiss').hidden = !(d > 0); };
    sheet.querySelector('form').addEventListener('input', upd); upd();
  },
  alloc(id) {
    const isNew = id.startsWith('new:'), a = isNew ? null : st.records[id], p = isNew ? id.slice(4) : a.p, u = C.payday(st, p, today).unallocated;
    const val = !a ? 'buffer' : a.amount < 0 ? `-${a.kind}` : a.kind;
    open('Fördela pengar', `<fieldset><legend>Vad vill du göra?</legend>${seg('kind', [['buffer', 'Till buffert'], ['saving', 'Till sparande'], ['debt', 'Betala kortskuld'], ['extra', 'Extra budget'], ['-buffer', 'Ta från buffert'], ['-saving', 'Ta från sparande']], val)}</fieldset>
      <label class="f"><span>Belopp</span><input name="amount" inputmode="decimal" value="${a ? inp(Math.abs(a.amount)) : u > 0 ? inp(Math.floor(u / 100) * 100) : ''}"></label>
      <label class="f"><span>Kategori, bara för extra budget</span><select name="cat">${liveCats().map(c => `<option value="${esc(c.id)}" ${a?.cat === c.id ? 'selected' : ''}>${esc(c.n)}</option>`).join('')}</select></label>
      <p class="mut sm" style="margin-top:8px">Extra budget läggs på perioden ${pname(C.addP(p, 1)).toLowerCase()}.</p>`, fd => {
      const k = fd.get('kind'), amount = money(fd.get('amount')) || fail('Fyll i ett belopp.'), out = k[0] === '-', kind = k.replace('-', '');
      if (kind === 'debt') { const max = C.debtAfter(st, p) + (a?.kind === 'debt' ? a.amount : 0); if (amount > max) fail(max ? `Kortskulden är ${inp(max)} kr.` : 'Det finns ingen kortskuld från den här fakturan.'); }
      if (out) { const bal = C.balances(st)[kind] - (a?.kind === kind ? a.amount : 0); if (amount > bal) fail(`Saldot är bara ${inp(bal)} kr.`); }
      put({ id: a ? id : uid(), t: 'alloc', p, kind, amount: out ? -amount : amount, ...(kind === 'extra' && { cat: fd.get('cat') }) });
    }, a && { label: 'Ta bort fördelningen', fn: () => remove(a) });
  },
  connect() {
    open('Anslut GitHub', `<p class="mut">Repot måste vara privat. Nyckeln sparas bara i den här telefonen.</p>
      <label class="f"><span>Datarepo</span><input name="repo" placeholder="användarnamn/budgetdata" autocapitalize="off" autocorrect="off" spellcheck="false" value="${esc(conn?.repo)}"></label>
      <label class="f"><span>Åtkomstnyckel</span><input name="token" type="password" autocomplete="off" placeholder="github_pat_…" value="${esc(conn?.token)}"></label>`, async fd => {
      const repo = fd.get('repo').trim().replace(/^https:\/\/github\.com\//, '').replace(/(\.git)?\/*$/, ''), token = fd.get('token').trim();
      if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) fail('Skriv repot som användarnamn/reponamn.'); if (!token) fail('Klistra in nyckeln.');
      if (syncing) await syncing;
      const r = await sync(new GitHub({ repo, token }), () => st);
      conn = { repo, token }; localStorage.setItem(CONN, JSON.stringify(conn)); st = C.merge(st, r.state);
      if (!st.records.settings) st.records.settings = C.defaultSettings(today);
      persist(); render(); toast('Anslutet'); doSync();
    }, conn && { label: 'Koppla från telefonen', fn: () => { localStorage.removeItem(CONN); conn = null; syncMsg = ''; render(); } });
  },
};

// ---- Händelser
const A = {
  tab: id => nav(id), go: id => nav(tab, id), gopay: id => nav('pay', null, id), gofixed: id => nav('more', 'fixed', id), back: () => nav(tab),
  step: (_, b) => { const s = S(), lp = C.latestPaid(s, today), base = vp || (!sub && tab === 'pay' ? (lp < s.start ? s.start : lp) : cur()); vp = C.addP(base, +b.dataset.n); render(); },
  cat: id => { nav('tx'); V.filter = id; render(); }, nofilter: () => { V.filter = null; render(); }, period: id => nav('tx', null, id),
  sync: () => conn ? doSync() : F.connect(), connect: () => F.connect(),
  try: () => { st.records.settings = C.defaultSettings(today); persist(); render(); },
  tx: id => F.tx(id), rec: id => F.rec(id), once: id => F.once(id), invoice: id => F.invoice(id), alloc: id => F.alloc(id),
  close: () => sheet.close(), del: () => { if (confirm(`${open.del.label}?`)) { open.del.fn(); sheet.close(); } },
  addfriend: () => { $('#frs').insertAdjacentHTML('beforeend', friendRow()); $('#frs').lastElementChild.querySelector('input').focus(); },
  rmfriend: (_, b) => b.closest('.fr').remove(),
  confirmAll: p => { for (const i of C.recurring(st, 'income', p)) if (!i.confirmed) put({ id: `act-${i.rec.id}-${p}`, t: 'act', amount: i.amount, ok: true }, true); render(); toast('Inkomsterna är bekräftade'); },
  paid: ref => {
    const [k, ...r] = ref.split(':');
    if (k === 't') { const x = st.records[r[0]]; put({ ...x, friends: x.friends.map((f, i) => i === +r[1] ? { ...f, paid: !f.paid } : f) }); }
    else { const f = C.recurring(st, 'fixed', r[1]).find(x => x.rec.id === r[0]), n = f.friends[+r[2]].n, id = `act-${r[0]}-${r[1]}`; put({ ...(f.act || { id, t: 'act' }), got: { ...f.got, [n]: !f.got[n] } }); }
  },
  export: async () => {
    const f = new File([JSON.stringify(st, null, 1)], `budget-${today}.json`, { type: 'application/json' });
    if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); } catch { /* avbrutet */ } return; }
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(f), download: f.name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4);
  },
};
document.addEventListener('click', e => {
  if (e.target === sheet) return sheet.close();
  const b = e.target.closest('[data-act]'); if (b) A[b.dataset.act](b.dataset.id, b);
});
document.addEventListener('input', e => {
  const f = e.target.closest('[data-form=budget]'); if (!f) return;
  let t = 0; for (const i of f.querySelectorAll('.card [inputmode]')) { const a = C.parseAmount(i.value).ore || 0; t += a; f.querySelector(`[data-pot="${CSS.escape(i.name)}"]`).innerHTML = potLabel(f.elements[`pot:${i.name}`].checked, a); } $('#btot').innerHTML = kr(t);
});
document.addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target, fd = new FormData(f), err = f.querySelector('.err'), btn = f.querySelector('.btn:not(.sec):not(.del)');
  err.textContent = ''; btn.disabled = true;
  try {
    if (f.dataset.form === 'sheet') { await onSave(fd); sheet.close(); }
    if (f.dataset.form === 'budget') {
      const p = f.dataset.p, c = {}; for (const { id } of liveCats()) c[id] = money(fd.get(id));
      const old = C.budgetFor(st, p).pots, pots = {}; for (const { id } of liveCats()) if (fd.get(`pot:${id}`)) pots[id] = old[id] || p;
      const swish = money(fd.get('_swish')); if (swish > Object.values(c).reduce((a, b) => a + b, 0)) fail('Swish ingår i kategorierna och kan inte vara större än totalen.');
      put({ id: `budget-${p}`, t: 'budget', p, cats: c, pots, swish }); toast('Budgeten är sparad');
    }
    if (f.dataset.form === 'settings') {
      const s = S(), breakDay = +fd.get('breakDay'), payDay = +fd.get('payDay'), start = fd.get('start');
      if (!(breakDay >= 1 && breakDay < payDay && payDay <= 28) || breakDay % 1 || payDay % 1) fail('Lönedagen måste komma efter sista köpdagen och vara högst den 28:e.');
      if (!/^\d{4}-\d\d$/.test(start) || start < '2020' || start > cur()) fail('Första perioden kan inte ligga i framtiden.');
      const cs = s.cats.map((c, i) => ({ id: c.id, n: fd.get('cat' + i).trim() || c.n, ...(!fd.get('on' + i) && { off: true }) }));
      if (fd.get('newcat').trim()) cs.push({ id: uid(), n: fd.get('newcat').trim() });
      if (cs.every(c => c.off)) fail('Minst en kategori måste visas.');
      put({ ...s, breakDay, payDay, start, cats: cs, bufferStart: money(fd.get('bufferStart'), { neg: true }), savingStart: money(fd.get('savingStart'), { neg: true }) }); toast('Inställningarna är sparade');
    }
  } catch (x) { err.textContent = x.message; err.scrollIntoView({ block: 'nearest' }); } finally { btn.disabled = false; }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (conn) { clearTimeout(timer); doSync(); } return; }
  if (!busy()) render(); doSync();
});
addEventListener('online', doSync);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
navigator.storage?.persist?.();
render(); doSync();
