import React, { useState } from 'react';
import { makeStyles, tokens } from '@fluentui/react-components';
import { PwaBanners } from './PwaBanners';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';

const useStyles = makeStyles({
  shell: {
    display: 'flex',
    minHeight: '100vh',
    backgroundColor: tokens.colorNeutralBackground2,
  },
  desktopSidebar: {
    position: 'sticky',
    top: 0,
    height: '100vh',
    flexShrink: 0,
    '@media (max-width: 768px)': {
      display: 'none',
    },
  },
  mobileBackdrop: {
    position: 'fixed',
    inset: 0,
    backgroundColor: 'rgba(0,0,0,0.35)',
    zIndex: 150,
  },
  mobileDrawer: {
    position: 'fixed',
    top: 0,
    left: 0,
    bottom: 0,
    zIndex: 200,
    boxShadow: tokens.shadow16,
  },
  mainCol: {
    flex: 1,
    minWidth: 0,
    display: 'flex',
    flexDirection: 'column',
  },
  content: {
    flex: 1,
    padding: '24px',
    maxWidth: '1440px',
    width: '100%',
    margin: '0 auto',
    boxSizing: 'border-box',
    '@media (max-width: 768px)': {
      padding: '16px',
    },
  },
});

export const AppLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const styles = useStyles();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className={styles.shell}>
      <div className={styles.desktopSidebar}>
        <Sidebar collapsed={collapsed} onToggleCollapse={() => setCollapsed((p) => !p)} />
      </div>

      {mobileOpen && (
        <>
          <div className={styles.mobileBackdrop} onClick={() => setMobileOpen(false)} />
          <div className={styles.mobileDrawer}>
            <Sidebar collapsed={false} onNavigate={() => setMobileOpen(false)} />
          </div>
        </>
      )}

      <div className={styles.mainCol}>
        <TopBar onOpenMobileNav={() => setMobileOpen(true)} />
        <main className={styles.content}>
          <PwaBanners />
          {children}
        </main>
      </div>
    </div>
  );
};
