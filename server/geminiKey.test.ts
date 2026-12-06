import test from 'node:test';
import assert from 'node:assert/strict';
import { validateServerGeminiKey } from './geminiKey.ts';

test('validateServerGeminiKey rejects missing, empty, short, and placeholder values', () => {
  assert.deepEqual(validateServerGeminiKey(undefined), {
    valid: false,
    reason: 'missing',
  });
  assert.deepEqual(validateServerGeminiKey('   '), {
    valid: false,
    reason: 'missing',
  });
  assert.deepEqual(validateServerGeminiKey('MY_PLATZI_GEMINI_API_KEY'), {
    valid: false,
    reason: 'placeholder',
  });
  assert.deepEqual(validateServerGeminiKey('MY_GEMINI_API_KEY'), {
    valid: false,
    reason: 'placeholder',
  });
  assert.deepEqual(validateServerGeminiKey('<TU_API_KEY_AQUI>'), {
    valid: false,
    reason: 'placeholder',
  });
  assert.deepEqual(validateServerGeminiKey('short-key'), {
    valid: false,
    reason: 'placeholder',
  });
});

test('validateServerGeminiKey accepts realistic server API key format', () => {
  const sampleValidKey = 'server_secret_9f8a7b6c5d4e3f2a1b0c9d8e7f';
  const result = validateServerGeminiKey(`  ${sampleValidKey}  `);
  assert.equal(result.valid, true);
  if (result.valid) {
    assert.equal(result.apiKey, sampleValidKey);
  }
});
