export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const INSTALL_DISMISSED_KEY = 'ds_pwa_install_dismissed_v1';

export function isStandaloneDisplayMode(): boolean {
  if (typeof window === 'undefined') return false;
  const mediaStandalone =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  const iosStandalone = Boolean(
    (window.navigator as Navigator & { standalone?: boolean }).standalone
  );
  return mediaStandalone || iosStandalone;
}

export function isIosSafari(userAgent?: string): boolean {
  const ua =
    userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  const isIos = /iphone|ipad|ipod/i.test(ua);
  const isSafari = /safari/i.test(ua) && !/crios|fxios|edgios|opios/i.test(ua);
  return isIos && isSafari;
}

export function isAndroidBrowser(userAgent?: string): boolean {
  const ua =
    userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  return /android/i.test(ua);
}

export function isInstallDismissed(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(INSTALL_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function markInstallDismissed(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(INSTALL_DISMISSED_KEY, '1');
    }
  } catch {
    // Ignore storage restriction
  }
}

export function clearInstallDismissed(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(INSTALL_DISMISSED_KEY);
    }
  } catch {
    // Ignore storage restriction
  }
}

export interface ServiceWorkerUpdateCallbacks {
  onUpdateAvailable: (waitingWorker: ServiceWorker) => void;
  onRegistered?: (registration: ServiceWorkerRegistration) => void;
}

export async function registerPwaServiceWorker(
  callbacks: ServiceWorkerUpdateCallbacks
): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }

  try {
    const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    callbacks.onRegistered?.(registration);

    if (registration.waiting) {
      callbacks.onUpdateAvailable(registration.waiting);
    }

    registration.addEventListener('updatefound', () => {
      const installing = registration.installing;
      if (!installing) return;
      installing.addEventListener('statechange', () => {
        if (installing.state === 'installed' && navigator.serviceWorker.controller) {
          callbacks.onUpdateAvailable(installing);
        }
      });
    });

    return registration;
  } catch {
    return null;
  }
}

export function activateWaitingServiceWorker(worker: ServiceWorker): void {
  worker.postMessage({ type: 'SKIP_WAITING' });
}
