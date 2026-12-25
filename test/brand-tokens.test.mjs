import assert from 'node:assert/strict';
import { test } from 'node:test';

import { stale } from '../scripts/brand-tokens.mjs';

test('every surface carries the current brand tokens', () => {
  assert.deepEqual(stale(), [], 'run `pnpm brand:sync` after editing docs/brand/tokens.css');
});
