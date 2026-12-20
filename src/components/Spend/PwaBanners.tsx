import React from 'react';
import {
  Button,
  makeStyles,
  MessageBar,
  MessageBarActions,
  MessageBarBody,
  MessageBarTitle,
  Text,
  tokens,
} from '@fluentui/react-components';
import { ArrowDownload20Regular, ArrowSync20Regular, Dismiss20Regular, WifiOff24Regular } from '@fluentui/react-icons';
import { usePwa } from '../../context/PwaContext';

const useStyles = makeStyles({
  stack: {
    display: 'flex',
    flexDirection: 'column',
    gap: '10px',
    marginBottom: '14px',
  },
  offlineCard: {
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorPaletteMarigoldBorder2}`,
    borderRadius: tokens.borderRadiusLarge,
    padding: '16px 18px',
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
  },
  offlineHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '12px',
    flexWrap: 'wrap',
  },
  offlineList: {
    margin: 0,
    paddingLeft: '18px',
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground2,
    lineHeight: '1.5',
  },
  installRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    flexWrap: 'wrap',
  },
});

export const PwaBanners: React.FC = () => {
  const styles = useStyles();
  const {
    isOnline,
    canPromptInstall,
    showIosInstallHint,
    showAndroidFallbackHint,
    updateAvailable,
    operationInProgress,
    promptInstall,
    dismissInstallBanner,
    applyUpdate,
  } = usePwa();

  if (
    isOnline &&
    !updateAvailable &&
    !canPromptInstall &&
    !showIosInstallHint &&
    !showAndroidFallbackHint
  ) {
    return null;
  }

  return (
    <div className={styles.stack} data-testid="pwa-banners">
      {!isOnline && (
        <section className={styles.offlineCard} role="status" aria-live="polite" data-testid="offline-fallback-banner">
          <div className={styles.offlineHeader}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <WifiOff24Regular style={{ color: tokens.colorPaletteMarigoldForeground1 }} />
              <Text weight="semibold" size={400}>
                You&apos;re currently offline.
              </Text>
            </div>
            <Button
              size="small"
              appearance="outline"
              onClick={() => window.location.reload()}
            >
              Retry Connection
            </Button>
          </div>
          <ul className={styles.offlineList}>
            <li>Previously cached application resources may remain available.</li>
            <li>OCR processing requires backend connectivity.</li>
            <li>Saving expenses requires server connectivity.</li>
            <li>Unsaved expenses are not confirmed.</li>
          </ul>
        </section>
      )}

      {updateAvailable && (
        <MessageBar intent="info" data-testid="pwa-update-banner">
          <MessageBarBody>
            <MessageBarTitle>App Update Available</MessageBarTitle>
            {operationInProgress
              ? 'A new version of DocuSense Spend is ready and can be applied once your current upload finishes.'
              : 'A newer version of DocuSense Spend is ready. Update now to load the latest features.'}
          </MessageBarBody>
          <MessageBarActions>
            <Button
              size="small"
              appearance="primary"
              icon={<ArrowSync20Regular />}
              disabled={operationInProgress}
              onClick={applyUpdate}
            >
              Update App
            </Button>
          </MessageBarActions>
        </MessageBar>
      )}

      {canPromptInstall && (
        <MessageBar intent="info" data-testid="pwa-install-banner">
          <MessageBarBody>
            <MessageBarTitle>Install DocuSense Spend</MessageBarTitle>
            Install the app on your home screen for quick camera receipt capture and an app-like experience.
          </MessageBarBody>
          <MessageBarActions
            containerAction={
              <Button
                appearance="transparent"
                aria-label="Dismiss install prompt"
                icon={<Dismiss20Regular />}
                onClick={dismissInstallBanner}
              />
            }
          >
            <div className={styles.installRow}>
              <Button
                size="small"
                appearance="primary"
                icon={<ArrowDownload20Regular />}
                onClick={() => void promptInstall()}
              >
                Install App
              </Button>
            </div>
          </MessageBarActions>
        </MessageBar>
      )}

      {showIosInstallHint && (
        <MessageBar intent="info" data-testid="pwa-ios-install-hint">
          <MessageBarBody>
            <MessageBarTitle>Add DocuSense to Home Screen</MessageBarTitle>
            In Safari, tap the <strong>Share</strong> button and choose <strong>Add to Home Screen</strong> to install DocuSense Spend.
          </MessageBarBody>
          <MessageBarActions
            containerAction={
              <Button
                appearance="transparent"
                aria-label="Dismiss iOS install instructions"
                icon={<Dismiss20Regular />}
                onClick={dismissInstallBanner}
              />
            }
          />
        </MessageBar>
      )}

      {showAndroidFallbackHint && (
        <MessageBar intent="info" data-testid="pwa-android-install-hint">
          <MessageBarBody>
            <MessageBarTitle>Install DocuSense on Android</MessageBarTitle>
            Open your browser menu (<strong>⋮</strong>) and tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.
          </MessageBarBody>
          <MessageBarActions
            containerAction={
              <Button
                appearance="transparent"
                aria-label="Dismiss Android install instructions"
                icon={<Dismiss20Regular />}
                onClick={dismissInstallBanner}
              />
            }
          />
        </MessageBar>
      )}
    </div>
  );
};
