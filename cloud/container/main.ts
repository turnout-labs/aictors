import { createRunner } from './server.ts';

const secret = process.env.RUNNER_SECRET ?? '';
delete process.env.RUNNER_SECRET; // Chrome inherits this environment.
const runner = createRunner({ secret });
runner.server.listen(8080, '0.0.0.0');
// Cloudflare is moving the container: end the run at its next step, keeping what it found.
process.on('SIGTERM', () => void runner.stop());
