import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildApiUrl,
  buildRecentMonthDatasets,
  mapFirebaseAuthError,
  normalizeDisplayName,
  PUBLIC_ASSISTANT_SERVER_ORIGIN,
  resolveApiBaseUrl,
  resolveAppScreen,
  resolveTargetMonthKey,
  sanitizeExpenseTitle,
  validateAuthForm,
} from './authHelpers';

test('validateAuthForm checks login fields and signup password confirmation', () => {
  const emptyLogin = validateAuthForm({
    mode: 'login',
    email: '',
    password: '',
  });
  assert.equal(emptyLogin.valid, false);
  assert.ok(emptyLogin.errors.email);
  assert.ok(emptyLogin.errors.password);

  const shortSignup = validateAuthForm({
    mode: 'signup',
    email: 'ana@ejemplo.com',
    password: '123',
    confirmPassword: '123',
  });
  assert.equal(shortSignup.valid, false);
  assert.ok(shortSignup.errors.password);

  const mismatchSignup = validateAuthForm({
    mode: 'signup',
    email: 'ana@ejemplo.com',
    password: 'secret12',
    confirmPassword: 'secret99',
  });
  assert.equal(mismatchSignup.valid, false);
  assert.ok(mismatchSignup.errors.confirmPassword);

  const validSignup = validateAuthForm({
    mode: 'signup',
    email: 'ana@ejemplo.com',
    password: 'secret12',
    confirmPassword: 'secret12',
  });
  assert.equal(validSignup.valid, true);
  assert.deepEqual(validSignup.errors, {});
});

test('mapFirebaseAuthError returns clear Spanish guidance', () => {
  assert.match(mapFirebaseAuthError('auth/invalid-credential').message, /incorrectos/i);
  assert.match(mapFirebaseAuthError('auth/email-already-in-use').message, /Ya existe/i);
  const opNotAllowed = mapFirebaseAuthError('auth/operation-not-allowed');
  assert.equal(opNotAllowed.needsEmailProviderEnable, true);
  assert.match(opNotAllowed.message, /Firebase Console/i);
  const unauthorizedDomain = mapFirebaseAuthError('auth/unauthorized-domain');
  assert.equal(unauthorizedDomain.needsAuthorizedDomain, true);
  assert.match(unauthorizedDomain.message, /Authorized domains/i);
});

test('resolveApiBaseUrl and buildApiUrl route GitHub Pages to public backend and keep Cloud Run same-origin', () => {
  assert.equal(
    resolveApiBaseUrl({ hostname: 'juancatano-col.github.io' }),
    PUBLIC_ASSISTANT_SERVER_ORIGIN
  );
  assert.equal(
    buildApiUrl('/api/assistant/chat', { hostname: 'juancatano-col.github.io' }),
    `${PUBLIC_ASSISTANT_SERVER_ORIGIN}/api/assistant/chat`
  );
  assert.equal(
    buildApiUrl('/api/assistant/chat', {
      hostname: 'ais-pre-6qyz3q6c4iith7nmvpoysg-894714361479.us-east1.run.app',
    }),
    '/api/assistant/chat'
  );
  assert.equal(
    buildApiUrl('/api/assistant/chat', {
      envApiBaseUrl: 'https://custom.example.com/subpath',
      hostname: 'localhost',
    }),
    'https://custom.example.com/api/assistant/chat'
  );
  assert.equal(
    buildApiUrl('/api/assistant/chat', {
      envApiBaseUrl: 'javascript:alert(1)',
      hostname: 'localhost',
    }),
    '/api/assistant/chat'
  );
});

test('buildRecentMonthDatasets builds 3 chronological descending months from reference date', () => {
  const datasets = buildRecentMonthDatasets(new Date(2026, 10, 28));
  assert.equal(datasets.length, 3);
  assert.deepEqual(
    datasets.map((d) => ({ key: d.key, label: d.label, currentDay: d.currentDay })),
    [
      { key: '2026-11', label: 'Noviembre 2026', currentDay: 28 },
      { key: '2026-10', label: 'Octubre 2026', currentDay: 31 },
      { key: '2026-09', label: 'Septiembre 2026', currentDay: 30 },
    ]
  );
  assert.equal(resolveTargetMonthKey('2026-10-15', datasets, '2026-11'), '2026-10');
  assert.equal(resolveTargetMonthKey('2025-01-01', datasets, '2026-11'), '2026-11');
});

test('sanitizeExpenseTitle and normalizeDisplayName respect blueprint boundaries', () => {
  const longTitle = 'A'.repeat(220);
  assert.equal(sanitizeExpenseTitle(`  ${longTitle}  `).length, 160);
  assert.equal(normalizeDisplayName('', 'juan.perez@correo.com'), 'juan.perez');
  assert.equal(normalizeDisplayName('  María López  ', 'maria@correo.com'), 'María López');
});

test('resolveAppScreen enforces login redirect after account deletion and fresh onboarding for new signup', () => {
  // While deletion is still in progress and profile or user was cleared, never show onboarding
  assert.equal(
    resolveAppScreen({
      authReady: true,
      isDeletingAccount: true,
      hasUser: true,
      profileLoaded: true,
      hasProfile: false,
      onboardingCompleted: false,
    }),
    'deleting'
  );
  assert.equal(
    resolveAppScreen({
      authReady: true,
      isDeletingAccount: true,
      hasUser: false,
      profileLoaded: false,
      hasProfile: false,
      onboardingCompleted: false,
    }),
    'deleting'
  );

  // Once deletion + forced Firebase Auth sign-out complete, user lands strictly on login ('auth')
  assert.equal(
    resolveAppScreen({
      authReady: true,
      isDeletingAccount: false,
      hasUser: false,
      profileLoaded: false,
      hasProfile: false,
      onboardingCompleted: false,
    }),
    'auth'
  );

  // If a brand new account is created afterwards (same email, fresh UID, no profile doc), starts at onboarding
  assert.equal(
    resolveAppScreen({
      authReady: true,
      isDeletingAccount: false,
      hasUser: true,
      profileLoaded: true,
      hasProfile: false,
      onboardingCompleted: false,
    }),
    'onboarding'
  );

  // Existing user with completed onboarding sees dashboard
  assert.equal(
    resolveAppScreen({
      authReady: true,
      isDeletingAccount: false,
      hasUser: true,
      profileLoaded: true,
      hasProfile: true,
      onboardingCompleted: true,
    }),
    'dashboard'
  );
});

