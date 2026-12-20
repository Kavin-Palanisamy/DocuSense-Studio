import React, { useEffect, useState } from 'react';
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Dropdown,
  Field,
  Input,
  makeStyles,
  MessageBar,
  MessageBarBody,
  Option,
  Text,
  tokens,
} from '@fluentui/react-components';
import { ArrowDownload20Regular, Delete20Regular, Save20Regular } from '@fluentui/react-icons';
import { useSpend } from '../context/SpendContext';
import { fromMinorUnits, toMinorUnits } from '../services/currencyFormatter';
import { exportExpensesToCsv, exportExpensesToJson } from '../services/expenseService';
import type { DateRangePreset, SpendSettings } from '../types/expense';

const useStyles = makeStyles({
  page: {
    display: 'flex',
    flexDirection: 'column',
    gap: '20px',
    maxWidth: '820px',
  },
  card: {
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusLarge,
    padding: '20px',
    display: 'flex',
    flexDirection: 'column',
    gap: '14px',
  },
  grid: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: '14px',
    '@media (max-width: 600px)': {
      gridTemplateColumns: '1fr',
    },
  },
});

function triggerDownload(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const SettingsPage: React.FC = () => {
  const styles = useStyles();
  const {
    expenses,
    categories,
    settings,
    storageMode,
    localMigrationCount,
    updateSettings,
    importLocalExpensesToPostgres,
    clearAllLocalExpenses,
  } = useSpend();
  const [importing, setImporting] = useState(false);

  const [currency, setCurrency] = useState<SpendSettings['preferredCurrency']>(settings.preferredCurrency);
  const [budgetText, setBudgetText] = useState(
    settings.monthlyBudgetMinor > 0 ? fromMinorUnits(settings.monthlyBudgetMinor).toFixed(2) : ''
  );
  const [thresholdText, setThresholdText] = useState(
    (settings.alertThresholds ?? [75, 90, 100]).join(', ')
  );
  const [defaultRange, setDefaultRange] = useState<DateRangePreset>(settings.defaultDateRange);
  const [appearance, setAppearance] = useState<SpendSettings['appearance']>(settings.appearance);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  useEffect(() => {
    setCurrency(settings.preferredCurrency);
    setBudgetText(settings.monthlyBudgetMinor > 0 ? fromMinorUnits(settings.monthlyBudgetMinor).toFixed(2) : '');
    setThresholdText((settings.alertThresholds ?? [75, 90, 100]).join(', '));
    setDefaultRange(settings.defaultDateRange);
    setAppearance(settings.appearance);
  }, [settings]);

  const handleSave = async () => {
    const budgetNum = Number(budgetText);
    const parsedThresholds = thresholdText
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n >= 10 && n <= 100);
    const alertThresholds = parsedThresholds.length > 0 ? Array.from(new Set(parsedThresholds)).sort((a, b) => a - b) : [75, 90, 100];
    await updateSettings({
      ...settings,
      preferredCurrency: currency,
      monthlyBudgetMinor: Number.isFinite(budgetNum) && budgetNum > 0 ? toMinorUnits(budgetNum) : 0,
      alertThresholdPercent: alertThresholds[0],
      alertThresholds,
      defaultDateRange: defaultRange,
      appearance,
    });
    setSavedMsg('Settings saved locally on this device.');
  };

  return (
    <div className={styles.page}>
      <div>
        <Text size={600} weight="semibold" block>
          Settings
        </Text>
        <Text size={300} style={{ color: tokens.colorNeutralForeground3 }}>
          Configure currency display, monthly budgets, alert thresholds, appearance, and local data.
        </Text>
      </div>

      {savedMsg && (
        <MessageBar intent="success">
          <MessageBarBody>{savedMsg}</MessageBarBody>
        </MessageBar>
      )}

      <div className={styles.card}>
        <Text weight="semibold" size={400}>
          Currency & Budget Preferences
        </Text>
        <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>
          Changing preferred currency updates display formatting for new summaries without altering stored transaction amounts.
        </Text>

        <div className={styles.grid}>
          <Field label="Preferred Currency">
            <Dropdown
              value={currency}
              selectedOptions={[currency]}
              onOptionSelect={(_, d) => {
                if (d.optionValue) setCurrency(d.optionValue as SpendSettings['preferredCurrency']);
              }}
            >
              <Option value="INR">INR (₹)</Option>
              <Option value="USD">USD ($)</Option>
              <Option value="EUR">EUR (€)</Option>
              <Option value="GBP">GBP (£)</Option>
            </Dropdown>
          </Field>

          <Field label={`Monthly Budget (${currency})`}>
            <Input
              type="number"
              min="0"
              step="100"
              placeholder="0 (disabled)"
              value={budgetText}
              onChange={(_, d) => setBudgetText(d.value)}
            />
          </Field>

          <Field label="Spending Alert Thresholds (%)" hint="Comma-separated (e.g. 75, 90, 100)">
            <Input
              value={thresholdText}
              onChange={(_, d) => setThresholdText(d.value)}
            />
          </Field>

          <Field label="Default Date Range">
            <Dropdown
              value={defaultRange}
              selectedOptions={[defaultRange]}
              onOptionSelect={(_, d) => {
                if (d.optionValue) setDefaultRange(d.optionValue as DateRangePreset);
              }}
            >
              <Option value="month">This Month</Option>
              <Option value="7d">Last 7 Days</Option>
              <Option value="30d">Last 30 Days</Option>
              <Option value="90d">Last 90 Days</Option>
              <Option value="all">All Time</Option>
            </Dropdown>
          </Field>

          <Field label="Appearance">
            <Dropdown
              value={appearance === 'dark' ? 'Dark' : 'Light'}
              selectedOptions={[appearance]}
              onOptionSelect={(_, d) => {
                if (d.optionValue) setAppearance(d.optionValue as SpendSettings['appearance']);
              }}
            >
              <Option value="light">Light</Option>
              <Option value="dark">Dark</Option>
            </Dropdown>
          </Field>
        </div>

        <div>
          <Button appearance="primary" icon={<Save20Regular />} onClick={handleSave}>
            Save Settings
          </Button>
        </div>
      </div>

      <div className={styles.card}>
        <Text weight="semibold" size={400}>
          Storage & Data Management
        </Text>
        <Text size={300} style={{ color: tokens.colorNeutralForeground2 }}>
          Active storage:{' '}
          <strong>
            {storageMode === 'postgresql'
              ? 'PostgreSQL Server Storage (with local preferences)'
              : 'Data stored locally on this device (IndexedDB)'}
          </strong>
          . Currently managing <strong>{expenses.length}</strong> transaction(s).
        </Text>

        {storageMode === 'postgresql' && localMigrationCount > 0 && (
          <MessageBar intent="info">
            <MessageBarBody>
              <strong>{localMigrationCount}</strong> local IndexedDB expense(s) found on this device that are not yet
              in PostgreSQL. Import them safely without deleting local records (duplicates are automatically skipped).
              <div style={{ marginTop: '8px' }}>
                <Button
                  appearance="primary"
                  size="small"
                  disabled={importing}
                  onClick={async () => {
                    setImporting(true);
                    try {
                      const summary = await importLocalExpensesToPostgres();
                      setSavedMsg(
                        `Imported ${summary.imported} of ${summary.total} local expense(s) into PostgreSQL (${summary.skippedDuplicates} duplicate(s) skipped).`
                      );
                    } finally {
                      setImporting(false);
                    }
                  }}
                >
                  {importing ? 'Importing to PostgreSQL...' : `Import ${localMigrationCount} Local Expense(s)`}
                </Button>
              </div>
            </MessageBarBody>
          </MessageBar>
        )}
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <Button
            appearance="outline"
            icon={<ArrowDownload20Regular />}
            disabled={expenses.length === 0}
            onClick={() =>
              triggerDownload('docusense-spend-transactions.csv', exportExpensesToCsv(expenses, categories), 'text/csv')
            }
          >
            Export CSV
          </Button>
          <Button
            appearance="outline"
            icon={<ArrowDownload20Regular />}
            disabled={expenses.length === 0}
            onClick={() =>
              triggerDownload('docusense-spend-transactions.json', exportExpensesToJson(expenses), 'application/json')
            }
          >
            Export JSON
          </Button>
          <Button
            appearance="subtle"
            icon={<Delete20Regular />}
            disabled={expenses.length === 0}
            onClick={() => setConfirmClearOpen(true)}
          >
            Clear Local Transactions
          </Button>
        </div>
      </div>

      <Dialog open={confirmClearOpen} onOpenChange={(_, d) => setConfirmClearOpen(d.open)}>
        <DialogSurface>
          <DialogBody>
            <DialogTitle>Clear All Local Transactions?</DialogTitle>
            <DialogContent>
              This will permanently remove all {expenses.length} saved expenses and receipt images from IndexedDB on this device.
            </DialogContent>
            <DialogActions>
              <Button appearance="secondary" onClick={() => setConfirmClearOpen(false)}>
                Cancel
              </Button>
              <Button
                appearance="primary"
                onClick={async () => {
                  setConfirmClearOpen(false);
                  await clearAllLocalExpenses();
                  setSavedMsg('All local transactions cleared.');
                }}
              >
                Clear Data
              </Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </div>
  );
};
