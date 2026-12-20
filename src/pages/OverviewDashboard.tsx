import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, makeStyles, MessageBar, MessageBarBody, MessageBarTitle, Spinner, Text, tokens } from '@fluentui/react-components';
import {
  Add20Regular,
  CalendarDay24Regular,
  Money24Regular,
  Receipt24Regular,
  Tag24Regular,
} from '@fluentui/react-icons';
import { useSpend } from '../context/SpendContext';
import { formatCurrency } from '../services/currencyFormatter';
import {
  computeBudgetStatus,
  computeOverviewMetrics,
  filterExpenses,
} from '../services/spendingAnalytics';
import { CategoryBreakdown } from '../components/Spend/CategoryBreakdown';
import { RecentTransactions } from '../components/Spend/RecentTransactions';
import { SpendingTrendChart } from '../components/Spend/SpendingTrendChart';
import { SummaryCard } from '../components/Spend/SummaryCard';

const useStyles = makeStyles({
  page: {
    display: 'flex',
    flexDirection: 'column',
    gap: '20px',
  },
  headerRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: '12px',
  },
  cardsGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(4, 1fr)',
    gap: '16px',
    '@media (max-width: 1100px)': {
      gridTemplateColumns: 'repeat(2, 1fr)',
    },
    '@media (max-width: 600px)': {
      gridTemplateColumns: '1fr',
    },
  },
  chartsGrid: {
    display: 'grid',
    gridTemplateColumns: '1.3fr 1fr',
    gap: '16px',
    '@media (max-width: 960px)': {
      gridTemplateColumns: '1fr',
    },
  },
});

export const OverviewDashboard: React.FC = () => {
  const styles = useStyles();
  const navigate = useNavigate();
  const {
    expenses,
    categories,
    settings,
    storageMode,
    localMigrationCount,
    loading,
    searchQuery,
    dateRange,
    setDateRange,
    dismissBudgetAlert,
  } = useSpend();

  const filtered = filterExpenses(expenses, { range: dateRange, search: searchQuery });
  const metrics = computeOverviewMetrics(
    searchQuery ? filtered : expenses,
    categories,
    dateRange
  );
  const budget = computeBudgetStatus(expenses, settings);
  const currency = settings.preferredCurrency;

  return (
    <div className={`${styles.page} ds-page-enter`}>
      <div className={styles.headerRow}>
        <div>
          <Text size={600} weight="semibold" block>
            Spending Overview
          </Text>
          <Text size={300} style={{ color: tokens.colorNeutralForeground3 }}>
            Track total spending, category distribution, and upload receipts for OCR extraction.
          </Text>
        </div>
        <Button appearance="primary" size="large" icon={<Add20Regular />} onClick={() => navigate('/add-expense')}>
          Add Expense
        </Button>
      </div>

      {storageMode === 'postgresql' && localMigrationCount > 0 && (
        <MessageBar intent="info">
          <MessageBarBody>
            <MessageBarTitle>Local Expenses Available to Import</MessageBarTitle>
            {localMigrationCount} expense(s) stored locally in IndexedDB can be imported into PostgreSQL without
            duplicates.{' '}
            <Button appearance="subtle" size="small" onClick={() => navigate('/settings')}>
              Review & Import in Settings
            </Button>
          </MessageBarBody>
        </MessageBar>
      )}

      {loading && (
        <div style={{ padding: '24px', display: 'flex', justifyContent: 'center' }}>
          <Spinner size="medium" label="Loading local expense workspace..." />
        </div>
      )}

      {budget.configured && budget.alertLevel !== 'ok' && !budget.isAlertDismissed && (
        <MessageBar intent={budget.alertLevel === 'exceeded' ? 'error' : 'warning'}>
          <MessageBarBody>
            <MessageBarTitle>
              {budget.alertLevel === 'exceeded'
                ? 'Monthly Budget Exceeded (100%+)'
                : `Budget Threshold Reached (${budget.highestTriggeredThreshold ?? settings.alertThresholdPercent}%+)`}
            </MessageBarTitle>
            You have spent {formatCurrency(budget.spentMinor, currency)} ({budget.percentConsumed}%) of your{' '}
            {formatCurrency(budget.budgetMinor, currency)} monthly budget.{' '}
            {budget.alertKey && (
              <Button
                appearance="subtle"
                size="small"
                onClick={() => dismissBudgetAlert(budget.alertKey!)}
                style={{ marginLeft: '8px' }}
              >
                Dismiss alert
              </Button>
            )}
          </MessageBarBody>
        </MessageBar>
      )}

      <div className={styles.cardsGrid}>
        <SummaryCard
          title="Total Spent"
          value={formatCurrency(metrics.totalSpentMinor, currency)}
          subtitle={metrics.transactionCount > 0 ? 'Confirmed expenses in period' : 'No expenses in selected period'}
          comparisonPct={metrics.previousPeriodChangePct}
          icon={<Money24Regular />}
        />
        <SummaryCard
          title="Transactions"
          value={String(metrics.transactionCount)}
          subtitle={metrics.transactionCount > 0 ? `Avg ${formatCurrency(metrics.averageTransactionMinor, currency)} / txn` : 'Awaiting first receipt'}
          icon={<Receipt24Regular />}
        />
        <SummaryCard
          title="Daily Average"
          value={formatCurrency(metrics.dailyAverageMinor, currency)}
          subtitle="Average spend per day"
          icon={<CalendarDay24Regular />}
        />
        <SummaryCard
          title="Top Category"
          value={metrics.topCategory ? metrics.topCategory.name : '—'}
          subtitle={
            metrics.topCategory
              ? `${formatCurrency(metrics.topCategory.amountMinor, currency)} (${metrics.topCategory.sharePct}%)`
              : 'No category spend yet'
          }
          icon={<Tag24Regular />}
        />
      </div>

      <div className={styles.chartsGrid}>
        <SpendingTrendChart expenses={filtered} currency={currency} />
        <CategoryBreakdown expenses={filtered} categories={categories} currency={currency} />
      </div>

      <RecentTransactions
        expenses={filtered}
        totalSavedCount={expenses.length}
        categories={categories}
        onShowAllTime={() => setDateRange('all')}
      />
    </div>
  );
};
