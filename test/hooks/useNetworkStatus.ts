import { useState, useEffect } from 'react';

export interface NetworkStatus {
    isOnline: boolean;
    isWeakConnection: boolean;
    isConnectionDegraded: boolean;
    isOfflineOrWeak: boolean;
}

const NETWORK_DEGRADED_EVENT = 'qran-network-degraded';
let degradedUntil = 0;

/**
 * Allows network utilities/hooks to signal degraded or failing connectivity
 * (e.g., captive portals or timeouts while navigator.onLine stays true).
 */
export function reportNetworkDegraded(degraded: boolean, durationMs = 25000): void {
    if (typeof window === 'undefined') return;
    degradedUntil = degraded ? Date.now() + durationMs : 0;
    window.dispatchEvent(new CustomEvent(NETWORK_DEGRADED_EVENT, { detail: { degraded } }));
}

function checkIsWeakNetworkInfo(): boolean {
    if (typeof navigator === 'undefined') return false;
    const conn = (navigator as any).connection || (navigator as any).mozConnection || (navigator as any).webkitConnection;
    if (!conn) return false;

    const effectiveType = typeof conn.effectiveType === 'string' ? conn.effectiveType.toLowerCase() : '';
    if (effectiveType === 'slow-2g' || effectiveType === '2g') {
        return true;
    }
    if (typeof conn.downlink === 'number' && conn.downlink > 0 && conn.downlink < 0.35) {
        return true;
    }
    if (typeof conn.rtt === 'number' && conn.rtt >= 1500) {
        return true;
    }
    return false;
}

export const useNetworkStatus = (): NetworkStatus => {
    const [isOnline, setIsOnline] = useState<boolean>(() =>
        typeof navigator !== 'undefined' ? navigator.onLine : true
    );
    const [isWeakConnection, setIsWeakConnection] = useState<boolean>(() =>
        checkIsWeakNetworkInfo()
    );
    const [isConnectionDegraded, setIsConnectionDegraded] = useState<boolean>(() =>
        Date.now() < degradedUntil
    );

    useEffect(() => {
        if (typeof window === 'undefined') return;

        const handleOnline = () => {
            degradedUntil = 0;
            setIsOnline(true);
            setIsConnectionDegraded(false);
            setIsWeakConnection(checkIsWeakNetworkInfo());
        };

        const handleOffline = () => {
            setIsOnline(false);
        };

        const syncStatus = () => {
            if (typeof navigator !== 'undefined') {
                setIsOnline(navigator.onLine);
            }
            setIsWeakConnection(checkIsWeakNetworkInfo());
            setIsConnectionDegraded(Date.now() < degradedUntil);
        };

        let clearTimer: ReturnType<typeof setTimeout> | null = null;
        const handleDegradedEvent = (e: Event) => {
            const custom = e as CustomEvent<{ degraded?: boolean }>;
            const degraded = Boolean(custom.detail?.degraded);
            if (clearTimer) {
                clearTimeout(clearTimer);
                clearTimer = null;
            }
            setIsConnectionDegraded(degraded);
            if (degraded && degradedUntil > Date.now()) {
                clearTimer = setTimeout(() => {
                    setIsConnectionDegraded(false);
                }, Math.max(1000, degradedUntil - Date.now()));
            }
        };

        window.addEventListener('online', handleOnline);
        window.addEventListener('offline', handleOffline);
        window.addEventListener('focus', syncStatus);
        window.addEventListener(NETWORK_DEGRADED_EVENT, handleDegradedEvent);

        const handleVisibility = () => {
            if (document.visibilityState === 'visible') {
                syncStatus();
            }
        };
        document.addEventListener('visibilitychange', handleVisibility);

        const conn = (navigator as any)?.connection || (navigator as any)?.mozConnection || (navigator as any)?.webkitConnection;
        if (conn && typeof conn.addEventListener === 'function') {
            conn.addEventListener('change', syncStatus);
        }

        return () => {
            if (clearTimer) clearTimeout(clearTimer);
            window.removeEventListener('online', handleOnline);
            window.removeEventListener('offline', handleOffline);
            window.removeEventListener('focus', syncStatus);
            window.removeEventListener(NETWORK_DEGRADED_EVENT, handleDegradedEvent);
            document.removeEventListener('visibilitychange', handleVisibility);
            if (conn && typeof conn.removeEventListener === 'function') {
                conn.removeEventListener('change', syncStatus);
            }
        };
    }, []);

    return {
        isOnline,
        isWeakConnection,
        isConnectionDegraded,
        isOfflineOrWeak: !isOnline || isWeakConnection || isConnectionDegraded,
    };
};
