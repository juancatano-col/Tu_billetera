import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Moon, Plus, Sun, Wallet } from 'lucide-react';
import { BudgetHero } from './components/BudgetHero';
import { DailyExpensesChart } from './components/DailyExpensesChart';
import { DeleteConfirmModal } from './components/DeleteConfirmModal';
import { ExpenseDetailModal } from './components/ExpenseDetailView';
import { MovementsModal } from './components/MovementsView';
import { NewExpenseModal } from './components/NewExpenseView';
import { RecentExpensesList } from './components/RecentExpensesList';
import { MONTH_DATASETS } from './data/mockExpenses';
import {
  aggregateDailyExpenses,
  calculateBudgetSummary,
  calculateRemainingDailyAllowance,
  formatCurrency,
  getDaysInMonth,
  getLatestExpenses,
  type Expense,
} from './utils/budget';

type ThemeMode = 'light' | 'dark';
type ReturnTarget = 'dashboard' | 'history' | 'detail';

interface StatusNotice {
  type: 'created' | 'updated' | 'deleted';
  expense: Expense;
}

function getInitialTheme(): ThemeMode {
  try {
    const saved = window.localStorage.getItem('tu-billetera-theme');
    if (saved === 'dark' || saved === 'light') {
      return saved;
    }
  } catch {
    // Ignore storage access errors
  }
  return 'light';
}

function getInitialDetailTarget(): { id: string; fromHistory: boolean } | null {
  if (typeof window === 'undefined') return null;
  if (new URLSearchParams(window.location.search).get('view') === 'detail') {
    return { id: '__empty__', fromHistory: false };
  }
  return null;
}

function buildInitialExpensesByMonth(): Record<string, Expense[]> {
  const map: Record<string, Expense[]> = {};
  for (const ds of MONTH_DATASETS) {
    map[ds.key] = [...ds.expenses];
  }
  return map;
}

function buildInitialBudgetsByMonth(): Record<string, number> {
  const map: Record<string, number> = {};
  for (const ds of MONTH_DATASETS) {
    map[ds.key] = ds.defaultBudget;
  }
  return map;
}

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const [selectedMonthKey, setSelectedMonthKey] = useState<string>(MONTH_DATASETS[0].key);
  const [expensesByMonth, setExpensesByMonth] = useState<Record<string, Expense[]>>(
    buildInitialExpensesByMonth
  );
  const [budgetsByMonth, setBudgetsByMonth] = useState<Record<string, number>>(
    buildInitialBudgetsByMonth
  );
  const [isEditingBudget, setIsEditingBudget] = useState(false);
  const [highlightedDay, setHighlightedDay] = useState<number | null>(null);
  const [statusNotice, setStatusNotice] = useState<StatusNotice | null>(null);

  // Modal states rendered over the Dashboard
  const [expenseFormModal, setExpenseFormModal] = useState<{
    mode: 'create' | 'edit';
    expense?: Expense;
    returnTo: ReturnTarget;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{
    expense: Expense;
    returnTo: ReturnTarget;
  } | null>(null);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [detailTarget, setDetailTarget] = useState<{
    id: string;
    fromHistory: boolean;
  } | null>(getInitialDetailTarget);

  useEffect(() => {
    const isDark = theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    document.documentElement.style.colorScheme = theme;
    try {
      window.localStorage.setItem('tu-billetera-theme', theme);
    } catch {
      // Ignore storage access errors
    }
  }, [theme]);

  const activeDataset = useMemo(
    () =>
      MONTH_DATASETS.find((m) => m.key === selectedMonthKey) ?? MONTH_DATASETS[0],
    [selectedMonthKey]
  );

  const isCurrentMonth = activeDataset.key === MONTH_DATASETS[0].key;
  const activeReferenceDate = `${activeDataset.year}-${String(
    activeDataset.monthIndex + 1
  ).padStart(2, '0')}-${String(activeDataset.currentDay).padStart(2, '0')}`;

  const referenceIsoDate = isCurrentMonth ? activeReferenceDate : undefined;

  const activeExpenses = expensesByMonth[activeDataset.key] ?? [];
  const activeBudget = budgetsByMonth[activeDataset.key] ?? activeDataset.defaultBudget;

  const summary = useMemo(
    () => calculateBudgetSummary(activeBudget, activeExpenses),
    [activeBudget, activeExpenses]
  );

  const daysInMonth = useMemo(
    () => getDaysInMonth(activeDataset.year, activeDataset.monthIndex),
    [activeDataset.year, activeDataset.monthIndex]
  );

  const remainingAllowance = useMemo(
    () =>
      calculateRemainingDailyAllowance(
        summary.available,
        daysInMonth,
        activeDataset.currentDay,
        isCurrentMonth
      ),
    [summary.available, daysInMonth, activeDataset.currentDay, isCurrentMonth]
  );

  const dailyPoints = useMemo(
    () =>
      aggregateDailyExpenses(
        activeExpenses,
        activeDataset.year,
        activeDataset.monthIndex,
        activeDataset.currentDay
      ),
    [activeExpenses, activeDataset]
  );

  const latestFiveExpenses = useMemo(
    () => getLatestExpenses(activeExpenses, 5),
    [activeExpenses]
  );

  const selectedExpense = useMemo(() => {
    if (!detailTarget) return null;
    for (const list of Object.values(expensesByMonth)) {
      const match = list.find((item) => item.id === detailTarget.id);
      if (match) return match;
    }
    return null;
  }, [detailTarget, expensesByMonth]);

  const handleToggleTheme = () => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  };

  const handleSelectMonth = (monthKey: string) => {
    setSelectedMonthKey(monthKey);
    setIsEditingBudget(false);
    setHighlightedDay(null);
    setStatusNotice(null);
  };

  const handleSaveBudget = (newBudget: number) => {
    setBudgetsByMonth((prev) => ({
      ...prev,
      [activeDataset.key]: newBudget,
    }));
    setIsEditingBudget(false);
  };

  const handleOpenNewExpense = () => {
    setIsEditingBudget(false);
    setIsHistoryOpen(false);
    setDetailTarget(null);
    setDeleteTarget(null);
    setExpenseFormModal({ mode: 'create', returnTo: 'dashboard' });
  };

  const handleOpenEditExpense = (expense: Expense, returnTo: ReturnTarget) => {
    setIsEditingBudget(false);
    if (returnTo === 'history') {
      setIsHistoryOpen(false);
    }
    setExpenseFormModal({ mode: 'edit', expense, returnTo });
  };

  const handleCloseExpenseForm = () => {
    const returnTo = expenseFormModal?.returnTo;
    setExpenseFormModal(null);
    if (returnTo === 'history') {
      setIsHistoryOpen(true);
    }
  };

  const handleSaveExpense = (
    draft: Omit<Expense, 'id'>,
    existingId?: string
  ) => {
    const monthKey = draft.date.slice(0, 7);
    const targetMonthKey = MONTH_DATASETS.some((ds) => ds.key === monthKey)
      ? monthKey
      : activeDataset.key;

    if (existingId) {
      let preservedCreatedAt: number | undefined;
      for (const list of Object.values(expensesByMonth)) {
        const found = list.find((item) => item.id === existingId);
        if (found) {
          preservedCreatedAt = found.createdAt;
          break;
        }
      }

      const updatedExpense: Expense = {
        ...draft,
        id: existingId,
        createdAt: preservedCreatedAt ?? Date.now(),
      };

      setExpensesByMonth((prev) => {
        const next: Record<string, Expense[]> = {};
        for (const [key, list] of Object.entries(prev)) {
          next[key] = list.filter((item) => item.id !== existingId);
        }
        next[targetMonthKey] = [updatedExpense, ...(next[targetMonthKey] ?? [])];
        return next;
      });

      const returnTo = expenseFormModal?.returnTo;
      setSelectedMonthKey(targetMonthKey);
      setStatusNotice({ type: 'updated', expense: updatedExpense });
      setExpenseFormModal(null);
      if (returnTo === 'history') {
        setIsHistoryOpen(true);
      }
      return;
    }

    const now = Date.now();
    const newExpense: Expense = {
      ...draft,
      id: `exp-${now}`,
      createdAt: now,
    };

    setExpensesByMonth((prev) => ({
      ...prev,
      [targetMonthKey]: [newExpense, ...(prev[targetMonthKey] ?? [])],
    }));

    setSelectedMonthKey(targetMonthKey);
    setStatusNotice({ type: 'created', expense: newExpense });
    setExpenseFormModal(null);
  };

  const handleRequestDeleteExpense = (
    expense: Expense,
    returnTo: ReturnTarget
  ) => {
    if (returnTo === 'history') {
      setIsHistoryOpen(false);
    }
    setDeleteTarget({ expense, returnTo });
  };

  const handleCancelDelete = () => {
    const returnTo = deleteTarget?.returnTo;
    setDeleteTarget(null);
    if (returnTo === 'history') {
      setIsHistoryOpen(true);
    }
  };

  const handleConfirmDelete = (expense: Expense) => {
    const returnTo = deleteTarget?.returnTo;
    const reopenHistoryAfterDetail = detailTarget?.fromHistory ?? false;

    setExpensesByMonth((prev) => {
      const next: Record<string, Expense[]> = {};
      for (const [key, list] of Object.entries(prev)) {
        next[key] = list.filter((item) => item.id !== expense.id);
      }
      return next;
    });

    setDeleteTarget(null);
    if (detailTarget?.id === expense.id) {
      setDetailTarget(null);
    }
    setStatusNotice({ type: 'deleted', expense });

    if (returnTo === 'history' || (returnTo === 'detail' && reopenHistoryAfterDetail)) {
      setIsHistoryOpen(true);
    }
  };

  const handleOpenDetail = (expense: Expense, fromHistory: boolean) => {
    if (fromHistory) {
      setIsHistoryOpen(false);
    }
    setDetailTarget({ id: expense.id, fromHistory });
  };

  const handleCloseDetail = () => {
    const shouldReopenHistory = detailTarget?.fromHistory ?? false;
    setDetailTarget(null);
    if (shouldReopenHistory) {
      setIsHistoryOpen(true);
    }
  };

  const noticeText = statusNotice
    ? statusNotice.type === 'created'
      ? `Gasto registrado: ${statusNotice.expense.title} (-${formatCurrency(statusNotice.expense.amount)})`
      : statusNotice.type === 'updated'
        ? `Gasto actualizado: ${statusNotice.expense.title} (-${formatCurrency(statusNotice.expense.amount)})`
        : `Gasto eliminado: ${statusNotice.expense.title} (-${formatCurrency(statusNotice.expense.amount)})`
    : '';

  return (
    <div className="min-h-screen bg-[#F4F7FE] text-[#0F172A] transition-colors dark:bg-[#0B1120] dark:text-slate-100">
      {/* Clean Single-Row Top Bar: Brand — Month Selector — Theme + Primary CTA */}
      <header className="border-b border-slate-200/70 bg-white dark:border-slate-800 dark:bg-[#111827]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2.5 px-4 py-3 sm:flex-nowrap sm:gap-6 sm:px-8 sm:py-4">
          {/* Brand Wordmark */}
          <div className="order-1 flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#2B62F6] text-white shadow-[0_6px_14px_rgba(43,98,246,0.28)] sm:h-9 sm:w-9">
              <Wallet className="h-4 w-4 sm:h-[18px] sm:w-[18px]" aria-hidden="true" />
            </span>
            <h1 className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-lg">
              Tu billetera
            </h1>
          </div>

          {/* Month Switcher */}
          <div
            role="group"
            aria-label="Meses disponibles"
            className="order-3 flex w-full items-center justify-center gap-1 rounded-xl bg-[#F4F7FE] p-1 dark:bg-[#1E293B] sm:order-2 sm:w-auto"
          >
            {[...MONTH_DATASETS].reverse().map((dataset) => {
              const isActive = dataset.key === activeDataset.key;
              const fullMonth = dataset.label.split(' ')[0];
              const shortMonth = fullMonth.slice(0, 3);
              return (
                <button
                  key={dataset.key}
                  type="button"
                  onClick={() => handleSelectMonth(dataset.key)}
                  aria-pressed={isActive}
                  aria-label={dataset.label}
                  className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 sm:flex-none sm:px-3.5 sm:text-sm ${
                    isActive
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-[#0F172A] dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  <span className="sm:hidden">{shortMonth}</span>
                  <span className="hidden sm:inline">{fullMonth}</span>
                </button>
              );
            })}
          </div>

          {/* Theme Switch + Primary Action */}
          <div className="order-2 flex items-center gap-2 shrink-0 sm:order-3">
            <button
              type="button"
              onClick={handleToggleTheme}
              data-testid="theme-toggle"
              aria-pressed={theme === 'dark'}
              aria-label={
                theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'
              }
              title={theme === 'dark' ? 'Tema claro' : 'Tema oscuro'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-[#F4F7FE] text-slate-700 transition-colors hover:bg-slate-200/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2B62F6] dark:border-slate-700 dark:bg-[#1E293B] dark:text-amber-300 dark:hover:bg-slate-700 sm:h-10 sm:w-10"
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={handleOpenNewExpense}
              data-testid="register-expense-cta"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#2B62F6] px-3.5 py-2 text-xs font-semibold text-white shadow-[0_6px_16px_rgba(43,98,246,0.24)] transition-colors hover:bg-[#1D4ED8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2B62F6] whitespace-nowrap shrink-0 sm:px-4 sm:py-2.5 sm:text-sm"
            >
              <Plus className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
              <span>Registrar gasto</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Dashboard Screen */}
      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-8 sm:py-8">
        {statusNotice && (
          <div
            role="status"
            data-testid="expense-saved-banner"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-[#E7F8EE] px-4 py-3 text-sm text-[#15803D] dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300"
          >
            <div className="flex items-center gap-2 font-semibold">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{noticeText}</span>
            </div>
            {statusNotice.type !== 'deleted' && (
              <button
                type="button"
                onClick={() => handleOpenDetail(statusNotice.expense, false)}
                className="text-xs font-bold underline underline-offset-2 hover:text-emerald-900 dark:hover:text-emerald-100"
              >
                Ver detalle
              </button>
            )}
          </div>
        )}

        <BudgetHero
          monthLabel={activeDataset.label}
          summary={summary}
          remainingAllowance={remainingAllowance}
          isEditingBudget={isEditingBudget}
          onStartEditBudget={() => setIsEditingBudget(true)}
          onCancelEditBudget={() => setIsEditingBudget(false)}
          onSaveBudget={handleSaveBudget}
        />

        {activeExpenses.length === 0 ? (
          <section
            aria-labelledby="empty-dashboard-heading"
            data-testid="empty-dashboard"
            className="flex flex-col items-center justify-center rounded-2xl border border-slate-200/70 bg-white px-6 py-12 text-center shadow-[0_4px_24px_rgba(15,23,42,0.035)] dark:border-slate-800 dark:bg-[#111827] dark:shadow-none sm:px-10 sm:py-16"
          >
            <span className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EAF2FF] text-[#2B62F6] dark:bg-blue-950/60 dark:text-blue-400">
              <Wallet className="h-7 w-7" aria-hidden="true" />
            </span>

            <h2
              id="empty-dashboard-heading"
              className="mt-5 font-display text-xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100 sm:text-2xl"
            >
              Aún no hay gastos este mes
            </h2>

            <p className="mt-2 max-w-md text-sm text-slate-500 dark:text-slate-400 sm:text-base">
              Registra el primero y empieza a ver en qué se va la plata
            </p>

            <div className="mt-7 flex flex-col items-center gap-3">
              <button
                type="button"
                onClick={handleOpenNewExpense}
                data-testid="empty-dashboard-cta"
                className="inline-flex items-center gap-2 rounded-xl bg-[#2B62F6] px-6 py-3 text-sm font-semibold text-white shadow-[0_6px_16px_rgba(43,98,246,0.24)] transition-colors hover:bg-[#1D4ED8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2B62F6]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Registrar tu primer gasto</span>
              </button>

              <button
                type="button"
                onClick={() => setIsHistoryOpen(true)}
                data-testid="empty-dashboard-movements-link"
                className="text-xs font-semibold text-slate-500 transition-colors hover:text-[#2B62F6] hover:underline focus-visible:outline-2 focus-visible:outline-[#2B62F6] dark:text-slate-400 dark:hover:text-blue-400"
              >
                Ver movimientos
              </button>
            </div>
          </section>
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-stretch">
            <div className="lg:col-span-7">
              <DailyExpensesChart
                monthLabel={activeDataset.label}
                dailyPoints={dailyPoints}
                monthlyBudget={activeBudget}
                daysInMonth={daysInMonth}
                highlightedDay={highlightedDay}
                onHighlightDayChange={setHighlightedDay}
              />
            </div>

            <div className="lg:col-span-5">
              <RecentExpensesList
                expenses={latestFiveExpenses}
                monthLabel={activeDataset.label}
                referenceIsoDate={referenceIsoDate}
                highlightedDay={highlightedDay}
                onHighlightDayChange={setHighlightedDay}
                onSelectExpense={(exp) => handleOpenDetail(exp, false)}
                onEditExpense={(exp) => handleOpenEditExpense(exp, 'dashboard')}
                onRequestDeleteExpense={(exp) =>
                  handleRequestDeleteExpense(exp, 'dashboard')
                }
                onViewAllMovements={() => setIsHistoryOpen(true)}
              />
            </div>
          </div>
        )}
      </main>

      {/* Modal: Nuevo o Editar Gasto */}
      {expenseFormModal && (
        <NewExpenseModal
          defaultDate={activeReferenceDate}
          monthLabel={activeDataset.label}
          initialExpense={
            expenseFormModal.mode === 'edit' ? expenseFormModal.expense : null
          }
          onClose={handleCloseExpenseForm}
          onSaveExpense={handleSaveExpense}
        />
      )}

      {/* Modal: Historial de movimientos (al tocar "Ver todo") */}
      {isHistoryOpen && (
        <MovementsModal
          expenses={activeExpenses}
          monthLabel={activeDataset.label}
          referenceIsoDate={referenceIsoDate}
          onClose={() => setIsHistoryOpen(false)}
          onSelectExpense={(exp) => handleOpenDetail(exp, true)}
          onEditExpense={(exp) => handleOpenEditExpense(exp, 'history')}
          onRequestDeleteExpense={(exp) =>
            handleRequestDeleteExpense(exp, 'history')
          }
          onOpenNewExpense={handleOpenNewExpense}
        />
      )}

      {/* Modal: Detalle del movimiento (incluye Detalle vacío si no hay gasto seleccionado) */}
      {detailTarget && !expenseFormModal && !deleteTarget && (
        <ExpenseDetailModal
          expense={selectedExpense}
          monthLabel={activeDataset.label}
          monthlyBudget={activeBudget}
          backLabel={
            detailTarget.fromHistory ? 'Volver al historial' : 'Cerrar'
          }
          onClose={handleCloseDetail}
          onEditExpense={(exp) => handleOpenEditExpense(exp, 'detail')}
          onRequestDeleteExpense={(exp) =>
            handleRequestDeleteExpense(exp, 'detail')
          }
        />
      )}

      {/* Modal: Confirmación de eliminación */}
      {deleteTarget && (
        <DeleteConfirmModal
          expense={deleteTarget.expense}
          referenceIsoDate={referenceIsoDate}
          onCancel={handleCancelDelete}
          onConfirmDelete={handleConfirmDelete}
        />
      )}
    </div>
  );
}
