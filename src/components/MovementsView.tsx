import { useMemo, useState } from 'react';
import { Pencil, Plus, Receipt, Search, Trash2 } from 'lucide-react';
import {
  CATEGORIES,
  filterExpenses,
  formatCurrency,
  formatExpenseDate,
  type CategoryId,
  type Expense,
} from '../utils/budget';
import { CategoryIcon } from './CategoryIcon';
import { Modal } from './Modal';

interface MovementsModalProps {
  expenses: Expense[];
  monthLabel: string;
  referenceIsoDate?: string;
  onClose: () => void;
  onSelectExpense: (expense: Expense) => void;
  onEditExpense: (expense: Expense) => void;
  onRequestDeleteExpense: (expense: Expense) => void;
  onOpenNewExpense: () => void;
}

const CATEGORY_LIST = Object.values(CATEGORIES);

export function MovementsModal({
  expenses,
  monthLabel,
  referenceIsoDate,
  onClose,
  onSelectExpense,
  onEditExpense,
  onRequestDeleteExpense,
  onOpenNewExpense,
}: MovementsModalProps) {
  const [selectedCategory, setSelectedCategory] = useState<CategoryId | 'all'>('all');
  const [query, setQuery] = useState('');

  const filtered = useMemo(
    () => filterExpenses(expenses, { category: selectedCategory, query }),
    [expenses, selectedCategory, query]
  );

  const filteredTotal = useMemo(
    () => filtered.reduce((acc, item) => acc + item.amount, 0),
    [filtered]
  );

  const isZeroState = expenses.length === 0;

  return (
    <Modal
      titleId="movements-modal-title"
      title="Historial de movimientos"
      subtitle={
        isZeroState
          ? monthLabel
          : `${monthLabel} · ${filtered.length} ${filtered.length === 1 ? 'gasto' : 'gastos'} · Total ${formatCurrency(filteredTotal)}`
      }
      maxWidthClass="max-w-2xl"
      onClose={onClose}
    >
      <div data-testid="movements-modal">
        {isZeroState ? (
          <div
            data-testid="empty-movements"
            className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-[#F4F7FE]/60 px-6 py-12 text-center dark:border-slate-700 dark:bg-[#0F172A]/60"
          >
            <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EAF2FF] text-[#2B62F6] dark:bg-blue-950/60 dark:text-blue-400">
              <Receipt className="h-6 w-6" aria-hidden="true" />
            </span>
            <h3 className="mt-4 font-display text-lg font-extrabold text-slate-900 dark:text-slate-100">
              Tus gastos van a vivir aquí
            </h3>
            <p className="mt-1.5 max-w-sm text-sm text-slate-500 dark:text-slate-400">
              Cada vez que pagues algo, lo registras y aparece en esta lista
            </p>
            <button
              type="button"
              onClick={onOpenNewExpense}
              data-testid="empty-movements-cta"
              className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#2B62F6] px-5 py-2.5 text-sm font-semibold text-white shadow-[0_6px_16px_rgba(43,98,246,0.24)] transition-colors hover:bg-[#1D4ED8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2B62F6]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Registrar gasto</span>
            </button>
          </div>
        ) : (
          <>
            {/* Search Input */}
            <div className="relative">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500"
              />
              <label htmlFor="movements-search" className="sr-only">
                Buscar movimientos
              </label>
              <input
                id="movements-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar gasto..."
                className="w-full rounded-xl border border-slate-200 bg-[#F4F7FE]/70 py-2.5 pl-9 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2B62F6] focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-[#0F172A] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:bg-[#0F172A]"
              />
            </div>

            {/* Category Filter Bar */}
            <div
              role="group"
              aria-label="Filtrar por categoría"
              className="mt-4 flex flex-wrap items-center gap-1.5"
            >
              <button
                type="button"
                onClick={() => setSelectedCategory('all')}
                aria-pressed={selectedCategory === 'all'}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  selectedCategory === 'all'
                    ? 'bg-[#2B62F6] text-white'
                    : 'bg-[#F4F7FE] text-slate-600 hover:text-slate-900 dark:bg-slate-800 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                Todas
              </button>
              {CATEGORY_LIST.map((cat) => {
                const isActive = selectedCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategory(cat.id)}
                    aria-pressed={isActive}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-[#2B62F6] text-white'
                        : 'bg-[#F4F7FE] text-slate-600 hover:text-slate-900 dark:bg-slate-800 dark:text-slate-300 dark:hover:text-white'
                    }`}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>

            {/* Chronological List or Filter Empty State */}
            {filtered.length === 0 ? (
              <div className="mt-5 flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-[#F4F7FE]/60 px-6 py-10 text-center dark:border-slate-700 dark:bg-slate-900/50">
                <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                  No hay gastos que coincidan con este filtro.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCategory('all');
                    setQuery('');
                  }}
                  className="mt-3 text-sm font-semibold text-[#2B62F6] hover:underline dark:text-blue-400"
                >
                  Limpiar filtros
                </button>
              </div>
            ) : (
          <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.map((expense) => {
              const category = CATEGORIES[expense.category];
              return (
                <li
                  key={expense.id}
                  data-testid="movement-row"
                  className="-mx-2 flex items-center justify-between gap-2 rounded-xl px-2 py-2.5 transition-colors hover:bg-[#F4F7FE] dark:hover:bg-slate-800/60"
                >
                  <button
                    type="button"
                    onClick={() => onSelectExpense(expense)}
                    aria-label={`Ver detalle de ${expense.title}`}
                    className="flex min-w-0 flex-1 items-center justify-between gap-3 rounded-lg py-0.5 text-left focus-visible:outline-2 focus-visible:outline-[#2B62F6]"
                  >
                    <div className="flex min-w-0 items-center gap-3.5">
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

                    <span className="shrink-0 font-display text-sm font-bold text-slate-900 tabular-nums dark:text-slate-100 sm:text-base">
                      -{formatCurrency(expense.amount)}
                    </span>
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
          </>
        )}
      </div>
    </Modal>
  );
}
