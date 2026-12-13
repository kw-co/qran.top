import React, { useRef, useEffect, useState, useCallback } from 'react';
import type { Ayah, QuranEdition } from '../types';
import { 
    PlayIcon, PauseIcon, XIcon, SpinnerIcon, 
    SpeakerWaveIcon, SparklesIcon, DhikrIcon, ArrowsPointingOutIcon,
    CheckIcon, DownloadIcon, WifiIcon
} from './icons';
import { formatSurahNameForDisplay } from '../utils/text';
import RecitersModal from './RecitersModal';
import DhikrModal from './DhikrModal';
import { AudioDspModal } from './AudioDspModal';
import { AudioFocusOverlay } from './AudioFocusOverlay';
import { audioDspService, AudioDspConfig } from '../services/audioDspService';
import { audioCacheService, AudioDownloadProgress, normalizeAudioCacheUrl } from '../services/audioCacheService';

export interface AudioPlayerBarProps {
    playlist: Ayah[];
    currentIndex: number;
    isPlaying: boolean;
    isLoading: boolean;
    onPlayPause: () => void;
    onPlay: () => void;
    onPause: () => void;
    onNext: () => void;
    onPrev: () => void;
    onEnded: () => void;
    onAyahEnded?: (repeatSameAudio: () => void) => void;
    onClose: () => void;
    audioEdition: QuranEdition | undefined;
    // Dhikr & Repetition Props
    repeatAyahTarget?: number;
    setRepeatAyahTarget?: (count: number) => void;
    currentAyahRepeatCount?: number;
    repeatPlaylistTarget?: number;
    setRepeatPlaylistTarget?: (count: number) => void;
    currentPlaylistCycle?: number;
    delaySeconds?: number;
    setDelaySeconds?: (seconds: number) => void;
    // Speed Control
    playbackSpeed?: number;
    setPlaybackSpeed?: (speed: number) => void;
    onSelectReciter?: (reciterIdentifier: string) => void;
    onSeekToIndex?: (index: number) => void;
    onFallbackToSecondaryReciter?: () => boolean;
}

const SPEED_OPTIONS = [1, 1.25, 1.5, 0.75];

export const AudioPlayerBar: React.FC<AudioPlayerBarProps> = ({ 
    playlist, 
    currentIndex, 
    isPlaying, 
    isLoading, 
    onPlayPause, 
    onPlay, 
    onPause, 
    onNext, 
    onPrev, 
    onEnded, 
    onAyahEnded,
    onClose, 
    audioEdition,
    repeatAyahTarget = 1,
    setRepeatAyahTarget,
    currentAyahRepeatCount = 1,
    repeatPlaylistTarget = 1,
    setRepeatPlaylistTarget,
    currentPlaylistCycle = 1,
    delaySeconds = 0,
    setDelaySeconds,
    playbackSpeed = 1,
    setPlaybackSpeed,
    onSelectReciter,
    onSeekToIndex,
    onFallbackToSecondaryReciter,
}) => {
    const audioRef = useRef<HTMLAudioElement>(null);
    const pendingSeekSecRef = useRef<number | null>(null);
    const skipNextAutoSeekRef = useRef<boolean>(false);
    const lastSegmentEndTriggerRef = useRef<number>(-1);
    const fallbackAttemptRef = useRef<number>(0);
    const disableSegmentTimingsRef = useRef<boolean>(false);
    const loadWatchdogTimerRef = useRef<number | null>(null);
    const lastFallbackTimeRef = useRef<number>(0);
    const loadedWithCorsRef = useRef<boolean>(false);
    const hasAttachedDspRef = useRef<boolean>(false);
    const dspTransitionResumeSecRef = useRef<number | null>(null);
    const primaryRetryCountRef = useRef<number>(0);
    const activeLogicalPrimaryUrlRef = useRef<string>('');
    const autoCacheAbortRef = useRef<AbortController | null>(null);
    const autoCacheTimerRef = useRef<number | null>(null);
    const currentAyah = playlist[currentIndex];
    
    // UI Modals
    const [isRecitersModalOpen, setIsRecitersModalOpen] = useState(false);
    const [isDhikrModalOpen, setIsDhikrModalOpen] = useState(false);
    const [isDspModalOpen, setIsDspModalOpen] = useState(false);
    const [isFocusModeOpen, setIsFocusModeOpen] = useState(false);
    const handleCloseFocusMode = useCallback(() => setIsFocusModeOpen(false), []);
    const [dspConfig, setDspConfig] = useState<AudioDspConfig>(audioDspService.getConfig());
    const [isDspAttached, setIsDspAttached] = useState<boolean>(false);
    const prevDspEnabledRef = useRef<boolean>(dspConfig.enabled);

    // Offline / Local Audio Cache UI State
    const [sourceMode, setSourceMode] = useState<'offline' | 'online'>('online');
    const [downloadProgress, setDownloadProgress] = useState<AudioDownloadProgress | null>(null);

    // Subscribe to DSP updates and snapshot playback position before <audio> switches native <-> dsp
    useEffect(() => {
        return audioDspService.subscribe((cfg) => {
            if (cfg.enabled !== prevDspEnabledRef.current) {
                const audio = audioRef.current;
                if (audio && audio.currentTime > 0.05) {
                    dspTransitionResumeSecRef.current = audio.currentTime;
                }
                activeLogicalPrimaryUrlRef.current = '';
                prevDspEnabledRef.current = cfg.enabled;
            }
            setDspConfig(cfg);
        });
    }, []);

    // Attach audio element to DSP audio graph when DSP is activated, or detach cleanly for pure hardware native playback when off
    useEffect(() => {
        const audio = audioRef.current;
        if (!dspConfig.enabled) {
            audioDspService.detachAudioElement();
            hasAttachedDspRef.current = false;
            loadedWithCorsRef.current = false;
            setIsDspAttached(false);
            return;
        }
        if (!audio) return;

        const targetSrc = currentAyah?.audio || audio.currentSrc || audio.getAttribute('src') || '';
        const isLocalBlob = (audio.currentSrc || '').startsWith('blob:');
        if (!isLocalBlob && targetSrc.includes('islamic.network')) {
            // Non-CORS host: avoid attaching Web Audio which would mute non-CORS streams
            return;
        }

        audioDspService.ensureContextRunning();
        audioDspService.attachAudioElement(audio);
        hasAttachedDspRef.current = true;
        setIsDspAttached(true);
    }, [dspConfig.enabled, currentAyah?.audio]);

    // Audio playback state
    const [currentTime, setCurrentTime] = useState<number>(0);
    const [duration, setDuration] = useState<number>(0);
    const [isSeeking, setIsSeeking] = useState<boolean>(false);
    const [audioErrorNotice, setAudioErrorNotice] = useState<string | null>(null);

    const clearLoadWatchdog = useCallback(() => {
        if (loadWatchdogTimerRef.current !== null) {
            window.clearTimeout(loadWatchdogTimerRef.current);
            loadWatchdogTimerRef.current = null;
        }
    }, []);

    const clearAutoCacheTimers = useCallback(() => {
        if (autoCacheTimerRef.current !== null) {
            window.clearTimeout(autoCacheTimerRef.current);
            autoCacheTimerRef.current = null;
        }
        if (autoCacheAbortRef.current) {
            autoCacheAbortRef.current.abort();
            autoCacheAbortRef.current = null;
        }
    }, []);

    useEffect(() => {
        return () => clearAutoCacheTimers();
    }, [clearAutoCacheTimers]);

    // Subscribe to live download progress for the active ayah's audio URL
    useEffect(() => {
        const rawUrl = currentAyah?.audio;
        if (!rawUrl) {
            setDownloadProgress(null);
            return;
        }
        const cleanUrl = normalizeAudioCacheUrl(rawUrl);
        setDownloadProgress(audioCacheService.getActiveDownloadProgress(cleanUrl));

        const unsubProgress = audioCacheService.subscribeUrlProgress(cleanUrl, (prog) => {
            setDownloadProgress(prog);
            if (prog.status === 'completed') {
                setSourceMode('offline');
            }
        });
        const unsubStore = audioCacheService.subscribe(() => {
            if (audioCacheService.isCachedSync(cleanUrl)) {
                setSourceMode('offline');
            }
        });
        return () => {
            unsubProgress();
            unsubStore();
        };
    }, [currentAyah?.audio]);

    // Manual save trigger when user taps "أونلاين / حفظ" badge on the player bar
    const handleManualCacheCurrent = useCallback(() => {
        if (!currentAyah?.audio) return;
        const cleanUrl = normalizeAudioCacheUrl(currentAyah.audio);
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
            window.dispatchEvent(new CustomEvent('app-toast', {
                detail: { message: 'اتصل بالإنترنت أولاً لحفظ التلاوة على جهازك', type: 'offline', duration: 3000 }
            }));
            return;
        }
        if (cleanUrl.includes('islamic.network')) {
            window.dispatchEvent(new CustomEvent('app-toast', {
                detail: { message: 'مصدر هذا القارئ لا يدعم الحفظ المحلي المباشر — يمكنك اختيار قارئ آخر كمحمد الفقيه أو محمد أيوب', type: 'info', duration: 4000 }
            }));
            return;
        }
        audioCacheService.downloadAudioWithProgress(
            cleanUrl,
            {
                reciterId: audioEdition?.identifier || 'unknown',
                surahNumber: currentAyah.surah?.number || 0,
                ayahNumber: audioEdition?.playbackScope === 'surah' ? undefined : currentAyah.numberInSurah,
            }
        );
    }, [currentAyah, audioEdition]);

    // Fallback audio source handling (checks local cache first, then retries & iterates mirrors)
    const handleAudioError = useCallback(async () => {
        clearLoadWatchdog();
        const audio = audioRef.current;

        // First check if the audio was saved locally (e.g. finished background download while connection dropped)
        if (audio && currentAyah?.audio) {
            const cached = await audioCacheService.getCachedBlobUrl(currentAyah.audio, currentAyah.audioSecondary);
            if (cached && audio.src !== cached.blobUrl) {
                const resumeSec = audio.currentTime > 0.2
                    ? audio.currentTime
                    : (currentAyah.startMs !== undefined && currentAyah.startMs > 200 ? currentAyah.startMs / 1000 : null);
                if (resumeSec !== null) {
                    pendingSeekSecRef.current = resumeSec;
                }
                audio.removeAttribute('crossorigin');
                loadedWithCorsRef.current = false;
                audio.src = cached.blobUrl;
                setSourceMode('offline');
                audio.load();
                if (isPlaying) {
                    audio.play().catch(() => {});
                }
                return;
            }
        }

        if (typeof navigator !== 'undefined' && !navigator.onLine) {
            onPause();
            window.dispatchEvent(new CustomEvent('app-toast', {
                detail: {
                    message: 'هذا المقطع غير محفوظ محلياً — يتطلب الاتصال بالإنترنت للتشغيل لأول مرة',
                    type: 'offline',
                    duration: 4000,
                }
            }));
            return;
        }

        // Debounce rapid duplicate error callbacks so mobile network hiccups don't cause cascading switches
        const now = Date.now();
        if (now - lastFallbackTimeRef.current < 1500) {
            return;
        }
        lastFallbackTimeRef.current = now;

        // Retry the primary stream once (especially for large full-surah MP3 mid-file seeks like Surah 40:28
        // or CORS disk-cache mismatches) before switching to secondary reciter
        if (audio && currentAyah?.audio && primaryRetryCountRef.current < 1) {
            primaryRetryCountRef.current += 1;
            const resumeSec =
                audio.currentTime > 0.2
                    ? audio.currentTime
                    : (currentAyah.startMs !== undefined && currentAyah.startMs > 200 ? currentAyah.startMs / 1000 : null);
            if (resumeSec !== null) {
                pendingSeekSecRef.current = resumeSec;
            }
            const needsCors = (dspConfig.enabled || hasAttachedDspRef.current || audioDspService.isElementAttached(audio)) && !currentAyah.audio.includes('islamic.network');
            const retryUrl = needsCors && !currentAyah.audio.includes('?')
                ? `${currentAyah.audio}?cors=1`
                : currentAyah.audio;
            if (needsCors) {
                audio.crossOrigin = 'anonymous';
            } else {
                audio.removeAttribute('crossorigin');
            }
            loadedWithCorsRef.current = needsCors;
            audio.src = retryUrl;
            audio.load();
            if (isPlaying) {
                audio.play().catch(e => {
                    if (e.name !== 'AbortError' && e.name !== 'NotAllowedError') {
                        console.warn('Primary stream retry notice:', e);
                    }
                });
            }
            return;
        }

        // If active track is a full-surah stream (e.g. Muhammad Al-Faqih) and fails to load after retry,
        // switch seamlessly at the exact current ayah to the secondary default reciter (Muhammad Ayyub).
        if (audioEdition?.playbackScope === 'surah' && onFallbackToSecondaryReciter) {
            if (onFallbackToSecondaryReciter()) {
                return;
            }
        }

        const fallbackSrcs = currentAyah?.audioSecondary || [];
        while (fallbackAttemptRef.current < fallbackSrcs.length) {
            const fallbackUrl = fallbackSrcs[fallbackAttemptRef.current];
            fallbackAttemptRef.current += 1;
            const currentSrc = audio?.getAttribute('src') || '';
            if (fallbackUrl && fallbackUrl !== currentSrc) {
                console.warn('Audio playback failed. Switching to fallback source:', fallbackUrl);
                disableSegmentTimingsRef.current = true;
                pendingSeekSecRef.current = null;
                if (audio) {
                    const cachedFallback = await audioCacheService.getCachedBlobUrl(fallbackUrl);
                    if (cachedFallback) {
                        audio.removeAttribute('crossorigin');
                        loadedWithCorsRef.current = false;
                        audio.src = cachedFallback.blobUrl;
                        setSourceMode('offline');
                    } else {
                        const needsCors = (dspConfig.enabled || hasAttachedDspRef.current || audioDspService.isElementAttached(audio)) && !fallbackUrl.includes('islamic.network');
                        if (needsCors) {
                            audio.crossOrigin = 'anonymous';
                        } else {
                            audio.removeAttribute('crossorigin');
                        }
                        loadedWithCorsRef.current = needsCors;
                        audio.src = fallbackUrl;
                        setSourceMode('online');
                    }
                    if (Math.abs(audio.playbackRate - playbackSpeed) > 0.001) {
                        audio.playbackRate = playbackSpeed;
                    }
                    if (isPlaying) {
                        audio.play().catch(e => {
                            if (e.name !== 'AbortError' && e.name !== 'NotAllowedError') {
                                handleAudioError();
                            }
                        });
                    }
                }
                return;
            }
        }

        if (onFallbackToSecondaryReciter && onFallbackToSecondaryReciter()) {
            return;
        }

        setAudioErrorNotice("تعذر تحميل الملف الصوتي من جميع المصادر المتاحة، جرب اختيار قارئ آخر أو التحقق من الاتصال.");
        console.error("Audio playback error (all sources failed).");
    }, [audioEdition?.playbackScope, clearLoadWatchdog, currentAyah?.audio, currentAyah?.audioSecondary, currentAyah?.startMs, dspConfig.enabled, isPlaying, onFallbackToSecondaryReciter, playbackSpeed, onPause]);

    const armLoadWatchdog = useCallback(() => {
        clearLoadWatchdog();
        if (!isPlaying) return;
        // 28-second generous watchdog for large full-surah mid-file seeks on mobile connections
        loadWatchdogTimerRef.current = window.setTimeout(() => {
            const audio = audioRef.current;
            if (audio && isPlaying && audio.readyState < 2 && audio.networkState !== HTMLMediaElement.NETWORK_LOADING) {
                console.warn('Audio connection stalled/timed out. Triggering retry/failover...');
                handleAudioError();
            } else if (audio && isPlaying && audio.readyState < 2) {
                // Still actively loading large range chunk; give it one more grace cycle before failing over
                loadWatchdogTimerRef.current = window.setTimeout(() => {
                    const el = audioRef.current;
                    if (el && isPlaying && el.readyState < 2) {
                        console.warn('Audio connection timed out after extended grace period. Triggering retry/failover...');
                        handleAudioError();
                    }
                }, 14000);
            }
        }, 28000);
    }, [clearLoadWatchdog, handleAudioError, isPlaying]);

    useEffect(() => {
        return () => clearLoadWatchdog();
    }, [clearLoadWatchdog]);

    // Helper: schedule gentle background auto-cache after audio playback starts cleanly
    const scheduleBackgroundAutoCache = useCallback((rawUrl: string, ayah: Ayah) => {
        clearAutoCacheTimers();
        if (!audioCacheService.getAutoCacheEnabled()) return;
        if (typeof navigator !== 'undefined' && !navigator.onLine) return;
        const cleanUrl = normalizeAudioCacheUrl(rawUrl);
        if (!cleanUrl || cleanUrl.includes('islamic.network')) return;
        if (audioCacheService.isCachedSync(cleanUrl)) {
            setSourceMode('offline');
            return;
        }

        const controller = new AbortController();
        autoCacheAbortRef.current = controller;

        // Slight 900ms delay lets initial playback buffer smoothly on mobile networks first
        autoCacheTimerRef.current = window.setTimeout(() => {
            if (controller.signal.aborted) return;
            audioCacheService.downloadAudioWithProgress(
                cleanUrl,
                {
                    reciterId: audioEdition?.identifier || 'unknown',
                    surahNumber: ayah.surah?.number || 0,
                    ayahNumber: audioEdition?.playbackScope === 'surah' ? undefined : ayah.numberInSurah,
                },
                undefined,
                controller.signal
            );
        }, 900);
    }, [audioEdition?.identifier, audioEdition?.playbackScope, clearAutoCacheTimers]);

    // Synchronize audio element source on track change (Local Offline Blob First -> Online Stream Fallback)
    useEffect(() => {
        const audio = audioRef.current;
        if (!audio || !currentAyah?.audio) return;

        let cancelled = false;
        setAudioErrorNotice(null);
        lastSegmentEndTriggerRef.current = -1;

        const primarySrc = currentAyah.audio;
        const cleanPrimarySrc = normalizeAudioCacheUrl(primarySrc);
        const isSameLogicalTrack = activeLogicalPrimaryUrlRef.current === cleanPrimarySrc && Boolean(audio.getAttribute('src'));
        const isContinuousTransition = isSameLogicalTrack && skipNextAutoSeekRef.current;

        const playIfActive = (continuous: boolean) => {
            if (cancelled) return;
            if (isPlaying) {
                if (dspConfig.enabled) {
                    audioDspService.ensureContextRunning();
                }
                if (audio.readyState < 2) {
                    armLoadWatchdog();
                } else {
                    clearLoadWatchdog();
                }
                if (!continuous || audio.paused) {
                    audio.play().catch(e => {
                        if (e.name !== 'AbortError' && e.name !== 'NotAllowedError') {
                            console.warn("Audio play promise interrupted or delayed:", e);
                        }
                    });
                }
                if ('mediaSession' in navigator) {
                    navigator.mediaSession.playbackState = 'playing';
                }
            } else {
                clearLoadWatchdog();
                audio.pause();
                if ('mediaSession' in navigator) {
                    navigator.mediaSession.playbackState = 'paused';
                }
            }
        };

        if (isSameLogicalTrack) {
            if (Math.abs(audio.playbackRate - playbackSpeed) > 0.001) {
                audio.playbackRate = playbackSpeed;
            }
            if (isContinuousTransition) {
                skipNextAutoSeekRef.current = false;
            } else if (!disableSegmentTimingsRef.current && currentAyah.startMs !== undefined) {
                const targetSec = currentAyah.startMs / 1000;
                if (audio.readyState >= 1) {
                    audio.currentTime = targetSec;
                    setCurrentTime(targetSec);
                } else {
                    pendingSeekSecRef.current = targetSec > 0.05 ? targetSec : null;
                }
            }
            playIfActive(isContinuousTransition);
            return;
        }

        // Switching to a new audio file
        activeLogicalPrimaryUrlRef.current = cleanPrimarySrc;
        setCurrentTime(0);
        setDuration(0);
        fallbackAttemptRef.current = 0;
        primaryRetryCountRef.current = 0;
        disableSegmentTimingsRef.current = false;
        const dspResumeSec = dspTransitionResumeSecRef.current;
        dspTransitionResumeSecRef.current = null;
        pendingSeekSecRef.current =
            dspResumeSec !== null && dspResumeSec > 0.05
                ? dspResumeSec
                : (currentAyah.startMs !== undefined && currentAyah.startMs > 200
                    ? currentAyah.startMs / 1000
                    : null);
        skipNextAutoSeekRef.current = false;

        // Fast synchronous check for already-warmed blob URL
        const syncBlobUrl = audioCacheService.getCachedBlobUrlSync(cleanPrimarySrc);
        if (syncBlobUrl) {
            clearAutoCacheTimers();
            audio.removeAttribute('crossorigin');
            loadedWithCorsRef.current = false;
            audio.src = syncBlobUrl;
            setSourceMode('offline');
            if (Math.abs(audio.playbackRate - playbackSpeed) > 0.001) {
                audio.playbackRate = playbackSpeed;
            }
            playIfActive(false);
            return;
        }

        // Async CacheStorage check -> Local Blob playback if saved, otherwise stream online + auto-cache
        (async () => {
            const cached = await audioCacheService.getCachedBlobUrl(cleanPrimarySrc, currentAyah.audioSecondary);
            if (cancelled) return;

            if (cached) {
                clearAutoCacheTimers();
                audio.removeAttribute('crossorigin');
                loadedWithCorsRef.current = false;
                audio.src = cached.blobUrl;
                setSourceMode('offline');
                if (Math.abs(audio.playbackRate - playbackSpeed) > 0.001) {
                    audio.playbackRate = playbackSpeed;
                }
                playIfActive(false);
                return;
            }

            // Not in local cache yet
            if (typeof navigator !== 'undefined' && !navigator.onLine) {
                setSourceMode('online');
                onPause();
                window.dispatchEvent(new CustomEvent('app-toast', {
                    detail: {
                        message: 'هذه التلاوة غير محفوظة محلياً — اتصل بالإنترنت للتشغيل أو الحفظ لأول مرة',
                        type: 'offline',
                        duration: 4000,
                    }
                }));
                return;
            }

            const needsCors = (dspConfig.enabled || hasAttachedDspRef.current || audioDspService.isElementAttached(audio)) && !primarySrc.includes('islamic.network');
            const effectivePrimarySrc = needsCors && !primarySrc.includes('?') ? `${primarySrc}?cors=1` : primarySrc;
            if (needsCors) {
                audio.crossOrigin = 'anonymous';
            } else {
                audio.removeAttribute('crossorigin');
            }
            loadedWithCorsRef.current = needsCors;
            audio.src = effectivePrimarySrc;
            setSourceMode('online');
            if (Math.abs(audio.playbackRate - playbackSpeed) > 0.001) {
                audio.playbackRate = playbackSpeed;
            }
            playIfActive(false);
            if (isPlaying) {
                scheduleBackgroundAutoCache(primarySrc, currentAyah);
            }
        })();

        return () => {
            cancelled = true;
        };
    }, [currentIndex, isPlaying, playlist, currentAyah, playbackSpeed, dspConfig.enabled, armLoadWatchdog, clearLoadWatchdog, clearAutoCacheTimers, scheduleBackgroundAutoCache, onPause]);

    // Handle playback rate changes
    useEffect(() => {
        const audio = audioRef.current;
        if (audio && Math.abs(audio.playbackRate - playbackSpeed) > 0.001) {
            audio.playbackRate = playbackSpeed;
        }
    }, [playbackSpeed]);

    // Preload next ayah audio track in background for seamless zero-gap recitation on Android
    useEffect(() => {
        if (!isPlaying || !playlist || currentIndex < 0) return;
        const nextAyah = playlist[currentIndex + 1];
        if (!nextAyah?.audio || nextAyah.audio === currentAyah?.audio) return;
        
        const link = document.createElement('link');
        link.rel = 'prefetch';
        link.href = nextAyah.audio;
        document.head.appendChild(link);
        return () => {
            try {
                if (document.head.contains(link)) {
                    document.head.removeChild(link);
                }
            } catch {}
        };
    }, [currentIndex, isPlaying, playlist, currentAyah?.audio]);

    // Callback when current audio track ends
    const handleAudioEnded = useCallback(() => {
        clearLoadWatchdog();
        const audio = audioRef.current;
        
        // Define repeat callback for Dhikr mode
        const replaySame = () => {
            if (audio) {
                lastSegmentEndTriggerRef.current = -1;
                audio.currentTime = (!disableSegmentTimingsRef.current && currentAyah?.startMs !== undefined) ? currentAyah.startMs / 1000 : 0;
                audio.play().catch(e => console.error("Error replaying same ayah:", e));
            }
        };

        if (onAyahEnded) {
            onAyahEnded(replaySame);
        } else {
            onEnded();
        }
    }, [clearLoadWatchdog, onAyahEnded, onEnded, currentAyah?.startMs]);

    const checkSegmentBoundary = useCallback((curSec: number) => {
        const audio = audioRef.current;
        if (
            !audio ||
            disableSegmentTimingsRef.current ||
            isSeeking ||
            !isPlaying ||
            audio.paused ||
            currentAyah?.endMs === undefined ||
            pendingSeekSecRef.current !== null
        ) {
            return;
        }

        const curMs = curSec * 1000;
        const willRepeatSame = repeatAyahTarget === 0 || currentAyahRepeatCount < repeatAyahTarget;

        if (willRepeatSame) {
            // Dhikr / Repetition active: repeat the same ayah when reaching endMs
            if (curMs >= currentAyah.endMs && lastSegmentEndTriggerRef.current !== currentIndex) {
                lastSegmentEndTriggerRef.current = currentIndex;
                if (delaySeconds > 0) {
                    audio.pause();
                }
                skipNextAutoSeekRef.current = false;
                handleAudioEnded();
            } else if (curMs < currentAyah.endMs - 250 && lastSegmentEndTriggerRef.current === currentIndex) {
                lastSegmentEndTriggerRef.current = -1;
            }
        } else {
            // Continuous recitation mode (normal Quran listening):
            // Audio plays smoothly and uninterruptedly! We only update the active ayah highlight.
            if (curMs >= currentAyah.endMs) {
                const nextItem = playlist[currentIndex + 1];
                const isNextInSameTrack = nextItem && nextItem.audio === currentAyah.audio && nextItem.startMs !== undefined;

                if (isNextInSameTrack) {
                    // Find the exact matching ayah in playlist for current playback time
                    const matchedIdx = playlist.findIndex(
                        (item, idx) =>
                            idx >= currentIndex &&
                            item.audio === currentAyah.audio &&
                            item.startMs !== undefined &&
                            item.endMs !== undefined &&
                            curMs >= item.startMs &&
                            curMs < item.endMs
                    );

                    const targetIdx = matchedIdx !== -1 ? matchedIdx : currentIndex + 1;
                    if (targetIdx !== currentIndex && targetIdx < playlist.length) {
                        skipNextAutoSeekRef.current = true;
                        lastSegmentEndTriggerRef.current = targetIdx;
                        if (onSeekToIndex) {
                            onSeekToIndex(targetIdx);
                        } else {
                            handleAudioEnded();
                        }
                    }
                } else if (lastSegmentEndTriggerRef.current !== currentIndex) {
                    // Reached the end of this surah/file! Transition to next track in playlist or end
                    lastSegmentEndTriggerRef.current = currentIndex;
                    skipNextAutoSeekRef.current = false;
                    handleAudioEnded();
                }
            } else if (curMs < currentAyah.endMs - 250 && lastSegmentEndTriggerRef.current === currentIndex) {
                lastSegmentEndTriggerRef.current = -1;
            }
        }
    }, [currentAyah, currentIndex, currentAyahRepeatCount, delaySeconds, handleAudioEnded, isPlaying, isSeeking, onSeekToIndex, playlist, repeatAyahTarget]);

    // High-precision boundary polling (~80ms) ONLY while page is visible.
    // When screen turns off (document.hidden), rely on native onTimeUpdate so background CPU stays idle and distortion-free.
    useEffect(() => {
        if (!isPlaying || currentAyah?.endMs === undefined || disableSegmentTimingsRef.current) {
            return;
        }

        let timer: number | null = null;

        const startOrStopPolling = () => {
            if (timer !== null) {
                window.clearInterval(timer);
                timer = null;
            }
            if (typeof document !== 'undefined' && document.hidden) {
                return;
            }
            timer = window.setInterval(() => {
                const audio = audioRef.current;
                if (audio && !audio.paused) {
                    checkSegmentBoundary(audio.currentTime);
                }
            }, 80);
        };

        const handleVisibilityChange = () => {
            startOrStopPolling();
            if (typeof document !== 'undefined' && !document.hidden) {
                const audio = audioRef.current;
                if (audio) {
                    setCurrentTime(audio.currentTime);
                    if (!audio.paused) {
                        checkSegmentBoundary(audio.currentTime);
                    }
                }
            }
        };

        startOrStopPolling();
        document.addEventListener('visibilitychange', handleVisibilityChange);

        return () => {
            if (timer !== null) {
                window.clearInterval(timer);
            }
            document.removeEventListener('visibilitychange', handleVisibilityChange);
        };
    }, [isPlaying, currentAyah?.endMs, checkSegmentBoundary]);

    // Time update handler (drives single-file timed ayah boundaries; skips visual slider repaints while screen is off)
    const handleTimeUpdate = () => {
        const audio = audioRef.current;
        if (!audio) return;
        clearLoadWatchdog();
        const curSec = audio.currentTime;
        if (!isSeeking && (typeof document === 'undefined' || !document.hidden)) {
            setCurrentTime(curSec);
        }
        checkSegmentBoundary(curSec);
    };

    const handleLoadedMetadata = () => {
        const audio = audioRef.current;
        if (!audio) return;
        setDuration(audio.duration || 0);
        if (pendingSeekSecRef.current !== null) {
            const seekTarget = pendingSeekSecRef.current;
            pendingSeekSecRef.current = null;
            audio.currentTime = seekTarget;
            setCurrentTime(seekTarget);
        }
    };

    // Seek scrub handler
    const handleSeekChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const targetTime = parseFloat(e.target.value);
        setCurrentTime(targetTime);
        lastSegmentEndTriggerRef.current = -1;
        if (audioRef.current) {
            audioRef.current.currentTime = targetTime;
        }
        if (onSeekToIndex && currentAyah?.startMs !== undefined && currentAyah?.audio) {
            const targetMs = targetTime * 1000;
            const matchedIdx = playlist.findIndex(
                item =>
                    item.audio === currentAyah.audio &&
                    item.startMs !== undefined &&
                    item.endMs !== undefined &&
                    targetMs >= item.startMs &&
                    targetMs < item.endMs
            );
            if (matchedIdx !== -1 && matchedIdx !== currentIndex) {
                skipNextAutoSeekRef.current = true;
                onSeekToIndex(matchedIdx);
            }
        }
    };

    // Seek +/- 5 seconds
    const handleSkip = (seconds: number) => {
        if (audioRef.current) {
            const nextTime = Math.max(0, Math.min(duration || 9999, audioRef.current.currentTime + seconds));
            audioRef.current.currentTime = nextTime;
            setCurrentTime(nextTime);
        }
    };

    // Speed toggle
    const handleCycleSpeed = () => {
        if (!setPlaybackSpeed) return;
        const currentIdx = SPEED_OPTIONS.indexOf(playbackSpeed);
        const nextSpeed = SPEED_OPTIONS[(currentIdx + 1) % SPEED_OPTIONS.length];
        setPlaybackSpeed(nextSpeed);
    };

    // MediaSession metadata update (runs on ayah/reciter change without clearing action handlers)
    useEffect(() => {
        if ('mediaSession' in navigator && currentAyah) {
            const surahName = currentAyah.surah?.name ? formatSurahNameForDisplay(currentAyah.surah.name) : '...';
            const ayahNum = currentAyah.numberInSurah ? `الآية ${currentAyah.numberInSurah}` : '';
            const dhikrStatus = repeatAyahTarget > 1 ? ` (ذكر: ${currentAyahRepeatCount}/${repeatAyahTarget})` : '';

            navigator.mediaSession.metadata = new MediaMetadata({
                title: `سورة ${surahName} ${ayahNum}${dhikrStatus}`,
                artist: audioEdition?.name || 'القرآن الكريم',
                album: 'القرآن الكريم - منصة بينات',
                artwork: [
                    { src: '/thumbnail.svg', sizes: '512x512', type: 'image/svg+xml' },
                    { src: '/icon-192x192.png', sizes: '192x192', type: 'image/png' },
                    { src: '/icon-512x512.png', sizes: '512x512', type: 'image/png' }
                ]
            });
        }
    }, [currentAyah, audioEdition, repeatAyahTarget, currentAyahRepeatCount]);

    // MediaSession action handlers (kept stable across ayah transitions so Android lockscreen audio never flickers)
    useEffect(() => {
        if ('mediaSession' in navigator) {
            navigator.mediaSession.setActionHandler('play', onPlay);
            navigator.mediaSession.setActionHandler('pause', onPause);
            navigator.mediaSession.setActionHandler('previoustrack', onPrev);
            navigator.mediaSession.setActionHandler('nexttrack', onNext);

            return () => {
                navigator.mediaSession.setActionHandler('play', null);
                navigator.mediaSession.setActionHandler('pause', null);
                navigator.mediaSession.setActionHandler('previoustrack', null);
                navigator.mediaSession.setActionHandler('nexttrack', null);
            };
        }
    }, [onPlay, onPause, onPrev, onNext]);

    const formatTime = (secs: number) => {
        if (isNaN(secs) || secs < 0) return '0:00';
        const mins = Math.floor(secs / 60);
        const remSecs = Math.floor(secs % 60);
        return `${mins}:${remSecs < 10 ? '0' : ''}${remSecs}`;
    };

    const getSurahName = () => {
        if (!currentAyah?.surah?.name) return '...';
        return formatSurahNameForDisplay(currentAyah.surah.name);
    };

    const isDhikrActive = repeatAyahTarget > 1 || repeatAyahTarget === 0;

    return (
        <>
            <div className="fixed bottom-0 left-0 right-0 bg-surface/95 dark:bg-neutral-900/95 backdrop-blur-md z-40 border-t border-border-default shadow-[0_-4px_20px_rgba(0,0,0,0.12)] animate-fade-in" dir="rtl">
                <audio 
                    key={dspConfig.enabled ? 'dsp' : 'native'}
                    ref={audioRef} 
                    crossOrigin={(dspConfig.enabled || isDspAttached) && sourceMode !== 'offline' && !currentAyah?.audio?.includes('islamic.network') ? "anonymous" : undefined}
                    preload="auto" 
                    onError={handleAudioError}
                    onCanPlay={clearLoadWatchdog}
                    onPlaying={clearLoadWatchdog}
                    onStalled={armLoadWatchdog}
                    onWaiting={armLoadWatchdog}
                    onTimeUpdate={handleTimeUpdate}
                    onLoadedMetadata={handleLoadedMetadata}
                    onEnded={handleAudioEnded}
                />

                {/* Ultra-thin Seek Bar Slider across top edge */}
                <div className="relative w-full leading-none">
                    <input
                        type="range"
                        min={0}
                        max={duration || 100}
                        step={0.1}
                        value={currentTime}
                        disabled={!duration || isLoading}
                        onMouseDown={() => setIsSeeking(true)}
                        onMouseUp={() => setIsSeeking(false)}
                        onTouchStart={() => setIsSeeking(true)}
                        onTouchEnd={() => setIsSeeking(false)}
                        onChange={handleSeekChange}
                        className="block w-full h-1 bg-neutral-200 dark:bg-neutral-700 accent-primary cursor-pointer transition-all hover:h-1.5"
                        aria-label="التحكم بموضع الصوت"
                    />
                </div>

                <div className="max-w-4xl mx-auto px-2.5 py-1.5 sm:px-4 flex flex-col gap-1">
                    {audioErrorNotice && (
                        <div className="text-[11px] text-amber-500 bg-amber-500/10 px-2.5 py-0.5 rounded-md text-center font-medium">
                            {audioErrorNotice}
                        </div>
                    )}

                    {/* Single Sleek Compact Bar */}
                    <div className="flex items-center justify-between gap-1.5 sm:gap-2">
                        {/* Right Side: Play/Pause + Reciter Selector + Cache/Online Status */}
                        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                            <button 
                                onClick={onPlayPause} 
                                disabled={isLoading} 
                                className="w-8 h-8 sm:w-9 sm:h-9 bg-primary text-white rounded-full shadow-sm hover:bg-primary-hover active:scale-95 transition-all disabled:bg-primary/60 cursor-pointer flex items-center justify-center shrink-0"
                                title={isPlaying ? "إيقاف مؤقت" : "تشغيل"}
                                aria-label={isPlaying ? "إيقاف مؤقت" : "تشغيل"}
                            >
                                {isLoading ? (
                                    <SpinnerIcon className="w-4 h-4 animate-spin" />
                                ) : isPlaying ? (
                                    <PauseIcon className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
                                ) : (
                                    <PlayIcon className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
                                )}
                            </button>

                            <button
                                onClick={() => setIsRecitersModalOpen(true)}
                                className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-full bg-primary/10 hover:bg-primary/20 text-primary font-bold text-xs transition-colors cursor-pointer min-w-0 border border-primary/20"
                                title="تغيير القارئ (قائمة الأئمة)"
                            >
                                <SpeakerWaveIcon className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate max-w-[95px] sm:max-w-[165px]">
                                    {audioEdition?.name || 'اختر القارئ'}
                                </span>
                            </button>

                            {/* Live Offline / Online / Download Percentage Indicator */}
                            {downloadProgress?.status === 'downloading' ? (
                                <span
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-500/12 text-sky-700 dark:text-sky-300 border border-sky-500/30 text-[10px] sm:text-[11px] font-bold shrink-0"
                                    title={`جاري حفظ التلاوة محلياً (${downloadProgress.percent}%)`}
                                >
                                    <SpinnerIcon className="w-3 h-3 shrink-0" />
                                    <span dir="ltr" className="font-mono">{downloadProgress.percent}%</span>
                                </span>
                            ) : sourceMode === 'offline' ? (
                                <span
                                    className="inline-flex items-center gap-1 px-1.5 sm:px-2 py-0.5 rounded-md bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 text-[10px] sm:text-[11px] font-bold shrink-0"
                                    title="التلاوة محفوظة على جهازك وتعمل بدون إنترنت"
                                >
                                    <CheckIcon className="w-3 h-3 shrink-0" />
                                    <span>محفوظ</span>
                                    <span className="hidden md:inline text-[10px] opacity-80">• بدون نت</span>
                                </span>
                            ) : (
                                <button
                                    type="button"
                                    onClick={handleManualCacheCurrent}
                                    className="inline-flex items-center gap-1 px-1.5 sm:px-2 py-0.5 rounded-md bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/25 text-[10px] sm:text-[11px] font-bold transition-colors cursor-pointer shrink-0"
                                    title="استماع مباشر عبر الإنترنت — اضغط لحفظ التلاوة محلياً"
                                >
                                    <WifiIcon className="w-3 h-3 shrink-0" />
                                    <span>أونلاين</span>
                                    <DownloadIcon className="w-3 h-3 opacity-80 shrink-0 hidden sm:inline" />
                                </button>
                            )}

                            {audioEdition?.playbackScope === 'surah' && currentAyah?.surah?.name && (
                                <div className="hidden md:flex items-center gap-1.5 text-[11px] text-text-secondary font-medium truncate">
                                    <span className="px-2 py-0.5 rounded-md bg-surface-subtle text-text-primary border border-border-subtle font-bold truncate max-w-[140px]">
                                        سورة {getSurahName()}
                                        {currentAyah.startMs !== undefined && currentAyah.numberInSurah > 0
                                            ? ` • الآية ${currentAyah.numberInSurah}`
                                            : ''}
                                    </span>
                                    {duration > 0 && (
                                        <span className="hidden lg:inline font-mono text-[10px] text-text-muted">
                                            {formatTime(currentTime)} / {formatTime(duration)}
                                        </span>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* Left Side: DSP, Dhikr, Speed & Close */}
                        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                            {/* Audio DSP Button */}
                            <button
                                onClick={() => {
                                    if (dspConfig.enabled && audioRef.current) {
                                        audioDspService.attachAudioElement(audioRef.current);
                                        audioDspService.ensureContextRunning();
                                    }
                                    setIsDspModalOpen(true);
                                }}
                                className={`h-7 sm:h-8 px-2 rounded-lg border transition-all flex items-center justify-center gap-1 cursor-pointer ${
                                    dspConfig.enabled
                                        ? 'bg-amber-500/15 border-amber-500/50 text-amber-600 dark:text-amber-400 font-bold shadow-2xs'
                                        : 'border-border-default text-text-secondary hover:text-amber-500 hover:bg-surface-subtle'
                                }`}
                                title="الهندسة الصوتية للتلاوة"
                            >
                                <SparklesIcon className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${dspConfig.enabled ? 'animate-pulse text-amber-500' : ''}`} />
                                <span className="text-[11px] hidden md:inline font-semibold">
                                    {dspConfig.enabled ? 'صدى ونقاء' : 'هندسة الصوت'}
                                </span>
                            </button>

                            {/* Dhikr / Repetition Button */}
                            <button
                                onClick={() => setIsDhikrModalOpen(true)}
                                className={`h-7 sm:h-8 px-2 rounded-lg border transition-all flex items-center justify-center gap-1 cursor-pointer ${
                                    isDhikrActive
                                        ? 'bg-emerald-500/15 border-emerald-500 text-emerald-600 dark:text-emerald-400 font-bold shadow-2xs'
                                        : 'border-border-default text-text-secondary hover:text-primary hover:bg-surface-subtle'
                                }`}
                                title="وضع الذكر والتكرار"
                            >
                                <DhikrIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                                {isDhikrActive && (
                                    <span className="text-[10px] font-mono font-bold">
                                        {currentAyahRepeatCount}/{repeatAyahTarget === 0 ? '∞' : repeatAyahTarget}
                                    </span>
                                )}
                            </button>

                            {/* Speed Toggle */}
                            {setPlaybackSpeed && (
                                <button
                                    onClick={handleCycleSpeed}
                                    className="h-7 sm:h-8 px-2 rounded-lg border border-border-default text-[11px] font-mono font-bold text-text-secondary hover:text-primary hover:bg-surface-subtle transition-colors cursor-pointer flex items-center justify-center"
                                    title="سرعة القراءة"
                                >
                                    {playbackSpeed}x
                                </button>
                            )}

                            {/* Fullscreen Black/White Focus Reader Button */}
                            <button
                                onClick={() => setIsFocusModeOpen(true)}
                                className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg border border-border-default text-text-secondary hover:text-primary hover:bg-surface-subtle transition-colors cursor-pointer flex items-center justify-center"
                                title="تكبير الآية بملء الشاشة"
                                aria-label="تكبير الآية بملء الشاشة"
                            >
                                <ArrowsPointingOutIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                            </button>

                            {/* Close Player (Distinct Rose/Red Color) */}
                            <button 
                                onClick={onClose} 
                                className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/45 hover:bg-rose-600 hover:text-white active:scale-95 transition-all cursor-pointer flex items-center justify-center shadow-2xs"
                                title="إغلاق مشغل الصوت"
                                aria-label="إغلاق مشغل الصوت"
                            >
                                <XIcon className="w-4 h-4 stroke-[2.2]" />
                            </button>
                        </div>
                    </div>
                </div>
            </div>

            {/* Modals rendered outside the backdrop-blur bar */}
            <RecitersModal
                isOpen={isRecitersModalOpen}
                onClose={() => setIsRecitersModalOpen(false)}
                onSelectReciter={onSelectReciter}
            />

            {setRepeatAyahTarget && setRepeatPlaylistTarget && setDelaySeconds && (
                <DhikrModal
                    isOpen={isDhikrModalOpen}
                    onClose={() => setIsDhikrModalOpen(false)}
                    repeatAyahTarget={repeatAyahTarget}
                    setRepeatAyahTarget={setRepeatAyahTarget}
                    repeatPlaylistTarget={repeatPlaylistTarget}
                    setRepeatPlaylistTarget={setRepeatPlaylistTarget}
                    delaySeconds={delaySeconds}
                    setDelaySeconds={setDelaySeconds}
                    currentAyahRepeatCount={currentAyahRepeatCount}
                    playlistLength={playlist.length}
                />
            )}

            <AudioDspModal
                isOpen={isDspModalOpen}
                onClose={() => setIsDspModalOpen(false)}
            />

            <AudioFocusOverlay
                isOpen={isFocusModeOpen}
                onClose={handleCloseFocusMode}
                currentAyah={currentAyah}
                playlist={playlist}
                isPlaying={isPlaying}
                onPlayPause={onPlayPause}
            />
        </>
    );
};

export default AudioPlayerBar;
