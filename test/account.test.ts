import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { account } from '../src/account.ts';
import { readCredentials, writeCredentials } from '../src/credentials-file.ts';

test('forgetting Turnout Labs leaves the model connection alone', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'aictors-login-'));
  const before = process.env.AICTORS_HOME;
  process.env.AICTORS_HOME = home;
  t.after(async () => {
    if (before === undefined) delete process.env.AICTORS_HOME;
    else process.env.AICTORS_HOME = before;
    await rm(home, { recursive: true });
  });
  await writeCredentials({
    connection: { model: 'test' },
  });
  await writeFile(
    join(home, 'account.json'),
    JSON.stringify({ sub: crypto.randomUUID(), email: 'test@example.org', email_verified: true })
  );
  assert.match(await account('whoami'), /test@example.org/);
  await account('logout');
  assert.deepEqual(await readCredentials(), { connection: { model: 'test' } });
  assert.equal(await account('whoami'), 'No account saved.');
});
