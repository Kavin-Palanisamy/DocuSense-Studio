import { formatCurrency } from './currencyFormatter';
import type {
  DateRangePreset,
  ExpenseCategory,
  ExpenseRecord,
  SpendSettings,
} from '../types/expense';

export function getDateRangeBounds(
  range: DateRangePreset,
  now: Date = new Date()
): { start: string | null; end: string | null; days: number } {
  const toIso = (d: Date) => d.toISOString().slice(0, 10);
  const end = toIso(now);

  if (range === 'all') return { start: null, end: null, days: 30 };
  if (range === 'month') {
    const startDate = new Date(now.getFullYear(), now.getMonth(), 1);
    const days = Math.max(1, Math.floor((now.getTime() - startDate.getTime()) / 86_400_000) + 1);
    return { start: toIso(startDate), end, days };
  }
  const daysMap: Record<'7d' | '30d' | '90d', number> = { '7d': 7, '30d': 30, '90d': 90 };
  const days = daysMap[range];
  const startDate = new Date(now.getTime() - (days - 1) * 86_400_000);
  return { start: toIso(startDate), end, days };
}

export function filterExpenses(
  expenses: ExpenseRecord[],
  opts: {
    range?: DateRangePreset;
    search?: string;
    categoryId?: string;
    startDate?: string;
    endDate?: string;
  },
  now: Date = new Date()
): ExpenseRecord[] {
  const bounds = opts.range ? getDateRangeBounds(opts.range, now) : { start: null, end: null, days: 30 };
  const effStart = opts.startDate || bounds.start;
  const effEnd = opts.endDate || bounds.end;
  const q = (opts.search ?? '').trim().toLowerCase();

  return expenses.filter((e) => {
    if (effStart && e.expenseDate < effStart) return false;
    if (effEnd && e.expenseDate > effEnd) return false;
    if (opts.categoryId && opts.categoryId !== 'all' && e.categoryId !== opts.categoryId) return false;
    if (q && !e.merchant.toLowerCase().includes(q) && !(e.invoiceNumber ?? '').toLowerCase().includes(q)) {
      return false;
    }
    return true;
  });
}

export interface OverviewMetrics {
  totalSpentMinor: number;
  transactionCount: number;
  dailyAverageMinor: number;
  topCategory: { id: string; name: string; amountMinor: number; sharePct: number } | null;
  largestTransaction: ExpenseRecord | null;
  averageTransactionMinor: number;
  previousPeriodChangePct: number | null;
}

export function computeOverviewMetrics(
  allExpenses: ExpenseRecord[],
  categories: ExpenseCategory[],
  range: DateRangePreset,
  now: Date = new Date()
): OverviewMetrics {
  const current = filterExpenses(allExpenses, { range }, now);
  const totalSpentMinor = current.reduce((acc, e) => acc + e.amountMinor, 0);
  const transactionCount = current.length;
  const { days } = getDateRangeBounds(range, now);
  const effectiveDays =
    range === 'all' && current.length > 0
      ? Math.max(
          1,
          Math.floor(
            (new Date(current[0].expenseDate).getTime() -
              new Date(current[current.length - 1].expenseDate).getTime()) /
              86_400_000
          ) + 1
        )
      : days;

  const dailyAverageMinor = transactionCount > 0 ? Math.round(totalSpentMinor / effectiveDays) : 0;
  const averageTransactionMinor = transactionCount > 0 ? Math.round(totalSpentMinor / transactionCount) : 0;

  const byCat = new Map<string, number>();
  let largestTransaction: ExpenseRecord | null = null;
  for (const e of current) {
    byCat.set(e.categoryId, (byCat.get(e.categoryId) ?? 0) + e.amountMinor);
    if (!largestTransaction || e.amountMinor > largestTransaction.amountMinor) {
      largestTransaction = e;
    }
  }

  let topCategory: OverviewMetrics['topCategory'] = null;
  if (byCat.size > 0 && totalSpentMinor > 0) {
    const [topId, topAmt] = Array.from(byCat.entries()).sort((a, b) => b[1] - a[1])[0];
    const catObj = categories.find((c) => c.id === topId);
    topCategory = {
      id: topId,
      name: catObj?.name ?? 'Other',
      amountMinor: topAmt,
      sharePct: Math.round((topAmt / totalSpentMinor) * 100),
    };
  }

  // Previous equivalent period comparison
  let previousPeriodChangePct: number | null = null;
  if (range !== 'all') {
    const bounds = getDateRangeBounds(range, now);
    if (bounds.start) {
      const startMs = new Date(bounds.start).getTime();
      const prevEnd = new Date(startMs - 86_400_000).toISOString().slice(0, 10);
      const prevStart = new Date(startMs - bounds.days * 86_400_000).toISOString().slice(0, 10);
      const prevRows = filterExpenses(allExpenses, { startDate: prevStart, endDate: prevEnd }, now);
      const prevTotal = prevRows.reduce((acc, e) => acc + e.amountMinor, 0);
      if (prevTotal > 0) {
        previousPeriodChangePct = Math.round(((totalSpentMinor - prevTotal) / prevTotal) * 100);
      }
    }
  }

  return {
    totalSpentMinor,
    transactionCount,
    dailyAverageMinor,
    topCategory,
    largestTransaction,
    averageTransactionMinor,
    previousPeriodChangePct,
  };
}

export interface TrendBucket {
  label: string;
  amountMinor: number;
}

export function computeSpendingTrend(
  expenses: ExpenseRecord[],
  granularity: 'weekly' | 'monthly' | 'yearly'
): TrendBucket[] {
  if (expenses.length === 0) return [];
  const buckets = new Map<string, number>();

  for (const e of expenses) {
    let key = e.expenseDate;
    if (granularity === 'monthly') {
      key = e.expenseDate.slice(0, 7); // YYYY-MM
    } else if (granularity === 'yearly') {
      key = e.expenseDate.slice(0, 4); // YYYY
    } else {
      // Weekly bucket by ISO week start (Monday)
      const d = new Date(`${e.expenseDate}T00:00:00`);
      const day = (d.getDay() + 6) % 7;
      d.setDate(d.getDate() - day);
      key = d.toISOString().slice(0, 10);
    }
    buckets.set(key, (buckets.get(key) ?? 0) + e.amountMinor);
  }

  return Array.from(buckets.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-12)
    .map(([label, amountMinor]) => ({ label, amountMinor }));
}

export interface CategoryBreakdownItem {
  categoryId: string;
  name: string;
  color: string;
  amountMinor: number;
  count: number;
  sharePct: number;
}

export function computeCategoryBreakdown(
  expenses: ExpenseRecord[],
  categories: ExpenseCategory[]
): CategoryBreakdownItem[] {
  const total = expenses.reduce((acc, e) => acc + e.amountMinor, 0);
  const byCat = new Map<string, { amount: number; count: number }>();

  for (const e of expenses) {
    const prev = byCat.get(e.categoryId) ?? { amount: 0, count: 0 };
    byCat.set(e.categoryId, { amount: prev.amount + e.amountMinor, count: prev.count + 1 });
  }

  return categories
    .map((cat) => {
      const entry = byCat.get(cat.id) ?? { amount: 0, count: 0 };
      return {
        categoryId: cat.id,
        name: cat.name,
        color: cat.color,
        amountMinor: entry.amount,
        count: entry.count,
        sharePct: total > 0 ? Math.round((entry.amount / total) * 100) : 0,
      };
    })
    .sort((a, b) => b.amountMinor - a.amountMinor);
}

export interface BudgetStatus {
  configured: boolean;
  budgetMinor: number;
  spentMinor: number;
  remainingMinor: number;
  percentConsumed: number;
  alertLevel: 'ok' | 'warning' | 'exceeded';
  highestTriggeredThreshold: number | null;
  alertKey: string | null;
  isAlertDismissed: boolean;
}

export function computeBudgetStatus(
  expenses: ExpenseRecord[],
  settings: SpendSettings,
  now: Date = new Date()
): BudgetStatus {
  const currentMonthExpenses = filterExpenses(expenses, { range: 'month' }, now);
  const spentMinor = currentMonthExpenses.reduce((acc, e) => acc + e.amountMinor, 0);
  const budgetMinor = settings.monthlyBudgetMinor;

  if (budgetMinor <= 0) {
    return {
      configured: false,
      budgetMinor: 0,
      spentMinor,
      remainingMinor: 0,
      percentConsumed: 0,
      alertLevel: 'ok',
      highestTriggeredThreshold: null,
      alertKey: null,
      isAlertDismissed: false,
    };
  }

  const remainingMinor = budgetMinor - spentMinor;
  const percentConsumed = Math.round((spentMinor / budgetMinor) * 100);
  const thresholds = (
    settings.alertThresholds && settings.alertThresholds.length > 0
      ? settings.alertThresholds
      : [settings.alertThresholdPercent, 100]
  )
    .slice()
    .sort((a, b) => a - b);

  const triggered = thresholds.filter((t) => percentConsumed >= t);
  const highestTriggeredThreshold = triggered.length > 0 ? triggered[triggered.length - 1] : null;
  const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const alertKey = highestTriggeredThreshold !== null ? `${monthKey}:${highestTriggeredThreshold}` : null;
  const isAlertDismissed = Boolean(alertKey && settings.dismissedBudgetAlertKey === alertKey);

  const alertLevel: BudgetStatus['alertLevel'] =
    percentConsumed >= 100 ? 'exceeded' : highestTriggeredThreshold !== null ? 'warning' : 'ok';

  return {
    configured: true,
    budgetMinor,
    spentMinor,
    remainingMinor,
    percentConsumed,
    alertLevel,
    highestTriggeredThreshold,
    alertKey,
    isAlertDismissed,
  };
}

export interface PossibleRecurringExpense {
  key: string;
  merchant: string;
  categoryId: string;
  cadence: 'weekly' | 'monthly' | 'yearly' | 'periodic';
  averageAmountMinor: number;
  occurrences: number;
  dates: string[];
  label: string;
  status: 'suggested' | 'confirmed' | 'dismissed';
}

export function identifyPossibleRecurring(
  expenses: ExpenseRecord[],
  decisions: Record<string, 'confirmed' | 'dismissed'> = {},
  minObservations: number = 3
): PossibleRecurringExpense[] {
  const groups = new Map<string, ExpenseRecord[]>();
  for (const e of expenses) {
    const normMerchant = e.merchant.trim().toLowerCase();
    if (!normMerchant) continue;
    const key = `${normMerchant}|${e.categoryId}`;
    const list = groups.get(key) ?? [];
    list.push(e);
    groups.set(key, list);
  }

  const results: PossibleRecurringExpense[] = [];
  for (const [key, rows] of groups) {
    const distinctDates = Array.from(new Set(rows.map((r) => r.expenseDate))).sort();
    if (distinctDates.length < minObservations) continue;
    const avg = Math.round(rows.reduce((s, r) => s + r.amountMinor, 0) / rows.length);
    const withinBand = rows.every((r) => avg > 0 && Math.abs(r.amountMinor - avg) / avg <= 0.15);
    if (!withinBand) continue;

    const gaps: number[] = [];
    for (let i = 1; i < distinctDates.length; i++) {
      const prevMs = new Date(`${distinctDates[i - 1]}T00:00:00Z`).getTime();
      const currMs = new Date(`${distinctDates[i]}T00:00:00Z`).getTime();
      gaps.push(Math.round((currMs - prevMs) / 86_400_000));
    }
    gaps.sort((a, b) => a - b);
    const medianGap = gaps[Math.floor(gaps.length / 2)] ?? 0;
    const cadence: PossibleRecurringExpense['cadence'] =
      medianGap >= 5 && medianGap <= 9
        ? 'weekly'
        : medianGap >= 25 && medianGap <= 35
        ? 'monthly'
        : medianGap >= 350 && medianGap <= 380
        ? 'yearly'
        : 'periodic';

    results.push({
      key,
      merchant: rows[0].merchant,
      categoryId: rows[0].categoryId,
      cadence,
      averageAmountMinor: avg,
      occurrences: rows.length,
      dates: distinctDates,
      label: 'Possible recurring expense detected.',
      status: decisions[key] ?? 'suggested',
    });
  }
  return results;
}

export interface UnusuallyLargeExpense {
  expense: ExpenseRecord;
  medianAmountMinor: number;
  ratioToMedian: number;
}

export function identifyUnusuallyLargeExpenses(expenses: ExpenseRecord[]): UnusuallyLargeExpense[] {
  if (expenses.length < 3) return [];
  const sorted = expenses.map((e) => e.amountMinor).sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 === 0 ? Math.round((sorted[mid - 1] + sorted[mid]) / 2) : sorted[mid];
  if (median <= 0) return [];

  return expenses
    .filter((e) => e.amountMinor >= median * 2)
    .map((e) => ({
      expense: e,
      medianAmountMinor: median,
      ratioToMedian: Number((e.amountMinor / median).toFixed(1)),
    }))
    .sort((a, b) => b.expense.amountMinor - a.expense.amountMinor);
}

export interface DynamicInsight {
  id: string;
  title: string;
  description: string;
  tone: 'info' | 'warning' | 'positive';
}

export function generateDynamicInsights(
  expenses: ExpenseRecord[],
  categories: ExpenseCategory[],
  settings: SpendSettings,
  now: Date = new Date()
): DynamicInsight[] {
  if (expenses.length === 0) return [];
  const insights: DynamicInsight[] = [];
  const currency = settings.preferredCurrency;

  const monthMetrics = computeOverviewMetrics(expenses, categories, 'month', now);
  if (monthMetrics.transactionCount > 0) {
    insights.push({
      id: 'daily-avg',
      title: 'Average Daily Spending',
      description: `Your average daily spending this month is ${formatCurrency(monthMetrics.dailyAverageMinor, currency)}.`,
      tone: 'info',
    });
  }

  if (monthMetrics.largestTransaction) {
    insights.push({
      id: 'largest-month',
      title: 'Largest Expense This Month',
      description: `${monthMetrics.largestTransaction.merchant} (${formatCurrency(monthMetrics.largestTransaction.amountMinor, currency)}) on ${monthMetrics.largestTransaction.expenseDate}.`,
      tone: 'info',
    });
  }

  const breakdown = computeCategoryBreakdown(filterExpenses(expenses, { range: 'month' }, now), categories).filter(
    (b) => b.amountMinor > 0
  );
  if (breakdown.length >= 1) {
    insights.push({
      id: 'top-cat',
      title: 'Highest Spending Category',
      description: `${breakdown[0].name} leads this month at ${formatCurrency(breakdown[0].amountMinor, currency)} (${breakdown[0].sharePct}% of spend).`,
      tone: 'info',
    });
  }
  if (breakdown.length >= 2) {
    insights.push({
      id: 'second-cat',
      title: 'Second-Highest Category',
      description: `${breakdown[1].name} is your second-highest spending category at ${formatCurrency(breakdown[1].amountMinor, currency)}.`,
      tone: 'info',
    });
  }

  if (monthMetrics.previousPeriodChangePct !== null) {
    const pct = monthMetrics.previousPeriodChangePct;
    insights.push({
      id: 'mom-change',
      title: 'Period-over-Period Comparison',
      description:
        pct >= 0
          ? `Spending increased by ${pct}% this month compared with the equivalent previous period.`
          : `Spending decreased by ${Math.abs(pct)}% this month compared with the equivalent previous period.`,
      tone: pct > 15 ? 'warning' : 'positive',
    });
  }

  const outliers = identifyUnusuallyLargeExpenses(expenses);
  if (outliers.length > 0) {
    const topOutlier = outliers[0];
    insights.push({
      id: 'unusual-spend',
      title: 'Unusually Large Expense',
      description: `${topOutlier.expense.merchant} (${formatCurrency(topOutlier.expense.amountMinor, currency)}) is ${topOutlier.ratioToMedian}x your historical median transaction (${formatCurrency(topOutlier.medianAmountMinor, currency)}).`,
      tone: 'warning',
    });
  }

  const budget = computeBudgetStatus(expenses, settings, now);
  if (budget.configured && budget.alertLevel !== 'ok') {
    insights.push({
      id: 'budget-alert',
      title: budget.alertLevel === 'exceeded' ? 'Monthly Budget Exceeded' : 'Budget Threshold Reached',
      description: `You have used ${budget.percentConsumed}% of your ${formatCurrency(budget.budgetMinor, currency)} monthly budget (${formatCurrency(Math.max(0, budget.remainingMinor), currency)} remaining).`,
      tone: 'warning',
    });
  }

  return insights;
}
