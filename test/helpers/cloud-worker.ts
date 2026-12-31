// The cloud Worker as it is deployed, except that its container is a runner in
// the test's own process, reached through the RUNNER service binding.

import type { Env } from '../../cloud/src/env.ts';
import { RunContainer as Real } from '../../cloud/src/run-container.ts';

export { default } from '../../cloud/src/index.ts';

type TestEnv = Env & { RUNNER: Fetcher };

export class RunContainer extends Real {
  protected override pollMs = 200;

  private get runner() {
    return (this.env as TestEnv).RUNNER;
  }
  protected override async boot(secret: string): Promise<void> {
    const headers = { 'x-aictors-runner': secret };
    const res = await this.runner.fetch('http://runner/__boot', { headers });
    if (!res.ok) throw new Error('No container.');
  }
  protected override request(url: string, init: RequestInit): Promise<Response> {
    return this.runner.fetch(url, init);
  }
  protected override async destroy(): Promise<void> {
    await this.runner.fetch('http://runner/__destroy');
  }
}
