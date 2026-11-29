import { useId, useMemo, type KeyboardEvent } from 'react';
import {
  CATEGORIES,
  formatCurrency,
  formatExpenseDate,
  type DailySpendPoint,
} from '../utils/budget';
import { buildAreaFillPath, buildMonotoneSplinePath } from '../utils/chart';

interface DailyExpensesChartProps {
  monthLabel: string;
  dailyPoints: DailySpendPoint[];
  monthlyBudget: number;
  daysInMonth: number;
  highlightedDay: number | null;
  onHighlightDayChange: (day: number | null) => void;
}

export function DailyExpensesChart({
  monthLabel,
  dailyPoints,
  monthlyBudget,
  daysInMonth,
  highlightedDay,
  onHighlightDayChange,
}: DailyExpensesChartProps) {
  const gradientId = useId();

  const stats = useMemo(() => {
    const maxDaily = Math.max(...dailyPoints.map((p) => p.total), 1);
    const idealDailyPace = daysInMonth > 0 ? Math.round(monthlyBudget / daysInMonth) : 0;
    const rawCeiling = Math.max(maxDaily, idealDailyPace * 1.25, 100);
    const chartCeiling = Math.ceil(rawCeiling / 50) * 50;
    const totalSpent = dailyPoints.reduce((acc, p) => acc + p.total, 0);
    const avgDaily = dailyPoints.length > 0 ? Math.round(totalSpent / dailyPoints.length) : 0;

    return {
      idealDailyPace,
      chartCeiling,
      midTick: Math.round(chartCeiling / 2),
      avgDaily,
    };
  }, [dailyPoints, monthlyBudget, daysInMonth]);

  const activePoint = useMemo(() => {
    if (highlightedDay !== null) {
      return dailyPoints.find((p) => p.day === highlightedDay) ?? null;
    }
    const reversed = [...dailyPoints].reverse();
    return reversed.find((p) => p.total > 0) ?? dailyPoints[dailyPoints.length - 1] ?? null;
  }, [highlightedDay, dailyPoints]);

  const activeDaySubtitle = useMemo(() => {
    if (!activePoint || activePoint.expenses.length === 0) {
      return 'Sin gastos';
    }
    if (activePoint.expenses.length === 1) {
      const exp = activePoint.expenses[0];
      return `${exp.title} · ${CATEGORIES[exp.category].label}`;
    }
    const first = activePoint.expenses[0];
    return `${CATEGORIES[first.category].label} (+${activePoint.expenses.length - 1})`;
  }, [activePoint]);

  const handlePointKeyDown = (e: KeyboardEvent<SVGRectElement>, index: number) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      const next = dailyPoints[Math.min(dailyPoints.length - 1, index + 1)];
      if (next) onHighlightDayChange(next.day);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const prev = dailyPoints[Math.max(0, index - 1)];
      if (prev) onHighlightDayChange(prev.day);
    } else if (e.key === 'Escape') {
      onHighlightDayChange(null);
    }
  };

  const svgWidth = 640;
  const svgHeight = 254;
  const padTop = 34;
  const padBottom = 48;
  const padLeft = 48;
  const padRight = 14;
  const plotWidth = svgWidth - padLeft - padRight;
  const plotHeight = svgHeight - padTop - padBottom;
  const baselineY = padTop + plotHeight;

  const coords = useMemo(() => {
    if (dailyPoints.length === 0) return [];
    const divisor = Math.max(1, dailyPoints.length - 1);
    return dailyPoints.map((point, index) => {
      const x = padLeft + (index / divisor) * plotWidth;
      const ratio = Math.min(1, Math.max(0, point.total / stats.chartCeiling));
      const y = baselineY - ratio * plotHeight;
      return { x, y, point, index };
    });
  }, [dailyPoints, stats.chartCeiling, plotWidth, plotHeight, baselineY]);

  const linePath = useMemo(
    () =>
      buildMonotoneSplinePath(
        coords.map((c) => ({ x: c.x, y: c.y })),
        padTop,
        baselineY
      ),
    [coords, padTop, baselineY]
  );

  const areaPath = useMemo(
    () =>
      buildAreaFillPath(
        linePath,
        coords.map((c) => ({ x: c.x, y: c.y })),
        baselineY
      ),
    [linePath, coords, baselineY]
  );

  const activeCoord = useMemo(() => {
    if (!activePoint) return null;
    return coords.find((c) => c.point.day === activePoint.day) ?? null;
  }, [coords, activePoint]);

  const paceLineY =
    baselineY - Math.min(1, stats.idealDailyPace / stats.chartCeiling) * plotHeight;

  const stepHitWidth =
    dailyPoints.length > 1 ? plotWidth / (dailyPoints.length - 1) : plotWidth;

  const activeIsOverPace =
    activeCoord !== null &&
    activeCoord.point.total > stats.idealDailyPace &&
    activeCoord.point.total > 0;

  return (
    <section
      aria-labelledby="daily-chart-heading"
      data-testid="daily-expenses-chart"
      className="flex h-full flex-col justify-between rounded-2xl border border-slate-200/70 bg-white p-6 shadow-[0_4px_24px_rgba(15,23,42,0.035)] dark:border-slate-800 dark:bg-[#111827] dark:shadow-none sm:p-7"
    >
      <div>
        {/* Header */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h2
              id="daily-chart-heading"
              className="text-sm font-semibold text-slate-500 dark:text-slate-400"
            >
              Gastos diarios del mes · {monthLabel}
            </h2>
            <div className="mt-1 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <p className="font-display text-2xl font-extrabold tracking-tight text-slate-900 tabular-nums dark:text-slate-100 sm:text-[28px]">
                {formatCurrency(stats.avgDaily)}/día
              </p>
              <span className="text-xs font-semibold text-slate-500 tabular-nums dark:text-slate-400">
                Promedio real
              </span>
            </div>
          </div>

          {activePoint && (
            <div
              data-testid="daily-chart-readout"
              className="shrink-0 rounded-xl bg-[#F4F7FE] px-3.5 py-2 text-left dark:bg-[#1E293B] sm:max-w-[230px] sm:text-right"
            >
              <p className="truncate text-xs font-medium text-slate-500 dark:text-slate-400">
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  {formatExpenseDate(activePoint.date)}
                </span>{' '}
                · {activeDaySubtitle}
              </p>
              <p className="font-display text-base font-bold text-[#2B62F6] tabular-nums dark:text-blue-400">
                {formatCurrency(activePoint.total)}
              </p>
            </div>
          )}
        </div>

        {/* Smooth Gradient Spline Area Chart */}
        {dailyPoints.length === 0 ? (
          <div className="mt-6 flex h-60 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-[#F4F7FE]/60 text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-400">
            No hay datos diarios para este mes.
          </div>
        ) : (
          <div className="relative mt-5">
            {/* Floating Hover Tooltip showing Date + Amount over Active Point */}
            {activeCoord && (
              <div
                aria-hidden="true"
                data-testid="chart-hover-tooltip"
                className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-lg border border-slate-200/80 bg-white px-2.5 py-1.5 text-center shadow-[0_8px_20px_rgba(15,23,42,0.12)] tabular-nums transition-all duration-150 dark:border-slate-700 dark:bg-[#1E293B] dark:shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
                style={{
                  left: `${Math.max(12, Math.min(88, (activeCoord.x / svgWidth) * 100))}%`,
                  top: `${Math.max(18, ((activeCoord.y - 12) / svgHeight) * 100)}%`,
                }}
              >
                <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 whitespace-nowrap">
                  {formatExpenseDate(activeCoord.point.date)}
                </span>
                <span className="block font-display text-xs font-extrabold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                  {formatCurrency(activeCoord.point.total)}
                </span>
              </div>
            )}

            <svg
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              role="img"
              aria-label={`Gráfico de gastos diarios de ${monthLabel}`}
              className="h-60 w-full overflow-visible"
              onMouseLeave={() => onHighlightDayChange(null)}
            >
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.24" />
                  <stop offset="85%" stopColor="#3B82F6" stopOpacity="0.04" />
                  <stop offset="100%" stopColor="#3B82F6" stopOpacity="0" />
                </linearGradient>
              </defs>

              {/* Y-Axis Gridlines & Labels */}
              {[
                { value: stats.chartCeiling, y: padTop },
                { value: stats.midTick, y: padTop + plotHeight * 0.5 },
                { value: 0, y: baselineY },
              ].map((tick) => (
                <g key={tick.value}>
                  <line
                    x1={padLeft}
                    y1={tick.y}
                    x2={svgWidth - padRight}
                    y2={tick.y}
                    className={
                      tick.value === 0
                        ? 'stroke-slate-200 dark:stroke-slate-700'
                        : 'stroke-slate-100 dark:stroke-slate-800'
                    }
                    strokeWidth="1"
                  />
                  <text
                    x={padLeft - 10}
                    y={tick.y + 4}
                    textAnchor="end"
                    className="fill-slate-400 text-[11px] font-medium tabular-nums dark:fill-slate-400"
                  >
                    {formatCurrency(tick.value)}
                  </text>
                </g>
              ))}

              {/* Ideal Daily Pace Line */}
              {stats.idealDailyPace > 0 && (
                <line
                  x1={padLeft}
                  y1={paceLineY}
                  x2={svgWidth - padRight}
                  y2={paceLineY}
                  className="stroke-slate-400 dark:stroke-slate-500"
                  strokeWidth="1.25"
                  strokeDasharray="4 4"
                />
              )}

              {/* Smooth Area Fill */}
              {areaPath && (
                <path d={areaPath} fill={`url(#${gradientId})`} />
              )}

              {/* Smooth Spline Curve */}
              {linePath && (
                <path
                  d={linePath}
                  fill="none"
                  className="stroke-[#2B62F6] dark:stroke-[#60A5FA]"
                  strokeWidth="2.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}

              {/* Subtle Points on Active Spending Days */}
              {coords
                .filter((c) => c.point.total > 0)
                .map((c) => (
                  <circle
                    key={`dot-${c.point.date}`}
                    cx={c.x}
                    cy={c.y}
                    r={2.75}
                    className="pointer-events-none fill-[#2B62F6] stroke-white dark:fill-[#60A5FA] dark:stroke-[#111827]"
                    strokeWidth="1.5"
                  />
                ))}

              {/* Vertical Guide Line & Active Node */}
              {activeCoord && (
                <g className="pointer-events-none">
                  <line
                    x1={activeCoord.x}
                    y1={padTop}
                    x2={activeCoord.x}
                    y2={baselineY}
                    className="stroke-slate-300 dark:stroke-slate-600"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                  />
                  <circle
                    cx={activeCoord.x}
                    cy={activeCoord.y}
                    r={6}
                    className="stroke-white dark:stroke-[#111827]"
                    fill={activeIsOverPace ? '#D97706' : '#2B62F6'}
                    strokeWidth="3"
                  />
                </g>
              )}

              {/* Interactive Hit Columns & X-Axis Day Ticks */}
              {coords.map(({ x, point, index }) => {
                const showTick =
                  point.day === 1 ||
                  point.day % 5 === 0 ||
                  point.day === dailyPoints.length;
                const isSelected = activePoint?.day === point.day;

                return (
                  <g key={point.date}>
                    <rect
                      x={x - stepHitWidth / 2}
                      y={padTop}
                      width={stepHitWidth}
                      height={plotHeight + 24}
                      rx={4}
                      fill="transparent"
                      className="cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-[#2B62F6]"
                      tabIndex={0}
                      role="button"
                      aria-label={`${formatExpenseDate(point.date)}: ${formatCurrency(point.total)}`}
                      onMouseEnter={() => onHighlightDayChange(point.day)}
                      onFocus={() => onHighlightDayChange(point.day)}
                      onClick={() => onHighlightDayChange(point.day)}
                      onKeyDown={(e) => handlePointKeyDown(e, index)}
                    />

                    {showTick && (
                      <text
                        x={x}
                        y={baselineY + 18}
                        textAnchor="middle"
                        className={`pointer-events-none text-[11px] font-medium tabular-nums ${
                          isSelected && highlightedDay !== null
                            ? 'fill-[#2B62F6] font-bold dark:fill-[#60A5FA]'
                            : 'fill-slate-400 dark:fill-slate-400'
                        }`}
                      >
                        {point.day}
                      </text>
                    )}
                  </g>
                );
              })}

              {/* Visible X-Axis Label */}
              <text
                x={padLeft + plotWidth / 2}
                y={svgHeight - 4}
                textAnchor="middle"
                data-testid="chart-x-axis-label"
                className="pointer-events-none fill-slate-500 text-[11px] font-semibold tracking-wide dark:fill-slate-400"
              >
                Día del mes
              </text>
            </svg>
          </div>
        )}
      </div>

      {/* Quiet Legend */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3.5 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="h-2.5 w-2.5 rounded-full bg-[#2B62F6] dark:bg-[#60A5FA]"
              aria-hidden="true"
            />
            <span>Gasto diario</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block w-4 border-t-2 border-dashed border-slate-400 dark:border-slate-500"
              aria-hidden="true"
            />
            <span>Ritmo ideal</span>
          </span>
        </div>

        <span className="tabular-nums">
          Tope diario sugerido:{' '}
          <strong className="font-semibold text-slate-700 dark:text-slate-200">
            {formatCurrency(stats.idealDailyPace)}/día
          </strong>
        </span>
      </div>
    </section>
  );
}
