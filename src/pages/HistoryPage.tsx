import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Badge,
  Button,
  Dropdown,
  Input,
  makeStyles,
  MessageBar,
  MessageBarBody,
  Option,
  Spinner,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  Text,
  tokens,
} from '@fluentui/react-components';
import { Delete20Regular, Open20Regular, Search24Regular } from '@fluentui/react-icons';

const useStyles = makeStyles({
  container: {
    maxWidth: '1200px',
    margin: '0 auto',
    padding: '28px 24px 48px',
    display: 'flex',
    flexDirection: 'column',
    gap: '20px',
  },
  filters: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '12px',
    alignItems: 'center',
  },
  tableWrap: {
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusLarge,
    overflowX: 'auto',
  },
});

interface ScanHistoryItem {
  id: string;
  modelId: string;
  status: string;
  processingSeconds: number | null;
  createdAt: string;
  document: {
    originalFilename: string;
    mimeType: string;
    pageCount: number;
    predictedCategory: string | null;
  };
  financialValidation?: {
    validationStatus: string;
    grandTotal: number | null;
  } | null;
}

const CATEGORIES = [
  'all',
  'hospital_bill',
  'medical_shop_receipt',
  'supermarket_receipt',
  'restaurant_bill',
  'electricity_bill',
  'general_invoice',
];

export const HistoryPage: React.FC = () => {
  const styles = useStyles();
  const navigate = useNavigate();
  const [scans, setScans] = useState<ScanHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [date, setDate] = useState('');

  const fetchHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (category !== 'all') params.set('category', category);
      if (date) params.set('date', date);
      const res = await fetch(`/api/history?${params.toString()}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Failed to load scan history (${res.status})`);
      }
      setScans(data.scans ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load scan history.');
    } finally {
      setLoading(false);
    }
  }, [search, category, date]);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  const handleDelete = async (id: string) => {
    try {
      const res = await fetch(`/api/history/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || 'Delete failed');
      }
      setScans((prev) => prev.filter((s) => s.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete scan');
    }
  };

  return (
    <div className={styles.container}>
      <div>
        <Text as="h1" size={700} weight="semibold" block>
          Scan History
        </Text>
        <Text size={300} style={{ color: tokens.colorNeutralForeground2 }}>
          Search, filter, reopen, or delete previously scanned documents stored in PostgreSQL.
        </Text>
      </div>

      <div className={styles.filters}>
        <Input
          contentBefore={<Search24Regular />}
          placeholder="Search filename..."
          value={search}
          onChange={(_, d) => setSearch(d.value)}
          style={{ minWidth: '240px' }}
        />
        <Dropdown
          value={category}
          selectedOptions={[category]}
          onOptionSelect={(_, d) => {
            if (d.optionValue) setCategory(d.optionValue);
          }}
          style={{ minWidth: '200px' }}
        >
          {CATEGORIES.map((c) => (
            <Option key={c} value={c}>
              {c === 'all' ? 'All Categories' : c}
            </Option>
          ))}
        </Dropdown>
        <Input type="date" value={date} onChange={(_, d) => setDate(d.value)} />
        <Button appearance="outline" onClick={fetchHistory}>
          Refresh
        </Button>
      </div>

      {error && (
        <MessageBar intent="warning">
          <MessageBarBody>{error}</MessageBarBody>
        </MessageBar>
      )}

      {loading ? (
        <Spinner label="Loading scan history..." />
      ) : (
        <div className={styles.tableWrap}>
          <Table aria-label="Scan history table">
            <TableHeader>
              <TableRow>
                <TableHeaderCell>Filename</TableHeaderCell>
                <TableHeaderCell>Pages</TableHeaderCell>
                <TableHeaderCell>Category</TableHeaderCell>
                <TableHeaderCell>Grand Total</TableHeaderCell>
                <TableHeaderCell>Validation</TableHeaderCell>
                <TableHeaderCell>Date</TableHeaderCell>
                <TableHeaderCell>Actions</TableHeaderCell>
              </TableRow>
            </TableHeader>
            <TableBody>
              {scans.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7}>
                    <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>
                      No scan records found.
                    </Text>
                  </TableCell>
                </TableRow>
              ) : (
                scans.map((scan) => (
                  <TableRow key={scan.id}>
                    <TableCell>{scan.document.originalFilename}</TableCell>
                    <TableCell>{scan.document.pageCount}</TableCell>
                    <TableCell>
                      <Badge appearance="tint" color="informative">
                        {scan.document.predictedCategory ?? 'uncertain'}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {scan.financialValidation?.grandTotal !== null &&
                      scan.financialValidation?.grandTotal !== undefined
                        ? scan.financialValidation.grandTotal
                        : '—'}
                    </TableCell>
                    <TableCell>
                      <Badge
                        appearance="tint"
                        color={scan.financialValidation?.validationStatus === 'passed' ? 'success' : 'warning'}
                      >
                        {scan.financialValidation?.validationStatus ?? scan.status}
                      </Badge>
                    </TableCell>
                    <TableCell>{new Date(scan.createdAt).toLocaleString()}</TableCell>
                    <TableCell>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <Button
                          size="small"
                          appearance="primary"
                          icon={<Open20Regular />}
                          onClick={() =>
                            navigate('/analyze/prebuilt-layout', {
                              state: { historyScanId: scan.id },
                            })
                          }
                        >
                          Open
                        </Button>
                        <Button
                          size="small"
                          appearance="subtle"
                          icon={<Delete20Regular />}
                          onClick={() => handleDelete(scan.id)}
                          aria-label="Delete scan"
                        />
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
};
