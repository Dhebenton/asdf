import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import http from 'node:http';
import { createApp } from './app.mjs';

const origin = 'https://example.test';
const apiOrigin = 'https://tenant.pipedrive.com';
const contact = {type:'contact',payload:{name:'Jane Doe',email:'jane@example.test',phone:'123456',message:'Hello <team>',pageURL:origin+'/contact?secret=hidden#private'}};
const equipment = {type:'equipment',payload:{product:{name:'Tractor',slug:'tractor'},attachments:[{key:'a',name:'Bucket'}],customer:{firstName:'Jane',lastName:'Doe',email:'jane@example.test',phone:'123456',purchasingFor:'business',payment:'cash',message:'Hello'},pagePath:'/product'}};
const ok = data => new Response(JSON.stringify({success:true,data}));
const method = (call, expected) => call.opts.method === expected;
function standard(call) {
  if (call.path === '/api/v2/persons/search') return ok({items:[]});
  if (call.path === '/api/v2/persons') return ok({id:11});
  if (call.path === '/api/v2/deals') return ok({id:22});
  if (call.path === '/api/v1/notes') return ok({id:33});
  throw Error('Unexpected mocked API call: ' + call.path);
}

async function fixture(t, handler = standard, options = {}) {
  const calls = [];
  let time = Date.now();
  const app = createApp({
    token:'test-token', origin, apiOrigin, dbPath:':memory:', retentionDays:2, now:() => time,
    logger:{error() {}}, routing:{contact:{pipeline_id:2,stage_id:3,owner_id:4}}, ...options,
    fetcher:async (url, opts) => {
      const parsed = new URL(url);
      assert.equal(parsed.origin, apiOrigin);
      assert.equal(opts.redirect,'error');
      const call = {path:parsed.pathname, params:parsed.searchParams, opts, body:opts.body && JSON.parse(opts.body)};
      calls.push(call);
      return handler(call);
    }
  });
  await new Promise(resolve => app.server.listen(0,'127.0.0.1',resolve));
  const base = 'http://127.0.0.1:' + app.server.address().port;
  const headers = (key, extra) => ({origin,'content-type':'application/json','idempotency-key':key,...extra});
  const send = (body,key=randomUUID(),extra={}) => fetch(base+'/api/enquiries',{method:'POST',headers:headers(key,extra),body:JSON.stringify(body)});
  const get = id => app.db.prepare('SELECT * FROM enquiry_queue WHERE id=?').get(id);
  const close = async () => {
    if (!app.server.listening) return;
    await app.drain();
    await new Promise(resolve => app.server.close(resolve));
    app.db.close();
  };
  t.after(close);
  return {app,calls,base,send,get,close,headers,advance:ms => { time += ms; }};
}

test('capture acknowledges durable intake, then delivers once and removes the payload', async t => {
  const {app, calls, send, get} = await fixture(t);
  const key = randomUUID();
  const response = await send(contact,key);
  assert.equal(response.status,202);
  assert.deepEqual(await response.json(),{accepted:true,reference:key});
  assert.equal(calls.length,0);
  assert.equal(get(key).state,'queued');
  await app.runOnce();
  assert.equal((await send(contact,key)).status,202);
  assert.equal((await send(equipment,key)).status,409);
  assert.equal(calls.length,4);
  assert.deepEqual(calls[2].body,{title:'Website enquiry ['+key+']',person_id:11,pipeline_id:2,stage_id:3,owner_id:4,origin_id:key});
  const note = calls[3].body.content;
  assert.match(note,/&lt;team&gt;/);
  assert.match(note,/\/contact/);
  assert.doesNotMatch(note,/secret|private|Jane Doe|jane@example/);
  assert.equal(get(key).payload,null);
});

test('equipment reuses organisation and preserves selected options', async t => {
  const {app,calls,send} = await fixture(t, call => call.path.endsWith('/search') ?
    ok({items:[{item:{id:9,emails:['jane@example.test'],organization:{id:8}}}]}) : standard(call));
  assert.equal((await send(equipment)).status,202);
  await app.runOnce();
  assert.equal(calls.length,3);
  assert.equal(calls[1].body.org_id,8);
  assert.match(calls[2].body.content,/Bucket/);
  assert.match(calls[2].body.content,/business/);
});

test('both forms leave Pipedrive routing and visibility defaults unset', async t => {
  const {app, calls, send} = await fixture(t, standard, {routing:{}});
  const second = {...equipment, payload:{...equipment.payload, customer:{...equipment.payload.customer, email:'other@example.test'}}};
  for (const submission of [contact, second]) {
    await send(submission);
    await app.runOnce();
  }
  const deals = calls.filter(call => call.path === '/api/v2/deals');
  assert.equal(deals.length, 2);
  for (const deal of deals) {
    for (const field of ['pipeline_id', 'stage_id', 'owner_id', 'visible_to']) {
      assert.equal(Object.hasOwn(deal.body, field), false);
    }
  }
});

test('equipment maps form type and existing enquiry fields to the deal', async t => {
  const fieldMapping = {'Message':'message-key', 'Page':'page-key', 'Selected attachments':'attachments-key', 'Purchasing for':'purchasing-key', 'Payment':'payment-key'};
  const routing = {equipment:{custom_fields:{'type-key':'Product Enquiry'}}};
  const {app, calls, send} = await fixture(t, standard, {fieldMapping, routing});
  await send(equipment);
  await app.runOnce();
  const deal = calls.find(call => call.path === '/api/v2/deals');
  assert.deepEqual(deal.body.custom_fields, {
    'type-key':'Product Enquiry', 'message-key':'Hello', 'page-key':'/product',
    'attachments-key':'Bucket', 'purchasing-key':'business', 'payment-key':'cash'
  });
});

test('contact maps form type, message and page to the deal', async t => {
  const fieldMapping = {'Message':'message-key', 'Page':'page-key'};
  const routing = {contact:{custom_fields:{'type-key':'Contact Form'}}};
  const {app, calls, send} = await fixture(t, standard, {fieldMapping, routing});
  await send(contact);
  await app.runOnce();
  const deal = calls.find(call => call.path === '/api/v2/deals');
  assert.deepEqual(deal.body.custom_fields, {
    'type-key':'Contact Form', 'message-key':'Hello <team>', 'page-key':'/contact'
  });
});

test('staging prefix is included in the deal title', async t => {
  const {app, calls, send} = await fixture(t, standard, {titlePrefix:'[TEST] '});
  await send(contact);
  await app.runOnce();
  assert.match(calls.find(call => call.path === '/api/v2/deals').body.title, /^\[TEST\] Website enquiry /);
});

test('a rate-limited note is retried and a fresh key for the same pending enquiry does not create another deal', async t => {
  let notes = 0;
  const {app,calls,send,get,advance} = await fixture(t, call => call.path === '/api/v1/notes' && ++notes === 1 ?
    new Response('',{status:429,headers:{'retry-after':'90'}}) : standard(call));
  const key = randomUUID();
  await send(contact,key);
  await app.runOnce();
  assert.equal(get(key).state,'queued');
  assert.equal(get(key).deal,22);
  const newKey = randomUUID();
  assert.equal((await (await send(contact,newKey)).json()).reference,key);
  advance(89000);
  await app.runOnce();
  assert.equal(notes,1);
  advance(2000);
  await app.runOnce();
  assert.equal(get(key).state,'complete');
  assert.equal(get(newKey).state,'complete');
  assert.equal((await (await send(contact,newKey)).json()).reference,key);
  assert.equal(notes,2);
  assert.equal(calls.filter(call => call.path === '/api/v2/deals').length,1);
});

test('distinct simultaneous enquiries for a new email use one person even before CRM search catches up', async t => {
  const {app,calls,send} = await fixture(t, call => call.path === '/api/v2/persons/11' ?
    ok({id:11,emails:[{value:'jane@example.test'}]}) : standard(call));
  const responses = await Promise.all([send(contact),send({...contact,payload:{...contact.payload,message:'A separate enquiry'}})]);
  assert.deepEqual(responses.map(r => r.status),[202,202]);
  await Promise.all([app.runOnce(),app.runOnce()]);
  await app.runOnce();
  assert.equal(calls.filter(call => call.path === '/api/v2/persons' && method(call,'POST')).length,1);
  assert.equal(calls.filter(call => call.path === '/api/v2/deals').length,2);
});

test('an uncertain deal and note are reconciled by reference rather than created again', async t => {
  let title;
  let note;
  let searchable = false;
  const {app,send,calls,get,advance} = await fixture(t, call => {
    if (call.path === '/api/v2/deals') { title = call.body.title; throw Error('Response lost'); }
    if (call.path === '/api/v2/deals/search') return ok({items:searchable ? [{item:{id:22,title}}] : []});
    if (call.path === '/api/v1/notes' && method(call,'POST')) { note = call.body.content; throw Error('Response lost'); }
    if (call.path === '/api/v1/notes') return ok([{id:33,content:note}]);
    return standard(call);
  });
  const key = randomUUID();
  await send(contact,key);
  await app.runOnce();
  assert.equal(get(key).state,'deal_sending');
  advance(31000);
  await app.runOnce();
  assert.equal(get(key).state,'deal_sending');
  searchable = true;
  advance(62000);
  await app.runOnce();
  assert.equal(get(key).state,'note_sending');
  advance(31000);
  await app.runOnce();
  assert.equal(get(key).state,'complete');
  for (const path of ['/api/v2/deals','/api/v1/notes']) assert.equal(calls.filter(call => call.path === path && method(call,'POST')).length,1);
});

test('an accepted submission survives process replacement before delivery', async t => {
  const directory = await mkdtemp(join(tmpdir(),'etr-queue-'));
  const options = {dbPath:join(directory,'queue.sqlite')};
  let first, second;
  try {
    first = await fixture(t,standard,options);
    const id = randomUUID();
    assert.equal((await first.send(contact,id)).status,202);
    await first.close();
    second = await fixture(t,standard,options);
    await second.app.runOnce();
    assert.equal(second.get(id).state,'complete');
  } finally {
    await first?.close();
    await second?.close();
    await rm(directory,{recursive:true,force:true});
  }
});

test('health fails for a missing queue table and database errors do not terminate the server', async t => {
  const {app,send,base} = await fixture(t);
  assert.equal((await fetch(base+'/healthz')).status,200);
  app.db.exec('DROP TABLE enquiry_queue');
  assert.equal((await fetch(base+'/healthz')).status,503);
  assert.equal((await send(contact)).status,503);
  assert.equal((await fetch(base+'/healthz')).status,503);
});

test('readiness rejects wrong tenant and mismatched stage, then accepts valid settings', async t => {
  let company = 'other';
  let pipeline_id = 99;
  const {base} = await fixture(t, call => {
    if (call.path === '/api/v1/users/me') return ok({id:1,company_domain:company});
    if (call.path === '/api/v2/stages/3') return ok({id:3,pipeline_id});
    if (call.path === '/api/v1/users/4') return ok({id:4,active_flag:true});
    throw Error('Unexpected readiness request');
  });
  assert.equal((await fetch(base+'/readyz')).status,503);
  company = 'tenant';
  assert.equal((await fetch(base+'/readyz')).status,503);
  pipeline_id = 2;
  assert.equal((await fetch(base+'/readyz')).status,200);
});

test('validation, origin, queue capacity and honeypot', async t => {
  const {send} = await fixture(t,standard,{capacity:1});
  assert.equal((await send({...contact,payload:{...contact.payload,email:'bad'}})).status,400);
  assert.equal((await send(contact,randomUUID(),{origin:'https://evil.test'})).status,403);
  assert.equal((await send({...contact,website:'spam'})).status,400);
  assert.equal((await send(contact)).status,202);
  assert.equal((await send(equipment)).status,503);
});

test('split UTF-8 bytes survive intake without corruption', async t => {
  const {app,calls,base,headers} = await fixture(t);
  const key = randomUUID();
  const raw = Buffer.from(JSON.stringify({...contact,payload:{...contact.payload,message:'Töö / Привет'}}));
  const split = raw.indexOf(Buffer.from('ö')) + 1;
  const status = await new Promise((resolve,reject) => {
    const req = http.request(base+'/api/enquiries',{method:'POST',headers:headers(key)},res => { res.resume(); resolve(res.statusCode); });
    req.on('error',reject);
    req.write(raw.subarray(0,split));
    setTimeout(() => req.end(raw.subarray(split)),10);
  });
  assert.equal(status,202);
  await app.runOnce();
  assert.match(calls.at(-1).body.content,/Töö \/ Привет/);
});
