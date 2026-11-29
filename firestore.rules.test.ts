import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

/**
 * Security Rules Structural & Dirty-Dozen Spec Verification
 * Verifies that firestore.rules encodes every invariant and Dirty Dozen defense
 * documented in security_spec.md and firebase-blueprint.json.
 */

const rulesSource = fs.readFileSync(new URL('./firestore.rules', import.meta.url), 'utf8');
const blueprint = JSON.parse(
  fs.readFileSync(new URL('./firebase-blueprint.json', import.meta.url), 'utf8')
);

test('rules_version 2 and default-deny catch-all are configured', () => {
  assert.match(rulesSource, /rules_version\s*=\s*'2';/);
  assert.match(rulesSource, /match \/\{document=\*\*\}\s*\{\s*allow read, write:\s*if false;\s*\}/);
});

test('all blueprint collections have dedicated match blocks and validation helpers', () => {
  const paths = Object.keys(blueprint.firestore);
  assert.deepEqual(paths, [
    '/users/{userId}',
    '/users/{userId}/budgets/{monthKey}',
    '/users/{userId}/expenses/{expenseId}',
  ]);

  assert.match(rulesSource, /match \/users\/\{userId\}/);
  assert.match(rulesSource, /match \/budgets\/\{monthKey\}/);
  assert.match(rulesSource, /match \/expenses\/\{expenseId\}/);
  assert.match(rulesSource, /function isValidUserProfile\(/);
  assert.match(rulesSource, /function isValidMonthlyBudget\(/);
  assert.match(rulesSource, /function isValidExpense\(/);
});

test('Dirty Dozen protections: ownership, strict keys, bounds, immutability, server timestamps, no blanket reads', () => {
  // 1 & 2 & 3: Owner isolation and no blanket list on /users
  assert.match(rulesSource, /function isOwner\(userId\)\s*\{\s*return isSignedIn\(\) && request\.auth\.uid == userId;/);
  assert.match(rulesSource, /allow list:\s*if false;/);
  assert.match(rulesSource, /allow list:\s*if isOwner\(userId\)[\s\S]*?resource\.data\.uid == request\.auth\.uid/);

  // 4, 5, 6: Strict UID match + hasAll + hasOnly preventing shadow fields
  assert.match(rulesSource, /data\.keys\(\)\.hasAll\(/);
  assert.match(rulesSource, /data\.keys\(\)\.hasOnly\(/);
  assert.match(rulesSource, /affectedKeys\(\)\.hasOnly\(/);

  // 7, 8, 9: Immutable uid & createdAt + request.time enforcement
  assert.match(rulesSource, /incoming\(\)\.uid == existing\(\)\.uid/);
  assert.match(rulesSource, /incoming\(\)\.createdAt == existing\(\)\.createdAt/);
  assert.match(rulesSource, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rulesSource, /incoming\(\)\.updatedAt == request\.time/);

  // 10, 11, 12: Bounds, category allowlist, date/monthKey format, and ID hardening
  assert.match(rulesSource, /amount is int && amount >= 1 && amount <= 100000000/);
  assert.match(rulesSource, /isValidCategory/);
  assert.match(rulesSource, /isValidExpenseDate/);
  assert.match(rulesSource, /isValidId\(/);
});
