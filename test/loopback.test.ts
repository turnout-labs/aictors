import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { browserLogin } from '../src/loopback.ts';

test('login rejects unrelated callbacks and binds the code to the initiating CLI', async () => {
  let start!: (link: string) => void;
  const link = new Promise<string>((resolve) => {
    start = resolve;
  });
  let exchange: URLSearchParams | undefined;
  const done = browserLogin('https://example.org/login', start, async (body) => {
    exchange = body;
  });
  const params = new URL(await link).searchParams;
  const redirect = params.get('redirect_uri')!;
  assert.equal(new URL(redirect).hostname, '127.0.0.1');
  assert.equal((await fetch(redirect + '?state=wrong&code=test')).status, 400);
  assert.equal((await fetch(redirect + '?state=' + params.get('state') + '&code=ok')).status, 200);
  await done;
  assert.equal(exchange?.get('code'), 'ok');
  assert.equal(exchange?.get('redirect_uri'), redirect);
  assert.equal(
    createHash('sha256').update(exchange!.get('code_verifier')!).digest('base64url'),
    params.get('code_challenge')
  );
});
