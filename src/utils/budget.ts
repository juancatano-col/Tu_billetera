export type CategoryId =
  | 'alimentacion'
  | 'transporte'
  | 'hogar'
  | 'ocio'
  | 'salud'
  | 'compras';

export interface Expense {
  id: string;
  title: string;
  amount: number;
  category: CategoryId;
  date: string; // YYYY-MM-DD
  monthKey?: string; // YYYY-MM
  createdAt?: number;
}

export type BudgetHealth = 'healthy' | 'warning' | 'exceeded';

export interface BudgetSummary {
  budget: number;
  spent: number;
  available: number; // Formula: budget - spent
  spentPercent: number;
  remainingPercent: number;
  health: BudgetHealth;
  statusLabel: string;
  statusDetail: string;
  balanceLabel: 'Balance positivo' | 'Balance negativo';
  isNegativeBalance: boolean;
}

export interface DailySpendPoint {
  day: number;
  date: string; // YYYY-MM-DD
  total: number;
  expenses: Expense[];
}

export interface CategoryMeta {
  id: CategoryId;
  label: string;
  color: string;
  softBg: string;
  borderColor: string;
  textClass: string;
  iconBoxClass: string;
}

export const CATEGORIES: Record<CategoryId, CategoryMeta> = {
  alimentacion: {
    id: 'alimentacion',
    label: 'Alimentación',
    color: '#C2410C',
    softBg: '#FFF7ED',
    borderColor: '#FED7AA',
    textClass: 'text-[#C2410C] dark:text-orange-300',
    iconBoxClass:
      'bg-[#FFF7ED] text-[#C2410C] border-[#FED7AA] dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800/60',
  },
  transporte: {
    id: 'transporte',
    label: 'Transporte',
    color: '#0369A1',
    softBg: '#F0F9FF',
    borderColor: '#BAE6FD',
    textClass: 'text-[#0369A1] dark:text-sky-300',
    iconBoxClass:
      'bg-[#F0F9FF] text-[#0369A1] border-[#BAE6FD] dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/60',
  },
  hogar: {
    id: 'hogar',
    label: 'Hogar',
    color: '#4338CA',
    softBg: '#EEF2FF',
    borderColor: '#C7D2FE',
    textClass: 'text-[#4338CA] dark:text-indigo-300',
    iconBoxClass:
      'bg-[#EEF2FF] text-[#4338CA] border-[#C7D2FE] dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800/60',
  },
  ocio: {
    id: 'ocio',
    label: 'Ocio',
    color: '#7E22CE',
    softBg: '#FAF5FF',
    borderColor: '#E9D5FF',
    textClass: 'text-[#7E22CE] dark:text-purple-300',
    iconBoxClass:
      'bg-[#FAF5FF] text-[#7E22CE] border-[#E9D5FF] dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800/60',
  },
  salud: {
    id: 'salud',
    label: 'Salud',
    color: '#0F766E',
    softBg: '#F0FDFA',
    borderColor: '#99F6E4',
    textClass: 'text-[#0F766E] dark:text-teal-300',
    iconBoxClass:
      'bg-[#F0FDFA] text-[#0F766E] border-[#99F6E4] dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800/60',
  },
  compras: {
    id: 'compras',
    label: 'Compras',
    color: '#BE123C',
    softBg: '#FFF1F2',
    borderColor: '#FECDD3',
    textClass: 'text-[#BE123C] dark:text-rose-300',
    iconBoxClass:
      'bg-[#FFF1F2] text-[#BE123C] border-[#FECDD3] dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/60',
  },
};

export const ALERT_THRESHOLD_PERCENT = 80;

export function calculateBudgetSummary(
  budget: number,
  expenses: Expense[]
): BudgetSummary {
  const safeBudget = Math.max(0, Math.round(budget));
  const spent = Math.round(
    expenses.reduce((acc, item) => acc + Math.max(0, item.amount), 0)
  );
  const available = safeBudget - spent;

  const rawPercent = safeBudget > 0 ? (spent / safeBudget) * 100 : spent > 0 ? 100 : 0;
  const spentPercent = Math.round(rawPercent);
  const remainingPercent = Math.max(0, 100 - spentPercent);

  let health: BudgetHealth = 'healthy';
  let statusLabel = 'Saludable';
  let statusDetail = `Te queda ${remainingPercent}% del presupuesto disponible`;

  if (available < 0) {
    health = 'exceeded';
    statusLabel = 'Alerta · Presupuesto excedido';
    statusDetail = `Te pasaste por ${formatCurrency(Math.abs(available))}`;
  } else if (rawPercent >= ALERT_THRESHOLD_PERCENT) {
    health = 'warning';
    statusLabel = 'Alerta · Cerca del límite';
    statusDetail = `Has usado el ${spentPercent}% de tu presupuesto`;
  }

  const isNegativeBalance = available < 0;
  const balanceLabel: BudgetSummary['balanceLabel'] = isNegativeBalance
    ? 'Balance negativo'
    : 'Balance positivo';

  return {
    budget: safeBudget,
    spent,
    available,
    spentPercent,
    remainingPercent,
    health,
    statusLabel,
    statusDetail,
    balanceLabel,
    isNegativeBalance,
  };
}

export function getDaysInMonth(year: number, monthIndexZeroBased: number): number {
  return new Date(year, monthIndexZeroBased + 1, 0).getDate();
}

export function aggregateDailyExpenses(
  expenses: Expense[],
  year: number,
  monthIndexZeroBased: number,
  maxDay?: number
): DailySpendPoint[] {
  const daysInMonth = getDaysInMonth(year, monthIndexZeroBased);
  const limitDay = maxDay ? Math.min(maxDay, daysInMonth) : daysInMonth;
  const monthPadded = String(monthIndexZeroBased + 1).padStart(2, '0');

  const byDay = new Map<number, Expense[]>();
  for (const exp of expenses) {
    const parts = exp.date.split('-');
    if (parts.length !== 3) continue;
    const expYear = Number(parts[0]);
    const expMonth = Number(parts[1]);
    const expDay = Number(parts[2]);
    if (expYear === year && expMonth === monthIndexZeroBased + 1) {
      const list = byDay.get(expDay) ?? [];
      list.push(exp);
      byDay.set(expDay, list);
    }
  }

  const points: DailySpendPoint[] = [];
  for (let day = 1; day <= limitDay; day += 1) {
    const dayExpenses = byDay.get(day) ?? [];
    const total = dayExpenses.reduce((sum, item) => sum + item.amount, 0);
    points.push({
      day,
      date: `${year}-${monthPadded}-${String(day).padStart(2, '0')}`,
      total,
      expenses: dayExpenses,
    });
  }

  return points;
}

export function getLatestExpenses(expenses: Expense[], limit = 5): Expense[] {
  return [...expenses]
    .sort((a, b) => {
      if (b.date !== a.date) {
        return b.date.localeCompare(a.date);
      }
      const createdDiff = (b.createdAt ?? 0) - (a.createdAt ?? 0);
      if (createdDiff !== 0) {
        return createdDiff;
      }
      return b.id.localeCompare(a.id);
    })
    .slice(0, limit);
}

export function formatCurrency(amount: number): string {
  const isNegative = amount < 0;
  const abs = Math.abs(Math.round(amount));
  const formatted = new Intl.NumberFormat('es-MX', {
    maximumFractionDigits: 0,
  }).format(abs);
  return `${isNegative ? '-' : ''}$${formatted}`;
}

const MONTH_SHORT_ES = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
];

export function calculateRemainingDailyAllowance(
  available: number,
  daysInMonth: number,
  currentDay: number,
  isCurrentMonth: boolean
): { remainingDays: number; perDay: number } | null {
  if (!isCurrentMonth) return null;
  const remainingDays = Math.max(1, daysInMonth - currentDay + 1);
  const perDay = available > 0 ? Math.floor(available / remainingDays) : 0;
  return { remainingDays, perDay };
}

export function formatExpenseDate(isoDate: string, referenceIsoDate?: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const day = Number(parts[2]);
  const monthIdx = Number(parts[1]) - 1;
  const monthLabel = MONTH_SHORT_ES[monthIdx] ?? parts[1];
  const baseDate = `${day} ${monthLabel}`;

  if (referenceIsoDate) {
    if (isoDate === referenceIsoDate) {
      return `Hoy · ${baseDate}`;
    }
    const refParts = referenceIsoDate.split('-').map(Number);
    if (refParts.length === 3) {
      const refTime = Date.UTC(refParts[0], refParts[1] - 1, refParts[2]);
      const expTime = Date.UTC(Number(parts[0]), monthIdx, day);
      const diffDays = Math.round((refTime - expTime) / 86_400_000);
      if (diffDays === 1) {
        return `Ayer · ${baseDate}`;
      }
    }
  }

  return baseDate;
}

const MONTH_FULL_ES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

const WEEKDAY_FULL_ES = [
  'Domingo',
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
];

export function formatFullSpanishDate(isoDate: string): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  const [year, month, day] = parts;
  const dt = new Date(Date.UTC(year, month - 1, day));
  const weekday = WEEKDAY_FULL_ES[dt.getUTCDay()];
  const monthName = MONTH_FULL_ES[month - 1] ?? '';
  return `${weekday}, ${day} de ${monthName} de ${year}`;
}

export function calculateBudgetSharePercent(amount: number, budget: number): string {
  if (budget <= 0 || amount <= 0) return '0%';
  const pct = (amount / budget) * 100;
  return pct < 1 ? `${pct.toFixed(1)}%` : `${Math.round(pct)}%`;
}

export function filterExpenses(
  expenses: Expense[],
  options: { category?: CategoryId | 'all'; query?: string }
): Expense[] {
  const normalizedQuery = (options.query ?? '').trim().toLowerCase();
  const category = options.category ?? 'all';

  return getLatestExpenses(expenses, expenses.length).filter((exp) => {
    if (category !== 'all' && exp.category !== category) {
      return false;
    }
    if (normalizedQuery) {
      const catLabel = CATEGORIES[exp.category].label.toLowerCase();
      return (
        exp.title.toLowerCase().includes(normalizedQuery) ||
        catLabel.includes(normalizedQuery)
      );
    }
    return true;
  });
}

export function validateExpenseInput(input: {
  amountRaw: string;
  title: string;
  category: CategoryId | '';
  date: string;
}): {
  valid: boolean;
  errors: {
    amount?: string;
    title?: string;
    category?: string;
    date?: string;
  };
  parsedAmount?: number;
} {
  const errors: {
    amount?: string;
    title?: string;
    category?: string;
    date?: string;
  } = {};

  const cleanedAmount = input.amountRaw.replace(/[$,\s]/g, '').trim();
  const parsedAmount = Number(cleanedAmount);
  if (!cleanedAmount) {
    errors.amount = 'Ingresa el monto del gasto.';
  } else if (!Number.isFinite(parsedAmount) || Number.isNaN(parsedAmount)) {
    errors.amount = 'Ingresa un monto numérico válido.';
  } else if (parsedAmount <= 0) {
    errors.amount = 'El monto debe ser mayor a $0.';
  } else if (parsedAmount > 100_000_000) {
    errors.amount = 'Ingresa un monto menor a $100,000,000.';
  }

  const trimmedTitle = input.title.trim();
  if (!trimmedTitle) {
    errors.title = 'Escribe una descripción breve (ej. Almuerzo, Taxi).';
  } else if (trimmedTitle.length > 80) {
    errors.title = 'La descripción debe tener máximo 80 caracteres.';
  }

  if (!input.category) {
    errors.category = 'Selecciona una categoría.';
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    errors.date = 'Selecciona una fecha válida.';
  }

  const valid = Object.keys(errors).length === 0;
  return {
    valid,
    errors,
    parsedAmount: valid ? Math.round(parsedAmount) : undefined,
  };
}

export function resolveMonthKey(
  date: string,
  knownMonthKeys: string[],
  fallbackMonthKey: string
): string {
  const derived = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date.slice(0, 7) : '';
  return knownMonthKeys.includes(derived) ? derived : fallbackMonthKey;
}

export function groupExpensesByMonth(
  expenses: Expense[],
  knownMonthKeys: string[],
  fallbackMonthKey: string
): Record<string, Expense[]> {
  const grouped: Record<string, Expense[]> = {};
  for (const key of knownMonthKeys) {
    grouped[key] = [];
  }

  for (const expense of expenses) {
    const key =
      expense.monthKey && knownMonthKeys.includes(expense.monthKey)
        ? expense.monthKey
        : resolveMonthKey(expense.date, knownMonthKeys, fallbackMonthKey);
    if (!grouped[key]) {
      grouped[key] = [];
    }
    grouped[key].push(expense);
  }

  return grouped;
}

export function validateBudgetInput(rawValue: string): {
  valid: boolean;
  value?: number;
  error?: string;
} {
  const cleaned = rawValue.replace(/[$,\s]/g, '').trim();
  if (!cleaned) {
    return { valid: false, error: 'Ingresa un monto para tu presupuesto mensual.' };
  }
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed) || Number.isNaN(parsed)) {
    return { valid: false, error: 'El presupuesto debe ser un número válido.' };
  }
  if (parsed <= 0) {
    return { valid: false, error: 'El presupuesto debe ser mayor a $0.' };
  }
  if (parsed > 100_000_000) {
    return { valid: false, error: 'Ingresa un monto menor a $100,000,000.' };
  }
  return { valid: true, value: Math.round(parsed) };
}
