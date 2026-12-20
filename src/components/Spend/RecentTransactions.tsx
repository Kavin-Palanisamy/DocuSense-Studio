import React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Badge,
  Button,
  makeStyles,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  Text,
  tokens,
} from '@fluentui/react-components';
import { Add20Regular, Open20Regular } from '@fluentui/react-icons';
import { getCategoryName } from '../../services/categoryMapping';
import { formatCurrency } from '../../services/currencyFormatter';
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
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: '8px',
  },
  empty: {
    padding: '36px 16px',
    textAlign: 'center',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '10px',
    color: tokens.colorNeutralForeground3,
  },
});

interface RecentTransactionsProps {
  expenses: ExpenseRecord[];
  totalSavedCount?: number;
  categories: ExpenseCategory[];
  onShowAllTime?: () => void;
  onViewTransaction?: (expense: ExpenseRecord) => void;
}

export const RecentTransactions: React.FC<RecentTransactionsProps> = ({
  expenses,
  totalSavedCount = expenses.length,
  categories,
  onShowAllTime,
  onViewTransaction,
}) => {
  const styles = useStyles();
  const navigate = useNavigate();
  const recent = expenses.slice(0, 6);

  return (
    <div className={styles.card}>
      <div className={styles.header}>
        <div>
          <Text weight="semibold" size={400} block>
            Recent Transactions
          </Text>
          <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>
            Latest confirmed expenses
          </Text>
        </div>
        {expenses.length > 0 && (
          <Button appearance="subtle" size="small" onClick={() => navigate('/transactions')}>
            View all ({expenses.length})
          </Button>
        )}
      </div>

      {recent.length === 0 ? (
        <div className={styles.empty}>
          <Text weight="semibold" size={400} style={{ color: tokens.colorNeutralForeground2 }}>
            {totalSavedCount > 0 ? 'No expenses in selected date range' : 'No expenses recorded yet'}
          </Text>
          <Text size={300}>
            {totalSavedCount > 0
              ? `You have ${totalSavedCount} saved expense(s) outside this date range.`
              : 'Upload a bill or receipt to extract the total amount and start tracking your spending.'}
          </Text>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'center' }}>
            {totalSavedCount > 0 && onShowAllTime && (
              <Button appearance="outline" onClick={onShowAllTime}>
                Show All Time
              </Button>
            )}
            <Button appearance="primary" icon={<Add20Regular />} onClick={() => navigate('/add-expense')}>
              Add Expense
            </Button>
          </div>
        </div>
      ) : (
        <Table aria-label="Recent transactions">
          <TableHeader>
            <TableRow>
              <TableHeaderCell>Merchant</TableHeaderCell>
              <TableHeaderCell>Category</TableHeaderCell>
              <TableHeaderCell>Date</TableHeaderCell>
              <TableHeaderCell>Total Amount</TableHeaderCell>
              <TableHeaderCell>Status</TableHeaderCell>
              <TableHeaderCell>Actions</TableHeaderCell>
            </TableRow>
          </TableHeader>
          <TableBody>
            {recent.map((exp) => (
              <TableRow key={exp.id}>
                <TableCell>
                  <Text weight="semibold">{exp.merchant}</Text>
                </TableCell>
                <TableCell>{getCategoryName(exp.categoryId, categories)}</TableCell>
                <TableCell>{exp.expenseDate}</TableCell>
                <TableCell>
                  <Text weight="semibold">{formatCurrency(exp.amountMinor, exp.currency)}</Text>
                </TableCell>
                <TableCell>
                  <Badge
                    appearance={exp.verificationStatus === 'needs_review' ? 'outline' : 'tint'}
                    color={
                      exp.verificationStatus === 'verified'
                        ? 'success'
                        : exp.verificationStatus === 'needs_review'
                        ? 'warning'
                        : 'informative'
                    }
                  >
                    {exp.verificationStatus === 'verified'
                      ? 'Verified'
                      : exp.verificationStatus === 'needs_review'
                      ? 'Needs Review'
                      : 'Manual'}
                  </Badge>
                </TableCell>
                <TableCell>
                  <Button
                    appearance="subtle"
                    size="small"
                    icon={<Open20Regular />}
                    onClick={() => (onViewTransaction ? onViewTransaction(exp) : navigate('/transactions'))}
                  >
                    Details
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
};
