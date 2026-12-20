import React from 'react';
import { makeStyles, Text, tokens } from '@fluentui/react-components';
import { formatCurrency } from '../../services/currencyFormatter';
import { computeCategoryBreakdown } from '../../services/spendingAnalytics';
import type { ExpenseCategory, ExpenseRecord } from '../../types/expense';

const useStyles = makeStyles({
  card: {
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusLarge,
    padding: '18px 20px',
    display: 'flex',
    flexDirection: 'column',
    gap: '12px',
  },
  row: {
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
  },
  rowHead: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    fontSize: '13px',
  },
  track: {
    height: '8px',
    borderRadius: '4px',
    backgroundColor: tokens.colorNeutralBackground3,
    overflow: 'hidden',
  },
});

interface CategoryBreakdownProps {
  expenses: ExpenseRecord[];
  categories: ExpenseCategory[];
  currency: string;
}

export const CategoryBreakdown: React.FC<CategoryBreakdownProps> = ({
  expenses,
  categories,
  currency,
}) => {
  const styles = useStyles();
  const items = computeCategoryBreakdown(expenses, categories);
  const hasSpend = items.some((i) => i.amountMinor > 0);

  return (
    <div className={styles.card}>
      <div>
        <Text weight="semibold" size={400} block>
          Category Breakdown
        </Text>
        <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>
          Where your money is going
        </Text>
      </div>

      {!hasSpend ? (
        <div style={{ padding: '44px 12px', textAlign: 'center', color: tokens.colorNeutralForeground3 }}>
          <Text size={300}>No category spending recorded for this period.</Text>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {items.map((item) => (
            <div key={item.categoryId} className={styles.row}>
              <div className={styles.rowHead}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span
                    style={{
                      width: '10px',
                      height: '10px',
                      borderRadius: '50%',
                      backgroundColor: item.color,
                      display: 'inline-block',
                    }}
                  />
                  <Text size={300} weight="semibold">
                    {item.name}
                  </Text>
                </span>
                <Text size={200} style={{ color: tokens.colorNeutralForeground2 }}>
                  {formatCurrency(item.amountMinor, currency)} ({item.sharePct}%)
                </Text>
              </div>
              <div className={styles.track}>
                <div
                  style={{
                    width: `${item.sharePct}%`,
                    height: '100%',
                    backgroundColor: item.color,
                    borderRadius: '4px',
                    transition: 'width 0.25s ease',
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
