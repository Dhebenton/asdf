import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../form-client.js',import.meta.url),'utf8');

function load(storage, fetch) {
  const window = {};
  runInNewContext(source,{
    window, fetch, AbortSignal, crypto:{randomUUID},
    document:{querySelectorAll:() => [],querySelector:() => null,documentElement:{lang:'en'}},
    sessionStorage:{getItem:key => storage.get(key),setItem:(key,value) => storage.set(key,value),removeItem:key => storage.delete(key)}
  });
  return window.ETRForms;
}

test('HTML 200 cannot mark submission successful; reload reuses the same key without storing the payload', async () => {
  const storage = new Map();
  let first;
  const payload = {message:'Sensitive form data'};
  const client = load(storage, async (_, options) => {
    first = options.headers['Idempotency-Key'];
    return new Response('<html>Website fallback</html>', {headers:{'content-type':'text/html'}});
  });
  await assert.rejects(client.submit('contact',payload),{code:'unavailable'});
  assert.deepEqual([...storage.values()],[first]);
  const reloaded = load(storage, async (_, options) => {
    assert.equal(options.headers['Idempotency-Key'],first);
    assert.equal(options.redirect,'error');
    return Response.json({accepted:true,reference:first},{status:202});
  });
  assert.equal(await reloaded.submit('contact',payload),first);
  assert.equal(storage.size,0);
});

test('an invalid JSON acknowledgement cannot clear the retry key', async () => {
  const storage = new Map();
  const client = load(storage, async () => Response.json({accepted:true,reference:'wrong'},{status:202}));
  await assert.rejects(client.submit('equipment',{}),{code:'unavailable'});
  assert.equal(storage.size,1);
});
