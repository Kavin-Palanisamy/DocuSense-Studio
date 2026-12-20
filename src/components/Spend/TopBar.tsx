import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Badge,
  Button,
  Dropdown,
  Input,
  Option,
  Popover,
  PopoverSurface,
  PopoverTrigger,
  Text,
  makeStyles,
  tokens,
} from '@fluentui/react-components';
import {
  Alert24Regular,
  Navigation24Regular,
  Search20Regular,
} from '@fluentui/react-icons';
import { useAuth } from '../../context/AuthContext';
import { useSpend } from '../../context/SpendContext';
import { checkHealth } from '../../services/analyzeApi';
import { computeBudgetStatus } from '../../services/spendingAnalytics';
import type { DateRangePreset } from '../../types/expense';

const useStyles = makeStyles({
  topbar: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '12px',
    padding: '10px 20px',
    backgroundColor: tokens.colorNeutralBackground1,
    borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
    position: 'sticky',
    top: 0,
    zIndex: 50,
    flexWrap: 'wrap',
    maxWidth: '100%',
    boxSizing: 'border-box',
    '@media (max-width: 600px)': {
      padding: '10px 12px',
      gap: '8px',
    },
  },
  left: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    minWidth: 0,
  },
  mobileMenuBtn: {
    display: 'none',
    minWidth: '44px',
    minHeight: '44px',
    '@media (max-width: 768px)': {
      display: 'inline-flex',
    },
  },
  right: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    flexWrap: 'wrap',
    maxWidth: '100%',
    '@media (max-width: 600px)': {
      width: '100%',
      gap: '8px',
    },
  },
  searchInput: {
    minWidth: '210px',
    '@media (max-width: 600px)': {
      minWidth: '0',
      flex: '1 1 100%',
      width: '100%',
    },
  },
  dateDropdown: {
    minWidth: '140px',
    '@media (max-width: 600px)': {
      minWidth: '0',
      flex: '1 1 auto',
    },
  },
});

const RANGE_LABELS: Record<DateRangePreset, string> = {
  month: 'This Month',
  '7d': 'Last 7 Days',
  '30d': 'Last 30 Days',
  '90d': 'Last 90 Days',
  all: 'All Time',
};

function getGreeting(): string {
  const hr = new Date().getHours();
  if (hr < 12) return 'Good morning';
  if (hr < 17) return 'Good afternoon';
  return 'Good evening';
}

const PAGE_TITLES: Record<string, string> = {
  '/overview': 'Overview',
  '/add-expense': 'Add Expense',
  '/transactions': 'Transactions',
  '/analytics': 'Analytics',
  '/categories': 'Categories',
  '/settings': 'Settings',
  '/profile': 'Account Profile',
};

export const TopBar: React.FC<{ onOpenMobileNav: () => void }> = ({ onOpenMobileNav }) => {
  const styles = useStyles();
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout } = useAuth();
  const { expenses, settings, searchQuery, setSearchQuery, dateRange, setDateRange } = useSpend();
  const [ocrReady, setOcrReady] = useState<boolean | null>(null);
  const pageTitle = PAGE_TITLES[location.pathname] ?? 'DocuSense Spend';
  const initials = (user?.name || user?.email || 'DS').slice(0, 2).toUpperCase();

  useEffect(() => {
    checkHealth()
      .then((h) => setOcrReady(Boolean(h.ok && h.pythonAvailable)))
      .catch(() => setOcrReady(false));
  }, []);

  const budget = computeBudgetStatus(expenses, settings);
  const reviewCount = expenses.filter((e) => e.needsManualReview).length;
  const alertCount = (budget.configured && budget.alertLevel !== 'ok' ? 1 : 0) + (reviewCount > 0 ? 1 : 0);

  const todayStr = new Date().toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  return (
    <header className={styles.topbar}>
      <div className={styles.left}>
        <Button
          appearance="subtle"
          className={styles.mobileMenuBtn}
          aria-label="Open navigation menu"
          icon={<Navigation24Regular />}
          onClick={onOpenMobileNav}
        />
        <div>
          <Text weight="semibold" size={400} block>
            {pageTitle} • {getGreeting()}
          </Text>
          <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>
            {todayStr}
          </Text>
        </div>
      </div>

      <div className={styles.right}>
        <Input
          contentBefore={<Search20Regular />}
          placeholder="Search merchant or invoice..."
          value={searchQuery}
          onChange={(_, d) => setSearchQuery(d.value)}
          className={styles.searchInput}
          aria-label="Search expenses"
        />

        <Dropdown
          aria-label="Date range"
          value={RANGE_LABELS[dateRange]}
          selectedOptions={[dateRange]}
          onOptionSelect={(_, d) => {
            if (d.optionValue) setDateRange(d.optionValue as DateRangePreset);
          }}
          className={styles.dateDropdown}
        >
          {(Object.keys(RANGE_LABELS) as DateRangePreset[]).map((key) => (
            <Option key={key} value={key}>
              {RANGE_LABELS[key]}
            </Option>
          ))}
        </Dropdown>

        <Badge
          appearance="tint"
          color={ocrReady === true ? 'success' : ocrReady === false ? 'warning' : 'informative'}
        >
          {ocrReady === true ? 'OCR Ready' : ocrReady === false ? 'OCR Offline' : 'Checking OCR'}
        </Badge>

        <Popover withArrow>
          <PopoverTrigger disableButtonEnhancement>
            <Button
              appearance="subtle"
              aria-label="Notifications"
              icon={<Alert24Regular />}
            >
              {alertCount > 0 ? (
                <Badge appearance="filled" color="warning" size="small">
                  {alertCount}
                </Badge>
              ) : null}
            </Button>
          </PopoverTrigger>
          <PopoverSurface>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxWidth: '280px' }}>
              <Text weight="semibold" size={300}>
                Notifications
              </Text>
              {alertCount === 0 ? (
                <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>
                  No budget or review alerts.
                </Text>
              ) : (
                <>
                  {budget.configured && budget.alertLevel !== 'ok' && (
                    <Text size={200}>
                      Monthly budget at {budget.percentConsumed}% ({budget.alertLevel}).
                    </Text>
                  )}
                  {reviewCount > 0 && (
                    <Button size="small" appearance="outline" onClick={() => navigate('/transactions')}>
                      {reviewCount} transaction(s) flagged for review
                    </Button>
                  )}
                </>
              )}
            </div>
          </PopoverSurface>
        </Popover>

        <Popover withArrow>
          <PopoverTrigger disableButtonEnhancement>
            <Button appearance="subtle" aria-label="Workspace profile menu">
              <span
                style={{
                  width: '28px',
                  height: '28px',
                  borderRadius: '50%',
                  backgroundColor: tokens.colorBrandBackground2,
                  color: tokens.colorBrandForeground1,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 600,
                  fontSize: '12px',
                }}
              >
                {initials}
              </span>
            </Button>
          </PopoverTrigger>
          <PopoverSurface>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', minWidth: '200px' }}>
              <div>
                <Text weight="semibold" size={300} block>
                  {user?.name || 'DocuSense User'}
                </Text>
                <Text size={200} style={{ color: tokens.colorNeutralForeground3 }} block>
                  {user?.email || ''}
                </Text>
              </div>
              <Button size="small" appearance="outline" onClick={() => navigate('/profile')}>
                Account Profile
              </Button>
              <Button size="small" appearance="outline" onClick={() => navigate('/settings')}>
                Settings
              </Button>
              <Button size="small" appearance="subtle" onClick={() => void logout()}>
                Sign out
              </Button>
            </div>
          </PopoverSurface>
        </Popover>
      </div>
    </header>
  );
};
