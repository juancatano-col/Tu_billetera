import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, LogOut, Moon, Sun, Wallet } from 'lucide-react';
import { formatCurrency, validateBudgetInput } from '../utils/budget';

interface BudgetOnboardingScreenProps {
  userEmail: string;
  monthLabel: string;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onConfirmBudget: (budget: number) => Promise<void>;
  onSignOut: () => Promise<void>;
}

const PRESET_BUDGETS = [1000, 1500, 2000, 3000];

export function BudgetOnboardingScreen({
  userEmail,
  monthLabel,
  theme,
  onToggleTheme,
  onConfirmBudget,
  onSignOut,
}: BudgetOnboardingScreenProps) {
  const [rawBudget, setRawBudget] = useState('2000');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const validation = validateBudgetInput(rawBudget);
    if (!validation.valid || validation.value === undefined) {
      setError(validation.error ?? 'Ingresa un monto válido.');
      return;
    }

    setError(null);
    setIsSaving(true);
    try {
      await onConfirmBudget(validation.value);
    } catch {
      setError('No pudimos guardar tu presupuesto. Intenta de nuevo.');
      setIsSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F7FE] text-[#0F172A] transition-colors dark:bg-[#0B1120] dark:text-slate-100">
      <header className="border-b border-slate-200/70 bg-white dark:border-slate-800 dark:bg-[#111827]">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:px-8 sm:py-4">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#2B62F6] text-white shadow-[0_6px_14px_rgba(43,98,246,0.28)]">
              <Wallet className="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
            <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Tu billetera
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-pressed={theme === 'dark'}
              aria-label={theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-[#F4F7FE] text-slate-700 transition-colors hover:bg-slate-200/70 dark:border-slate-700 dark:bg-[#1E293B] dark:text-amber-300 dark:hover:bg-slate-700"
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => void onSignOut()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#1E293B] dark:text-slate-200 dark:hover:bg-slate-700 sm:text-sm"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Salir</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-xl flex-col justify-center px-4 py-12 sm:px-6 sm:py-20">
        <section
          aria-labelledby="onboarding-budget-heading"
          data-testid="budget-onboarding-screen"
          className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_4px_24px_rgba(15,23,42,0.045)] dark:border-slate-800 dark:bg-[#111827] dark:shadow-none sm:p-8"
        >
          <p className="text-xs font-semibold text-[#2B62F6] dark:text-blue-400">
            Primer paso{userEmail ? ` · ${userEmail}` : ''}
          </p>

          <h1
            id="onboarding-budget-heading"
            className="mt-2 font-display text-2xl font-extrabold tracking-tight text-slate-900 text-balance dark:text-slate-100 sm:text-3xl"
          >
            ¿Cuál es tu presupuesto mensual?
          </h1>

          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300 sm:text-base">
            Define el tope con el que quieres empezar en {monthLabel}. Tu cuenta iniciará desde cero con 0 gastos y podrás cambiar este monto cuando quieras.
          </p>

          <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-5">
            <div>
              <label
                htmlFor="onboarding-budget-input"
                className="block text-sm font-semibold text-slate-800 dark:text-slate-200"
              >
                Presupuesto mensual
              </label>
              <div className="relative mt-2">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-4 flex items-center font-display text-2xl font-bold text-slate-400 dark:text-slate-500"
                >
                  $
                </span>
                <input
                  ref={inputRef}
                  id="onboarding-budget-input"
                  type="text"
                  inputMode="numeric"
                  value={rawBudget}
                  onChange={(e) => {
                    setRawBudget(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="2000"
                  aria-invalid={error ? 'true' : 'false'}
                  aria-describedby={error ? 'onboarding-budget-error' : undefined}
                  className="w-full rounded-xl border border-slate-300 bg-[#F4F7FE]/50 py-3.5 pl-10 pr-4 font-display text-3xl font-extrabold text-slate-900 tabular-nums placeholder:text-slate-300 focus:border-[#2B62F6] focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-[#0F172A] dark:text-slate-100 dark:placeholder:text-slate-600"
                />
              </div>

              {error && (
                <p
                  id="onboarding-budget-error"
                  role="alert"
                  className="mt-2 text-sm font-medium text-red-700 dark:text-red-400"
                >
                  {error}
                </p>
              )}
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-500 dark:text-slate-400">
                Sugerencias rápidas
              </span>
              <div className="mt-2 flex flex-wrap gap-2">
                {PRESET_BUDGETS.map((preset) => {
                  const isActive = rawBudget.replace(/[$,\s]/g, '').trim() === String(preset);
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        setRawBudget(String(preset));
                        setError(null);
                      }}
                      className={`rounded-lg border px-3.5 py-1.5 text-sm font-semibold tabular-nums transition-colors ${
                        isActive
                          ? 'border-[#2B62F6] bg-[#EAF2FF] text-[#2B62F6] dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0F172A] dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      {formatCurrency(preset)}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="submit"
              disabled={isSaving}
              data-testid="onboarding-submit-button"
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#2B62F6] px-6 py-3 text-sm font-semibold text-white shadow-[0_6px_16px_rgba(43,98,246,0.24)] transition-colors hover:bg-[#1D4ED8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2B62F6] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span>{isSaving ? 'Guardando presupuesto...' : 'Guardar presupuesto y empezar'}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>
        </section>
      </main>
    </div>
  );
}
