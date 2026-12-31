// Make an API token for the cloud service:
//   pnpm cloud:token <workspace> [name]
// Prints the token, which is not kept anywhere, and the command that adds its
// hash to the service's database.

import { createHash, randomBytes } from 'node:crypto';

const [workspace, name = 'default'] = process.argv.slice(2);
const slug = /^[a-z0-9][a-z0-9-]{0,62}$/;
if (!slug.test(workspace ?? '') || !slug.test(name)) {
  console.error(
    'Usage: pnpm cloud:token <workspace> [name], in lowercase letters, digits and hyphens.'
  );
  process.exit(1);
}
const token = `aic_${randomBytes(32).toString('base64url')}`;
const hash = createHash('sha256').update(token).digest('hex');
const sql = `INSERT INTO tokens (hash, workspace, name, created_at) VALUES ('${hash}', '${workspace}', '${name}', '${new Date().toISOString()}')`;
console.log(`Token for ${workspace}, shown once:

  ${token}

Add it to the service (--local instead of --remote for pnpm cloud:dev):

  pnpm exec wrangler d1 execute DB --remote --config cloud/wrangler.jsonc --command "${sql}"`);
