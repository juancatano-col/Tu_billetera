import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAllowedCorsOrigins,
  isCorsOriginAllowed,
  normalizeOrigin,
} from './cors.ts';

test('normalizeOrigin strips paths and rejects non-HTTP protocols', () => {
  assert.equal(
    normalizeOrigin('https://juancatano-col.github.io/Tu_billetera/'),
    'https://juancatano-col.github.io'
  );
  assert.equal(normalizeOrigin('javascript:alert(1)'), null);
  assert.equal(normalizeOrigin('not-a-url'), null);
});

test('buildAllowedCorsOrigins and isCorsOriginAllowed enforce strict origin allowlist', () => {
  const prodOrigins = buildAllowedCorsOrigins({
    appUrl: 'https://ais-pre-6qyz3q6c4iith7nmvpoysg-894714361479.us-east1.run.app',
    extraOriginsCsv: 'https://wallet.example.com/app',
    isProd: true,
  });

  assert.equal(prodOrigins.has('*'), false);
  assert.equal(
    isCorsOriginAllowed({
      originHeader: 'https://juancatano-col.github.io',
      requestHostHeader: 'ais-pre-6qyz3q6c4iith7nmvpoysg-894714361479.us-east1.run.app',
      allowedOrigins: prodOrigins,
    }),
    true
  );
  assert.equal(
    isCorsOriginAllowed({
      originHeader: 'https://wallet.example.com',
      requestHostHeader: 'ais-pre-6qyz3q6c4iith7nmvpoysg-894714361479.us-east1.run.app',
      allowedOrigins: prodOrigins,
    }),
    true
  );
  assert.equal(
    isCorsOriginAllowed({
      originHeader: 'https://evil-phishing.example.com',
      requestHostHeader: 'ais-pre-6qyz3q6c4iith7nmvpoysg-894714361479.us-east1.run.app',
      allowedOrigins: prodOrigins,
    }),
    false
  );
  // Dev localhost should not be allowlisted in production
  assert.equal(
    isCorsOriginAllowed({
      originHeader: 'http://localhost:3000',
      requestHostHeader: 'ais-pre-6qyz3q6c4iith7nmvpoysg-894714361479.us-east1.run.app',
      allowedOrigins: prodOrigins,
    }),
    false
  );
});
