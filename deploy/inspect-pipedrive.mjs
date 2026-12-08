import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';

const token = readFileSync('/etc/etr-enquiries/staging.token', 'utf8').trim();
if (!token || /[\r\n]/.test(token)) throw Error('Invalid token file');

async function get(path) {
  const response = await fetch('https://api.pipedrive.com' + path, {
    headers: {'x-api-token': token}, redirect: 'error', signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) throw Error(`Pipedrive returned HTTP ${response.status}`);
  const body = await response.json();
  if (body.success !== true) throw Error('Pipedrive request failed');
  return body;
}

async function all(path) {
  const results = [];
  let start = 0;
  while (true) {
    const body = await get(`${path}?start=${start}&limit=100`);
    if (Array.isArray(body.data)) results.push(...body.data);
    const pagination = body.additional_data?.pagination;
    if (!pagination?.more_items_in_collection) return results;
    if (!Number.isInteger(pagination.next_start) || pagination.next_start <= start) throw Error('Invalid pagination');
    start = pagination.next_start;
  }
}

try {
  if (process.argv.includes('--verify')) {
    const references = process.argv.slice(process.argv.indexOf('--verify') + 1);
    if (references.length !== 2 || references.some(id => !/^[0-9a-f-]{36}$/.test(id))) throw Error('Two valid references required');
    const db = new DatabaseSync('/var/lib/etr-enquiries-staging/submissions.sqlite', {readOnly: true});
    let incomplete = false;
    for (const id of references) {
      const row = db.prepare('SELECT state, deal FROM enquiry_queue WHERE id=?').get(id);
      if (!row?.deal || row.state !== 'complete') {
        console.log(JSON.stringify({reference:id, state:row?.state ?? 'missing'}));
        incomplete = true;
        continue;
      }
      const deal = (await get('/api/v2/deals/' + row.deal)).data;
      const notes = (await get('/api/v1/notes?deal_id=' + row.deal + '&limit=100')).data;
      console.log(JSON.stringify({reference:id, state:row.state, deal:deal.id, title:deal.title,
        pipeline_id:deal.pipeline_id, stage_id:deal.stage_id, person_id:deal.person_id,
        custom_fields:deal.custom_fields, note_count:Array.isArray(notes) ? notes.length : 0}));
    }
    db.close();
    process.exit(incomplete ? 1 : 0);
  }
  if (process.argv.includes('--stages')) {
    console.log(JSON.stringify((await all('/api/v1/stages')).filter(stage => stage.pipeline_id === 2).map(({id, name, order_nr, active_flag}) => ({id, name, order_nr, active_flag}))));
    process.exit(0);
  }
  const me = (await get('/api/v1/users/me')).data;
  console.log('Account domain:', me.company_domain);
  console.log('Pipelines:', JSON.stringify((await all('/api/v1/pipelines')).map(({id, name, active}) => ({id, name, active}))));
  console.log('Stages:', JSON.stringify((await all('/api/v1/stages')).map(({id, name, pipeline_id, active_flag}) => ({id, name, pipeline_id, active_flag}))));
  const fields = await all('/api/v1/dealFields');
  console.log('Deal fields:', JSON.stringify(fields.map(({name, key, field_type, options}) => ({name, key, field_type, options}))));
} catch (error) {
  console.error('Inspection failed:', error.message);
  process.exitCode = 1;
}
