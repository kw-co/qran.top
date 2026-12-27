import React, { useRef, useEffect, useState, useCallback } from 'react';
import type { Ayah, QuranEdition } from '../types';
import { 
    PlayIcon, PauseIcon, XIcon, SpinnerIcon, 
    SpeakerWaveIcon, DhikrIcon, ArrowsPointingOutIcon,
    CheckIcon, DownloadIcon, WifiIcon, EyeIcon, EyeSlashIcon
} from './icons';
import { formatSurahNameForDisplay } from '../utils/text';
import RecitersModal from './RecitersModal';
import DhikrModal from './DhikrModal';
import { AudioFocusOverlay } from './AudioFocusOverlay';
import { audioCacheService, AudioDownloadProgress, normalizeAudioCacheUrl } from '../services/audioCacheService';
import { useSettingsContext } from '../contexts/SettingsContext';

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
    const primaryRetryCountRef = useRef<number>(0);
    const activeLogicalPrimaryUrlRef = useRef<string>('');
    const lastSyncedKeyRef = useRef<string>('');
    const lastEndedKeyRef = useRef<string>('');
    const lastEndedAtRef = useRef<number>(0);
    const isPlayingRef = useRef<boolean>(isPlaying);
    const playbackSpeedRef = useRef<number>(playbackSpeed);
    const autoCacheAbortRef = useRef<AbortController | null>(null);
    const autoCacheTimerRef = useRef<number | null>(null);
    const currentAyah = playlist[currentIndex];
    const { followPlayingAyah, setFollowPlayingAyah } = useSettingsContext();

    useEffect(() => {
        isPlayingRef.current = isPlaying;
    }, [isPlaying]);

    useEffect(() => {
        playbackSpeedRef.current = playbackSpeed;
    }, [playbackSpeed]);
    
    // UI Modals
    const [isRecitersModalOpen, setIsRecitersModalOpen] = useState(false);
    const [isDhikrModalOpen, setIsDhikrModalOpen] = useState(false);
    const [isFocusModeOpen, setIsFocusModeOpen] = useState(false);
    const handleCloseFocusMode = useCallback(() => setIsFocusModeOpen(false), []);

    // Offline / Local Audio Cache UI State
    const [sourceMode, setSourceMode] = useState<'offline' | 'online'>('online');
    const [downloadProgress, setDownloadProgress] = useState<AudioDownloadProgress | null>(null);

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
                audio.src = cached.blobUrl;
                setSourceMode('offline');
                audio.load();
                if (isPlayingRef.current) {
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

        // Retry the primary stream once before switching to secondary reciter
        if (audio && currentAyah?.audio && primaryRetryCountRef.current < 1) {
            primaryRetryCountRef.current += 1;
            const resumeSec =
                audio.currentTime > 0.2
                    ? audio.currentTime
                    : (currentAyah.startMs !== undefined && currentAyah.startMs > 200 ? currentAyah.startMs / 1000 : null);
            if (resumeSec !== null) {
                pendingSeekSecRef.current = resumeSec;
            }
            audio.src = currentAyah.audio;
            audio.load();
            if (isPlayingRef.current) {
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
                        audio.src = cachedFallback.blobUrl;
                        setSourceMode('offline');
                    } else {
                        audio.src = fallbackUrl;
                        setSourceMode('online');
                    }
                    if (Math.abs(audio.playbackRate - playbackSpeedRef.current) > 0.001) {
                        audio.playbackRate = playbackSpeedRef.current;
                    }
                    if (isPlayingRef.current) {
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
    }, [audioEdition?.playbackScope, clearLoadWatchdog, currentAyah?.audio, currentAyah?.audioSecondary, currentAyah?.startMs, onFallbackToSecondaryReciter, onPause]);

    const armLoadWatchdog = useCallback(() => {
        clearLoadWatchdog();
        if (!isPlayingRef.current) return;
        // 28-second generous watchdog for large full-surah mid-file seeks on mobile connections
        loadWatchdogTimerRef.current = window.setTimeout(() => {
            const audio = audioRef.current;
            if (audio && isPlayingRef.current && audio.readyState < 2 && audio.networkState !== HTMLMediaElement.NETWORK_LOADING) {
                console.warn('Audio connection stalled/timed out. Triggering retry/failover...');
                handleAudioError();
            } else if (audio && isPlayingRef.current && audio.readyState < 2) {
                // Still actively loading large range chunk; give it one more grace cycle before failing over
                loadWatchdogTimerRef.current = window.setTimeout(() => {
                    const el = audioRef.current;
                    if (el && isPlayingRef.current && el.readyState < 2) {
                        console.warn('Audio connection timed out after extended grace period. Triggering retry/failover...');
                        handleAudioError();
                    }
                }, 14000);
            }
        }, 28000);
    }, [clearLoadWatchdog, handleAudioError]);

    useEffect(() => {
        return () => clearLoadWatchdog();
    }, [clearLoadWatchdog]);

    // Helper: schedule gentle background auto-cache after audio playback starts cleanly
    const scheduleBackgroundAutoCache = useCallback((rawUrl: string, ayah: Ayah) => {
        clearAutoCacheTimers();
        if (!audioCacheService.getAutoCacheEnabled()) return;
        if (typeof navigator !== 'undefined') {
            if (!navigator.onLine) return;
            const conn = (navigator as any).connection || (navigator as any).mozConnection || (navigator as any).webkitConnection;
            if (conn) {
                const eff = typeof conn.effectiveType === 'string' ? conn.effectiveType.toLowerCase() : '';
                // Avoid competing multi-MB background audio downloads on Save-Data or 2G links (manual save button still works)
                if (conn.saveData || eff === 'slow-2g' || eff === '2g') {
                    return;
                }
            }
        }
        const cleanUrl = normalizeAudioCacheUrl(rawUrl);
        if (!cleanUrl || cleanUrl.includes('islamic.network')) return;
        if (audioCacheService.isCachedSync(cleanUrl)) {
            setSourceMode('offline');
            return;
        }

        const controller = new AbortController();
        autoCacheAbortRef.current = controller;

        // Slight 1200ms delay lets initial playback buffer smoothly on mobile networks first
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
        }, 1200);
    }, [audioEdition?.identifier, audioEdition?.playbackScope, clearAutoCacheTimers]);

    // Synchronize audio element ONLY when the active index, cycle, or track URL changes
    // (Never re-seek when toggling pause/play or changing playbackSpeed!)
    useEffect(() => {
        const audio = audioRef.current;
        if (!audio || !currentAyah?.audio) return;

        const primarySrc = currentAyah.audio;
        const cleanPrimarySrc = normalizeAudioCacheUrl(primarySrc);
        const syncKey = `${currentIndex}::${currentPlaylistCycle}::${cleanPrimarySrc}`;

        if (lastSyncedKeyRef.current === syncKey && Boolean(audio.getAttribute('src'))) {
            return;
        }

        let cancelled = false;
        setAudioErrorNotice(null);
        lastSegmentEndTriggerRef.current = -1;

        const isSameLogicalTrack = activeLogicalPrimaryUrlRef.current === cleanPrimarySrc && Boolean(audio.getAttribute('src'));
        const isContinuousTransition = isSameLogicalTrack && skipNextAutoSeekRef.current;

        const playIfActive = (continuous: boolean) => {
            if (cancelled) return;
            if (isPlayingRef.current) {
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
            lastSyncedKeyRef.current = syncKey;
            lastEndedKeyRef.current = '';
            if (Math.abs(audio.playbackRate - playbackSpeedRef.current) > 0.001) {
                audio.playbackRate = playbackSpeedRef.current;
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
            } else if (audio.ended && audio.readyState >= 1) {
                audio.currentTime = 0;
                setCurrentTime(0);
            }
            playIfActive(isContinuousTransition);
            return;
        }

        const commitNewTrackSrc = (src: string, mode: 'offline' | 'online', shouldAutoCache: boolean) => {
            if (cancelled) return;
            // Commit refs ONLY when audio.src is actually updated so a cancelled async check
            // never leaves lastSyncedKeyRef or activeLogicalPrimaryUrlRef pointing at an unloaded track.
            lastSyncedKeyRef.current = syncKey;
            lastEndedKeyRef.current = '';
            activeLogicalPrimaryUrlRef.current = cleanPrimarySrc;
            setCurrentTime(0);
            setDuration(0);
            fallbackAttemptRef.current = 0;
            primaryRetryCountRef.current = 0;
            disableSegmentTimingsRef.current = false;
            pendingSeekSecRef.current =
                currentAyah.startMs !== undefined && currentAyah.startMs > 200
                    ? currentAyah.startMs / 1000
                    : null;
            skipNextAutoSeekRef.current = false;

            audio.src = src;
            setSourceMode(mode);
            if (Math.abs(audio.playbackRate - playbackSpeedRef.current) > 0.001) {
                audio.playbackRate = playbackSpeedRef.current;
            }
            playIfActive(false);
            if (shouldAutoCache && isPlayingRef.current) {
                scheduleBackgroundAutoCache(primarySrc, currentAyah);
            }
        };

        // Fast synchronous path 1: already-warmed blob URL in memory
        const syncBlobUrl = audioCacheService.getCachedBlobUrlSync(cleanPrimarySrc);
        if (syncBlobUrl) {
            clearAutoCacheTimers();
            commitNewTrackSrc(syncBlobUrl, 'offline', false);
            return;
        }

        // Fast synchronous path 2: cache metadata hydrated & neither primary nor fallbacks are cached locally.
        // Setting audio.src & calling play() synchronously preserves seamless ayah-to-ayah transitions
        // on mobile browsers (iOS Safari / Android Chrome) and avoids async cancellation races.
        const anyCachedSync =
            audioCacheService.isCachedSync(cleanPrimarySrc) ||
            (currentAyah.audioSecondary || []).some(u => audioCacheService.isCachedSync(u));

        if (audioCacheService.isHydrated() && !anyCachedSync) {
            if (typeof navigator !== 'undefined' && !navigator.onLine) {
                lastSyncedKeyRef.current = syncKey;
                lastEndedKeyRef.current = '';
                activeLogicalPrimaryUrlRef.current = cleanPrimarySrc;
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
            commitNewTrackSrc(primarySrc, 'online', true);
            return;
        }

        // Async CacheStorage check -> Local Blob playback if saved, otherwise stream online + auto-cache
        (async () => {
            const cached = await audioCacheService.getCachedBlobUrl(cleanPrimarySrc, currentAyah.audioSecondary);
            if (cancelled) return;

            if (cached) {
                clearAutoCacheTimers();
                commitNewTrackSrc(cached.blobUrl, 'offline', false);
                return;
            }

            // Not in local cache yet
            if (typeof navigator !== 'undefined' && !navigator.onLine) {
                lastSyncedKeyRef.current = syncKey;
                lastEndedKeyRef.current = '';
                activeLogicalPrimaryUrlRef.current = cleanPrimarySrc;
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

            commitNewTrackSrc(primarySrc, 'online', true);
        })();

        return () => {
            cancelled = true;
        };
    }, [currentIndex, currentPlaylistCycle, currentAyah?.audio, currentAyah?.startMs, currentAyah?.audioSecondary, armLoadWatchdog, clearLoadWatchdog, clearAutoCacheTimers, scheduleBackgroundAutoCache, onPause]);

    // Dedicated Play / Pause synchronization (never alters currentTime)
    useEffect(() => {
        const audio = audioRef.current;
        if (!audio || !audio.getAttribute('src')) return;

        if (isPlaying) {
            if (audio.readyState < 2) {
                armLoadWatchdog();
            } else {
                clearLoadWatchdog();
            }
            if (audio.paused) {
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
            if (!audio.paused) {
                audio.pause();
            }
            if ('mediaSession' in navigator) {
                navigator.mediaSession.playbackState = 'paused';
            }
        }
    }, [isPlaying, armLoadWatchdog, clearLoadWatchdog]);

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

    // Callback when current audio track ends (with duplicate-fire guard between segment check & native onEnded)
    const handleAudioEnded = useCallback(() => {
        const currentSyncKey = lastSyncedKeyRef.current;
        const now = Date.now();
        if (
            currentSyncKey &&
            lastEndedKeyRef.current === currentSyncKey &&
            now - lastEndedAtRef.current < 1800
        ) {
            return;
        }
        lastEndedKeyRef.current = currentSyncKey;
        lastEndedAtRef.current = now;

        clearLoadWatchdog();
        const audio = audioRef.current;
        
        // Define repeat callback for Dhikr mode
        const replaySame = () => {
            lastEndedKeyRef.current = '';
            lastEndedAtRef.current = 0;
            lastSegmentEndTriggerRef.current = -1;
            if (audio) {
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
            currentAyah?.endMs === undefined
        ) {
            return;
        }

        // Apply any pending seek target if audio element is ready
        if (pendingSeekSecRef.current !== null) {
            if (audio.readyState >= 1) {
                const target = pendingSeekSecRef.current;
                pendingSeekSecRef.current = null;
                audio.currentTime = target;
                setCurrentTime(target);
            } else {
                return;
            }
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
        if (pendingSeekSecRef.current !== null && audio.readyState >= 1) {
            const seekTarget = pendingSeekSecRef.current;
            pendingSeekSecRef.current = null;
            audio.currentTime = seekTarget;
            setCurrentTime(seekTarget);
        }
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

    // MediaSession metadata update (runs on ayah/reciter change without clearing action handlers)
    useEffect(() => {
        if ('mediaSession' in navigator && currentAyah) {
            const surahName = currentAyah.surah?.name ? formatSurahNameForDisplay(currentAyah.surah.name) : '...';
            const ayahNum = currentAyah.numberInSurah ? `الآية ${currentAyah.numberInSurah}` : '';
            const dhikrStatus = repeatAyahTarget > 1 ? ` (ذكر: ${currentAyahRepeatCount}/${repeatAyahTarget})` : '';
            const resolveArtwork = (rel: string) => {
                try { return new URL(rel, window.location.href).href; } catch { return rel; }
            };

            navigator.mediaSession.metadata = new MediaMetadata({
                title: `سورة ${surahName} ${ayahNum}${dhikrStatus}`,
                artist: audioEdition?.name || 'القرآن الكريم',
                album: 'القرآن الكريم - منصة بينات',
                artwork: [
                    { src: resolveArtwork('./icon-192x192.png'), sizes: '192x192', type: 'image/png' },
                    { src: resolveArtwork('./icon-512x512.png'), sizes: '512x512', type: 'image/png' }
                ]
            });
        }
    }, [currentAyah, audioEdition, repeatAyahTarget, currentAyahRepeatCount]);

    // MediaSession live progress state (shows scrubbable timeline on iOS Lock Screen & Android Notification)
    useEffect(() => {
        if (
            'mediaSession' in navigator &&
            typeof navigator.mediaSession.setPositionState === 'function' &&
            Number.isFinite(duration) &&
            duration > 0
        ) {
            try {
                navigator.mediaSession.setPositionState({
                    duration,
                    playbackRate: playbackSpeed || 1,
                    position: Math.max(0, Math.min(currentTime, duration)),
                });
            } catch {
                // Ignore transient InvalidStateError during track switches
            }
        }
    }, [duration, currentTime, playbackSpeed]);

    // MediaSession action handlers (kept stable across ayah transitions so Android lockscreen audio never flickers)
    useEffect(() => {
        if ('mediaSession' in navigator) {
            const setSafeHandler = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
                try {
                    navigator.mediaSession.setActionHandler(action, handler);
                } catch {
                    // Action unsupported on this browser version
                }
            };

            setSafeHandler('play', onPlay);
            setSafeHandler('pause', onPause);
            setSafeHandler('previoustrack', onPrev);
            setSafeHandler('nexttrack', onNext);
            setSafeHandler('stop', onClose);
            setSafeHandler('seekbackward', (details) => {
                const offset = details.seekOffset || 5;
                if (audioRef.current) {
                    const next = Math.max(0, audioRef.current.currentTime - offset);
                    audioRef.current.currentTime = next;
                    setCurrentTime(next);
                }
            });
            setSafeHandler('seekforward', (details) => {
                const offset = details.seekOffset || 5;
                if (audioRef.current) {
                    const maxDur = Number.isFinite(audioRef.current.duration) ? audioRef.current.duration : 9999;
                    const next = Math.min(maxDur, audioRef.current.currentTime + offset);
                    audioRef.current.currentTime = next;
                    setCurrentTime(next);
                }
            });
            setSafeHandler('seekto', (details) => {
                if (audioRef.current && typeof details.seekTime === 'number' && Number.isFinite(details.seekTime)) {
                    audioRef.current.currentTime = Math.max(0, details.seekTime);
                    setCurrentTime(audioRef.current.currentTime);
                }
            });

            return () => {
                setSafeHandler('play', null);
                setSafeHandler('pause', null);
                setSafeHandler('previoustrack', null);
                setSafeHandler('nexttrack', null);
                setSafeHandler('stop', null);
                setSafeHandler('seekbackward', null);
                setSafeHandler('seekforward', null);
                setSafeHandler('seekto', null);
            };
        }
    }, [onPlay, onPause, onPrev, onNext, onClose]);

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
            <div className="vt-audio-bar fixed bottom-0 left-0 right-0 bg-surface/95 backdrop-blur-md z-40 border-t border-border-default shadow-[0_-4px_20px_rgba(0,0,0,0.14)] animate-fade-in" dir="rtl">
                <audio 
                    ref={audioRef} 
                    preload="auto" 
                    onError={handleAudioError}
                    onCanPlay={() => {
                        clearLoadWatchdog();
                        const audio = audioRef.current;
                        if (audio && pendingSeekSecRef.current !== null && audio.readyState >= 1) {
                            const target = pendingSeekSecRef.current;
                            pendingSeekSecRef.current = null;
                            audio.currentTime = target;
                            setCurrentTime(target);
                        }
                    }}
                    onPlaying={() => {
                        clearLoadWatchdog();
                        const audio = audioRef.current;
                        if (audio && pendingSeekSecRef.current !== null && audio.readyState >= 1) {
                            const target = pendingSeekSecRef.current;
                            pendingSeekSecRef.current = null;
                            audio.currentTime = target;
                            setCurrentTime(target);
                        }
                    }}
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
                        className="block w-full h-1 bg-surface-active accent-primary cursor-pointer transition-all hover:h-1.5"
                        aria-label="التحكم بموضع الصوت"
                    />
                </div>

                <div className="max-w-4xl mx-auto px-2 py-1 sm:px-4 sm:py-1.5 flex flex-col gap-1">
                    {audioErrorNotice && (
                        <div className="text-[11px] text-accent-text bg-accent/12 px-2 py-0.5 rounded-md text-center font-medium">
                            {audioErrorNotice}
                        </div>
                    )}

                    {/* Single Sleek Compact Bar - No Wrap, No Collision */}
                    <div className="flex items-center justify-between gap-1 sm:gap-2">
                        {/* Right Side: Play/Pause + Reciter Selector + Cache/Online Status + Surah/Ayah Title */}
                        <div className="flex items-center gap-1 sm:gap-2 min-w-0 shrink">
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
                                className="hidden sm:inline-flex items-center gap-1 px-1.5 sm:px-2.5 py-1 rounded-full bg-primary/10 hover:bg-primary/20 text-primary-text font-bold text-[11px] sm:text-xs transition-colors cursor-pointer min-w-0 border border-primary/25 shrink"
                                title="تغيير القارئ (قائمة الأئمة)"
                            >
                                <SpeakerWaveIcon className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate max-w-[65px] xs:max-w-[85px] sm:max-w-[150px]">
                                    {audioEdition?.name || 'اختر القارئ'}
                                </span>
                            </button>

                            {/* Live Offline / Online / Download Percentage Indicator (Compact icon on mobile to prevent overlapping) */}
                            {downloadProgress?.status === 'downloading' ? (
                                <span
                                    className="inline-flex items-center gap-0.5 sm:gap-1 px-1.5 sm:px-2 py-0.5 rounded-md bg-secondary/14 text-secondary-text border border-secondary/30 text-[10px] sm:text-[11px] font-bold shrink-0"
                                    title={`جاري حفظ التلاوة محلياً (${downloadProgress.percent}%)`}
                                >
                                    <SpinnerIcon className="w-3 h-3 shrink-0" />
                                    <span dir="ltr" className="font-mono">{downloadProgress.percent}%</span>
                                </span>
                            ) : sourceMode === 'offline' ? (
                                <span
                                    className="inline-flex items-center gap-0.5 sm:gap-1 px-1.5 sm:px-2 py-0.5 rounded-md bg-primary/14 text-primary-text border border-primary/25 text-[10px] sm:text-[11px] font-bold shrink-0"
                                    title="التلاوة محفوظة على جهازك وتعمل بدون إنترنت"
                                >
                                    <CheckIcon className="w-3 h-3 shrink-0" />
                                    <span className="hidden sm:inline">محفوظ</span>
                                    <span className="hidden md:inline text-[10px] opacity-80">• بدون نت</span>
                                </span>
                            ) : (
                                <button
                                    type="button"
                                    onClick={handleManualCacheCurrent}
                                    className="inline-flex items-center gap-0.5 sm:gap-1 px-1.5 sm:px-2 py-0.5 rounded-md bg-accent/12 hover:bg-accent/22 text-accent-text border border-accent/25 text-[10px] sm:text-[11px] font-bold transition-colors cursor-pointer shrink-0"
                                    title="استماع مباشر عبر الإنترنت — اضغط لحفظ التلاوة محلياً"
                                >
                                    <WifiIcon className="w-3 h-3 shrink-0" />
                                    <span className="hidden sm:inline">أونلاين</span>
                                    <DownloadIcon className="w-3 h-3 opacity-80 shrink-0 hidden sm:inline" />
                                </button>
                            )}

                            {/* Small Surah & Ayah Badge - Visible on Mobile and Desktop */}
                            {currentAyah?.surah?.name && (
                                <div className="flex items-center gap-1 text-[11px] text-text-secondary font-medium min-w-0 shrink">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            const sNum = currentAyah.surah?.number;
                                            if (!sNum) return;
                                            const aNum = currentAyah.numberInSurah > 0 ? currentAyah.numberInSurah : 1;
                                            window.location.hash = `#/surah/${sNum}?ayah=${aNum}`;
                                        }}
                                        className="px-1.5 sm:px-2 py-0.5 rounded-md bg-surface-subtle hover:bg-surface-hover text-text-primary border border-border-subtle font-bold truncate max-w-[85px] xs:max-w-[110px] sm:max-w-[165px] cursor-pointer transition-colors flex items-center gap-0.5"
                                        title="الانتقال إلى الآية الحالية في المصحف"
                                    >
                                        <span className="truncate">{getSurahName()}</span>
                                        {currentAyah.numberInSurah > 0 && (
                                            <span className="text-[10px] text-primary-text font-mono shrink-0">
                                                :{currentAyah.numberInSurah}
                                            </span>
                                        )}
                                    </button>
                                    {duration > 0 && (
                                        <span className="hidden lg:inline font-mono text-[10px] text-text-muted">
                                            {formatTime(currentTime)} / {formatTime(duration)}
                                        </span>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* Left Side: Follow Ayah, Dhikr & Close */}
                        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                            {/* Follow Playing Ayah Toggle (Icon only on mobile to prevent overflow) */}
                            <button
                                type="button"
                                role="switch"
                                aria-checked={followPlayingAyah}
                                onClick={() => setFollowPlayingAyah(!followPlayingAyah)}
                                className={`h-7 sm:h-8 w-7 sm:w-auto px-1 sm:px-2 rounded-lg border transition-all flex items-center justify-center gap-1 cursor-pointer shrink-0 ${
                                    followPlayingAyah
                                        ? 'bg-primary/14 border-primary/45 text-primary-text font-bold shadow-2xs'
                                        : 'border-border-default bg-surface-subtle/60 text-text-muted hover:text-text-primary hover:bg-surface-subtle'
                                }`}
                                title={
                                    followPlayingAyah
                                        ? 'تتبع الآيات مفعّل: انتقال وتمرير تلقائي مع القراءة — اضغط للفصل أثناء التصفح أو البحث'
                                        : 'بدون تتبع: التلاوة مستمرة في الخلفية ويمكنك التصفح والبحث بحرية — اضغط لتفعيل التتبع'
                                }
                            >
                                {followPlayingAyah ? (
                                    <EyeIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                                ) : (
                                    <EyeSlashIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                                )}
                                <span className="hidden sm:inline text-[10px] sm:text-[11px] font-semibold whitespace-nowrap">
                                    {followPlayingAyah ? 'تتبع الآيات' : 'بدون تتبع'}
                                </span>
                            </button>

                            {/* Dhikr / Repetition Button */}
                            <button
                                onClick={() => setIsDhikrModalOpen(true)}
                                className={`h-7 sm:h-8 px-1.5 sm:px-2 rounded-lg border transition-all flex items-center justify-center gap-1 cursor-pointer shrink-0 ${
                                    isDhikrActive
                                        ? 'bg-accent/15 border-accent text-accent-text font-bold shadow-2xs'
                                        : 'border-border-default text-text-secondary hover:text-primary-text hover:bg-surface-subtle'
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

                            {/* Fullscreen Focus Reader Button */}
                            <button
                                onClick={() => setIsFocusModeOpen(true)}
                                className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg border border-border-default text-text-secondary hover:text-primary-text hover:bg-surface-subtle transition-colors cursor-pointer flex items-center justify-center shrink-0"
                                title="تكبير الآية بملء الشاشة"
                                aria-label="تكبير الآية بملء الشاشة"
                            >
                                <ArrowsPointingOutIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                            </button>

                            {/* Close Player (Harmonized Heritage Crimson) */}
                            <button 
                                onClick={onClose} 
                                className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-danger/14 text-danger-text border border-danger/40 hover:bg-danger hover:text-white active:scale-95 transition-all cursor-pointer flex items-center justify-center shadow-2xs shrink-0"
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
