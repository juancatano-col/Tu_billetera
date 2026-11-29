import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateDailyExpenses,
  calculateBudgetSharePercent,
  calculateBudgetSummary,
  calculateRemainingDailyAllowance,
  filterExpenses,
  formatCurrency,
  formatExpenseDate,
  formatFullSpanishDate,
  getLatestExpenses,
  groupExpensesByMonth,
  resolveMonthKey,
  validateBudgetInput,
  validateExpenseInput,
  type Expense,
} from './budget';

const SAMPLE_EXPENSES: Expense[] = [
  { id: 'e1', title: 'Supermercado', amount: 400, category: 'alimentacion', date: '2026-11-02' },
  { id: 'e2', title: 'Gasolina', amount: 150, category: 'transporte', date: '2026-11-05' },
  { id: 'e3', title: 'Electricidad', amount: 200, category: 'hogar', date: '2026-11-05' },
  { id: 'e4', title: 'Cine y cena', amount: 120, category: 'ocio', date: '2026-11-10' },
  { id: 'e5', title: 'Farmacia', amount: 80, category: 'salud', date: '2026-11-15' },
  { id: 'e6', title: 'Mercado semanal', amount: 250, category: 'alimentacion', date: '2026-11-22' },
];

test('calculateBudgetSummary follows budget - spent = available and healthy state', () => {
  const summary = calculateBudgetSummary(2000, SAMPLE_EXPENSES);
  assert.equal(summary.budget, 2000);
  assert.equal(summary.spent, 1200);
  assert.equal(summary.available, 800);
  assert.equal(summary.spentPercent, 60);
  assert.equal(summary.remainingPercent, 40);
  assert.equal(summary.health, 'healthy');
  assert.equal(summary.balanceLabel, 'Balance positivo');
  assert.equal(summary.isNegativeBalance, false);
});

test('calculateBudgetSummary triggers warning state at 80% threshold and keeps Balance positivo when >= 0', () => {
  const summary = calculateBudgetSummary(1500, SAMPLE_EXPENSES);
  assert.equal(summary.spent, 1200);
  assert.equal(summary.available, 300);
  assert.equal(summary.spentPercent, 80);
  assert.equal(summary.health, 'warning');
  assert.equal(summary.balanceLabel, 'Balance positivo');
  assert.equal(summary.isNegativeBalance, false);

  const exactZero = calculateBudgetSummary(1200, SAMPLE_EXPENSES);
  assert.equal(exactZero.available, 0);
  assert.equal(exactZero.balanceLabel, 'Balance positivo');
  assert.equal(exactZero.isNegativeBalance, false);
});

test('calculateBudgetSummary triggers exceeded state and Balance negativo when spent > budget', () => {
  const summary = calculateBudgetSummary(1000, SAMPLE_EXPENSES);
  assert.equal(summary.spent, 1200);
  assert.equal(summary.available, -200);
  assert.equal(summary.health, 'exceeded');
  assert.equal(summary.balanceLabel, 'Balance negativo');
  assert.equal(summary.isNegativeBalance, true);
});

test('calculateBudgetSummary and aggregateDailyExpenses handle Day Zero (0 expenses)', () => {
  const summary = calculateBudgetSummary(2000, []);
  assert.equal(summary.budget, 2000);
  assert.equal(summary.spent, 0);
  assert.equal(summary.available, 2000);
  assert.equal(summary.spentPercent, 0);
  assert.equal(summary.remainingPercent, 100);
  assert.equal(summary.health, 'healthy');
  assert.equal(summary.balanceLabel, 'Balance positivo');

  const daily = aggregateDailyExpenses([], 2026, 10, 28);
  assert.equal(daily.length, 28);
  assert.equal(daily.every((p) => p.total === 0), true);
});

test('aggregateDailyExpenses groups multiple expenses on the same day and includes zero days', () => {
  const daily = aggregateDailyExpenses(SAMPLE_EXPENSES, 2026, 10, 28); // November is 10
  assert.equal(daily.length, 28);
  assert.equal(daily[1].day, 2);
  assert.equal(daily[1].total, 400);
  assert.equal(daily[4].day, 5);
  assert.equal(daily[4].total, 350); // 150 + 200
  assert.equal(daily[4].expenses.length, 2);
  assert.equal(daily[0].total, 0);
});

test('getLatestExpenses returns the 5 most recent expenses sorted descending by date and createdAt', () => {
  const latest = getLatestExpenses(SAMPLE_EXPENSES, 5);
  assert.equal(latest.length, 5);
  assert.deepEqual(
    latest.map((e) => e.id),
    ['e6', 'e5', 'e4', 'e3', 'e2']
  );

  const withNewSameDay: Expense[] = [
    ...SAMPLE_EXPENSES,
    {
      id: 'a-new',
      title: 'Nuevo hoy',
      amount: 30,
      category: 'transporte',
      date: '2026-11-22',
      createdAt: 1700000000000,
    },
  ];
  assert.equal(getLatestExpenses(withNewSameDay, 5)[0].id, 'a-new');
});

test('formatCurrency and formatExpenseDate format clean Spanish display strings', () => {
  assert.equal(formatCurrency(1850), '$1,850');
  assert.equal(formatCurrency(-200), '-$200');
  assert.equal(formatExpenseDate('2026-11-28'), '28 nov');
  assert.equal(formatExpenseDate('2026-11-28', '2026-11-28'), 'Hoy · 28 nov');
  assert.equal(formatExpenseDate('2026-11-27', '2026-11-28'), 'Ayer · 27 nov');
  assert.equal(formatExpenseDate('2026-11-23', '2026-11-28'), '23 nov');
  assert.equal(formatFullSpanishDate('2026-11-28'), 'Sábado, 28 de noviembre de 2026');
});

test('calculateRemainingDailyAllowance computes per-day safe limit for active month', () => {
  assert.deepEqual(calculateRemainingDailyAllowance(620, 30, 28, true), {
    remainingDays: 3,
    perDay: 206,
  });
  assert.deepEqual(calculateRemainingDailyAllowance(-50, 30, 28, true), {
    remainingDays: 3,
    perDay: 0,
  });
  assert.equal(calculateRemainingDailyAllowance(278, 31, 31, false), null);
});

test('calculateBudgetSharePercent and filterExpenses work accurately', () => {
  assert.equal(calculateBudgetSharePercent(45, 2000), '2%');
  assert.equal(calculateBudgetSharePercent(10, 2000), '0.5%');
  const food = filterExpenses(SAMPLE_EXPENSES, { category: 'alimentacion' });
  assert.deepEqual(food.map((e) => e.id), ['e6', 'e1']);
  const searched = filterExpenses(SAMPLE_EXPENSES, { query: 'gasolina' });
  assert.deepEqual(searched.map((e) => e.id), ['e2']);
});

test('validateExpenseInput validates amount, title, category, and date', () => {
  const invalid = validateExpenseInput({
    amountRaw: '',
    title: '  ',
    category: '',
    date: 'invalid',
  });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.amount);
  assert.ok(invalid.errors.title);
  assert.ok(invalid.errors.category);
  assert.ok(invalid.errors.date);

  const valid = validateExpenseInput({
    amountRaw: '$45',
    title: 'Taxi al centro',
    category: 'transporte',
    date: '2026-11-28',
  });
  assert.equal(valid.valid, true);
  assert.equal(valid.parsedAmount, 45);
});

test('validateExpenseInput enforces 80-character title limit matching schema', () => {
  const overLimit = validateExpenseInput({
    amountRaw: '50',
    title: 'a'.repeat(81),
    category: 'compras',
    date: '2026-11-28',
  });
  assert.equal(overLimit.valid, false);
  assert.ok(overLimit.errors.title);
});

test('resolveMonthKey and groupExpensesByMonth organize Firestore expenses by month', () => {
  const known = ['2026-11', '2026-10', '2026-09'];
  assert.equal(resolveMonthKey('2026-10-12', known, '2026-11'), '2026-10');
  assert.equal(resolveMonthKey('2025-01-05', known, '2026-11'), '2026-11');

  const grouped = groupExpensesByMonth(
    [
      { id: '1', title: 'Café', amount: 10, category: 'alimentacion', date: '2026-11-28', monthKey: '2026-11' },
      { id: '2', title: 'Bus', amount: 5, category: 'transporte', date: '2026-10-14' },
    ],
    known,
    '2026-11'
  );
  assert.equal(grouped['2026-11'].length, 1);
  assert.equal(grouped['2026-10'].length, 1);
  assert.equal(grouped['2026-09'].length, 0);
});

test('validateBudgetInput rejects empty, zero, and non-numeric values', () => {
  assert.equal(validateBudgetInput('').valid, false);
  assert.equal(validateBudgetInput('0').valid, false);
  assert.equal(validateBudgetInput('-500').valid, false);
  assert.equal(validateBudgetInput('abc').valid, false);
  assert.deepEqual(validateBudgetInput('$2,400'), { valid: true, value: 2400 });
});
