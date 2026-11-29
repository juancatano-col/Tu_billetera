import { Pencil, Trash2 } from 'lucide-react';
import {
  CATEGORIES,
  formatCurrency,
  formatExpenseDate,
  type Expense,
} from '../utils/budget';
import { CategoryIcon } from './CategoryIcon';

interface RecentExpensesListProps {
  expenses: Expense[];
  monthLabel: string;
  referenceIsoDate?: string;
  highlightedDay: number | null;
  onHighlightDayChange: (day: number | null) => void;
  onSelectExpense: (expense: Expense) => void;
  onEditExpense: (expense: Expense) => void;
  onRequestDeleteExpense: (expense: Expense) => void;
  onViewAllMovements: () => void;
}

export function RecentExpensesList({
  expenses,
  monthLabel,
  referenceIsoDate,
  highlightedDay,
  onHighlightDayChange,
  onSelectExpense,
  onEditExpense,
  onRequestDeleteExpense,
  onViewAllMovements,
}: RecentExpensesListProps) {
  return (
    <section
      aria-labelledby="recent-expenses-heading"
      data-testid="recent-expenses-list"
      className="flex h-full flex-col rounded-2xl border border-slate-200/70 bg-white p-6 shadow-[0_4px_24px_rgba(15,23,42,0.035)] dark:border-slate-800 dark:bg-[#111827] dark:shadow-none sm:p-7"
    >
      <div className="flex items-baseline justify-between gap-3">
        <h2
          id="recent-expenses-heading"
          className="font-display text-lg font-bold text-slate-900 dark:text-slate-100"
        >
          Últimos movimientos
        </h2>
        <button
          type="button"
          onClick={onViewAllMovements}
          className="text-xs font-semibold text-[#2B62F6] transition-colors hover:text-[#1D4ED8] hover:underline focus-visible:outline-2 focus-visible:outline-[#2B62F6] dark:text-blue-400 dark:hover:text-blue-300"
        >
          Ver todo
        </button>
      </div>

      {expenses.length === 0 ? (
        <div className="mt-6 flex flex-1 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-[#F4F7FE]/60 p-6 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-400">
          Aún no hay gastos registrados en {monthLabel}.
        </div>
      ) : (
        <ul
          className="mt-4 divide-y divide-slate-100 dark:divide-slate-800"
          onMouseLeave={() => onHighlightDayChange(null)}
        >
          {expenses.map((expense) => {
            const category = CATEGORIES[expense.category];
            const expenseDay = Number(expense.date.split('-')[2]);
            const isHighlighted = highlightedDay === expenseDay;

            return (
              <li
                key={expense.id}
                data-testid="expense-row"
                onMouseEnter={() => {
                  if (Number.isFinite(expenseDay)) {
                    onHighlightDayChange(expenseDay);
                  }
                }}
                className={`-mx-2 flex items-center justify-between gap-2 rounded-xl px-2 py-2.5 transition-colors ${
                  isHighlighted
                    ? 'bg-[#F4F7FE] dark:bg-slate-800/80'
                    : 'hover:bg-[#F4F7FE]/70 dark:hover:bg-slate-800/50'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectExpense(expense)}
                  aria-label={`Ver detalle de ${expense.title}`}
                  className="flex min-w-0 flex-1 items-center justify-between gap-3 rounded-lg py-1 text-left focus-visible:outline-2 focus-visible:outline-[#2B62F6]"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <CategoryIcon category={expense.category} />

                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {expense.title}
                      </p>
                      <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                        <span className={`font-semibold ${category.textClass}`}>
                          {category.label}
                        </span>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                          ·
                        </span>
                        <time dateTime={expense.date} className="tabular-nums">
                          {formatExpenseDate(expense.date, referenceIsoDate)}
                        </time>
                      </p>
                    </div>
                  </div>

                  <p className="shrink-0 font-display text-sm font-bold text-slate-900 tabular-nums dark:text-slate-100 sm:text-base">
                    -{formatCurrency(expense.amount)}
                  </p>
                </button>

                <div className="flex shrink-0 items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => onEditExpense(expense)}
                    aria-label={`Editar ${expense.title}`}
                    title="Editar gasto"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-blue-50 hover:text-[#2B62F6] focus-visible:outline-2 focus-visible:outline-[#2B62F6] dark:text-slate-400 dark:hover:bg-blue-950/60 dark:hover:text-blue-400"
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRequestDeleteExpense(expense)}
                    aria-label={`Eliminar ${expense.title}`}
                    title="Eliminar gasto"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 focus-visible:outline-2 focus-visible:outline-red-600 dark:text-slate-400 dark:hover:bg-red-950/60 dark:hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
