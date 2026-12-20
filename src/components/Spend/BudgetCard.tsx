import React from 'react';
import { Badge, makeStyles, ProgressBar, Text, tokens } from '@fluentui/react-components';
import { formatCurrency } from '../../services/currencyFormatter';
import type { BudgetStatus } from '../../services/spendingAnalytics';

const useStyles = makeStyles({
  card: {
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusLarge,
    padding: '18px 20px',
    display: 'flex',
    flexDirection: 'column',
    gap: '10px',
  },
});

export const BudgetCard: React.FC<{ budget: BudgetStatus; currency: string }> = ({ budget, currency }) => {
  const styles = useStyles();

  return (
    <div className={styles.card}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text weight="semibold" size={400}>
          Monthly Budget
        </Text>
        {budget.configured && (
          <Badge
            appearance="tint"
            color={
              budget.alertLevel === 'exceeded' ? 'danger' : budget.alertLevel === 'warning' ? 'warning' : 'success'
            }
          >
            {budget.percentConsumed}% consumed
          </Badge>
        )}
      </div>

      {!budget.configured ? (
        <Text size={300} style={{ color: tokens.colorNeutralForeground3 }}>
          No monthly budget configured. Set one in Settings to enable spending alerts.
        </Text>
      ) : (
        <>
          <ProgressBar
            value={Math.min(1, budget.percentConsumed / 100)}
            color={
              budget.alertLevel === 'exceeded' ? 'error' : budget.alertLevel === 'warning' ? 'warning' : 'brand'
            }
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', fontSize: '13px' }}>
            <span>
              Spent: <strong>{formatCurrency(budget.spentMinor, currency)}</strong>
            </span>
            <span>
              Budget: <strong>{formatCurrency(budget.budgetMinor, currency)}</strong>
            </span>
            <span>
              Remaining: <strong>{formatCurrency(budget.remainingMinor, currency)}</strong>
            </span>
          </div>
        </>
      )}
    </div>
  );
};
