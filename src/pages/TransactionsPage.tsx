import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Badge,
  Button,
  Dropdown,
  Input,
  makeStyles,
  Option,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  Text,
  tokens,
} from '@fluentui/react-components';
import { Add20Regular, Document24Regular } from '@fluentui/react-icons';
import { useSpend } from '../context/SpendContext';
import { getCategoryName } from '../services/categoryMapping';
import { formatCurrency } from '../services/currencyFormatter';
import { filterExpenses } from '../services/spendingAnalytics';
import type { ExpenseRecord } from '../types/expense';
import { TransactionDetails } from '../components/Spend/TransactionDetails';

const useStyles = makeStyles({
  page: {
    display: 'flex',
    flexDirection: 'column',
    gap: '16px',
  },
  filters: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '10px',
    alignItems: 'center',
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusLarge,
    padding: '12px 16px',
  },
  card: {
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusLarge,
    padding: '12px 16px',
  },
});

const Thumbnail: React.FC<{ expense: ExpenseRecord }> = ({ expense }) => {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (expense.imageBlob && !expense.imageMimeType?.includes('pdf')) {
      const u = URL.createObjectURL(expense.imageBlob);
      setUrl(u);
      return () => URL.revokeObjectURL(u);
    }
    if (expense.receiptUrl && !expense.imageMimeType?.includes('pdf')) {
      setUrl(expense.receiptUrl);
      return undefined;
    }
    setUrl(null);
    return undefined;
  }, [expense.imageBlob, expense.receiptUrl, expense.imageMimeType]);

  if (url) {
    return (
      <img
        src={url}
        alt={expense.merchant}
        style={{ width: '36px', height: '36px', objectFit: 'cover', borderRadius: '4px', border: `1px solid ${tokens.colorNeutralStroke2}` }}
      />
    );
  }
  return <Document24Regular style={{ color: tokens.colorNeutralForeground3 }} />;
};

const PAGE_SIZE = 10;

export const TransactionsPage: React.FC = () => {
  const styles = useStyles();
  const navigate = useNavigate();
  const { expenses, categories, searchQuery, editExpense, deleteExpense } = useSpend();

  const [localSearch, setLocalSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [sortBy, setSortBy] = useState<'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc'>('date_desc');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<ExpenseRecord | null>(null);

  const combinedSearch = localSearch || searchQuery;

  const filtered = useMemo(() => {
    const base = filterExpenses(expenses, {
      search: combinedSearch,
      categoryId: categoryFilter,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
    });
    return [...base].sort((a, b) => {
      if (sortBy === 'date_asc') return a.expenseDate.localeCompare(b.expenseDate);
      if (sortBy === 'amount_desc') return b.amountMinor - a.amountMinor;
      if (sortBy === 'amount_asc') return a.amountMinor - b.amountMinor;
      return b.expenseDate.localeCompare(a.expenseDate);
    });
  }, [expenses, combinedSearch, categoryFilter, startDate, endDate, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div className={styles.page}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div>
          <Text size={600} weight="semibold" block>
            Transactions
          </Text>
          <Text size={300} style={{ color: tokens.colorNeutralForeground3 }}>
            All confirmed expenses stored locally on this device
          </Text>
        </div>
        <Button appearance="primary" icon={<Add20Regular />} onClick={() => navigate('/add-expense')}>
          Add Expense
        </Button>
      </div>

      <div className={styles.filters}>
        <Input
          placeholder="Search merchant..."
          value={localSearch}
          onChange={(_, d) => {
            setLocalSearch(d.value);
            setPage(1);
          }}
        />
        <Dropdown
          value={categoryFilter === 'all' ? 'All Categories' : getCategoryName(categoryFilter, categories)}
          selectedOptions={[categoryFilter]}
          onOptionSelect={(_, d) => {
            setCategoryFilter(d.optionValue ?? 'all');
            setPage(1);
          }}
        >
          <Option value="all">All Categories</Option>
          {categories.map((c) => (
            <Option key={c.id} value={c.id}>
              {c.name}
            </Option>
          ))}
        </Dropdown>
        <Input type="date" aria-label="Start date" value={startDate} onChange={(_, d) => setStartDate(d.value)} />
        <Input type="date" aria-label="End date" value={endDate} onChange={(_, d) => setEndDate(d.value)} />
        <Dropdown
          value={
            sortBy === 'date_desc'
              ? 'Newest First'
              : sortBy === 'date_asc'
              ? 'Oldest First'
              : sortBy === 'amount_desc'
              ? 'Highest Spending First'
              : 'Lowest Spending First'
          }
          selectedOptions={[sortBy]}
          onOptionSelect={(_, d) => {
            if (d.optionValue) setSortBy(d.optionValue as typeof sortBy);
          }}
        >
          <Option value="date_desc">Newest First</Option>
          <Option value="date_asc">Oldest First</Option>
          <Option value="amount_desc">Highest Spending First</Option>
          <Option value="amount_asc">Lowest Spending First</Option>
        </Dropdown>
      </div>

      {selected && (
        <TransactionDetails
          expense={selected}
          categories={categories}
          onClose={() => setSelected(null)}
          onUpdate={async (u) => {
            const res = await editExpense(u);
            setSelected(res);
            return res;
          }}
          onDelete={deleteExpense}
        />
      )}

      <div className={styles.card}>
        {paged.length === 0 ? (
          <div style={{ padding: '40px 16px', textAlign: 'center', color: tokens.colorNeutralForeground3 }}>
            <Text size={400} weight="semibold" block>
              No matching transactions
            </Text>
            <Text size={300}>Adjust your filters or upload a bill to record a new expense.</Text>
          </div>
        ) : (
          <>
            <Table aria-label="Transactions list">
              <TableHeader>
                <TableRow>
                  <TableHeaderCell style={{ width: '48px' }}>Receipt</TableHeaderCell>
                  <TableHeaderCell>Merchant</TableHeaderCell>
                  <TableHeaderCell>Date</TableHeaderCell>
                  <TableHeaderCell>Category</TableHeaderCell>
                  <TableHeaderCell>Total</TableHeaderCell>
                  <TableHeaderCell>Verification</TableHeaderCell>
                  <TableHeaderCell>Action</TableHeaderCell>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paged.map((exp) => (
                  <TableRow key={exp.id}>
                    <TableCell>
                      <Thumbnail expense={exp} />
                    </TableCell>
                    <TableCell>
                      <Text weight="semibold">{exp.merchant}</Text>
                    </TableCell>
                    <TableCell>{exp.expenseDate}</TableCell>
                    <TableCell>{getCategoryName(exp.categoryId, categories)}</TableCell>
                    <TableCell>
                      <Text weight="semibold">{formatCurrency(exp.amountMinor, exp.currency)}</Text>
                    </TableCell>
                    <TableCell>
                      <Badge
                        appearance={exp.verificationStatus === 'needs_review' ? 'outline' : 'tint'}
                        color={exp.verificationStatus === 'verified' ? 'success' : 'warning'}
                      >
                        {exp.verificationStatus}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Button size="small" appearance="outline" onClick={() => setSelected(exp)}>
                        Open
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            {totalPages > 1 && (
              <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: '8px', marginTop: '12px' }}>
                <Button size="small" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                  Previous
                </Button>
                <Text size={200}>
                  Page {page} of {totalPages}
                </Text>
                <Button size="small" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
                  Next
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
