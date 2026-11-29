import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Check } from 'lucide-react';
import {
  CATEGORIES,
  validateExpenseInput,
  type CategoryId,
  type Expense,
} from '../utils/budget';
import { CategoryIcon } from './CategoryIcon';
import { Modal } from './Modal';

interface NewExpenseModalProps {
  defaultDate: string;
  monthLabel: string;
  initialExpense?: Expense | null;
  onClose: () => void;
  onSaveExpense: (
    expense: Omit<Expense, 'id'>,
    existingId?: string
  ) => Promise<void> | void;
}

const CATEGORY_LIST = Object.values(CATEGORIES);

export function NewExpenseModal({
  defaultDate,
  monthLabel,
  initialExpense,
  onClose,
  onSaveExpense,
}: NewExpenseModalProps) {
  const isEditing = Boolean(initialExpense);
  const [amountRaw, setAmountRaw] = useState(
    initialExpense ? String(initialExpense.amount) : ''
  );
  const [category, setCategory] = useState<CategoryId | ''>(
    initialExpense ? initialExpense.category : ''
  );
  const [title, setTitle] = useState(initialExpense ? initialExpense.title : '');
  const [date, setDate] = useState(
    initialExpense ? initialExpense.date : defaultDate
  );
  const [errors, setErrors] = useState<{
    amount?: string;
    title?: string;
    category?: string;
    date?: string;
    submit?: string;
  }>({});
  const [isSaving, setIsSaving] = useState(false);

  const amountInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    requestAnimationFrame(() => {
      amountInputRef.current?.focus();
      if (isEditing) {
        amountInputRef.current?.select();
      }
    });
  }, [isEditing]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    const result = validateExpenseInput({
      amountRaw,
      title,
      category,
      date,
    });

    if (!result.valid || !result.parsedAmount || !category) {
      setErrors(result.errors);
      return;
    }

    setIsSaving(true);
    setErrors({});
    try {
      await onSaveExpense(
        {
          amount: result.parsedAmount,
          category,
          title: title.trim(),
          date,
          createdAt: initialExpense?.createdAt,
        },
        initialExpense?.id
      );
    } catch {
      setErrors({
        submit: 'No pudimos guardar el gasto en la base de datos. Intenta de nuevo.',
      });
      setIsSaving(false);
    }
  };

  return (
    <Modal
      titleId="new-expense-modal-title"
      title={isEditing ? 'Editar gasto' : 'Nuevo gasto'}
      subtitle={
        isEditing
          ? `Actualiza los datos del movimiento en ${monthLabel}.`
          : `Registra lo que acabas de pagar en ${monthLabel}.`
      }
      maxWidthClass="max-w-xl"
      onClose={onClose}
    >
      <form
        onSubmit={handleSubmit}
        noValidate
        data-testid="new-expense-modal"
        className="space-y-5"
      >
        {/* 1. Monto */}
        <div>
          <label
            htmlFor="expense-amount-input"
            className="block text-sm font-semibold text-slate-800 dark:text-slate-200"
          >
            Monto
          </label>
          <div className="relative mt-1.5">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-4 flex items-center font-display text-xl font-bold text-slate-400 dark:text-slate-500"
            >
              $
            </span>
            <input
              ref={amountInputRef}
              id="expense-amount-input"
              type="text"
              inputMode="numeric"
              value={amountRaw}
              onChange={(e) => {
                setAmountRaw(e.target.value);
                if (errors.amount) setErrors((prev) => ({ ...prev, amount: undefined }));
              }}
              placeholder="0"
              aria-invalid={errors.amount ? 'true' : 'false'}
              aria-describedby={errors.amount ? 'expense-amount-error' : undefined}
              className="w-full rounded-xl border border-slate-300 bg-[#F4F7FE]/40 py-3 pl-9 pr-4 font-display text-2xl font-extrabold text-slate-900 tabular-nums placeholder:text-slate-300 focus:border-[#2B62F6] focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-[#0F172A] dark:text-slate-100 dark:placeholder:text-slate-600 dark:focus:bg-[#0F172A]"
            />
          </div>
          {errors.amount && (
            <p id="expense-amount-error" role="alert" className="mt-1.5 text-sm font-medium text-red-700 dark:text-red-400">
              {errors.amount}
            </p>
          )}
        </div>

        {/* 2. Categoría */}
        <div>
          <span
            id="expense-category-label"
            className="block text-sm font-semibold text-slate-800 dark:text-slate-200"
          >
            Categoría
          </span>
          <div
            role="radiogroup"
            aria-labelledby="expense-category-label"
            className="mt-2 grid grid-cols-2 gap-2.5 sm:grid-cols-3"
          >
            {CATEGORY_LIST.map((cat) => {
              const isSelected = category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => {
                    setCategory(cat.id);
                    if (errors.category) {
                      setErrors((prev) => ({ ...prev, category: undefined }));
                    }
                  }}
                  className={`flex items-center gap-2 rounded-xl border px-2.5 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-[#2B62F6] ${
                    isSelected
                      ? 'border-[#2B62F6] bg-[#EAF2FF]/70 text-slate-900 dark:border-blue-500 dark:bg-blue-950/60 dark:text-slate-100'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0F172A] dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <CategoryIcon category={cat.id} size="sm" />
                  <span className="text-[13px] font-semibold leading-tight">
                    {cat.label}
                  </span>
                </button>
              );
            })}
          </div>
          {errors.category && (
            <p role="alert" className="mt-1.5 text-sm font-medium text-red-700 dark:text-red-400">
              {errors.category}
            </p>
          )}
        </div>

        {/* 3. Descripción */}
        <div>
          <label
            htmlFor="expense-title-input"
            className="block text-sm font-semibold text-slate-800 dark:text-slate-200"
          >
            Descripción
          </label>
          <input
            id="expense-title-input"
            type="text"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (errors.title) setErrors((prev) => ({ ...prev, title: undefined }));
            }}
            placeholder="Ej. Almuerzo, taxi al centro, café"
            maxLength={80}
            aria-invalid={errors.title ? 'true' : 'false'}
            aria-describedby={errors.title ? 'expense-title-error' : undefined}
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#2B62F6] focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-[#0F172A] dark:text-slate-100 dark:placeholder:text-slate-500"
          />
          {errors.title && (
            <p id="expense-title-error" role="alert" className="mt-1.5 text-sm font-medium text-red-700 dark:text-red-400">
              {errors.title}
            </p>
          )}
        </div>

        {/* 4. Fecha */}
        <div>
          <label
            htmlFor="expense-date-input"
            className="block text-sm font-semibold text-slate-800 dark:text-slate-200"
          >
            Fecha
          </label>
          <input
            id="expense-date-input"
            type="date"
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              if (errors.date) setErrors((prev) => ({ ...prev, date: undefined }));
            }}
            aria-invalid={errors.date ? 'true' : 'false'}
            aria-describedby={errors.date ? 'expense-date-error' : undefined}
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-900 tabular-nums focus:border-[#2B62F6] focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-[#0F172A] dark:text-slate-100 dark:[color-scheme:dark]"
          />
          {errors.date && (
            <p id="expense-date-error" role="alert" className="mt-1.5 text-sm font-medium text-red-700 dark:text-red-400">
              {errors.date}
            </p>
          )}
        </div>

        {errors.submit && (
          <p
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700 dark:border-red-900/70 dark:bg-red-950/60 dark:text-red-300"
          >
            {errors.submit}
          </p>
        )}

        {/* Actions */}
        <div className="flex flex-col-reverse gap-2.5 pt-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-slate-400 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#2B62F6] px-6 py-2.5 text-sm font-semibold text-white shadow-[0_6px_16px_rgba(43,98,246,0.24)] transition-colors hover:bg-[#1D4ED8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2B62F6] disabled:opacity-70"
          >
            <Check className="h-4 w-4" aria-hidden="true" />
            <span>
              {isSaving
                ? 'Guardando...'
                : isEditing
                  ? 'Guardar cambios'
                  : 'Guardar gasto'}
            </span>
          </button>
        </div>
      </form>
    </Modal>
  );
}
