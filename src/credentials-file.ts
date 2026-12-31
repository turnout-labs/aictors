// The file behind the Studio's secrets: `~/.aictors/credentials.json`
// (mode 0600, in a 0700 folder), never the project's `.aictors/`, never a
// log and never the page. It holds the person's model connection (read only by
// credentials.ts) and their Backsaw sign-in (read only by account.ts). This
// module only reads and writes the file: it knows nothing of models, keys or
// tokens (test/no-model.test.ts).

import { randomUUID } from 'node:crypto';
import { closeSync, openSync, readFileSync, rmSync, statSync, writeSync } from 'node:fs';
import { mkdir, readFile, rename, rm, utimes, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';

const CredentialsSchema = z
  .object({
    /** The model connection: credentials.ts parses it. */
    connection: z.unknown().optional(),
    /** The Backsaw sign-in: account.ts parses it. */
    backsaw: z.unknown().optional(),
  })
  .loose();
export type Credentials = z.infer<typeof CredentialsSchema>;

export const aictorsHome = (): string => process.env.AICTORS_HOME || join(homedir(), '.aictors');
const credentialsFile = () => join(aictorsHome(), 'credentials.json');

export async function readCredentials(): Promise<Credentials> {
  const raw = await readFile(credentialsFile(), 'utf8').catch(() => null);
  if (!raw) return {};
  try {
    const parsed = CredentialsSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : {};
  } catch {
    return {};
  }
}

/** Written whole, 0600 from the start, in a 0700 folder. */
export async function writeCredentials(credentials: Credentials): Promise<void> {
  const home = aictorsHome();
  await mkdir(home, { recursive: true, mode: 0o700 });
  const file = credentialsFile();
  const tmp = `${file}.${randomUUID()}.tmp`;
  try {
    await writeFile(tmp, `${JSON.stringify(credentials, null, 2)}\n`, { mode: 0o600 });
    await rename(tmp, file);
  } catch (err) {
    // It may hold every secret there is: never leave one behind.
    await rm(tmp, { force: true }).catch(() => {});
    throw err;
  }
}

/** A holder says it is alive this often, so a lock may be held for any time. */
const HEARTBEAT_MS = 2_000;
/** A lock silent for this long was left by a process that ended. */
const STALE_LOCK_MS = 20_000;

const codeOf = (err: unknown) => (err as NodeJS.ErrnoException).code;

/** Make a lock file, whole or not at all. False when there is one already. */
function claim(path: string, owner: string): boolean {
  let fd: number;
  try {
    fd = openSync(path, 'wx', 0o600);
  } catch (err) {
    // Windows says EPERM while the last holder's file is still being removed.
    if (codeOf(err) === 'EEXIST') return false;
    if (process.platform === 'win32' && codeOf(err) === 'EPERM') return false;
    throw err;
  }
  try {
    writeSync(fd, owner);
  } catch (err) {
    rmSync(path, { force: true });
    throw err;
  } finally {
    closeSync(fd);
  }
  return true;
}

function isStale(path: string): boolean {
  const held = statSync(path, { throwIfNoEntry: false });
  return held !== undefined && Date.now() - held.mtimeMs > STALE_LOCK_MS;
}

/**
 * Remove a lock that may no longer be its holder's, if `should` still says so.
 * Only one process at a time may: `<lock>.break` is made first, and the lock is
 * looked at again under it, so a lock made since is never the one removed. All
 * of it runs without a pause, so only a process killed inside it leaves the
 * `.break` file, which the next one clears once it is stale.
 */
function breakLock(lock: string, should: () => boolean): void {
  const breaking = `${lock}.break`;
  if (!claim(breaking, '')) {
    if (isStale(breaking)) rmSync(breaking, { force: true });
    return;
  }
  try {
    if (should()) rmSync(lock, { force: true });
  } finally {
    rmSync(breaking, { force: true });
  }
}

/** Never throws: the work is done, and a lock left behind goes stale. */
function release(lock: string, mine: string, beat: number): void {
  const isMine = () => {
    try {
      return readFileSync(lock, 'utf8') === mine;
    } catch {
      return false;
    }
  };
  try {
    // Silent for too long (the computer slept), it may have been taken over.
    if (Date.now() - beat > STALE_LOCK_MS / 2) breakLock(lock, isMine);
    else if (isMine()) rmSync(lock, { force: true });
  } catch {
    // Left to go stale.
  }
}

/**
 * Do `work` while no other Aictors process does the same: Studio and the CLI
 * share this folder. The lock is a file made only if there is none. A process
 * that sleeps longer than the stale limit while holding one can wake to find it
 * taken, so work under a lock looks again before it writes.
 */
export async function withLock<T>(name: string, work: () => Promise<T>): Promise<T> {
  const home = aictorsHome();
  const lock = join(home, `${name}.lock`);
  const mine = randomUUID();
  const giveUp = Date.now() + STALE_LOCK_MS + 5_000;
  try {
    await mkdir(home, { recursive: true, mode: 0o700 });
    while (!claim(lock, mine)) {
      if (Date.now() > giveUp) {
        throw new Error(
          'Another Aictors process is busy with your settings. Try again in a moment.'
        );
      }
      if (isStale(lock)) breakLock(lock, () => isStale(lock));
      await new Promise((ok) => setTimeout(ok, 20 + Math.random() * 30));
    }
  } catch (err) {
    throw codeOf(err) ? notSaved(err) : err;
  }
  let beat = Date.now();
  const heart = setInterval(() => {
    // Not after a sleep: the lock may be another's by now.
    if (Date.now() - beat > STALE_LOCK_MS / 2) return;
    beat = Date.now();
    void utimes(lock, new Date(), new Date()).catch(() => {});
  }, HEARTBEAT_MS);
  heart.unref();
  try {
    return await work();
  } finally {
    clearInterval(heart);
    release(lock, mine, beat);
  }
}

const notSaved = (cause: unknown) =>
  new Error(
    `Aictors could not save to ${aictorsHome()}. Check that you can write to that folder and that the disk is not full.`,
    { cause }
  );

/** Read, change and write as one step, so two saves at once keep each other's part. */
export function updateCredentials(
  change: (current: Credentials) => Credentials
): Promise<Credentials> {
  return withLock('credentials', async () => {
    const next = change(await readCredentials());
    await writeCredentials(next).catch((err) => {
      throw notSaved(err);
    });
    return next;
  });
}

export async function forgetCredentials(): Promise<void> {
  await rm(credentialsFile(), { force: true });
}
