import React, { useRef, useEffect, useState, useCallback } from 'react';
import type { Ayah, QuranEdition } from '../types';
import { 
    PlayIcon, PauseIcon, ForwardIcon, BackwardIcon, XIcon, SpinnerIcon, 
    SpeakerWaveIcon, SparklesIcon, DhikrIcon, RepeatIcon 
} from './icons';
import { formatSurahNameForDisplay } from '../utils/text';
import RecitersModal from './RecitersModal';
import DhikrModal from './DhikrModal';
import { AudioDspModal } from './AudioDspModal';
import { audioDspService, AudioDspConfig } from '../services/audioDspService';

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
    const currentAyah = playlist[currentIndex];
    
    // UI Modals
    const [isRecitersModalOpen, setIsRecitersModalOpen] = useState(false);
    const [isDhikrModalOpen, setIsDhikrModalOpen] = useState(false);
    const [isDspModalOpen, setIsDspModalOpen] = useState(false);
    const [dspConfig, setDspConfig] = useState<AudioDspConfig>(audioDspService.getConfig());

    // Subscribe to DSP updates
    useEffect(() => {
        return audioDspService.subscribe((cfg) => {
            setDspConfig(cfg);
        });
    }, []);

    // Attach audio element to DSP audio graph only when DSP is active to allow 100% pure hardware decoding by default
    useEffect(() => {
        if (dspConfig.enabled && audioRef.current) {
            audioDspService.attachAudioElement(audioRef.current);
            audioDspService.ensureContextRunning();
        }
    }, [dspConfig.enabled]);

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

    // Fallback audio source handling (iterates mirrors and switches to secondary default reciter if needed)
    const handleAudioError = useCallback(() => {
        clearLoadWatchdog();
        const audio = audioRef.current;

        if (typeof navigator !== 'undefined' && !navigator.onLine) {
            onPause();
            window.dispatchEvent(new CustomEvent('app-toast', {
                detail: {
                    message: 'تشغيل التلاوة الصوتية يتطلب اتصالاً بالإنترنت',
                    type: 'offline',
                    duration: 4000,
                }
            }));
            return;
        }

        // Debounce failovers so mobile network hiccups don't cause rapid audio switching
        const now = Date.now();
        if (now - lastFallbackTimeRef.current < 3500) {
            return;
        }
        lastFallbackTimeRef.current = now;

        // If active track is a full-surah stream (e.g. Muhammad Al-Faqih) and fails to load,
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
                    audio.src = fallbackUrl;
                    audio.playbackRate = playbackSpeed;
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
    }, [audioEdition?.playbackScope, clearLoadWatchdog, currentAyah?.audioSecondary, isPlaying, onFallbackToSecondaryReciter, playbackSpeed, onPause]);

    const armLoadWatchdog = useCallback(() => {
        clearLoadWatchdog();
        if (!isPlaying) return;
        // 18-second generous watchdog for mobile connections
        loadWatchdogTimerRef.current = window.setTimeout(() => {
            const audio = audioRef.current;
            if (audio && isPlaying && audio.readyState < 2) {
                console.warn('Audio connection stalled/timed out. Triggering failover...');
                handleAudioError();
            }
        }, 18000);
    }, [clearLoadWatchdog, handleAudioError, isPlaying]);

    useEffect(() => {
        return () => clearLoadWatchdog();
    }, [clearLoadWatchdog]);

    // Synchronize audio element source on track change
    useEffect(() => {
        const audio = audioRef.current;
        if (!audio || !currentAyah?.audio) return;
        
        setAudioErrorNotice(null);
        lastSegmentEndTriggerRef.current = -1;

        const currentSrcAttr = audio.getAttribute('src');
        const currentSrcProp = audio.src;
        const primarySrc = currentAyah.audio;
        const fallbackSrcs = currentAyah.audioSecondary || [];

        const isSamePrimarySrc = currentSrcAttr === primarySrc || currentSrcProp === primarySrc || currentSrcProp.endsWith(primarySrc);
        const isUsingFallbackSrc = fallbackSrcs.some(fallback => currentSrcAttr === fallback || currentSrcProp === fallback || currentSrcProp.endsWith(fallback));
        const isSameSrc = isSamePrimarySrc || isUsingFallbackSrc;

        const isContinuousTransition = isSameSrc && skipNextAutoSeekRef.current;

        if (!isSameSrc) {
            setCurrentTime(0);
            setDuration(0);
            fallbackAttemptRef.current = 0;
            disableSegmentTimingsRef.current = false;
            pendingSeekSecRef.current =
                currentAyah.startMs !== undefined && currentAyah.startMs > 200
                    ? currentAyah.startMs / 1000
                    : null;
            skipNextAutoSeekRef.current = false;
            audio.src = primarySrc;
            audio.playbackRate = playbackSpeed;
        } else {
            audio.playbackRate = playbackSpeed;
            if (isContinuousTransition) {
                // Natural forward progression during continuous recitation:
                // The audio is ALREADY playing continuously! Do NOT re-seek, rewind, or touch audio.currentTime.
                skipNextAutoSeekRef.current = false;
            } else if (!disableSegmentTimingsRef.current && currentAyah.startMs !== undefined) {
                // Intentional user action (clicked an ayah, clicked next/prev, or started playback):
                // Jump directly to this ayah's starting second.
                const targetSec = currentAyah.startMs / 1000;
                if (audio.readyState >= 1) {
                    audio.currentTime = targetSec;
                    setCurrentTime(targetSec);
                } else {
                    pendingSeekSecRef.current = targetSec > 0.05 ? targetSec : null;
                }
            }
        }

        if (isPlaying) {
            if (dspConfig.enabled) {
                audioDspService.ensureContextRunning();
            }
            if (audio.readyState < 2) {
                armLoadWatchdog();
            } else {
                clearLoadWatchdog();
            }
            if (!isContinuousTransition || audio.paused) {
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
    }, [currentIndex, isPlaying, playlist, currentAyah, playbackSpeed, armLoadWatchdog, clearLoadWatchdog, handleAudioError]);

    // Handle playback rate changes
    useEffect(() => {
        if (audioRef.current) {
            audioRef.current.playbackRate = playbackSpeed;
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

    // High-precision boundary polling (~80ms) while playing timed single-file surahs
    // so ayah highlighting reacts immediately without waiting for ~250-350ms browser timeupdate ticks.
    useEffect(() => {
        if (!isPlaying || currentAyah?.endMs === undefined || disableSegmentTimingsRef.current) {
            return;
        }
        const timer = window.setInterval(() => {
            const audio = audioRef.current;
            if (audio && !audio.paused) {
                checkSegmentBoundary(audio.currentTime);
            }
        }, 80);
        return () => window.clearInterval(timer);
    }, [isPlaying, currentAyah?.endMs, checkSegmentBoundary]);

    // Time update handler (also drives single-file timed ayah boundaries)
    const handleTimeUpdate = () => {
        const audio = audioRef.current;
        if (!audio) return;
        clearLoadWatchdog();
        const curSec = audio.currentTime;
        if (!isSeeking) {
            setCurrentTime(curSec);
        }
        checkSegmentBoundary(curSec);
    };

    const handleLoadedMetadata = () => {
        const audio = audioRef.current;
        if (!audio) return;
        setDuration(audio.duration || 0);
        if (!disableSegmentTimingsRef.current && pendingSeekSecRef.current !== null) {
            const seekTarget = pendingSeekSecRef.current;
            pendingSeekSecRef.current = null;
            audio.currentTime = seekTarget;
            setCurrentTime(seekTarget);
        } else {
            pendingSeekSecRef.current = null;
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

    // MediaSession API setup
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
    }, [currentAyah, audioEdition, onPlay, onPause, onPrev, onNext, repeatAyahTarget, currentAyahRepeatCount]);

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
                    ref={audioRef} 
                    crossOrigin={dspConfig.enabled ? "anonymous" : undefined}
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
                    <div className="flex items-center justify-between gap-2">
                        {/* Right Side: Play/Pause + Reciter Selector */}
                        <div className="flex items-center gap-2 min-w-0">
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
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary/10 hover:bg-primary/20 text-primary font-bold text-xs transition-colors cursor-pointer min-w-0 border border-primary/20"
                                title="تغيير القارئ (قائمة الأئمة)"
                            >
                                <SpeakerWaveIcon className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate max-w-[125px] sm:max-w-[200px]">
                                    {audioEdition?.name || 'اختر القارئ'}
                                </span>
                            </button>

                            {audioEdition?.playbackScope === 'surah' && currentAyah?.surah?.name && (
                                <div className="hidden xs:flex sm:flex items-center gap-1.5 text-[11px] text-text-secondary font-medium truncate">
                                    <span className="px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 font-bold truncate max-w-[140px]">
                                        سورة {getSurahName()}
                                        {currentAyah.startMs !== undefined && currentAyah.numberInSurah > 0
                                            ? ` • الآية ${currentAyah.numberInSurah}`
                                            : ''}
                                    </span>
                                    {duration > 0 && (
                                        <span className="hidden md:inline font-mono text-[10px] text-text-muted">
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

                            {/* Close Player */}
                            <button 
                                onClick={onClose} 
                                className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg text-text-muted hover:text-text-primary hover:bg-surface-subtle transition-colors cursor-pointer flex items-center justify-center"
                                title="إغلاق المشغل"
                                aria-label="إغلاق المشغل"
                            >
                                <XIcon className="w-4 h-4" />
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
        </>
    );
};

export default AudioPlayerBar;
