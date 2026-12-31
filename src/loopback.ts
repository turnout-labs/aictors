import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';

export async function browserLogin(
  authorize: string,
  open: (url: string) => void,
  exchange: (body: URLSearchParams) => Promise<void>
) {
  const state = randomBytes(32).toString('base64url');
  const verifier = randomBytes(32).toString('base64url');
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const address = server.address();
    if (!address || typeof address === 'string')
      throw new Error('Cannot open the sign-in listener.');
    const redirect = new URL(`http://127.0.0.1:${address.port}/callback`);
    const params = new URLSearchParams({
      client_id: 'aictors',
      redirect_uri: redirect.href,
      state,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
    });
    const code = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Sign-in timed out.')), 300_000);
      server.once('close', () => clearTimeout(timer));
      server.on('request', (req, res) => {
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Content-Type', 'text/plain');
        const query = new URLSearchParams(req.url?.split('?')[1]);
        if (
          req.method !== 'GET' ||
          req.headers.host !== redirect.host ||
          req.url?.split('?')[0] !== redirect.pathname ||
          query.get('state') !== state
        ) {
          res.writeHead(400).end('Invalid callback.');
          return;
        }
        const code = query.get('code');
        res.end('Return to Aictors to see the sign-in result.');
        if (code && !query.has('error')) resolve(code);
        else reject(new Error('Sign-in cancelled.'));
      });
      open(`${authorize}?${params}`);
    });
    await exchange(
      new URLSearchParams({
        client_id: 'aictors',
        redirect_uri: redirect.href,
        code,
        code_verifier: verifier,
      })
    );
  } finally {
    server.close();
    server.closeAllConnections();
  }
}
