import type { Expense } from '../utils/budget';

export interface MonthDataset {
  key: string; // YYYY-MM
  label: string;
  year: number;
  monthIndex: number; // 0-based
  currentDay: number;
  defaultBudget: number;
  expenses: Expense[];
}

export const MONTH_DATASETS: MonthDataset[] = [
  {
    key: '2026-11',
    label: 'Noviembre 2026',
    year: 2026,
    monthIndex: 10,
    currentDay: 28,
    defaultBudget: 2000,
    expenses: [],
  },
  {
    key: '2026-10',
    label: 'Octubre 2026',
    year: 2026,
    monthIndex: 9,
    currentDay: 31,
    defaultBudget: 1900,
    expenses: [],
  },
  {
    key: '2026-09',
    label: 'Septiembre 2026',
    year: 2026,
    monthIndex: 8,
    currentDay: 30,
    defaultBudget: 2000,
    expenses: [],
  },
];
