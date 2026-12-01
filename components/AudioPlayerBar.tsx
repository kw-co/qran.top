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
}) => {
    const audioRef = useRef<HTMLAudioElement>(null);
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

    // Attach audio element to DSP audio graph
    useEffect(() => {
        if (audioRef.current) {
            audioDspService.attachAudioElement(audioRef.current);
        }
    }, []);

    // Audio playback state
    const [currentTime, setCurrentTime] = useState<number>(0);
    const [duration, setDuration] = useState<number>(0);
    const [isSeeking, setIsSeeking] = useState<boolean>(false);
    const [audioErrorNotice, setAudioErrorNotice] = useState<string | null>(null);

    // Synchronize audio element source on track change
    useEffect(() => {
        const audio = audioRef.current;
        if (!audio || !currentAyah?.audio) return;
        
        setAudioErrorNotice(null);
        setCurrentTime(0);
        setDuration(0);

        const currentSrcAttr = audio.getAttribute('src');
        const currentSrcProp = audio.src;
        const primarySrc = currentAyah.audio;
        const fallbackSrcs = currentAyah.audioSecondary || [];

        const isSameSrc = currentSrcAttr === primarySrc || currentSrcProp === primarySrc || currentSrcProp.endsWith(primarySrc) ||
            fallbackSrcs.some(fallback => currentSrcAttr === fallback || currentSrcProp === fallback || currentSrcProp.endsWith(fallback));

        if (!isSameSrc) {
            audio.src = primarySrc;
            audio.playbackRate = playbackSpeed;
            audio.load();
        } else {
            audio.playbackRate = playbackSpeed;
        }

        if (isPlaying) {
            audioDspService.ensureContextRunning();
            audio.play().catch(e => {
                if (e.name !== 'AbortError') {
                    console.error("Audio play failed:", e);
                }
            });
            if ('mediaSession' in navigator) {
                navigator.mediaSession.playbackState = 'playing';
            }
        } else {
            audio.pause();
            if ('mediaSession' in navigator) {
                navigator.mediaSession.playbackState = 'paused';
            }
        }
    }, [currentIndex, isPlaying, playlist, currentAyah, playbackSpeed]);

    // Handle playback rate changes
    useEffect(() => {
        if (audioRef.current) {
            audioRef.current.playbackRate = playbackSpeed;
        }
    }, [playbackSpeed]);

    // Callback when current audio track ends
    const handleAudioEnded = useCallback(() => {
        const audio = audioRef.current;
        
        // Define repeat callback for Dhikr mode
        const replaySame = () => {
            if (audio) {
                audio.currentTime = 0;
                audio.play().catch(e => console.error("Error replaying same ayah:", e));
            }
        };

        if (onAyahEnded) {
            onAyahEnded(replaySame);
        } else {
            onEnded();
        }
    }, [onAyahEnded, onEnded]);

    // Time update handler
    const handleTimeUpdate = () => {
        if (!isSeeking && audioRef.current) {
            setCurrentTime(audioRef.current.currentTime);
        }
    };

    const handleLoadedMetadata = () => {
        if (audioRef.current) {
            setDuration(audioRef.current.duration || 0);
        }
    };

    // Seek scrub handler
    const handleSeekChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const targetTime = parseFloat(e.target.value);
        setCurrentTime(targetTime);
        if (audioRef.current) {
            audioRef.current.currentTime = targetTime;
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

    // Fallback audio source handling
    const handleAudioError = () => {
        if (audioRef.current && currentAyah?.audioSecondary && currentAyah.audioSecondary.length > 0) {
            const fallbackUrl = currentAyah.audioSecondary[0];
            const currentSrc = audioRef.current.getAttribute('src');
            
            if (currentSrc !== fallbackUrl) {
                console.log("Audio playback failed. Switching to fallback source...");
                audioRef.current.src = fallbackUrl;
                if (isPlaying) {
                    audioRef.current.play().catch(e => console.error("Fallback play failed:", e));
                }
                return;
            }
        }
        setAudioErrorNotice("تعذر تحميل الملف الصوتي من المصدر، جرب اختيار قارئ آخر.");
        console.error("Audio playback error (all sources failed).");
    };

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
                    crossOrigin="anonymous"
                    preload="auto" 
                    onError={handleAudioError}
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
                                <span className="truncate max-w-[135px] sm:max-w-[220px]">
                                    {audioEdition?.name || 'اختر القارئ'}
                                </span>
                            </button>
                        </div>

                        {/* Left Side: DSP, Dhikr, Speed & Close */}
                        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                            {/* Audio DSP Button */}
                            <button
                                onClick={() => {
                                    audioDspService.ensureContextRunning();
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
