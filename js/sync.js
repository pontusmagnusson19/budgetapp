// Synk mot ett privat GitHub-repo: data.json för all data, öppna ärenden som inkorg för Apple Pay-köp.
import { merge, sameState, emptyState, importIssue } from './core.js';

const API = 'https://api.github.com';
const FILE = 'data.json';

export function encode(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export const decode = b64 => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), c => c.charCodeAt(0))));

export class SyncError extends Error { constructor(msg, status) { super(msg); this.status = status; } }

export class GitHub {
  constructor({ repo, token }, fetchFn = (...a) => fetch(...a)) { this.repo = repo; this.token = token; this.fetch = fetchFn; }
  async call(path, method = 'GET', body) {
    let r;
    try {
      r = await this.fetch(`${API}/repos/${this.repo}${path}`, {
        method, cache: 'no-store', body: body && JSON.stringify(body),
        headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${this.token}`, 'X-GitHub-Api-Version': '2022-11-28' },
      });
    } catch { throw new SyncError('Ingen kontakt med GitHub. Allt är sparat i telefonen.', 0); }
    if (!r.ok) {
      const msg = r.status === 401 ? 'Nyckeln är ogiltig eller har gått ut.'
        : r.status === 403 ? 'Nyckeln saknar behörighet, eller så är GitHub tillfälligt spärrat.'
        : r.status === 404 ? 'Hittar inte repot. Kontrollera namnet och att nyckeln gäller det.' : `GitHub svarade med fel ${r.status}.`;
      throw new SyncError(msg, r.status);
    }
    return r.json();
  }
  // Vägrar publika repon, så att ekonomin aldrig hamnar öppet.
  async check() {
    const r = await this.call('');
    if (!r.private) throw new SyncError('Repot är publikt. Datarepot måste vara privat.', -1);
  }
  async pull() {
    let f;
    try { f = await this.call(`/contents/${FILE}`); }
    catch (e) { if (e.status === 404) return { state: emptyState(), sha: undefined }; throw e; }
    const content = f.content || (await this.call(`/git/blobs/${f.sha}`)).content; // filer över 1 MB
    return { state: decode(content), sha: f.sha };
  }
  push(state, sha) { return this.call(`/contents/${FILE}`, 'PUT', { message: 'Uppdatera budgetdata', content: encode(state), ...(sha && { sha }) }); }
  // Liten fil som söndagsautomationen i Genvägar läser.
  async putNote(note) {
    let sha;
    try { sha = (await this.call('/contents/notis.json')).sha; } catch (e) { if (e.status !== 404) throw e; }
    return this.call('/contents/notis.json', 'PUT', { message: 'Uppdatera notis', content: encode(note), ...(sha && { sha }) });
  }
  issues() { return this.call('/issues?state=open&per_page=100&sort=created&direction=asc'); }
  close(n) { return this.call(`/issues/${n}`, 'PATCH', { state: 'closed' }); }
}

// Returnerar det sammanslagna läget. Ärenden stängs först när köpen säkert är sparade.
export async function sync(gh, getLocal, now = Date.now()) {
  await gh.check();
  const issues = await gh.issues();
  for (let attempt = 0; ; attempt++) {
    const remote = await gh.pull();
    const st = merge(remote.state, getLocal()), done = [];
    let added = 0;
    for (const i of issues) {
      const r = importIssue(st, i, now);
      if (!r) continue;
      if (r.rec) { st.records[r.id] = r.rec; added++; }
      done.push(i.number);
    }
    if (!sameState(st, remote.state)) {
      try { await gh.push(st, remote.sha); }
      catch (e) { if ((e.status === 409 || e.status === 422) && attempt < 3) continue; throw e; }
    }
    for (const n of done) { try { await gh.close(n); } catch { /* stängs vid nästa synk */ } }
    return { state: st, added };
  }
}
