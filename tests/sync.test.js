import test from 'node:test';
import assert from 'node:assert/strict';
import { GitHub, sync, encode, decode } from '../js/sync.js';
import { emptyState } from '../js/core.js';
export function fake({ priv = true, conflicts = 0, state = null, issues = [] } = {}) {
  const db = { state, sha: state ? 1 : 0, issues, puts: 0 };
  const res = (status, body) => ({ ok: status < 300, status, json: async () => body });
  db.fetch = async (url, o) => {
    const path = url.split('/repos/a/b')[1];
    if (path === '') return res(200, { private: priv });
    if (path.startsWith('/issues?')) return res(200, db.issues.filter(i => !i.closed));
    if (path.startsWith('/issues/')) { db.issues.find(i => i.number == path.slice(8)).closed = true; return res(200, {}); }
    if (o.method === 'PUT') {
      const b = JSON.parse(o.body);
      if (conflicts-- > 0) { db.state = { v: 1, records: { other: { id: 'other', t: 'tx', u: 1 } } }; db.sha++; return res(409, {}); }
      if (db.sha && b.sha != db.sha) return res(409, {});
      db.state = decode(b.content); db.sha++; db.puts++; return res(200, {});
    }
    return db.state ? res(200, { sha: db.sha, content: encode(db.state) }) : res(404, {});
  };
  return db;
}
const loc = () => ({ v: 1, records: { mine: { id: 'mine', t: 'tx', u: 1, note: 'Räksmörgås 🍤' } } });
const run = (db, l = loc) => sync(new GitHub({ repo: 'a/b', token: 't' }, db.fetch), l, 5);
test('första synken skapar filen, andra skriver inget', async () => {
  const db = fake(); await run(db); await run(db); assert.equal(db.puts, 1); assert.equal(db.state.records.mine.note, 'Räksmörgås 🍤');
});
test('krock: båda sidors ändringar behålls', async () => {
  const db = fake({ conflicts: 1 }); const r = await run(db); assert.deepEqual(Object.keys(r.state.records).sort(), ['mine', 'other']);
});
test('notisen skapas och uppdateras med rätt sha', async () => {
  let cur = null; const shas = [];
  const f = async (u, o) => { if (o.method === 'PUT') { const b = JSON.parse(o.body); shas.push(b.sha); cur = decode(b.content); return { ok: true, json: async () => ({}) }; }
    return cur ? { ok: true, json: async () => ({ sha: 's1' }) } : { ok: false, status: 404 }; };
  const g = new GitHub({ repo: 'a/b', token: 't' }, f); await g.putNote({ title: 'å' }); await g.putNote({ title: 'ö' });
  assert.deepEqual([shas, cur.title], [[undefined, 's1'], 'ö']);
});
test('publikt repo vägras', async () => { const db = fake({ priv: false }); await assert.rejects(run(db), /privat/); assert.equal(db.puts, 0); });
test('Apple Pay-köp importeras en gång och ärendet stängs', async () => {
  const db = fake({ issues: [{ number: 7, title: 'KÖP', body: '89,00 kr|Pressbyrån', created_at: '2027-01-05T12:00:00Z' }, { number: 8, title: 'Annat', created_at: '2027-01-05T12:00:00Z' }] });
  const r = await run(db, emptyState); assert.equal(r.added, 1); assert.equal(db.state.records['gh-7'].amount, 8900);
  assert.equal(db.issues[0].closed, true); assert.ok(!db.issues[1].closed); assert.equal((await run(db, emptyState)).added, 0);
});
