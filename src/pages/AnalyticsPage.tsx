import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Badge, Button, makeStyles, Text, tokens } from '@fluentui/react-components';
import { Add20Regular } from '@fluentui/react-icons';
import { useSpend } from '../context/SpendContext';
import { formatCurrency } from '../services/currencyFormatter';
import {
  computeBudgetStatus,
  computeOverviewMetrics,
  filterExpenses,
  generateDynamicInsights,
  identifyPossibleRecurring,
  identifyUnusuallyLargeExpenses,
} from '../services/spendingAnalytics';
import { BudgetCard } from '../components/Spend/BudgetCard';
import { CategoryBreakdown } from '../components/Spend/CategoryBreakdown';
import { InsightCard } from '../components/Spend/InsightCard';
import { SpendingTrendChart } from '../components/Spend/SpendingTrendChart';
import { SummaryCard } from '../components/Spend/SummaryCard';

const useStyles = makeStyles({
  page: {
    display: 'flex',
    flexDirection: 'column',
    gap: '20px',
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
  twoCol: {
    display: 'grid',
    gridTemplateColumns: '1.2fr 1fr',
    gap: '16px',
    '@media (max-width: 960px)': {
      gridTemplateColumns: '1fr',
    },
  },
});

export const AnalyticsPage: React.FC = () => {
  const styles = useStyles();
  const navigate = useNavigate();
  const { expenses, categories, settings, setRecurringDecision } = useSpend();
  const currency = settings.preferredCurrency;

  const monthExpenses = filterExpenses(expenses, { range: 'month' });
  const monthMetrics = computeOverviewMetrics(expenses, categories, 'month');
  const allMetrics = computeOverviewMetrics(expenses, categories, 'all');
  const budget = computeBudgetStatus(expenses, settings);
  const insights = generateDynamicInsights(expenses, categories, settings);
  const recurring = identifyPossibleRecurring(expenses, settings.recurringDecisions ?? {}).filter(
    (r) => r.status !== 'dismissed'
  );
  const unusualExpenses = identifyUnusuallyLargeExpenses(expenses);

  return (
    <div className={styles.page}>
      <div>
        <Text size={600} weight="semibold" block>
          Spending Analytics
        </Text>
        <Text size={300} style={{ color: tokens.colorNeutralForeground3 }}>
          Dynamic insights and trends computed from your confirmed expenses
        </Text>
      </div>

      {expenses.length === 0 ? (
        <div
          style={{
            backgroundColor: tokens.colorNeutralBackground1,
            border: `1px solid ${tokens.colorNeutralStroke2}`,
            borderRadius: tokens.borderRadiusLarge,
            padding: '48px 20px',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '12px',
          }}
        >
          <Text size={500} weight="semibold">
            Not enough transaction data for analytics
          </Text>
          <Text size={300} style={{ color: tokens.colorNeutralForeground3 }}>
            Confirm at least one expense to unlock monthly spending trends, category insights, and recurring detection.
          </Text>
          <Button appearance="primary" icon={<Add20Regular />} onClick={() => navigate('/add-expense')}>
            Add Expense
          </Button>
        </div>
      ) : (
        <>
          <div className={styles.cardsGrid}>
            <SummaryCard
              title="Monthly Spending"
              value={formatCurrency(monthMetrics.totalSpentMinor, currency)}
              subtitle={`${monthMetrics.transactionCount} transactions this month`}
              comparisonPct={monthMetrics.previousPeriodChangePct}
            />
            <SummaryCard
              title="Largest Transaction"
              value={
                allMetrics.largestTransaction
                  ? formatCurrency(allMetrics.largestTransaction.amountMinor, currency)
                  : '—'
              }
              subtitle={allMetrics.largestTransaction ? allMetrics.largestTransaction.merchant : 'N/A'}
            />
            <SummaryCard
              title="Average Transaction"
              value={formatCurrency(allMetrics.averageTransactionMinor, currency)}
              subtitle={`Across ${allMetrics.transactionCount} total expenses`}
            />
            <SummaryCard
              title="Highest Category"
              value={monthMetrics.topCategory ? monthMetrics.topCategory.name : '—'}
              subtitle={
                monthMetrics.topCategory
                  ? `${monthMetrics.topCategory.sharePct}% of monthly spend`
                  : 'No spend this month'
              }
            />
          </div>

          <BudgetCard budget={budget} currency={currency} />

          <div className={styles.twoCol}>
            <SpendingTrendChart expenses={expenses} currency={currency} />
            <CategoryBreakdown expenses={monthExpenses.length > 0 ? monthExpenses : expenses} categories={categories} currency={currency} />
          </div>

          {insights.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <Text weight="semibold" size={400}>
                Dynamic Spending Insights
              </Text>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '12px' }}>
                {insights.map((ins) => (
                  <InsightCard key={ins.id} insight={ins} />
                ))}
              </div>
            </div>
          )}

          {unusualExpenses.length > 0 && (
            <div
              style={{
                backgroundColor: tokens.colorNeutralBackground1,
                border: `1px solid ${tokens.colorNeutralStroke2}`,
                borderRadius: tokens.borderRadiusLarge,
                padding: '18px 20px',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
              }}
            >
              <Text weight="semibold" size={400}>
                Unusually Large Expenses (vs. Your Historical Median)
              </Text>
              {unusualExpenses.slice(0, 5).map((u) => (
                <div key={u.expense.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', padding: '4px 0' }}>
                  <div>
                    <Text weight="semibold">{u.expense.merchant}</Text>{' '}
                    <Badge appearance="tint" color="warning">
                      {u.ratioToMedian}x median
                    </Badge>
                    <Text size={200} block style={{ color: tokens.colorNeutralForeground3 }}>
                      {u.expense.expenseDate} (Median: {formatCurrency(u.medianAmountMinor, currency)})
                    </Text>
                  </div>
                  <Text weight="semibold" className="ds-tabular-nums">
                    {formatCurrency(u.expense.amountMinor, u.expense.currency)}
                  </Text>
                </div>
              ))}
            </div>
          )}

          {recurring.length > 0 && (
            <div
              style={{
                backgroundColor: tokens.colorNeutralBackground1,
                border: `1px solid ${tokens.colorNeutralStroke2}`,
                borderRadius: tokens.borderRadiusLarge,
                padding: '18px 20px',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
              }}
            >
              <Text weight="semibold" size={400}>
                Possible Recurring Expenses
              </Text>
              <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>
                Identified from at least 3 similar payments at consistent intervals (not confirmed subscriptions).
              </Text>
              {recurring.map((r) => (
                <div key={r.key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', padding: '6px 0' }}>
                  <div>
                    <Text weight="semibold">{r.merchant}</Text>{' '}
                    <Badge appearance="outline" color={r.status === 'confirmed' ? 'success' : 'informative'}>
                      {r.status === 'confirmed' ? `Confirmed (${r.cadence})` : `${r.label} (${r.cadence})`}
                    </Badge>
                    <Text size={200} block style={{ color: tokens.colorNeutralForeground3 }}>
                      {r.occurrences} occurrences ({r.dates.join(', ')})
                    </Text>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Text weight="semibold" className="ds-tabular-nums">
                      {formatCurrency(r.averageAmountMinor, currency)}
                    </Text>
                    {r.status === 'suggested' && (
                      <>
                        <Button size="small" appearance="outline" onClick={() => setRecurringDecision(r.key, 'confirmed')}>
                          Confirm
                        </Button>
                        <Button size="small" appearance="subtle" onClick={() => setRecurringDecision(r.key, 'dismissed')}>
                          Dismiss
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
};
