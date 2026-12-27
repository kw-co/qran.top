/**
 * Helper to handle external links on mobile devices and hybrid environments (like Android WebViews/PWAs).
 * Prevents external links from loading inside the app's WebView (which traps the user)
 * and instead forces them to open in the native system browser or corresponding native app.
 */
export const openExternalLink = (e: React.MouseEvent<HTMLAnchorElement> | null, url: string) => {
    if (e) {
        e.preventDefault();
    }

    // Instead of forcing intent/market schemes directly (which crash naive WebViews with ERR_UNKNOWN_URL_SCHEME),
    // we always dispatch a custom event to show our custom ExternalLinkModal.
    // This modal offers a safe 'Copy Link' option (100% reliable) as well as a direct 'Open' option.
    const event = new CustomEvent('show-external-link-modal', { detail: { url } });
    window.dispatchEvent(event);
};

interface ViewTransitionHandle {
    ready?: Promise<void>;
    updateCallbackDone?: Promise<void>;
    finished?: Promise<void>;
    skipTransition?: () => void;
}

type ViewTransitionDocument = Document & {
    startViewTransition?: (cb: () => void | Promise<void>) => ViewTransitionHandle;
};

let activeViewTransition: ViewTransitionHandle | null = null;

/**
 * Runs a DOM/state update inside the native View Transitions API when supported,
 * the document is visible, and the user has not requested reduced motion.
 */
export const runViewTransition = (update: () => void | Promise<void>) => {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
        void update();
        return;
    }

    const doc = document as ViewTransitionDocument;
    const prefersReducedMotion =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (
        typeof doc.startViewTransition === 'function' &&
        !prefersReducedMotion &&
        document.visibilityState === 'visible'
    ) {
        try {
            // Skip any in-flight transition so rapid navigations don't stall or time out
            if (activeViewTransition) {
                try {
                    activeViewTransition.skipTransition?.();
                } catch {
                    // Ignore if already finished/aborted
                }
                activeViewTransition = null;
            }

            const transition = doc.startViewTransition(update);
            activeViewTransition = transition;

            // Always swallow expected abort/timeout rejections from the View Transitions API
            transition.ready?.catch(() => {});
            transition.updateCallbackDone?.catch(() => {});
            transition.finished?.catch(() => {}).finally(() => {
                if (activeViewTransition === transition) {
                    activeViewTransition = null;
                }
            });
            return;
        } catch {
            // Fall through to immediate update
        }
    }

    void update();
};

/**
 * Navigates to a hash route using the View Transitions API when supported,
 * awaiting the hashchange commit (with a 120ms safety cap and visibility guard)
 * so slow renders or throttled frames never trigger a DOM update timeout.
 */
export const navigateWithViewTransition = (targetHash: string) => {
    if (typeof window === 'undefined') return;
    const currentHash = window.location.hash || '#/';
    if (currentHash === targetHash) return;

    runViewTransition(() => new Promise<void>((resolve) => {
        let settled = false;
        let rafId: number | null = null;
        const finish = () => {
            if (settled) return;
            settled = true;
            window.removeEventListener('hashchange', onHashCommitted);
            document.removeEventListener('visibilitychange', onVisibilityChange);
            clearTimeout(safetyTimer);
            if (rafId !== null) cancelAnimationFrame(rafId);
            resolve();
        };

        const onHashCommitted = () => {
            if (document.visibilityState !== 'visible') {
                finish();
                return;
            }
            rafId = requestAnimationFrame(finish);
        };

        const onVisibilityChange = () => {
            if (document.visibilityState !== 'visible') {
                finish();
            }
        };

        const safetyTimer = setTimeout(finish, 120);
        window.addEventListener('hashchange', onHashCommitted, { once: true });
        document.addEventListener('visibilitychange', onVisibilityChange);
        window.location.hash = targetHash;
    }));
};
