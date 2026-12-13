import React, { useEffect, useLayoutEffect, useRef, useState, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import type { Ayah } from '../types';
import {
    PlayIcon,
    PauseIcon,
    BackwardIcon,
    ForwardIcon,
    ArrowsPointingInIcon,
} from './icons';

interface AudioFocusOverlayProps {
    isOpen: boolean;
    onClose: () => void;
    currentAyah?: Ayah;
    playlist?: Ayah[];
    isPlaying: boolean;
    onPlayPause: () => void;
    onNext: () => void;
    onPrev: () => void;
}

const getLineHeightForLength = (len: number): number => {
    if (len <= 70) return 1.72;
    if (len <= 180) return 1.62;
    if (len <= 320) return 1.56;
    return 1.5;
};

const resolveAyahDisplayText = (ayah?: Ayah): string => {
    if (!ayah) return '';
    const raw = (ayah.text || '').trim();
    if (ayah.numberInSurah === 0 && (raw === 'البسملة' || !raw)) {
        return 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ';
    }
    return raw;
};

export const AudioFocusOverlay: React.FC<AudioFocusOverlayProps> = ({
    isOpen,
    onClose,
    currentAyah,
    playlist = [],
    isPlaying,
    onPlayPause,
    onNext,
    onPrev,
}) => {
    const resolvedText = resolveAyahDisplayText(currentAyah);
    const ayahIdentity = `${currentAyah?.number ?? '0'}:${currentAyah?.numberInSurah ?? '0'}:${resolvedText}`;
    const currentSurahNumber = currentAyah?.surah?.number;

    // Find the longest Ayah in the current Surah from the playlist so the entire Surah shares
    // one large, uniform font size that maximizes full-screen readability.
    const longestSurahAyahText = useMemo(() => {
        if (!currentSurahNumber || !playlist.length) return resolvedText;
        let longest = resolvedText;
        for (const item of playlist) {
            if (item.surah?.number === currentSurahNumber) {
                const candidate = resolveAyahDisplayText(item);
                if (candidate.length > longest.length) {
                    longest = candidate;
                }
            }
        }
        return longest;
    }, [currentSurahNumber, playlist, resolvedText]);

    const [displayedText, setDisplayedText] = useState<string>(resolvedText);
    const [displayedIdentity, setDisplayedIdentity] = useState<string>(ayahIdentity);
    const [isVisible, setIsVisible] = useState<boolean>(false);
    const [fontSize, setFontSize] = useState<number>(48);
    const [lineHeight, setLineHeight] = useState<number>(() => getLineHeightForLength(longestSurahAyahText.length));
    const [needsScroll, setNeedsScroll] = useState<boolean>(false);
    const [showControls, setShowControls] = useState<boolean>(false);

    const containerRef = useRef<HTMLDivElement | null>(null);
    const textRef = useRef<HTMLParagraphElement | null>(null);
    const measureRef = useRef<HTMLParagraphElement | null>(null);
    const fadeTimerRef = useRef<number | null>(null);
    const controlsTimerRef = useRef<number | null>(null);
    const rafRef = useRef<number | null>(null);

    const handleClose = useCallback(() => {
        try {
            if (typeof document !== 'undefined' && document.fullscreenElement) {
                document.exitFullscreen?.().catch(() => {});
            }
        } catch {
            // Ignore fullscreen exit errors inside iframes/mobile browsers
        }
        onClose();
    }, [onClose]);

    // Enter browser fullscreen when possible & handle Escape / Spacebar
    useEffect(() => {
        if (!isOpen) return;

        try {
            const rootEl = document.documentElement;
            if (rootEl?.requestFullscreen && !document.fullscreenElement) {
                const req = rootEl.requestFullscreen();
                if (req && typeof req.catch === 'function') {
                    req.catch(() => {});
                }
            }
        } catch {
            // Gracefully fall back to fixed 100vw/100vh overlay
        }

        const prevOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';

        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                handleClose();
            } else if (e.key === ' ' || e.code === 'Space') {
                e.preventDefault();
                onPlayPause();
            }
        };
        window.addEventListener('keydown', onKeyDown);

        // Briefly hint minimal controls on open, then fade them away to pure Ayah view
        setShowControls(true);
        controlsTimerRef.current = window.setTimeout(() => {
            setShowControls(false);
        }, 2200);

        return () => {
            document.body.style.overflow = prevOverflow;
            window.removeEventListener('keydown', onKeyDown);
            if (controlsTimerRef.current !== null) {
                window.clearTimeout(controlsTimerRef.current);
                controlsTimerRef.current = null;
            }
        };
    }, [isOpen, handleClose, onPlayPause]);

    // Clean exit of fullscreen if closed externally or unmounted
    useEffect(() => {
        if (!isOpen) {
            try {
                if (typeof document !== 'undefined' && document.fullscreenElement) {
                    document.exitFullscreen?.().catch(() => {});
                }
            } catch {
                // Ignore
            }
        }
    }, [isOpen]);

    // Smooth fade-out -> text swap -> fade-in transition on Ayah change or open
    useEffect(() => {
        if (!isOpen) {
            setIsVisible(false);
            setDisplayedText('');
            setDisplayedIdentity('');
            return;
        }

        if (fadeTimerRef.current !== null) {
            window.clearTimeout(fadeTimerRef.current);
            fadeTimerRef.current = null;
        }
        if (rafRef.current !== null) {
            window.cancelAnimationFrame(rafRef.current);
            rafRef.current = null;
        }

        if (!displayedText && resolvedText) {
            setDisplayedText(resolvedText);
            setDisplayedIdentity(ayahIdentity);
            rafRef.current = window.requestAnimationFrame(() => {
                rafRef.current = window.requestAnimationFrame(() => {
                    setIsVisible(true);
                });
            });
            return;
        }

        if (ayahIdentity === displayedIdentity) {
            rafRef.current = window.requestAnimationFrame(() => {
                setIsVisible(true);
            });
            return;
        }

        // Fade out current ayah before swapping to the next ayah
        setIsVisible(false);
        fadeTimerRef.current = window.setTimeout(() => {
            setDisplayedText(resolvedText);
            setDisplayedIdentity(ayahIdentity);
            rafRef.current = window.requestAnimationFrame(() => {
                rafRef.current = window.requestAnimationFrame(() => {
                    setIsVisible(true);
                });
            });
        }, 240);

        return () => {
            if (fadeTimerRef.current !== null) {
                window.clearTimeout(fadeTimerRef.current);
                fadeTimerRef.current = null;
            }
            if (rafRef.current !== null) {
                window.cancelAnimationFrame(rafRef.current);
                rafRef.current = null;
            }
        };
    }, [isOpen, ayahIdentity, resolvedText, displayedIdentity, displayedText]);

    // Size text based on the longest Ayah in the current Surah so it fills the full screen,
    // then apply that uniform scale consistently to all ayahs in the Surah.
    const fitTextToScreen = useCallback(() => {
        const container = containerRef.current;
        const el = textRef.current;
        const measureEl = measureRef.current;
        if (!container || !el || !measureEl || !displayedText) return;

        const rect = container.getBoundingClientRect();
        const cs = window.getComputedStyle(container);
        const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
        const padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
        const boxW = Math.max(160, rect.width - padX);
        const boxH = Math.max(160, rect.height - padY);

        const refText = longestSurahAyahText || displayedText;
        const targetLH = getLineHeightForLength(refText.length);
        setLineHeight(targetLH);

        const minPx = 18;
        const maxPx = Math.max(40, Math.min(Math.floor(boxW * 0.42), Math.floor(boxH * 0.52), 200));

        // 1. Find maximum font size that fills the screen for the Surah's longest Ayah
        measureEl.style.width = `${boxW}px`;
        measureEl.style.lineHeight = String(targetLH);
        measureEl.textContent = refText;

        let low = minPx;
        let high = maxPx;
        let surahScalePx = minPx;

        while (low <= high) {
            const mid = Math.floor((low + high) / 2);
            measureEl.style.fontSize = `${mid}px`;

            const fitsHeight = measureEl.scrollHeight <= boxH;
            const fitsWidth = measureEl.scrollWidth <= boxW + 2;

            if (fitsHeight && fitsWidth) {
                surahScalePx = mid;
                low = mid + 1;
            } else {
                high = mid - 1;
            }
        }

        // 2. Apply uniform Surah font size to displayed Ayah (only shrink if displayedText somehow exceeds it)
        el.style.lineHeight = String(targetLH);
        el.style.fontSize = `${surahScalePx}px`;

        let finalSize = surahScalePx;
        if (el.scrollHeight > boxH || el.scrollWidth > boxW + 2) {
            let l = minPx;
            let h = surahScalePx;
            let best = minPx;
            while (l <= h) {
                const m = Math.floor((l + h) / 2);
                el.style.fontSize = `${m}px`;
                if (el.scrollHeight <= boxH && el.scrollWidth <= boxW + 2) {
                    best = m;
                    l = m + 1;
                } else {
                    h = m - 1;
                }
            }
            finalSize = best;
        }

        el.style.fontSize = `${finalSize}px`;
        setFontSize(finalSize);
        setNeedsScroll(el.scrollHeight > boxH + 4);
    }, [displayedText, longestSurahAyahText]);

    useLayoutEffect(() => {
        if (!isOpen) return;
        fitTextToScreen();
    }, [isOpen, displayedText, longestSurahAyahText, fitTextToScreen]);

    // Refit on viewport resize, orientation change, or font load completion
    useEffect(() => {
        if (!isOpen) return;

        const container = containerRef.current;
        let resizeObserver: ResizeObserver | null = null;
        if (container && typeof ResizeObserver !== 'undefined') {
            resizeObserver = new ResizeObserver(() => {
                fitTextToScreen();
            });
            resizeObserver.observe(container);
        }

        const handleResize = () => fitTextToScreen();
        window.addEventListener('resize', handleResize);
        window.addEventListener('orientationchange', handleResize);

        if (document.fonts?.ready) {
            document.fonts.ready.then(() => {
                fitTextToScreen();
            }).catch(() => {});
        }

        return () => {
            resizeObserver?.disconnect();
            window.removeEventListener('resize', handleResize);
            window.removeEventListener('orientationchange', handleResize);
        };
    }, [isOpen, fitTextToScreen]);

    const handleRevealControls = () => {
        setShowControls(true);
        if (controlsTimerRef.current !== null) {
            window.clearTimeout(controlsTimerRef.current);
        }
        controlsTimerRef.current = window.setTimeout(() => {
            setShowControls(false);
        }, 2800);
    };

    if (!isOpen || typeof document === 'undefined') return null;

    return createPortal(
        <div
            className="fixed inset-0 z-[120] bg-black text-white select-none flex flex-col items-center justify-center overflow-hidden"
            dir="rtl"
            onClick={handleRevealControls}
            onMouseMove={handleRevealControls}
            role="dialog"
            aria-modal="true"
            aria-label="وضع القراءة المكبرة"
        >
            {/* Hidden offscreen measurer matching exact typography to compute Surah-wide font scale */}
            <p
                ref={measureRef}
                aria-hidden="true"
                style={{ textAlign: 'center', visibility: 'hidden', position: 'fixed', top: '-9999px', left: '0', pointerEvents: 'none' }}
                className="uthmani-font py-1 font-normal break-words"
            />

            {/* Fullscreen Ayah Display Area */}
            <div
                ref={containerRef}
                className={`w-full h-full px-3 py-4 sm:px-6 sm:py-6 md:px-10 md:py-8 flex items-center justify-center ${
                    needsScroll ? 'overflow-y-auto items-start pt-8 pb-20' : 'overflow-hidden'
                }`}
            >
                <p
                    ref={textRef}
                    style={{
                        fontSize: `${fontSize}px`,
                        lineHeight: lineHeight,
                        textAlign: 'center',
                    }}
                    className={`uthmani-font text-white w-full py-1 font-normal transition-opacity duration-300 ease-in-out break-words ${
                        isVisible ? 'opacity-100' : 'opacity-0'
                    }`}
                >
                    {displayedText}
                </p>
            </div>

            {/* Minimal Auto-Hiding Controls Overlay (revealed only on tap/move) */}
            <div
                className={`fixed bottom-5 left-1/2 -translate-x-1/2 flex items-center gap-3 px-4 py-2 rounded-full bg-white/12 backdrop-blur-md border border-white/20 transition-opacity duration-300 ${
                    showControls ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
                }`}
                onClick={(e) => e.stopPropagation()}
            >
                <button
                    onClick={() => {
                        onPrev();
                        handleRevealControls();
                    }}
                    className="w-9 h-9 rounded-full flex items-center justify-center text-white/85 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
                    title="الآية السابقة"
                    aria-label="الآية السابقة"
                >
                    <ForwardIcon className="w-5 h-5" />
                </button>

                <button
                    onClick={() => {
                        onPlayPause();
                        handleRevealControls();
                    }}
                    className="w-11 h-11 rounded-full flex items-center justify-center bg-white text-black hover:bg-white/90 active:scale-95 transition-all cursor-pointer"
                    title={isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
                    aria-label={isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
                >
                    {isPlaying ? (
                        <PauseIcon className="w-5 h-5" />
                    ) : (
                        <PlayIcon className="w-5 h-5" />
                    )}
                </button>

                <button
                    onClick={() => {
                        onNext();
                        handleRevealControls();
                    }}
                    className="w-9 h-9 rounded-full flex items-center justify-center text-white/85 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
                    title="الآية التالية"
                    aria-label="الآية التالية"
                >
                    <BackwardIcon className="w-5 h-5" />
                </button>

                <div className="w-px h-5 bg-white/20 mx-0.5" />

                <button
                    onClick={handleClose}
                    className="w-9 h-9 rounded-full flex items-center justify-center text-rose-400 hover:text-white hover:bg-rose-500/80 transition-colors cursor-pointer"
                    title="تصغير الشاشة"
                    aria-label="تصغير الشاشة"
                >
                    <ArrowsPointingInIcon className="w-5 h-5" />
                </button>
            </div>
        </div>,
        document.body
    );
};

export default AudioFocusOverlay;
