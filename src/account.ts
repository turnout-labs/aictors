import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { aictorsHome } from './credentials-file.ts';
import { browserLogin } from './loopback.ts';
import { openBrowser } from './open-browser.ts';

const endpoint = 'https://app.stuntdouble.io/oauth/turnout';
const identity = z.object({
  sub: z.string().uuid(),
  email: z.string().email(),
  email_verified: z.literal(true),
});

export async function account(command: 'login' | 'logout' | 'whoami'): Promise<string> {
  const file = join(aictorsHome(), 'account.json');
  if (command === 'logout') {
    await rm(file, { force: true });
    return 'Local account forgotten.';
  }
  if (command === 'login') {
    await browserLogin(
      endpoint,
      (link) => {
        console.error('Continue in your browser: ' + link);
        openBrowser(link);
      },
      async (body) => {
        const response = await fetch(endpoint + '/exchange', {
          method: 'POST',
          body,
          redirect: 'error',
          signal: AbortSignal.timeout(15000),
        });
        const profile = identity.safeParse(response.ok ? await response.json() : null);
        if (!profile.success) throw new Error('Could not verify your Turnout Labs account.');
        await mkdir(aictorsHome(), { recursive: true, mode: 0o700 });
        const tmp = file + '.' + crypto.randomUUID();
        await writeFile(tmp, JSON.stringify(profile.data), { flag: 'wx', mode: 0o600 });
        await rename(tmp, file);
      }
    );
  }
  const raw = await readFile(file, 'utf8').catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return 'null';
    throw error;
  });
  const profile = identity.safeParse(JSON.parse(raw));
  return profile.success ? 'Last verified account: ' + profile.data.email : 'No account saved.';
}
