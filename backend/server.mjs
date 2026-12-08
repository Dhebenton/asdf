import { readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from './app.mjs';

const [command, dbPath, id, step] = process.argv.slice(2);
if (command) {
  if (!['status', 'reconcile', 'confirm-absent', 'forget'].includes(command) || !dbPath?.startsWith('/') ||
      (command !== 'status' && !/^[0-9a-f-]{36}$/.test(id ?? ''))) throw Error('Invalid maintenance arguments');
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA busy_timeout=1000; PRAGMA secure_delete=ON');
  if (command === 'status') {
    console.table(db.prepare("SELECT CASE WHEN next_attempt IS NULL THEN 'held' ELSE 'scheduled' END AS status, COUNT(*) AS count, datetime(MIN(created)/1000,'unixepoch') AS oldest FROM enquiry_queue WHERE payload IS NOT NULL GROUP BY status").all());
    console.table(db.prepare("SELECT id, state, person, deal, attempts, datetime(created/1000,'unixepoch') AS received FROM enquiry_queue WHERE payload IS NOT NULL AND next_attempt IS NULL").all());
  } else if (command === 'forget') {
    const row = db.prepare('SELECT duplicate_of FROM enquiry_queue WHERE id=?').get(id);
    const ref = row?.duplicate_of ?? id;
    db.prepare('DELETE FROM enquiry_queue WHERE id=? OR duplicate_of=?').run(ref, ref);
  } else {
    const row = db.prepare('SELECT state FROM enquiry_queue WHERE id=? AND payload IS NOT NULL AND next_attempt IS NULL').get(id);
    if (!row) throw Error('No held enquiry for this reference');
    if (command === 'confirm-absent' && !(['person', 'deal', 'note'].includes(step) && row.state === step + '_sending')) throw Error('Confirmed step does not match held state');
    db.prepare('UPDATE enquiry_queue SET state=?, attempts=0, next_attempt=? WHERE id=?').run(command === 'reconcile' ? row.state : 'queued', Date.now(), id);
  }
  db.close();
} else {
  const env = process.env;
  const ids = {PIPELINE_ID:'pipeline_id', STAGE_ID:'stage_id', OWNER_ID:'owner_id', VISIBLE_TO:'visible_to', CHANNEL:'channel'};
  const routing = Object.fromEntries(['contact', 'equipment'].map(type => {
    const prefix = 'PIPEDRIVE_' + type.toUpperCase() + '_';
    const route = {};
    for (const [setting, field] of Object.entries(ids)) {
      const raw = env[prefix + setting] || env['PIPEDRIVE_' + setting];
      if (!raw) continue;
      const number = Number(raw);
      if (!/^[1-9]\d*$/.test(raw) || !Number.isSafeInteger(number)) throw Error('Invalid Pipedrive setting: ' + setting);
      route[field] = number;
    }
    const labelIds = env[prefix + 'LABEL_IDS'] || env.PIPEDRIVE_LABEL_IDS;
    if (labelIds) {
      route.label_ids = labelIds.split(',').map(Number);
      if (!route.label_ids.every(n => Number.isSafeInteger(n) && n > 0)) throw Error('Invalid Pipedrive label IDs');
    }
    const channelId = env[prefix + 'CHANNEL_ID'] || env.PIPEDRIVE_CHANNEL_ID;
    if (channelId) route.channel_id = channelId;
    const typeField = env.PIPEDRIVE_FORM_TYPE_FIELD;
    if (typeField) {
      if (!/^[a-f0-9]{40}$/.test(typeField) || !env[prefix + 'FORM_TYPE_VALUE']) throw Error('Invalid form type field settings');
      route.custom_fields = {[typeField]: env[prefix + 'FORM_TYPE_VALUE']};
    }
    return [type, route];
  }));
  const token = env.CREDENTIALS_DIRECTORY ? readFileSync(join(env.CREDENTIALS_DIRECTORY, 'pipedrive-token'), 'utf8').trim() : env.PIPEDRIVE_API_TOKEN;
  const fieldMapping = {};
  for (const [setting, label] of Object.entries({MESSAGE:'Message', PAGE:'Page', ATTACHMENTS:'Selected attachments', PURCHASING_FOR:'Purchasing for', PAYMENT:'Payment'})) {
    const key = env['PIPEDRIVE_FIELD_' + setting];
    if (key && !/^[a-f0-9]{40}$/.test(key)) throw Error('Invalid Pipedrive field key: ' + setting);
    if (key) fieldMapping[label] = key;
  }
  const { server, db, runOnce, drain } = createApp({
    token, apiOrigin: env.PIPEDRIVE_API_ORIGIN, origin: env.SITE_ORIGIN, dbPath: env.DB_PATH,
    routing, fieldMapping, titlePrefix: env.DEAL_TITLE_PREFIX ? env.DEAL_TITLE_PREFIX + ' ' : '',
    retentionDays: Number(env.ENQUIRY_RECEIPT_RETENTION_DAYS), release: basename(fileURLToPath(new URL('../', import.meta.url)))
  });
  const port = Number(env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid PORT');
  const timer = setInterval(runOnce, 1000);
  server.listen(port, '127.0.0.1', () => console.log('Enquiry service listening on localhost'));
  let shutdown;
  for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => {
    shutdown ??= (async () => {
      clearInterval(timer);
      await Promise.all([drain(), new Promise(resolve => server.close(resolve))]);
      db.close();
    })().catch(() => { process.exitCode = 1; });
  });
}
