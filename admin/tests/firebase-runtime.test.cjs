const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

test('Firebase authentication loads and resolves signing keys in the Vercel CommonJS runtime', () => {
  const result = spawnSync(process.execPath, ['--no-experimental-require-module', '-e', `
    const assert = require('node:assert/strict');
    const { generateKeyPairSync, sign, verify } = require('node:crypto');
    assert.equal(typeof require('firebase-admin/auth').getAuth, 'function');
    const { createRequire } = require('node:module');
    const fromFirebase = createRequire(require.resolve('firebase-admin/auth'));
    const jwksClient = fromFirebase('jwks-rsa');
    const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'runtime-test', alg: 'RS256', use: 'sig' };
    const client = jwksClient({ fetcher: async () => ({ keys: [jwk] }) });
    (async () => {
      const key = await client.getSigningKey('runtime-test');
      const data = Buffer.from('production runtime regression');
      const signature = sign('RSA-SHA256', data, privateKey);
      assert.equal(verify('RSA-SHA256', data, key.getPublicKey(), signature), true);
      assert.equal(verify('RSA-SHA256', Buffer.from('tampered'), key.getPublicKey(), signature), false);
    })().catch(error => { console.error(error); process.exitCode = 1; });
  `], { cwd: path.resolve(__dirname, '..'), encoding: 'utf8', timeout: 15000 });
  assert.equal(result.status, 0, result.stderr || result.error?.message);
});
