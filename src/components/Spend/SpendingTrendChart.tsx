import React, { useState } from 'react';
import { Button, makeStyles, Text, tokens } from '@fluentui/react-components';
import { formatCurrency } from '../../services/currencyFormatter';
import { computeSpendingTrend } from '../../services/spendingAnalytics';
import type { ExpenseRecord } from '../../types/expense';

const useStyles = makeStyles({
  card: {
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusLarge,
    padding: '18px 20px',
    display: 'flex',
    flexDirection: 'column',
    gap: '14px',
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: '8px',
  },
  barsWrap: {
    display: 'flex',
    alignItems: 'flex-end',
    gap: '10px',
    height: '180px',
    paddingTop: '12px',
    overflowX: 'auto',
  },
  barCol: {
    flex: '1 1 40px',
    minWidth: '40px',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '6px',
    height: '100%',
    justifyContent: 'flex-end',
  },
  barTrack: {
    width: '100%',
    maxWidth: '36px',
    flex: 1,
    display: 'flex',
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  barFill: {
    width: '100%',
    backgroundColor: tokens.colorBrandBackground,
    borderRadius: '4px 4px 0 0',
    transition: 'height 0.25s ease',
  },
});

interface SpendingTrendChartProps {
  expenses: ExpenseRecord[];
  currency: string;
}

export const SpendingTrendChart: React.FC<SpendingTrendChartProps> = ({ expenses, currency }) => {
  const styles = useStyles();
  const [granularity, setGranularity] = useState<'weekly' | 'monthly' | 'yearly'>('monthly');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const buckets = computeSpendingTrend(expenses, granularity);
  const maxMinor = Math.max(1, ...buckets.map((b) => b.amountMinor));
  const totalTrendMinor = buckets.reduce((s, b) => s + b.amountMinor, 0);
  const peakBucket = buckets.length > 0 ? buckets.reduce((best, b) => (b.amountMinor > best.amountMinor ? b : best), buckets[0]) : null;

  return (
    <div className={styles.card}>
      <div className={styles.header}>
        <div>
          <Text weight="semibold" size={400} block>
            Spending Trend
          </Text>
          <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>
            Confirmed expenses grouped by {granularity} period
          </Text>
        </div>
        <div style={{ display: 'flex', gap: '4px' }}>
          {(['weekly', 'monthly', 'yearly'] as const).map((g) => (
            <Button
              key={g}
              size="small"
              appearance={granularity === g ? 'primary' : 'subtle'}
              onClick={() => setGranularity(g)}
            >
              {g.charAt(0).toUpperCase() + g.slice(1)}
            </Button>
          ))}
        </div>
      </div>

      {buckets.length === 0 ? (
        <div style={{ padding: '44px 12px', textAlign: 'center', color: tokens.colorNeutralForeground3 }}>
          <Text size={300}>No confirmed expenses yet. Upload a receipt to see your spending trend.</Text>
        </div>
      ) : (
        <div className={styles.barsWrap} role="img" aria-label="Spending trend bar chart">
          {buckets.map((b, idx) => {
            const pct = Math.max(6, Math.round((b.amountMinor / maxMinor) * 100));
            const isHovered = hoveredIdx === idx;
            return (
              <div
                key={b.label}
                className={styles.barCol}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                title={`${b.label}: ${formatCurrency(b.amountMinor, currency)}`}
              >
                <Text
                  size={100}
                  className="ds-tabular-nums"
                  weight={isHovered ? 'semibold' : 'regular'}
                  style={{ color: isHovered ? tokens.colorBrandForeground1 : tokens.colorNeutralForeground3 }}
                >
                  {formatCurrency(b.amountMinor, currency)}
                </Text>
                <div className={styles.barTrack}>
                  <div
                    className={styles.barFill}
                    style={{
                      height: `${pct}%`,
                      opacity: hoveredIdx === null || isHovered ? 1 : 0.65,
                    }}
                  />
                </div>
                <Text size={100} weight={isHovered ? 'semibold' : 'regular'} style={{ color: tokens.colorNeutralForeground2 }}>
                  {b.label}
                </Text>
              </div>
            );
          })}
        </div>
      )}
      {buckets.length > 0 && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '8px',
            paddingTop: '8px',
            borderTop: `1px solid ${tokens.colorNeutralStroke2}`,
            fontSize: '12px',
            color: tokens.colorNeutralForeground3,
          }}
        >
          <span>
            Period Total: <strong className="ds-tabular-nums">{formatCurrency(totalTrendMinor, currency)}</strong>
          </span>
          {peakBucket && (
            <span>
              Peak ({peakBucket.label}):{' '}
              <strong className="ds-tabular-nums">{formatCurrency(peakBucket.amountMinor, currency)}</strong>
            </span>
          )}
        </div>
      )}
    </div>
  );
};
