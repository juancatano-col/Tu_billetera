import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Pencil,
  Receipt,
  Wallet,
} from 'lucide-react';
import {
  ALERT_THRESHOLD_PERCENT,
  formatCurrency,
  validateBudgetInput,
  type BudgetSummary,
} from '../utils/budget';

interface BudgetHeroProps {
  monthLabel: string;
  summary: BudgetSummary;
  remainingAllowance: { remainingDays: number; perDay: number } | null;
  isEditingBudget: boolean;
  onStartEditBudget: () => void;
  onCancelEditBudget: () => void;
  onSaveBudget: (newBudget: number) => Promise<void> | void;
}

export function BudgetHero({
  monthLabel,
  summary,
  remainingAllowance,
  isEditingBudget,
  onStartEditBudget,
  onCancelEditBudget,
  onSaveBudget,
}: BudgetHeroProps) {
  const [rawInput, setRawInput] = useState(String(summary.budget));
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isEditingBudget) {
      setRawInput(String(summary.budget));
      setError(null);
      setIsSaving(false);
      requestAnimationFrame(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      });
    }
  }, [isEditingBudget, summary.budget]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    const result = validateBudgetInput(rawInput);
    if (!result.valid || result.value === undefined) {
      setError(result.error ?? 'Monto inválido.');
      return;
    }
    setError(null);
    setIsSaving(true);
    try {
      await onSaveBudget(result.value);
    } catch {
      setError('No pudimos guardar el presupuesto. Intenta de nuevo.');
      setIsSaving(false);
    }
  };

  const handleInputKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onCancelEditBudget();
    }
  };

  const progressWidth = Math.min(100, Math.max(0, summary.spentPercent));

  const statusConfig = {
    healthy: {
      icon: CheckCircle2,
      textClass: 'text-[#15803D] dark:text-emerald-400',
      barClass: 'bg-[#2B62F6] dark:bg-blue-500',
      availableClass: 'text-[#0F172A] dark:text-slate-100',
      availableTileBg:
        'bg-[#E7F8EE] dark:bg-emerald-950/50 dark:border dark:border-emerald-800/50',
      availableIconBg: 'bg-[#16A34A] dark:bg-emerald-600',
    },
    warning: {
      icon: AlertTriangle,
      textClass: 'text-[#B45309] dark:text-amber-400',
      barClass: 'bg-amber-500 dark:bg-amber-400',
      availableClass: 'text-[#B45309] dark:text-amber-400',
      availableTileBg:
        'bg-[#FEF3C7]/85 dark:bg-amber-950/45 dark:border dark:border-amber-800/50',
      availableIconBg: 'bg-[#D97706] dark:bg-amber-600',
    },
    exceeded: {
      icon: AlertOctagon,
      textClass: 'text-[#B91C1C] dark:text-red-400',
      barClass: 'bg-red-600 dark:bg-red-500',
      availableClass: 'text-[#B91C1C] dark:text-red-400',
      availableTileBg:
        'bg-[#FEE2E2] dark:bg-red-950/55 dark:border dark:border-red-800/55',
      availableIconBg: 'bg-[#DC2626] dark:bg-red-600',
    },
  }[summary.health];

  const balanceStatusClass = summary.isNegativeBalance
    ? 'text-[#B91C1C] dark:text-red-400'
    : 'text-[#15803D] dark:text-emerald-400';

  const StatusIcon = statusConfig.icon;

  return (
    <section
      aria-labelledby="budget-hero-heading"
      data-testid="budget-hero"
      data-budget-health={summary.health}
      className="rounded-2xl border border-slate-200/70 bg-white p-6 shadow-[0_4px_24px_rgba(15,23,42,0.035)] dark:border-slate-800 dark:bg-[#111827] dark:shadow-none sm:p-8"
    >
      {/* Top Context & Primary Action Row */}
      <div className="flex flex-wrap items-start justify-between gap-4 sm:items-center">
        <div className="flex flex-col items-start gap-1 sm:flex-row sm:items-center sm:gap-2.5">
          <span
            id="budget-hero-heading"
            className="font-display text-base font-bold text-slate-900 dark:text-slate-100"
          >
            Presupuesto de {monthLabel}
          </span>
          <span
            aria-hidden="true"
            className="hidden text-slate-300 dark:text-slate-600 sm:inline"
          >
            ·
          </span>
          <span className={`inline-flex items-center gap-1.5 text-sm font-semibold ${statusConfig.textClass}`}>
            <StatusIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{summary.statusLabel}</span>
          </span>
        </div>

        {!isEditingBudget && (
          <button
            type="button"
            onClick={onStartEditBudget}
            data-testid="edit-budget-button"
            className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-[#EAF2FF]/60 px-3.5 py-2 text-sm font-semibold text-[#2B62F6] transition-colors hover:bg-[#EAF2FF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2B62F6] dark:border-blue-800/70 dark:bg-blue-950/50 dark:text-blue-300 dark:hover:bg-blue-900/60 whitespace-nowrap shrink-0"
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Ajustar presupuesto</span>
          </button>
        )}
      </div>

      {/* Inline Budget Editor */}
      {isEditingBudget && (
        <form
          onSubmit={handleSubmit}
          noValidate
          className="mt-5 rounded-xl border border-blue-200 bg-[#F4F7FE] p-4 dark:border-blue-900/70 dark:bg-[#0F172A]"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <label
                htmlFor="monthly-budget-input"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Presupuesto mensual para {monthLabel}
              </label>
              <div className="relative mt-1.5">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-base font-medium text-slate-500 dark:text-slate-400"
                >
                  $
                </span>
                <input
                  ref={inputRef}
                  id="monthly-budget-input"
                  type="text"
                  inputMode="numeric"
                  value={rawInput}
                  onChange={(e) => {
                    setRawInput(e.target.value);
                    if (error) setError(null);
                  }}
                  onKeyDown={handleInputKeyDown}
                  aria-invalid={error ? 'true' : 'false'}
                  aria-describedby={error ? 'budget-input-error' : undefined}
                  className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-8 pr-4 text-base font-semibold text-slate-900 tabular-nums focus:border-[#2B62F6] focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
                  placeholder="2000"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="submit"
                disabled={isSaving}
                className="rounded-xl bg-[#2B62F6] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1D4ED8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2B62F6] disabled:opacity-70 whitespace-nowrap"
              >
                {isSaving ? 'Guardando...' : 'Guardar'}
              </button>
              <button
                type="button"
                onClick={onCancelEditBudget}
                disabled={isSaving}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-400 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
              >
                Cancelar
              </button>
            </div>
          </div>

          {error && (
            <p
              id="budget-input-error"
              role="alert"
              className="mt-2 text-sm font-medium text-red-700 dark:text-red-400"
            >
              {error}
            </p>
          )}
        </form>
      )}

      {/* 3-Second Scannable Saldo Disponible + Estado de cuenta + Pastel KPI Formula Strip */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
        <div className="lg:col-span-5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
            <span className="font-medium text-slate-500 dark:text-slate-400">
              {summary.isNegativeBalance ? 'Saldo excedido' : 'Saldo disponible'}
            </span>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
              ·
            </span>
            <span
              data-testid="account-balance-status"
              className={`font-semibold ${balanceStatusClass}`}
            >
              {summary.balanceLabel}
            </span>
          </div>
          <p
            data-testid="available-balance"
            className={`mt-1 font-display text-4xl font-extrabold tracking-tight tabular-nums sm:text-[44px] sm:leading-none ${statusConfig.availableClass}`}
          >
            {formatCurrency(summary.available)}
          </p>
          <p className={`mt-2.5 text-sm font-medium ${statusConfig.textClass}`}>
            {summary.statusDetail}
            {remainingAllowance && summary.available > 0 && (
              <span className="font-normal text-slate-500 dark:text-slate-400">
                {' '}· Hasta {formatCurrency(remainingAllowance.perDay)}/día ({remainingAllowance.remainingDays}{' '}
                {remainingAllowance.remainingDays === 1 ? 'día restante' : 'días restantes'})
              </span>
            )}
          </p>
        </div>

        {/* 3 Pastel KPI Formula Tiles: Presupuesto − Gastos = Disponible */}
        <div className="lg:col-span-7">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:gap-2">
            {/* Tile 1: Presupuesto */}
            <div className="flex flex-1 items-center gap-3 rounded-xl bg-[#EAF2FF] px-3.5 py-3 dark:border dark:border-blue-800/40 dark:bg-blue-950/45">
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#2B62F6] text-white">
                <Calendar className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p
                  data-testid="total-budget"
                  className="font-display text-lg font-bold text-slate-900 tabular-nums leading-tight dark:text-slate-100"
                >
                  {formatCurrency(summary.budget)}
                </p>
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Presupuesto
                </p>
              </div>
            </div>

            <span
              aria-hidden="true"
              className="hidden px-0.5 font-display text-lg font-bold text-slate-400 dark:text-slate-500 sm:inline"
            >
              −
            </span>

            {/* Tile 2: Gastos */}
            <div className="flex flex-1 items-center gap-3 rounded-xl bg-[#EEF1FF] px-3.5 py-3 dark:border dark:border-indigo-800/40 dark:bg-indigo-950/45">
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#4F46E5] text-white">
                <Receipt className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p
                  data-testid="total-spent"
                  className="font-display text-lg font-bold text-slate-900 tabular-nums leading-tight dark:text-slate-100"
                >
                  {formatCurrency(summary.spent)}
                </p>
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Gastos
                </p>
              </div>
            </div>

            <span
              aria-hidden="true"
              className="hidden px-0.5 font-display text-lg font-bold text-slate-400 dark:text-slate-500 sm:inline"
            >
              =
            </span>

            {/* Tile 3: Disponible */}
            <div className={`flex flex-1 items-center gap-3 rounded-xl px-3.5 py-3 ${statusConfig.availableTileBg}`}>
              <span
                className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white ${statusConfig.availableIconBg}`}
              >
                <Wallet className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p
                  className={`font-display text-lg font-bold tabular-nums leading-tight ${statusConfig.availableClass}`}
                >
                  {formatCurrency(summary.available)}
                </p>
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Disponible
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Gastado sobre presupuesto progress bar */}
      <div className="mt-6">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2 text-xs tabular-nums">
          <span className="font-medium text-slate-600 dark:text-slate-300">
            Gastado sobre presupuesto:{' '}
            <strong
              data-testid="spent-percent-summary"
              className="font-semibold text-slate-900 dark:text-slate-100"
            >
              {formatCurrency(summary.spent)}
            </strong>{' '}
            de {formatCurrency(summary.budget)} ({summary.spentPercent}%)
          </span>
          <span className="font-medium text-slate-600 dark:text-slate-300">
            Disponible:{' '}
            <strong className={`font-semibold ${statusConfig.availableClass}`}>
              {formatCurrency(summary.available)}
            </strong>
          </span>
        </div>

        <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div
            role="progressbar"
            aria-label="Porcentaje del presupuesto gastado"
            aria-valuenow={Math.min(100, summary.spentPercent)}
            aria-valuemin={0}
            aria-valuemax={100}
            className={`h-full rounded-full transition-all duration-300 ease-out ${statusConfig.barClass}`}
            style={{ width: `${progressWidth}%` }}
          />
          <span
            aria-hidden="true"
            title={`Umbral de alerta (${ALERT_THRESHOLD_PERCENT}%)`}
            className="absolute inset-y-0 w-0.5 bg-slate-400/80 dark:bg-slate-500"
            style={{ left: `${ALERT_THRESHOLD_PERCENT}%` }}
          />
        </div>

        <div className="mt-1.5 flex items-center justify-end text-xs text-slate-500 tabular-nums dark:text-slate-400">
          <span>
            Umbral de alerta al {ALERT_THRESHOLD_PERCENT}% ({formatCurrency((summary.budget * ALERT_THRESHOLD_PERCENT) / 100)})
          </span>
        </div>
      </div>
    </section>
  );
}
