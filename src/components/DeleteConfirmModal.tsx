import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import {
  CATEGORIES,
  formatCurrency,
  formatExpenseDate,
  type Expense,
} from '../utils/budget';
import { CategoryIcon } from './CategoryIcon';
import { Modal } from './Modal';

interface DeleteConfirmModalProps {
  expense: Expense;
  referenceIsoDate?: string;
  onCancel: () => void;
  onConfirmDelete: (expense: Expense) => Promise<void> | void;
}

export function DeleteConfirmModal({
  expense,
  referenceIsoDate,
  onCancel,
  onConfirmDelete,
}: DeleteConfirmModalProps) {
  const category = CATEGORIES[expense.category];
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const handleConfirm = async () => {
    if (isDeleting) return;
    setIsDeleting(true);
    setDeleteError(null);
    try {
      await onConfirmDelete(expense);
    } catch {
      setDeleteError('No pudimos eliminar el gasto. Intenta de nuevo.');
      setIsDeleting(false);
    }
  };

  return (
    <Modal
      titleId="delete-confirm-modal-title"
      title="¿Eliminar movimiento?"
      subtitle="Esta acción actualizará tu saldo disponible y las métricas del mes."
      maxWidthClass="max-w-md"
      role="alertdialog"
      onClose={onCancel}
    >
      <div data-testid="delete-confirm-modal" className="space-y-5">
        <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-[#F4F7FE]/70 p-4 dark:border-slate-800 dark:bg-[#0F172A]">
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

          <p className="shrink-0 font-display text-base font-bold text-slate-900 tabular-nums dark:text-slate-100">
            -{formatCurrency(expense.amount)}
          </p>
        </div>

        <p className="text-sm text-slate-600 dark:text-slate-300">
          ¿Seguro que deseas eliminar este gasto de tu billetera? No podrás deshacer esta acción.
        </p>

        {deleteError && (
          <p
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700 dark:border-red-900/70 dark:bg-red-950/60 dark:text-red-300"
          >
            {deleteError}
          </p>
        )}

        <div className="flex flex-col-reverse gap-2.5 pt-1 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onCancel}
            disabled={isDeleting}
            className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-slate-400 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={isDeleting}
            data-testid="confirm-delete-button"
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-red-600 px-5 py-2.5 text-sm font-semibold text-white shadow-[0_6px_16px_rgba(220,38,38,0.22)] transition-colors hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 disabled:opacity-70 dark:bg-red-600 dark:hover:bg-red-500"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            <span>{isDeleting ? 'Eliminando...' : 'Eliminar gasto'}</span>
          </button>
        </div>
      </div>
    </Modal>
  );
}
