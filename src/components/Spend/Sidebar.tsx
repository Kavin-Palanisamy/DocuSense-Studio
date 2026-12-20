import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Badge, Button, Divider, makeStyles, Text, tokens } from '@fluentui/react-components';
import { useAuth } from '../../context/AuthContext';
import { useSpend } from '../../context/SpendContext';
import {
  AddCircle24Regular,
  ChevronLeft20Regular,
  ChevronRight20Regular,
  DataArea24Regular,
  Home24Regular,
  Receipt24Regular,
  Settings24Regular,
  TagMultiple24Regular,
  WalletCreditCard24Filled,
} from '@fluentui/react-icons';

const useStyles = makeStyles({
  sidebar: {
    backgroundColor: tokens.colorNeutralBackground1,
    borderRight: `1px solid ${tokens.colorNeutralStroke2}`,
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'space-between',
    height: '100%',
    transition: 'width 0.18s ease',
  },
  brandRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '14px 12px',
    borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
  },
  brandBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    background: 'none',
    border: 'none',
    cursor: 'pointer',
    padding: '2px 4px',
    color: tokens.colorNeutralForeground1,
  },
  navList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
    padding: '12px 8px',
  },
  navItem: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    padding: '10px 12px',
    borderRadius: tokens.borderRadiusMedium,
    border: 'none',
    background: 'transparent',
    cursor: 'pointer',
    textAlign: 'left',
    width: '100%',
    color: tokens.colorNeutralForeground2,
    fontSize: tokens.fontSizeBase300,
    fontWeight: tokens.fontWeightRegular,
    ':hover': {
      backgroundColor: tokens.colorNeutralBackground1Hover,
      color: tokens.colorNeutralForeground1,
    },
  },
  navItemActive: {
    backgroundColor: tokens.colorBrandBackground2,
    color: tokens.colorBrandForeground1,
    fontWeight: tokens.fontWeightSemibold,
    borderLeft: `3px solid ${tokens.colorBrandStroke1}`,
  },
  footer: {
    padding: '12px',
    borderTop: `1px solid ${tokens.colorNeutralStroke2}`,
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
  },
});

const NAV_GROUPS = [
  {
    group: 'Workspace',
    items: [
      { path: '/overview', label: 'Overview', icon: <Home24Regular /> },
      { path: '/add-expense', label: 'Add Expense', icon: <AddCircle24Regular /> },
      { path: '/transactions', label: 'Transactions', icon: <Receipt24Regular /> },
    ],
  },
  {
    group: 'Intelligence',
    items: [
      { path: '/analytics', label: 'Analytics', icon: <DataArea24Regular /> },
      { path: '/categories', label: 'Categories', icon: <TagMultiple24Regular /> },
    ],
  },
  {
    group: 'Preferences',
    items: [
      { path: '/settings', label: 'Settings', icon: <Settings24Regular /> },
    ],
  },
];

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse?: () => void;
  onNavigate?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ collapsed, onToggleCollapse, onNavigate }) => {
  const styles = useStyles();
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { storageMode } = useSpend();
  const initials = (user?.name || user?.email || 'DS').slice(0, 2).toUpperCase();

  return (
    <aside className={styles.sidebar} style={{ width: collapsed ? '68px' : '240px' }} aria-label="Primary navigation">
      <div>
        <div className={styles.brandRow}>
          <button
            type="button"
            className={styles.brandBtn}
            onClick={() => {
              navigate('/overview');
              onNavigate?.();
            }}
          >
            <WalletCreditCard24Filled style={{ color: tokens.colorBrandForeground1, flexShrink: 0 }} />
            {!collapsed && (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
                <Text weight="semibold" size={400}>
                  DocuSense Spend
                </Text>
                <Text size={100} style={{ color: tokens.colorNeutralForeground3 }}>
                  Expense Intelligence
                </Text>
              </div>
            )}
          </button>
          {onToggleCollapse && (
            <Button
              appearance="subtle"
              size="small"
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              icon={collapsed ? <ChevronRight20Regular /> : <ChevronLeft20Regular />}
              onClick={onToggleCollapse}
            />
          )}
        </div>

        <nav className={styles.navList}>
          {NAV_GROUPS.map((grp) => (
            <div key={grp.group} style={{ display: 'flex', flexDirection: 'column', gap: '2px', marginBottom: '8px' }}>
              {!collapsed && (
                <Text
                  size={100}
                  weight="semibold"
                  style={{
                    color: tokens.colorNeutralForeground3,
                    textTransform: 'uppercase',
                    letterSpacing: '0.06em',
                    padding: '4px 12px',
                  }}
                >
                  {grp.group}
                </Text>
              )}
              {grp.items.map((item) => {
                const active = location.pathname === item.path;
                return (
                  <button
                    key={item.path}
                    type="button"
                    className={`${styles.navItem} ${active ? styles.navItemActive : ''}`}
                    title={collapsed ? item.label : undefined}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => {
                      navigate(item.path);
                      onNavigate?.();
                    }}
                  >
                    <span style={{ display: 'inline-flex', flexShrink: 0 }}>{item.icon}</span>
                    {!collapsed && <span>{item.label}</span>}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
      </div>

      <div className={styles.footer}>
        {!collapsed && (
          <>
            <Badge appearance="tint" color={storageMode === 'postgresql' ? 'success' : 'informative'} style={{ alignSelf: 'flex-start' }}>
              {storageMode === 'postgresql' ? 'PostgreSQL Server Storage' : 'Data stored locally on this device'}
            </Badge>
            <Divider />
          </>
        )}
        <button
          type="button"
          onClick={() => {
            navigate('/profile');
            onNavigate?.();
          }}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            background: 'none',
            border: 'none',
            padding: '4px',
            cursor: 'pointer',
            textAlign: 'left',
            width: '100%',
            borderRadius: tokens.borderRadiusMedium,
          }}
        >
          <div
            style={{
              width: '32px',
              height: '32px',
              borderRadius: '50%',
              backgroundColor: tokens.colorBrandBackground2,
              color: tokens.colorBrandForeground1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 600,
              fontSize: '13px',
              flexShrink: 0,
            }}
          >
            {initials}
          </div>
          {!collapsed && (
            <div style={{ overflow: 'hidden' }}>
              <Text size={200} weight="semibold" block truncate>
                {user?.name || 'Account Profile'}
              </Text>
              <Text size={100} style={{ color: tokens.colorNeutralForeground3 }} block truncate>
                {user?.email || ''}
              </Text>
            </div>
          )}
        </button>
      </div>
    </aside>
  );
};
