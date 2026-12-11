import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { checkHealth } from '../../services/analyzeApi';
import {
  Badge,
  Button,
  Divider,
  makeStyles,
  Text,
  tokens,
} from '@fluentui/react-components';
import {
  Apps24Regular,
  Dismiss20Regular,
  DocumentSearch24Regular,
  History24Regular,
  Home24Regular,
  Info20Regular,
  Layer24Regular,
  Navigation24Regular,
  PlugDisconnected20Regular,
  TagMultiple24Regular,
} from '@fluentui/react-icons';

const useStyles = makeStyles({
  root: {
    display: 'flex',
    flexDirection: 'column',
    minHeight: '100vh',
    backgroundColor: tokens.colorNeutralBackground2,
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: '52px',
    padding: '0 20px',
    backgroundColor: tokens.colorNeutralBackground1,
    borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
    position: 'sticky',
    top: 0,
    zIndex: 100,
  },
  headerLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
  },
  brandButton: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    background: 'none',
    border: 'none',
    cursor: 'pointer',
    padding: '4px 6px',
    borderRadius: tokens.borderRadiusMedium,
    color: tokens.colorNeutralForeground1,
    ':hover': {
      backgroundColor: tokens.colorNeutralBackground1Hover,
    },
  },
  brandTitle: {
    fontWeight: tokens.fontWeightSemibold,
    fontSize: tokens.fontSizeBase400,
  },
  headerRight: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
  },
  infoBanner: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '8px 20px',
    backgroundColor: '#EFF6FC',
    borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
    color: tokens.colorNeutralForeground1,
  },
  infoBannerContent: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    fontSize: tokens.fontSizeBase200,
  },
  body: {
    display: 'flex',
    flex: 1,
    minHeight: 0,
  },
  sidebar: {
    width: '230px',
    flexShrink: 0,
    backgroundColor: tokens.colorNeutralBackground1,
    borderRight: `1px solid ${tokens.colorNeutralStroke2}`,
    padding: '12px 8px',
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
    '@media (max-width: 768px)': {
      display: 'none',
    },
  },
  mobileSidebar: {
    position: 'fixed',
    top: '52px',
    left: 0,
    bottom: 0,
    width: '240px',
    backgroundColor: tokens.colorNeutralBackground1,
    borderRight: `1px solid ${tokens.colorNeutralStroke2}`,
    padding: '12px 8px',
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
    zIndex: 200,
    boxShadow: tokens.shadow16,
  },
  navItem: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    width: '100%',
    justifyContent: 'flex-start',
    padding: '8px 12px',
    borderRadius: tokens.borderRadiusMedium,
    border: 'none',
    background: 'transparent',
    cursor: 'pointer',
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
    ':hover': {
      backgroundColor: tokens.colorBrandBackground2Hover,
    },
  },
  mobileMenuBtn: {
    display: 'none',
    '@media (max-width: 768px)': {
      display: 'inline-flex',
    },
  },
  main: {
    flex: 1,
    minWidth: 0,
    overflowY: 'auto',
    padding: 0,
  },
});

interface AppShellProps {
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({ children }) => {
  const styles = useStyles();
  const location = useLocation();
  const navigate = useNavigate();
  const [bannerVisible, setBannerVisible] = useState(true);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [engineReady, setEngineReady] = useState<boolean | null>(null);

  useEffect(() => {
    checkHealth()
      .then((h) => setEngineReady(Boolean(h.pythonAvailable)))
      .catch(() => setEngineReady(false));
  }, []);

  const navItems = [
    { label: 'Home', path: '/home', icon: <Home24Regular /> },
    { label: 'Discover', path: '/discover', icon: <Apps24Regular /> },
    { label: 'Document Analysis', path: '/analyze/prebuilt-layout', icon: <DocumentSearch24Regular /> },
    { label: 'Scan History', path: '/history', icon: <History24Regular /> },
    { label: 'Custom Schema', path: '/analyze/custom-extraction', icon: <Layer24Regular /> },
    { label: 'Classification', path: '/analyze/custom-classification', icon: <TagMultiple24Regular /> },
  ];

  const isActive = (path: string) => {
    if (path.startsWith('/analyze') && location.pathname.startsWith('/analyze')) {
      return location.pathname === path;
    }
    return location.pathname === path;
  };

  const handleNav = (path: string) => {
    navigate(path);
    setMobileNavOpen(false);
  };

  return (
    <div className={styles.root}>
      <header className={styles.header}>
        <div className={styles.headerLeft}>
          <Button
            appearance="subtle"
            icon={<Navigation24Regular />}
            className={styles.mobileMenuBtn}
            aria-label="Toggle navigation"
            onClick={() => setMobileNavOpen((prev) => !prev)}
          />
          <button
            type="button"
            className={styles.brandButton}
            onClick={() => handleNav('/home')}
          >
            <DocumentSearch24Regular primaryFill={tokens.colorBrandForeground1} />
            <span className={styles.brandTitle}>DocuSense Studio</span>
          </button>
          <Badge appearance="tint" color="informative" size="medium">
            Studio preview
          </Badge>
        </div>

        <div className={styles.headerRight}>
          <Badge
            appearance="outline"
            color={engineReady ? 'success' : 'warning'}
            icon={<PlugDisconnected20Regular />}
            title="Local PaddleOCR Document Intelligence Engine"
          >
            {engineReady ? 'Local Engine: PaddleOCR Ready' : 'Local Engine: Offline'}
          </Badge>
          <Button
            appearance="primary"
            size="small"
            onClick={() => handleNav('/analyze/prebuilt-layout')}
          >
            Open Workspace
          </Button>
        </div>
      </header>

      {bannerVisible && (
        <div className={styles.infoBanner} role="status">
          <div className={styles.infoBannerContent}>
            <Info20Regular primaryFill={tokens.colorBrandForeground1} />
            <Text size={200}>
              Connected to local PaddleOCR optimized engine (PP-OCRv6 Small + PP-StructureV3 + Dynamic Geometry). Supported formats: PDF (up to 10 pages), PNG, JPEG, WEBP, TIFF, BMP.
            </Text>
          </div>
          <Button
            appearance="subtle"
            size="small"
            icon={<Dismiss20Regular />}
            aria-label="Dismiss banner"
            onClick={() => setBannerVisible(false)}
          />
        </div>
      )}

      <div className={styles.body}>
        <aside className={styles.sidebar} aria-label="Main navigation">
          {navItems.map((item) => (
            <button
              key={item.path}
              type="button"
              className={`${styles.navItem} ${isActive(item.path) ? styles.navItemActive : ''}`}
              onClick={() => handleNav(item.path)}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
          <Divider style={{ margin: '12px 0' }} />
          <div style={{ padding: '0 12px' }}>
            <Text size={100} style={{ color: tokens.colorNeutralForeground3 }}>
              Phase 2: Frontend UI
            </Text>
          </div>
        </aside>

        {mobileNavOpen && (
          <aside className={styles.mobileSidebar} aria-label="Mobile navigation">
            {navItems.map((item) => (
              <button
                key={item.path}
                type="button"
                className={`${styles.navItem} ${isActive(item.path) ? styles.navItemActive : ''}`}
                onClick={() => handleNav(item.path)}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
          </aside>
        )}

        <main className={styles.main}>{children}</main>
      </div>
    </div>
  );
};
