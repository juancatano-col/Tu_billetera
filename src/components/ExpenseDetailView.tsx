import { Pencil, Trash2 } from 'lucide-react';
import {
  CATEGORIES,
  calculateBudgetSharePercent,
  formatCurrency,
  formatFullSpanishDate,
  type Expense,
} from '../utils/budget';
import { CategoryIcon } from './CategoryIcon';
import { Modal } from './Modal';

interface ExpenseDetailModalProps {
  expense: Expense | null;
  monthLabel: string;
  monthlyBudget: number;
  backLabel: string;
  onClose: () => void;
  onEditExpense: (expense: Expense) => void;
  onRequestDeleteExpense: (expense: Expense) => void;
}

export function ExpenseDetailModal({
  expense,
  monthLabel,
  monthlyBudget,
  backLabel,
  onClose,
  onEditExpense,
  onRequestDeleteExpense,
}: ExpenseDetailModalProps) {
  if (!expense) {
    return (
      <Modal
        titleId="expense-detail-modal-title"
        title="Detalle del gasto"
        maxWidthClass="max-w-md"
        onClose={onClose}
      >
        <div
          data-testid="empty-detail"
          className="rounded-xl bg-[#F4F7FE]/70 px-6 py-10 text-center dark:bg-[#0F172A]/70"
        >
          <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
            Selecciona un gasto en Movimientos para ver el detalle
          </p>
        </div>
      </Modal>
    );
  }

  const category = CATEGORIES[expense.category];
  const budgetShare = calculateBudgetSharePercent(expense.amount, monthlyBudget);

  return (
    <Modal
      titleId="expense-detail-modal-title"
      title="Detalle del gasto"
      subtitle={category.label}
      maxWidthClass="max-w-md"
      onClose={onClose}
    >
      <div data-testid="expense-detail-modal">
        <div className="flex items-center gap-3.5">
          <CategoryIcon category={expense.category} />
          <div className="min-w-0">
            <p className={`text-xs font-bold ${category.textClass}`}>
              {category.label}
            </p>
            <h3 className="truncate font-display text-lg font-extrabold text-slate-900 dark:text-slate-100 sm:text-xl">
              {expense.title}
            </h3>
          </div>
        </div>

        {/* Highlighted Amount */}
        <div className="mt-5 rounded-xl bg-[#F4F7FE] p-4 dark:bg-[#0F172A]">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Monto del gasto
          </p>
          <p
            data-testid="detail-amount"
            className="mt-1 font-display text-3xl font-extrabold tracking-tight text-slate-900 tabular-nums dark:text-slate-100"
          >
            -{formatCurrency(expense.amount)}
          </p>
        </div>

        {/* Complete Information Breakdown */}
        <dl className="mt-5 divide-y divide-slate-100 text-sm dark:divide-slate-800">
          <div className="flex items-center justify-between gap-4 py-3">
            <dt className="font-medium text-slate-500 dark:text-slate-400">Fecha</dt>
            <dd className="text-right font-semibold text-slate-900 dark:text-slate-100">
              {formatFullSpanishDate(expense.date)}
            </dd>
          </div>

          <div className="flex items-center justify-between gap-4 py-3">
            <dt className="font-medium text-slate-500 dark:text-slate-400">Categoría</dt>
            <dd className={`font-semibold ${category.textClass}`}>
              {category.label}
            </dd>
          </div>

          <div className="flex items-center justify-between gap-4 py-3">
            <dt className="font-medium text-slate-500 dark:text-slate-400">
              Presupuesto del mes
            </dt>
            <dd className="font-semibold text-slate-900 tabular-nums dark:text-slate-100">
              {monthLabel} ({formatCurrency(monthlyBudget)})
            </dd>
          </div>

          <div className="flex items-center justify-between gap-4 py-3">
            <dt className="font-medium text-slate-500 dark:text-slate-400">
              Impacto en el presupuesto
            </dt>
            <dd className="font-semibold text-slate-900 tabular-nums dark:text-slate-100">
              {budgetShare} del presupuesto mensual
            </dd>
          </div>
        </dl>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-100 pt-4 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onEditExpense(expense)}
              data-testid="detail-edit-button"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-[#2B62F6] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Editar</span>
            </button>
            <button
              type="button"
              onClick={() => onRequestDeleteExpense(expense)}
              data-testid="detail-delete-button"
              className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50/70 px-3.5 py-2 text-sm font-semibold text-red-700 transition-colors hover:bg-red-100 focus-visible:outline-2 focus-visible:outline-red-600 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-400 dark:hover:bg-red-950"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Eliminar</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-[#2B62F6] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#1D4ED8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2B62F6]"
          >
            {backLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}
