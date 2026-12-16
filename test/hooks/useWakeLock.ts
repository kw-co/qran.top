import { useEffect } from 'react';

/**
 * Keeps the screen awake via the standard Screen Wake Lock API when enabled
 * (supported on Chrome, Edge, Android WebView, and Safari 16.4+ / iOS PWA).
 */
export const useWakeLock = (enabled: boolean) => {
  useEffect(() => {
    if (!enabled) return;
    if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;

    let cancelled = false;
    let sentinel: WakeLockSentinel | null = null;

    const acquire = async () => {
      if (cancelled || document.visibilityState !== 'visible') return;
      try {
        const nextSentinel = await navigator.wakeLock.request('screen');
        if (cancelled) {
          try {
            await nextSentinel.release();
          } catch {}
          return;
        }
        sentinel = nextSentinel;
        nextSentinel.addEventListener(
          'release',
          () => {
            if (sentinel === nextSentinel) {
              sentinel = null;
            }
          },
          { once: true }
        );
      } catch {
        // Ignore NotAllowedError (e.g., low battery mode or background tab)
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && !sentinel && !cancelled) {
        acquire();
      }
    };

    acquire();
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (sentinel) {
        const current = sentinel;
        sentinel = null;
        try {
          current.release().catch(() => {});
        } catch {}
      }
    };
  }, [enabled]);
};
