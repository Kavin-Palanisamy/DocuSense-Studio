import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  activateWaitingServiceWorker,
  isAndroidBrowser,
  isInstallDismissed,
  isIosSafari,
  isStandaloneDisplayMode,
  markInstallDismissed,
  registerPwaServiceWorker,
  type BeforeInstallPromptEvent,
} from '../services/pwaManager';

interface PwaContextValue {
  isOnline: boolean;
  isStandalone: boolean;
  canPromptInstall: boolean;
  showIosInstallHint: boolean;
  showAndroidFallbackHint: boolean;
  installDismissed: boolean;
  updateAvailable: boolean;
  operationInProgress: boolean;
  setOperationInProgress: (busy: boolean) => void;
  promptInstall: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
  dismissInstallBanner: () => void;
  applyUpdate: () => void;
}

const PwaContext = createContext<PwaContextValue | undefined>(undefined);

export const PwaProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [isStandalone, setIsStandalone] = useState<boolean>(() => isStandaloneDisplayMode());
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installDismissed, setInstallDismissed] = useState<boolean>(() => isInstallDismissed());
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const [operationInProgress, setOperationInProgress] = useState(false);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    const mediaQuery =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(display-mode: standalone)')
        : null;
    const onDisplayModeChange = () => setIsStandalone(isStandaloneDisplayMode());
    mediaQuery?.addEventListener?.('change', onDisplayModeChange);

    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setDeferredPrompt(null);
      setIsStandalone(true);
      markInstallDismissed();
      setInstallDismissed(true);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);

    let reloading = false;
    const onControllerChange = () => {
      if (reloading) return;
      reloading = true;
      window.location.reload();
    };
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
    }

    void registerPwaServiceWorker({
      onUpdateAvailable: (worker) => setWaitingWorker(worker),
    });

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      mediaQuery?.removeEventListener?.('change', onDisplayModeChange);
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
      }
    };
  }, []);

  const promptInstall = async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    if (!deferredPrompt) return 'unavailable';
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    setDeferredPrompt(null);
    if (choice.outcome === 'accepted') {
      markInstallDismissed();
      setInstallDismissed(true);
    }
    return choice.outcome;
  };

  const dismissInstallBanner = () => {
    markInstallDismissed();
    setInstallDismissed(true);
  };

  const applyUpdate = () => {
    if (!waitingWorker || operationInProgress) return;
    activateWaitingServiceWorker(waitingWorker);
  };

  const showIosInstallHint = !isStandalone && !installDismissed && !deferredPrompt && isIosSafari();
  const showAndroidFallbackHint =
    !isStandalone && !installDismissed && !deferredPrompt && isAndroidBrowser();

  return (
    <PwaContext.Provider
      value={{
        isOnline,
        isStandalone,
        canPromptInstall: Boolean(deferredPrompt) && !isStandalone && !installDismissed,
        showIosInstallHint,
        showAndroidFallbackHint,
        installDismissed,
        updateAvailable: Boolean(waitingWorker),
        operationInProgress,
        setOperationInProgress,
        promptInstall,
        dismissInstallBanner,
        applyUpdate,
      }}
    >
      {children}
    </PwaContext.Provider>
  );
};

export function usePwa(): PwaContextValue {
  const ctx = useContext(PwaContext);
  if (!ctx) {
    throw new Error('usePwa must be used inside PwaProvider');
  }
  return ctx;
}
