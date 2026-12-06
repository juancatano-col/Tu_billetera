const PLACEHOLDER_EXACT_VALUES = new Set([
  'my_platzi_gemini_api_key',
  'my_gemini_api_key',
  'platzi_gemini_api_key',
  'gemini_api_key',
  'your_api_key',
  'your_gemini_api_key',
  'tu_api_key',
  'tu_llave',
  'api_key',
  'placeholder',
  'example',
  'ejemplo',
  'changeme',
  'replace_me',
  'test',
  'test_key',
  'dummy',
  'fake',
]);

const PLACEHOLDER_SUBSTRINGS = [
  'my_platzi_gemini',
  'my_gemini',
  'your_api_key',
  'your_gemini',
  'tu_api_key',
  'tu_clave',
  'tu_llave',
  'placeholder',
  'example',
  'ejemplo',
  'changeme',
  'replace_me',
  'insert_key',
  'insert_',
  'dummy',
  'xxxx',
];

export type ServerGeminiKeyValidation =
  | { valid: true; apiKey: string }
  | { valid: false; reason: 'missing' | 'placeholder' };

export function validateServerGeminiKey(
  rawValue: string | undefined
): ServerGeminiKeyValidation {
  const trimmed = (rawValue ?? '').trim();
  if (!trimmed) {
    return { valid: false, reason: 'missing' };
  }

  const normalized = trimmed.toLowerCase();
  if (PLACEHOLDER_EXACT_VALUES.has(normalized)) {
    return { valid: false, reason: 'placeholder' };
  }

  if (
    (trimmed.startsWith('<') && trimmed.endsWith('>')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']')) ||
    trimmed.includes('...')
  ) {
    return { valid: false, reason: 'placeholder' };
  }

  for (const marker of PLACEHOLDER_SUBSTRINGS) {
    if (normalized.includes(marker)) {
      return { valid: false, reason: 'placeholder' };
    }
  }

  if (trimmed.length < 20) {
    return { valid: false, reason: 'placeholder' };
  }

  return { valid: true, apiKey: trimmed };
}
