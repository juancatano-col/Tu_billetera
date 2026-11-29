import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzePurchaseViability,
  buildDuplicateSignature,
  computeFinancialQuerySummary,
  formatConfirmedExpenseReply,
  inferExpenseCategory,
  isDuplicateExpenseSubmission,
  normalizeAttachmentMimeType,
  parseCurrencyAmount,
  resolveAccountDisplayName,
  resolveSpanishDateExpression,
  validateBase64MediaPayload,
} from './assistantLogic.ts';
import type { Expense } from './budget.ts';

test('resolveAccountDisplayName uses real profile or auth name and never invents one', () => {
  assert.equal(resolveAccountDisplayName('Camila Torres', 'c@ejemplo.com'), 'Camila Torres');
  assert.equal(resolveAccountDisplayName('  ', 'Juan Catano'), 'Juan Catano');
  assert.equal(resolveAccountDisplayName('', ''), null);
  assert.equal(resolveAccountDisplayName(undefined, null), null);
});

test('parseCurrencyAmount parses Colombian dot thousands, commas, and mil multipliers', () => {
  assert.equal(parseCurrencyAmount('25.000'), 25000);
  assert.equal(parseCurrencyAmount('$3.500.000'), 3500000);
  assert.equal(parseCurrencyAmount('80,000 pesos'), 80000);
  assert.equal(parseCurrencyAmount('45 mil'), 45000);
  assert.equal(parseCurrencyAmount('0'), null);
  assert.equal(parseCurrencyAmount('-15000'), null);
});

test('resolveSpanishDateExpression handles hoy, ayer, anteayer, unambiguous and ambiguous dates', () => {
  const ref = '2026-11-29';

  const hoy = resolveSpanishDateExpression('hoy', ref);
  assert.equal(hoy.status, 'resolved');
  assert.equal(hoy.isoDate, '2026-11-29');

  const ayer = resolveSpanishDateExpression('ayer', ref);
  assert.equal(ayer.status, 'resolved');
  assert.equal(ayer.isoDate, '2026-11-28');

  const anteayer = resolveSpanishDateExpression('anteayer', ref);
  assert.equal(anteayer.status, 'resolved');
  assert.equal(anteayer.isoDate, '2026-11-27');

  const nov15 = resolveSpanishDateExpression('15 de noviembre', ref);
  assert.equal(nov15.status, 'inferred_year');
  assert.equal(nov15.isoDate, '2026-11-15');

  const dec15 = resolveSpanishDateExpression('15 de diciembre', ref);
  assert.equal(dec15.status, 'ambiguous_year');

  const dec15Full = resolveSpanishDateExpression('15 de diciembre de 2025', ref);
  assert.equal(dec15Full.status, 'resolved');
  assert.equal(dec15Full.isoDate, '2025-12-15');
});

test('analyzePurchaseViability enforces Cases A, B, and C accurately', () => {
  // Case A: sufficient balance
  const caseA = analyzePurchaseViability({
    budget: 3_200_000,
    expenses: [],
    purchaseAmount: 200_000,
  });
  assert.equal(caseA.status, 'viable');
  assert.equal(caseA.projectedAvailable, 3_000_000);
  assert.equal(caseA.requiresExplicitConfirmation, false);

  // Case B: purchase pushes positive balance into negative (Prompt Example 5)
  const caseB = analyzePurchaseViability({
    budget: 3_200_000,
    expenses: [],
    purchaseAmount: 3_500_000,
  });
  assert.equal(caseB.status, 'exceeds_budget');
  assert.equal(caseB.currentAvailable, 3_200_000);
  assert.equal(caseB.projectedAvailable, -300_000);
  assert.equal(caseB.excessAmount, 300_000);
  assert.equal(caseB.requiresExplicitConfirmation, true);

  // Case C: already negative balance worsens
  const existingOverBudget: Expense[] = [
    {
      id: 'e1',
      title: 'Arriendo',
      amount: 2_200_000,
      category: 'hogar',
      date: '2026-11-05',
    },
  ];
  const caseC = analyzePurchaseViability({
    budget: 2_000_000,
    expenses: existingOverBudget,
    purchaseAmount: 100_000,
  });
  assert.equal(caseC.status, 'worsens_negative');
  assert.equal(caseC.currentAvailable, -200_000);
  assert.equal(caseC.projectedAvailable, -300_000);
  assert.equal(caseC.requiresExplicitConfirmation, true);
});

test('computeFinancialQuerySummary calculates real yesterday totals and category totals', () => {
  const expenses: Expense[] = [
    { id: '1', title: 'Almuerzo', amount: 25000, category: 'alimentacion', date: '2026-11-28' },
    { id: '2', title: 'Taxi', amount: 15000, category: 'transporte', date: '2026-11-28' },
    { id: '3', title: 'Café', amount: 8000, category: 'alimentacion', date: '2026-11-29' },
  ];
  const summary = computeFinancialQuerySummary({
    budget: 500000,
    expenses,
    monthLabel: 'Noviembre 2026',
    referenceIsoDate: '2026-11-29',
  });
  assert.equal(summary.spent, 48000);
  assert.equal(summary.available, 452000);
  assert.equal(summary.yesterdaySpent, 40000);
  assert.equal(summary.yesterdayCount, 2);
  assert.equal(summary.byCategory.transporte.total, 15000);
  assert.equal(summary.byCategory.alimentacion.total, 33000);
});

test('inferExpenseCategory and duplicate submission guard work deterministically', () => {
  assert.equal(inferExpenseCategory('Almuerzo ejecutivo'), 'alimentacion');
  assert.equal(inferExpenseCategory('Gasolina estación'), 'transporte');

  const recent = new Map<string, number>();
  const sig = buildDuplicateSignature({
    uid: 'user-1',
    amount: 25000,
    description: 'Almuerzo',
    date: '2026-11-28',
  });
  recent.set(sig, 100_000);
  assert.equal(isDuplicateExpenseSubmission({ recentMap: recent, signature: sig, nowMs: 120_000 }), true);
  assert.equal(isDuplicateExpenseSubmission({ recentMap: recent, signature: sig, nowMs: 180_000 }), false);
});

test('normalizeAttachmentMimeType and validateBase64MediaPayload enforce MIME allowlist and size bounds', () => {
  assert.equal(normalizeAttachmentMimeType('image', 'image/jpg'), 'image/jpeg');
  assert.equal(normalizeAttachmentMimeType('image', 'image/svg+xml'), null);
  assert.equal(normalizeAttachmentMimeType('audio', 'audio/webm;codecs=opus'), 'audio/webm');
  assert.equal(normalizeAttachmentMimeType('audio', 'audio/x-m4a'), 'audio/mp4');
  assert.equal(normalizeAttachmentMimeType('audio', 'application/pdf'), null);

  const validImg = validateBase64MediaPayload({
    kind: 'image',
    mimeType: 'image/png',
    dataBase64: 'data:image/png;base64,iVBORw0KGgo=',
    fileName: 'recibo.png',
  });
  assert.equal(validImg.valid, true);
  if (validImg.valid) {
    assert.equal(validImg.media.mimeType, 'image/png');
    assert.equal(validImg.media.dataBase64, 'iVBORw0KGgo=');
  }

  const invalidType = validateBase64MediaPayload({
    kind: 'image',
    mimeType: 'image/svg+xml',
    dataBase64: 'AAAA',
  });
  assert.equal(invalidType.valid, false);

  const invalidData = validateBase64MediaPayload({
    kind: 'audio',
    mimeType: 'audio/mp3',
    dataBase64: 'not-valid-base64!!!',
  });
  assert.equal(invalidData.valid, false);
});

test('formatConfirmedExpenseReply includes authenticated person name when available', () => {
  const withName = formatConfirmedExpenseReply({
    accountName: 'Juan Cataño',
    amount: 25000,
    title: 'Almuerzo',
    date: '2026-11-28',
    newAvailable: 475000,
  });
  assert.match(withName, /^Listo, Juan Cataño\./);
  assert.match(withName, /\$25,000/);
  assert.match(withName, /Almuerzo/);
  assert.match(withName, /\$475,000/);

  const withoutName = formatConfirmedExpenseReply({
    accountName: null,
    amount: 25000,
    title: 'Almuerzo',
    date: '2026-11-28',
    newAvailable: 475000,
  });
  assert.match(withoutName, /^Listo\. Gasto registrado en tu cuenta:/);
});

