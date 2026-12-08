import http from 'node:http';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const MAX_BODY = 32768;
const DAY = 86400000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const digest = value => createHash('sha256').update(value).digest('hex');
const isId = value => Number.isSafeInteger(value) && value > 0;
const escape = text => String(text).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const field = (value, max, required = false) => {
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) throw Error('Invalid field');
  return value.trim();
};

export function validate(body, siteOrigin) {
  if (!body || !['contact', 'equipment'].includes(body.type) || !body.payload || typeof body.payload !== 'object') throw Error('Invalid submission');
  if (body.website) return { spam: true };
  const p = body.payload;
  const c = body.type === 'contact' ? p : p.customer;
  if (!c || typeof c !== 'object') throw Error('Invalid customer');
  const name = body.type === 'contact' ? field(c.name, 200, true) : field(c.firstName, 100, true) + ' ' + field(c.lastName, 100, true);
  const email = field(c.email, 320, true).toLowerCase();
  const phone = field(c.phone, 60, true);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || (phone.match(/\d/g) ?? []).length < 3 || /[\r\n]/.test(phone)) throw Error('Invalid contact');
  const page = field(p.pagePath ?? p.pageURL ?? '', 2048);
  let pagePath = '';
  if (page) {
    const url = new URL(page, siteOrigin);
    if (url.origin !== siteOrigin || url.username || url.password) throw Error('Invalid page');
    pagePath = url.pathname;
  }
  const lines = [['Form', body.type === 'contact' ? 'Contact' : 'Equipment enquiry'], ['Message', field(c.message ?? '', 10000)], ['Page', pagePath]];
  let title = 'Website enquiry';
  if (body.type === 'equipment') {
    if (!p.product || !Array.isArray(p.attachments) || p.attachments.length > 50) throw Error('Invalid equipment');
    const product = field(p.product.name, 200, true);
    title = 'Equipment enquiry - ' + product;
    lines.push(['Equipment', product], ['Product reference', field(p.product.slug ?? '', 200)],
      ['Selected attachments', p.attachments.map(x => field(x?.name, 200, true)).join(', ')],
      ['Purchasing for', field(c.purchasingFor ?? '', 100)], ['Payment', field(c.payment ?? '', 100)]);
  }
  return { type: body.type, name, email, phone, title, lines };
}

class ApiError extends Error {
  constructor(status, retryAt) {
    super('Pipedrive HTTP ' + status);
    this.status = status;
    this.retryAt = retryAt;
  }
}
class ReviewRequired extends Error {}

export function createApp({
  token, apiOrigin, origin, dbPath, routing = {}, fieldMapping = {}, titlePrefix = '', retentionDays, fetcher = fetch,
  now = Date.now, logger = console, capacity = 1000, release = 'local'
}) {
  if (!token || !dbPath || !/^https:\/\/[a-z0-9][a-z0-9-]*\.pipedrive\.com$/.test(apiOrigin ?? '')) throw Error('CRM token, tenant HTTPS origin and database path are required');
  if (!origin || new URL(origin).origin !== origin || !origin.startsWith('https://')) throw Error('SITE_ORIGIN must be an HTTPS origin without a trailing slash');
  if (!isId(retentionDays) || retentionDays > 3650) throw Error('Set ENQUIRY_RECEIPT_RETENTION_DAYS to a positive integer');
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA secure_delete=ON; PRAGMA busy_timeout=1000; PRAGMA journal_size_limit=8388608');
  const {page_size: pageSize} = db.prepare('PRAGMA page_size').get();
  db.exec('PRAGMA max_page_count=' + Math.floor(134217728 / pageSize));
  db.exec('CREATE TABLE IF NOT EXISTS enquiry_queue (id TEXT PRIMARY KEY, hash TEXT NOT NULL, email_hash TEXT, payload TEXT, state TEXT NOT NULL, person INTEGER, org INTEGER, deal INTEGER, created INTEGER NOT NULL, next_attempt INTEGER, attempts INTEGER NOT NULL DEFAULT 0, finished INTEGER, duplicate_of TEXT)');
  db.exec('CREATE INDEX IF NOT EXISTS queue_due ON enquiry_queue(next_attempt); CREATE INDEX IF NOT EXISTS queue_hash ON enquiry_queue(hash); CREATE INDEX IF NOT EXISTS queue_email ON enquiry_queue(email_hash)');
  const legacy = !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='submissions'").get();
  const byId = id => db.prepare('SELECT * FROM enquiry_queue WHERE id=?').get(id);
  const state = (id, value) => db.prepare('UPDATE enquiry_queue SET state=? WHERE id=?').run(value, id);
  const hasEmail = (person, email) => Array.isArray(person?.emails) && person.emails.some(e => String(typeof e === 'string' ? e : e?.value).toLowerCase() === email);
  const checkedId = record => {
    if (!isId(record?.id)) throw Error('Invalid CRM identifier');
    return record.id;
  };
  let busy, stopping = false, pausedUntil = 0, nextCleanup = 0, intake = 0;
  let rateWindow = 0;
  const rates = new Map();

  async function api(path, method = 'GET', data) {
    const response = await fetcher(apiOrigin + path, {
      method, redirect: 'error', headers: {'x-api-token': token, 'Content-Type': 'application/json'},
      ...(data ? {body: JSON.stringify(data)} : {}), signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) {
      const after = response.headers.get('retry-after');
      const reset = response.headers.get('x-ratelimit-reset');
      const retryAt = after ? (/^\d+$/.test(after) ? now() + Number(after) * 1000 : Date.parse(after)) :
        (reset && /^\d+$/.test(reset) ? now() + Number(reset) * 1000 : 0);
      throw new ApiError(response.status, retryAt);
    }
    const result = await response.json();
    if (result.success !== true || !result.data || typeof result.data !== 'object') throw Error('Invalid CRM response');
    return result.data;
  }

  async function search(path, params) {
    const result = await api(path + '?' + new URLSearchParams({...params, exact_match: 'true', limit: '100'}));
    if (!Array.isArray(result.items) || result.items.some(entry => !isId(entry?.item?.id))) throw Error('Invalid CRM search response');
    return result.items.map(entry => entry.item);
  }

  async function findPerson(row, input) {
    const matches = await search('/api/v2/persons/search', {term: input.email, fields: 'email'});
    if (matches.some(person => !hasEmail(person, input.email))) throw new ReviewRequired('Unexpected CRM email search result');
    if (matches.length > 1) throw new ReviewRequired('Multiple matching CRM contacts');
    if (matches.length) return matches[0];
    const linked = db.prepare('SELECT person FROM enquiry_queue WHERE email_hash=? AND person IS NOT NULL AND id<>? ORDER BY created DESC LIMIT 1').get(row.email_hash, row.id);
    if (linked) {
      try {
        const person = await api('/api/v2/persons/' + linked.person);
        if (checkedId(person) === linked.person && hasEmail(person, input.email)) return person;
        throw new ReviewRequired('Previously linked CRM contact changed');
      } catch (error) {
        if (error.status !== 404) throw error;
      }
    }
    if (row.state === 'person_sending') throw Error('CRM person write still unconfirmed');
    if (db.prepare("SELECT 1 FROM enquiry_queue WHERE email_hash=? AND id<>? AND state='person_sending'").get(row.email_hash, row.id)) {
      throw Error('Another CRM person write is unconfirmed');
    }
    return null;
  }

  async function write(row, step, path, body) {
    state(row.id, step + '_sending');
    try {
      const record = await api(path, 'POST', body);
      checkedId(record);
      return record;
    } catch (error) {
      // Rate limiting and documented client rejections did not accept the requested write.
      if ([400, 401, 403, 404, 405, 413, 415, 422, 429].includes(error.status)) state(row.id, 'queued');
      throw error;
    }
  }

  async function deliver(id) {
    let row = byId(id);
    const input = JSON.parse(row.payload);
    const title = [...(titlePrefix + input.title)].slice(0, 150).join('') + ' [' + id + ']';
    const marker = 'Website reference: ' + id;
    if (!row.person) {
      const person = await findPerson(row, input) || await write(row, 'person', '/api/v2/persons', {
        name: input.name, emails: [{value: input.email, primary: true}], phones: [{value: input.phone, primary: true}]
      });
      const org = person.org_id ?? person.organization?.id ?? null;
      const orgId = typeof org === 'object' && org !== null ? org.value : org;
      db.prepare("UPDATE enquiry_queue SET person=?, org=?, state='queued', attempts=0 WHERE id=?").run(checkedId(person), isId(orgId) ? orgId : null, id);
      row = byId(id);
    }
    if (!row.deal) {
      let deal;
      if (row.state === 'deal_sending') {
        const matches = await search('/api/v2/deals/search', {term: title, fields: 'title', person_id: String(row.person)});
        const exact = matches.filter(item => item.title === title);
        if (exact.length > 1) throw new ReviewRequired('Multiple matching CRM deals');
        if (!exact.length) throw Error('CRM deal write still unconfirmed');
        deal = exact[0];
      } else {
        const customFields = {...routing[input.type]?.custom_fields};
        for (const [label, value] of input.lines) {
          if (fieldMapping[label] && value) customFields[fieldMapping[label]] = label === 'Page' ? [...value].slice(0, 255).join('') : value;
        }
        deal = await write(row, 'deal', '/api/v2/deals', {
          ...routing[input.type], ...(Object.keys(customFields).length ? {custom_fields: customFields} : {}),
          title, person_id: row.person, ...(row.org ? {org_id: row.org} : {}), origin_id: id
        });
      }
      db.prepare("UPDATE enquiry_queue SET deal=?, state='queued', attempts=0 WHERE id=?").run(checkedId(deal), id);
      row = byId(id);
    }
    if (row.state === 'note_sending') {
      const notes = await api('/api/v1/notes?deal_id=' + row.deal + '&limit=100');
      if (!Array.isArray(notes)) throw Error('Invalid CRM notes response');
      const matches = notes.filter(note => typeof note.content === 'string' && note.content.includes(marker));
      if (matches.length > 1) throw new ReviewRequired('Multiple matching CRM notes');
      if (!matches.length) throw Error('CRM note write still unconfirmed');
    } else {
      const lines = [...input.lines, ['Callback phone', input.phone]];
      const content = lines.filter(([, value]) => value).map(([label, value]) =>
        '<p><strong>' + escape(label) + ':</strong> ' + escape(value).replace(/\n/g, '<br>') + '</p>').join('');
      await write(row, 'note', '/api/v1/notes', {deal_id: row.deal, content: content + '<p>' + marker + '</p>'});
    }
    db.prepare("UPDATE enquiry_queue SET state='complete', payload=NULL, next_attempt=NULL, finished=? WHERE id=? OR duplicate_of=?").run(now(), id, id);
  }

  function runOnce() {
    if (busy) return busy;
    if (stopping) return Promise.resolve();
    busy = (async () => {
      const time = now();
      if (time >= nextCleanup) {
        db.prepare('DELETE FROM enquiry_queue WHERE finished<?').run(time - retentionDays * DAY);
        nextCleanup = time + 3600000;
      }
      if (time < pausedUntil) return;
      const row = db.prepare('SELECT id FROM enquiry_queue WHERE next_attempt<=? ORDER BY next_attempt, created LIMIT 1').get(time);
      if (!row) return;
      try {
        await deliver(row.id);
      } catch (error) {
        const attempts = byId(row.id).attempts + 1;
        const denied = error.status >= 400 && error.status < 500 && ![408, 425, 429].includes(error.status);
        const review = error instanceof ReviewRequired || denied || attempts >= 8;
        const delay = Math.min(3600000, 30000 * 2 ** (attempts - 1));
        const retryAt = Math.max(time + delay, Number.isFinite(error.retryAt) ? error.retryAt : 0);
        if (error.status === 429) pausedUntil = retryAt;
        db.prepare('UPDATE enquiry_queue SET attempts=?, next_attempt=? WHERE id=?').run(attempts, review ? null : retryAt, row.id);
        logger.error('Enquiry ' + row.id + (review ? ' requires review' : ' retry scheduled') + (error.status ? ' (CRM HTTP ' + error.status + ')' : ''));
      }
    })().catch(() => logger.error('Enquiry worker could not access its database')).finally(() => { busy = null; });
    return busy;
  }

  function checkDatabase() {
    // A write transaction checks the schema and that the connection can acquire a write lock.
    db.exec('BEGIN IMMEDIATE');
    try { db.prepare('SELECT id, payload, next_attempt, duplicate_of FROM enquiry_queue LIMIT 1').get(); }
    finally { db.exec('ROLLBACK'); }
  }

  async function checkRouting() {
    const me = await api('/api/v1/users/me');
    if (!isId(me.id) || me.company_domain !== new URL(apiOrigin).hostname.split('.')[0]) throw Error('Wrong CRM tenant');
    for (const route of new Map(Object.values(routing).map(route => [JSON.stringify(route), route])).values()) {
      if (route.stage_id) {
        const stage = await api('/api/v2/stages/' + route.stage_id);
        if (checkedId(stage) !== route.stage_id || (route.pipeline_id && stage.pipeline_id !== route.pipeline_id)) throw Error('Invalid CRM stage');
      }
      if (route.owner_id) {
        const owner = await api('/api/v1/users/' + route.owner_id);
        if (checkedId(owner) !== route.owner_id || owner.active_flag !== true) throw Error('Inactive CRM owner');
      }
    }
  }

  async function handle(req, res) {
    const reply = (status, data) => {
      res.writeHead(status, {'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'});
      res.end(JSON.stringify(data));
    };
    if (req.method === 'GET' && ['/healthz', '/readyz'].includes(req.url)) {
      checkDatabase();
      if (req.url === '/readyz') await checkRouting();
      return reply(200, {ok: true, release});
    }
    if (req.method !== 'POST' || req.url !== '/api/enquiries') return reply(404, {code: 'not_found'});
    if (stopping) return reply(503, {code: 'unavailable'});
    if (req.headers.origin !== origin || !/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) return reply(403, {code: 'forbidden'});
    if (intake >= 32) return reply(503, {code: 'unavailable'});
    intake++;
    try {
      const id = req.headers['idempotency-key']?.toLowerCase();
      if (!UUID.test(id ?? '')) return reply(400, {code: 'invalid_key'});
      const time = now();
      if (time >= rateWindow + 600000) { rateWindow = time; rates.clear(); }
      const ip = req.headers['x-real-ip'] || req.socket.remoteAddress;
      if (!rates.has(ip) && rates.size >= 4096) return reply(429, {code: 'rate_limited'});
      rates.set(ip, (rates.get(ip) ?? 0) + 1);
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > MAX_BODY) {
          res.setHeader('Connection', 'close');
          reply(413, {code: 'too_large'});
          break;
        }
        chunks.push(chunk);
      }
      if (size > MAX_BODY) return;
      const raw = Buffer.concat(chunks).toString('utf8');
      let input;
      try { input = validate(JSON.parse(raw), origin); }
      catch { return reply(400, {code: 'invalid_form'}); }
      const accepted = reference => reply(202, {accepted: true, reference});
      if (input.spam) return reply(400, {code: 'invalid_form'});
      const payload = JSON.stringify(input);
      const hash = digest(payload);
      const existing = byId(id);
      if (existing) return existing.hash === hash ? accepted(existing.duplicate_of ?? id) : reply(409, {code: 'key_conflict'});
      if (legacy) {
        const old = db.prepare('SELECT hash, state FROM submissions WHERE id=?').get(id);
        if (old) return old.hash === digest(raw) && old.state === 'complete' ? accepted(id) : reply(409, {code: 'key_conflict'});
      }
      if (rates.get(ip) > 30) return reply(429, {code: 'rate_limited'});
      const pending = db.prepare('SELECT id FROM enquiry_queue WHERE hash=? AND payload IS NOT NULL LIMIT 1').get(hash);
      if (pending) {
        if (db.prepare('SELECT COUNT(*) AS count FROM enquiry_queue WHERE duplicate_of=?').get(pending.id).count >= 20) return reply(429, {code: 'rate_limited'});
        db.prepare("INSERT INTO enquiry_queue (id,hash,state,created,duplicate_of) VALUES (?,?,'duplicate',?,?)").run(id, hash, time, pending.id);
        return accepted(pending.id);
      }
      if (db.prepare('SELECT COUNT(*) AS count FROM enquiry_queue WHERE payload IS NOT NULL').get().count >= capacity) return reply(503, {code: 'unavailable'});
      db.prepare("INSERT INTO enquiry_queue (id,hash,email_hash,payload,state,created,next_attempt) VALUES (?,?,?,?,'queued',?,?)").run(id, hash, digest(input.email), payload, time, time);
      return accepted(id);
    } finally { intake--; }
  }

  const server = http.createServer({requestTimeout: 20000, headersTimeout: 10000}, (req, res) => {
    handle(req, res).catch(() => {
      if (req.destroyed && !req.complete) return;
      logger.error('Enquiry request or readiness check failed');
      if (!res.headersSent) res.writeHead(503, {'Content-Type': 'application/json', 'Cache-Control': 'no-store'}).end('{"code":"unavailable"}');
    });
  });
  return {server, db, runOnce, async drain() { stopping = true; await busy; }};
}
