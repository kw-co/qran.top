import React, { useState, useRef, useMemo } from 'react';
import type { SurahData } from '../types';
import { MicrophoneIcon, SearchIcon, SparklesIcon, SpinnerIcon } from './icons';
import { extractNumericSearchInput, containsDaggerAlifPattern, formatDaggerAlifPatternForDisplay, parseWordPositionQuery } from '../utils/text';
import { useSettingsContext } from '../contexts/SettingsContext';
import { useJummalEngine } from '../utils/jummalLoader';
import { ROTATING_SEARCH_HINTS } from '../utils/naturalSearch';
import SearchHelpPanel from './SearchHelpPanel';
import { convertQwertyToArabicInput } from '../utils/arabicKeyboard';

interface SearchFormProps {
    onSearch: (query: string) => void;
    onAiSearch?: (query: string) => void;
    isAiSearching?: boolean;
    disabled?: boolean;
    initialQuery?: string;
    placeholder?: string;
    buttonText?: string;
    uthmaniData?: SurahData[];
    simpleCleanData?: SurahData[];
}

interface PermissionModalState {
    show: boolean;
    type: 'request' | 'denied' | 'unsupported';
    title: string;
    message: string;
}

const SearchForm: React.FC<SearchFormProps> = ({
    onSearch,
    onAiSearch,
    isAiSearching = false,
    disabled = false,
    initialQuery = '',
    placeholder = 'ابحث في المصحف الشريف...',
    buttonText = 'بحث',
    uthmaniData,
    simpleCleanData,
}) => {
    const [query, setQuery] = useState(initialQuery);
    const [isListening, setIsListening] = useState(false);
    const [modalState, setModalState] = useState<PermissionModalState>({ show: false, type: 'request', title: '', message: '' });
    const recognitionRef = useRef<any>(null);
    const [recentSearches, setRecentSearches] = useState<string[]>([]);
    const [showDropdown, setShowDropdown] = useState(false);
    const [showHelpPanel, setShowHelpPanel] = useState(false);
    const [isInputFocused, setIsInputFocused] = useState(false);
    const [hintIndex, setHintIndex] = useState(0);
    const [dropdownScope, setDropdownScope] = useState<'word' | 'ayah'>('word');
    const [autoArabicPaused, setAutoArabicPaused] = useState(false);
    const [wasAutoConverted, setWasAutoConverted] = useState(false);
    const rawEnglishBufferRef = useRef<string>('');
    const capsLockActiveRef = useRef<boolean>(false);
    const dropdownRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);

    const { enableJummal } = useSettingsContext();
    const jummalEngine = useJummalEngine(enableJummal);

    const detectedNumericInput = useMemo(() => extractNumericSearchInput(query), [query]);
    const detectedNumber = detectedNumericInput ? detectedNumericInput.number : null;
    const detectedRangeEnd = detectedNumericInput?.rangeEnd;
    const isRangeInput = Boolean(detectedRangeEnd && detectedNumber !== null && detectedRangeEnd > detectedNumber);
    const displayNumLabel = detectedNumber !== null
        ? (isRangeInput ? `${detectedNumber}–${detectedRangeEnd}` : `${detectedNumber}`)
        : '';

    const parsedPositionInput = useMemo(
        () => (detectedNumber === null ? parseWordPositionQuery(query) : { query, positionMode: 'any' as const }),
        [detectedNumber, query]
    );
    const hasWildcardPosition = parsedPositionInput.positionMode !== 'any';
    const positionLabelAr =
        parsedPositionInput.positionMode === 'end'
            ? 'نهاية الكلمة'
            : parsedPositionInput.positionMode === 'start'
            ? 'بداية الكلمة'
            : parsedPositionInput.positionMode === 'middle'
            ? 'وسط الكلمة'
            : '';

    const isDaggerAlifInput = useMemo(
        () => detectedNumber === null && containsDaggerAlifPattern(parsedPositionInput.query),
        [detectedNumber, parsedPositionInput.query]
    );
    const formattedDaggerPreview = useMemo(
        () => (isDaggerAlifInput ? formatDaggerAlifPatternForDisplay(parsedPositionInput.query) : ''),
        [isDaggerAlifInput, parsedPositionInput.query]
    );

    const textJummalHint = useMemo(() => {
        if (!enableJummal || !jummalEngine || detectedNumber !== null || isDaggerAlifInput || hasWildcardPosition) return null;
        return jummalEngine.calculateQueryUthmaniJummal(query, uthmaniData, simpleCleanData);
    }, [enableJummal, jummalEngine, detectedNumber, isDaggerAlifInput, hasWildcardPosition, query, uthmaniData, simpleCleanData]);

    React.useEffect(() => {
        try {
            const stored = localStorage.getItem('qran_recent_searches');
            if (stored) {
                setRecentSearches(JSON.parse(stored));
            }
        } catch (e) { }
    }, []);

    React.useEffect(() => {
        const handleClickOutside = (e: MouseEvent) => {
            if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node) && !(e.target as Element).closest('form')) {
                setShowDropdown(false);
                setShowHelpPanel(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    React.useEffect(() => {
        if (disabled || isInputFocused || query.length > 0 || showHelpPanel) return;
        const prefersReducedMotion =
            typeof window !== 'undefined' &&
            typeof window.matchMedia === 'function' &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (prefersReducedMotion) return;

        const id = window.setInterval(() => {
            setHintIndex((prev) => (prev + 1) % ROTATING_SEARCH_HINTS.length);
        }, 4000);
        return () => window.clearInterval(id);
    }, [disabled, isInputFocused, query.length, showHelpPanel]);


    React.useEffect(() => {
        setQuery(initialQuery);
        setWasAutoConverted(false);
        rawEnglishBufferRef.current = '';
    }, [initialQuery]);

    const dispatchInputEffects = (val: string) => {
        const hasJummalMatch = enableJummal && jummalEngine
            ? jummalEngine.calculateQueryUthmaniJummal(val, uthmaniData, simpleCleanData) !== null
            : false;
        const hasPos = parseWordPositionQuery(val).positionMode !== 'any';
        if (extractNumericSearchInput(val) !== null || hasJummalMatch || containsDaggerAlifPattern(val) || hasPos) {
            setShowDropdown(true);
        }
        window.dispatchEvent(new CustomEvent('quran-live-search', { detail: { query: val } }));
    };

    const handleInputChange = (rawVal: string, selectionStart: number | null = null) => {
        if (!rawVal) {
            setWasAutoConverted(false);
            setAutoArabicPaused(false);
            rawEnglishBufferRef.current = '';
            setQuery('');
            dispatchInputEffects('');
            return;
        }

        if (autoArabicPaused) {
            setQuery(rawVal);
            dispatchInputEffects(rawVal);
            return;
        }

        const converted = convertQwertyToArabicInput(rawVal, selectionStart, {
            capsLockActive: capsLockActiveRef.current,
        });

        if (converted.changed) {
            if (rawVal.startsWith(query)) {
                const appended = rawVal.slice(query.length);
                rawEnglishBufferRef.current = wasAutoConverted
                    ? rawEnglishBufferRef.current + appended
                    : query + appended;
            } else {
                rawEnglishBufferRef.current = rawVal;
            }
            setWasAutoConverted(true);
            setQuery(converted.value);
            if (converted.selectionStart !== null) {
                const nextCaret = converted.selectionStart;
                requestAnimationFrame(() => {
                    const el = inputRef.current;
                    if (el && document.activeElement === el) {
                        el.setSelectionRange(nextCaret, nextCaret);
                    }
                });
            }
            dispatchInputEffects(converted.value);
            return;
        }

        // User typed Arabic, space, digit, or pressed backspace
        if (wasAutoConverted) {
            if (rawVal.length < query.length) {
                const diff = query.length - rawVal.length;
                rawEnglishBufferRef.current = rawEnglishBufferRef.current.slice(
                    0,
                    Math.max(0, rawEnglishBufferRef.current.length - diff)
                );
            } else if (rawVal.startsWith(query)) {
                rawEnglishBufferRef.current += rawVal.slice(query.length);
            } else {
                setWasAutoConverted(false);
                rawEnglishBufferRef.current = '';
            }
        }

        setQuery(rawVal);
        dispatchInputEffects(rawVal);
    };

    const handleKeepEnglish = () => {
        const restored = rawEnglishBufferRef.current || query;
        setAutoArabicPaused(true);
        setWasAutoConverted(false);
        setQuery(restored);
        dispatchInputEffects(restored);
        requestAnimationFrame(() => {
            const el = inputRef.current;
            if (el) {
                el.focus();
                el.setSelectionRange(restored.length, restored.length);
            }
        });
    };

    const handleResumeAutoArabic = () => {
        setAutoArabicPaused(false);
        const converted = convertQwertyToArabicInput(query, query.length, {
            capsLockActive: capsLockActiveRef.current,
        });
        if (converted.changed) {
            rawEnglishBufferRef.current = query;
            setWasAutoConverted(true);
            setQuery(converted.value);
            dispatchInputEffects(converted.value);
            requestAnimationFrame(() => {
                const el = inputRef.current;
                if (el) {
                    el.focus();
                    el.setSelectionRange(converted.value.length, converted.value.length);
                }
            });
        }
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        const trimmed = query.trim();
        if (trimmed) {
            setWasAutoConverted(false);
            rawEnglishBufferRef.current = '';
            window.dispatchEvent(new CustomEvent('quran-live-search', { detail: { query: '' } }));
            let newRecent = [trimmed, ...recentSearches.filter(s => s !== trimmed)];
            if (newRecent.length > 10) newRecent = newRecent.slice(0, 10);
            setRecentSearches(newRecent);
            try {
                localStorage.setItem('qran_recent_searches', JSON.stringify(newRecent));
            } catch (err) {}
            setShowDropdown(false);
            onSearch(trimmed);
        }
    };

    const handleSelectNumberOption = (searchCommand: string, displayNum: number | string) => {
        const displayStr = String(displayNum);
        setQuery(displayStr);
        setWasAutoConverted(false);
        rawEnglishBufferRef.current = '';
        setShowDropdown(false);
        window.dispatchEvent(new CustomEvent('quran-live-search', { detail: { query: '' } }));
        let newRecent = [displayStr, ...recentSearches.filter(s => s !== displayStr)];
        if (newRecent.length > 10) newRecent = newRecent.slice(0, 10);
        setRecentSearches(newRecent);
        try {
            localStorage.setItem('qran_recent_searches', JSON.stringify(newRecent));
        } catch (err) {}
        onSearch(searchCommand);
    };
    
    const handleSelectRecent = (text: string) => {
        setQuery(text);
        setWasAutoConverted(false);
        rawEnglishBufferRef.current = '';
        setShowDropdown(false);
        window.dispatchEvent(new CustomEvent('quran-live-search', { detail: { query: '' } }));
        let newRecent = [text, ...recentSearches.filter(s => s !== text)];
        if (newRecent.length > 10) newRecent = newRecent.slice(0, 10);
        setRecentSearches(newRecent);
        try {
            localStorage.setItem('qran_recent_searches', JSON.stringify(newRecent));
        } catch (err) {}
        onSearch(text);
    };

    const handleDeleteRecent = (e: React.MouseEvent, text: string) => {
        e.stopPropagation();
        const newRecent = recentSearches.filter(s => s !== text);
        setRecentSearches(newRecent);
        try {
            localStorage.setItem('qran_recent_searches', JSON.stringify(newRecent));
        } catch (err) {}
    };
    
    const playTone = (frequency: number, duration: number) => {
        try {
            const audioCtx = new ((window as any).AudioContext || (window as any).webkitAudioContext)();
            if (!audioCtx) return;

            const oscillator = audioCtx.createOscillator();
            const gainNode = audioCtx.createGain();

            oscillator.connect(gainNode);
            gainNode.connect(audioCtx.destination);

            oscillator.type = 'sine';
            oscillator.frequency.setValueAtTime(frequency, audioCtx.currentTime);
            
            gainNode.gain.setValueAtTime(0.2, audioCtx.currentTime);
            gainNode.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + duration);

            oscillator.start(audioCtx.currentTime);
            oscillator.stop(audioCtx.currentTime + duration);
        } catch (e) {
            console.error("Web Audio API error:", e);
        }
    };

    const startSpeechRecognition = () => {
        const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
        if (!SpeechRecognition) return;

        playTone(880, 0.15);

        const recognition = new SpeechRecognition();
        recognition.lang = 'ar-SA';
        recognition.continuous = false;
        recognition.interimResults = false;
        recognitionRef.current = recognition;

        recognition.onstart = () => {
            setIsListening(true);
        };

        recognition.onresult = (event: any) => {
            let transcript = String(event.results[0][0].transcript);
            transcript = transcript.replace(/[.?!؟,]/g, '').trim();
            setQuery(transcript);
            onSearch(transcript);
        };

        recognition.onerror = (event: any) => {
            console.error("Speech recognition error", event.error);
            setIsListening(false);
        };
        
        recognition.onend = () => {
            playTone(523, 0.2);
            setIsListening(false);
            recognitionRef.current = null;
        };
        
        recognition.start();
    };

    const requestMicrophoneAccess = async () => {
        setModalState({ show: false, type: 'request', title: '', message: '' });

        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            stream.getTracks().forEach(track => track.stop());
            // Remember that permission was granted
            localStorage.setItem('qran_mic_permission_prompted', 'true');
            startSpeechRecognition();
        } catch (err: any) {
            console.warn("Microphone access declined or unavailable:", err?.name || err);
            localStorage.removeItem('qran_mic_permission_prompted');
            if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
                setModalState({
                    show: true,
                    type: 'denied',
                    title: 'اذن الميكروفون حُظر أو تم رفضه',
                    message: 'تم رفض إذن الوصول للميكروفون في المتصفح. لاستخدام البحث الصوتي يُرجى السماح بالوصول للميكروفون من إعدادات المتصفح أو علامة القفل 🔒.'
                });
            } else {
                setModalState({
                    show: true,
                    type: 'denied',
                    title: 'تعذر الاتصال بالميكروفون',
                    message: 'لم يتم العثور على ميكروفون متصل أو حدث خطأ أثناء الوصول إليه.'
                });
            }
        }
    };
    
    const handleVoiceSearch = async () => {
        const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
        if (!SpeechRecognition) {
            setModalState({
                show: true,
                type: 'unsupported',
                title: 'خاصية غير مدعومة',
                message: 'عذراً، تقنية التعرف على الصوت غير مدعومة في متصفحك الحالي.'
            });
            return;
        }

        if (isListening) {
            recognitionRef.current?.stop();
            return;
        }

        // If user already granted permission before in this browser session, attempt direct request
        const isPrompted = localStorage.getItem('qran_mic_permission_prompted');
        if (isPrompted === 'true') {
            requestMicrophoneAccess();
            return;
        }

        // Show confirmation dialog asking "السماح بالوصول" or "عدم السماح"
        setModalState({
            show: true,
            type: 'request',
            title: 'إذن استخدام الميكروفون',
            message: 'يحتاج التطبيق للوصول إلى الميكروفون لتسهيل عملية البحث عن السور والآيات بصوتك. قد يرسل متصفحك الصوت إلى الشركة المطورة له (مثل Google) لتحويله إلى نص. هل ترغب في السماح بالوصول؟'
        });
    };

    return (
        <>
            <form onSubmit={handleSubmit} className="flex-grow w-full max-w-xl flex items-center gap-1.5 relative">
                <div className="relative flex-1 min-w-0">
                    <input
                        ref={inputRef}
                        id="search-quran-input"
                        name="q"
                        type="search"
                        autoComplete="off"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        value={query}
                        onKeyDown={(e) => {
                            capsLockActiveRef.current = typeof e.getModifierState === 'function' ? e.getModifierState('CapsLock') : false;
                        }}
                        onChange={(e) => handleInputChange(e.target.value, e.target.selectionStart)}
                        onFocus={() => {
                            setIsInputFocused(true);
                            setShowHelpPanel(false);
                            setShowDropdown(true);
                        }}
                        onBlur={() => setIsInputFocused(false)}
                        placeholder={disabled ? "جاري التحميل..." : (query ? placeholder : ROTATING_SEARCH_HINTS[hintIndex] || placeholder)}
                        className="w-full text-sm sm:text-base h-9 sm:h-10 pl-[76px] sm:pl-[88px] pr-3 sm:pr-4 bg-surface-subtle hover:bg-surface border border-border-default/70 rounded-full focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition-all disabled:opacity-70 disabled:cursor-not-allowed"
                        aria-label="بحث في المصحف الشريف"
                        disabled={disabled}
                    />
                    <div className="absolute left-2 sm:left-2.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5 sm:gap-1">
                        <button
                            type="button"
                            onClick={() => {
                                setShowDropdown(false);
                                setShowHelpPanel((prev) => !prev);
                            }}
                            className={`w-6 h-6 sm:w-7 sm:h-7 flex items-center justify-center rounded-full text-xs font-bold transition-colors cursor-pointer ${showHelpPanel ? 'bg-primary text-primary-text' : 'text-text-subtle hover:text-primary hover:bg-surface-hover'} disabled:opacity-50 disabled:cursor-not-allowed`}
                            aria-label="مساعدة البحث"
                            aria-expanded={showHelpPanel}
                            title="أمثلة واختصارات البحث"
                            disabled={disabled}
                        >
                            ؟
                        </button>
                        <button type="button" onClick={handleVoiceSearch} className={`p-1 text-text-subtle rounded-full ${isListening ? 'text-red-500 animate-pulse-mic' : 'hover:text-primary'} disabled:opacity-50 disabled:cursor-not-allowed`} aria-label="بحث صوتي" title="بحث صوتي" disabled={disabled}>
                            <MicrophoneIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                        </button>
                        <button type="submit" className="p-1 text-text-subtle hover:text-primary disabled:opacity-50 disabled:cursor-not-allowed" aria-label="بحث أوفلاين" title="بحث سريع (يعمل أوفلاين)" disabled={disabled}>
                            <SearchIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                        </button>
                    </div>
                </div>
                {onAiSearch && (
                    <button
                        type="button"
                        onClick={() => {
                            setShowDropdown(false);
                            setShowHelpPanel(false);
                            setWasAutoConverted(false);
                            rawEnglishBufferRef.current = '';
                            const trimmed = query.trim();
                            if (trimmed) {
                                const newRecent = [trimmed, ...recentSearches.filter(s => s !== trimmed)].slice(0, 8);
                                setRecentSearches(newRecent);
                                try { localStorage.setItem('qran_recent_searches', JSON.stringify(newRecent)); } catch {}
                            }
                            onAiSearch(trimmed);
                        }}
                        disabled={disabled || isAiSearching}
                        className="h-9 sm:h-10 px-2.5 sm:px-3.5 rounded-full bg-accent hover:bg-accent-hover text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-xs transition-all active:scale-95 shrink-0 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                        aria-label="بحث ذكي (خوادم مفتوحة المصدر بالتبديل التلقائي)"
                        title="بحث ذكي (مركّب ودلالي وموضوعي) — يُرسل نص سؤالك إلى خدمات ذكاء اصطناعي خارجية"
                    >
                        {isAiSearching ? (
                            <SpinnerIcon className="w-4 h-4 animate-spin" />
                        ) : (
                            <SparklesIcon className="w-4 h-4" />
                        )}
                        <span className="hidden sm:inline">ذكي</span>
                    </button>
                )}
                <SearchHelpPanel
                    isOpen={showHelpPanel}
                    onClose={() => setShowHelpPanel(false)}
                    onSelectExample={handleSelectRecent}
                />
                {showDropdown && !showHelpPanel && (
                    <div ref={dropdownRef} dir="rtl" className="absolute top-full left-0 right-0 mt-2 bg-surface border border-border-default rounded-xl shadow-xl z-50 max-h-80 overflow-y-auto">
                        {(wasAutoConverted || autoArabicPaused) && query.length > 0 && (
                            <div className="px-3 py-1.5 bg-primary/8 border-b border-border-subtle flex items-center justify-between gap-2 text-[11px]">
                                <span className="text-text-secondary font-medium truncate">
                                    {autoArabicPaused
                                        ? '⌨️ التحويل التلقائي للعربية متوقف مؤقتاً'
                                        : '⌨️ تم تحويل الحروف تلقائياً من الإنجليزية للعربية'}
                                </span>
                                <button
                                    type="button"
                                    onMouseDown={(e) => {
                                        e.preventDefault();
                                        if (autoArabicPaused) {
                                            handleResumeAutoArabic();
                                        } else {
                                            handleKeepEnglish();
                                        }
                                    }}
                                    className="shrink-0 px-2 py-0.5 rounded-md bg-surface hover:bg-surface-hover border border-border-default text-primary font-bold transition-colors cursor-pointer"
                                >
                                    {autoArabicPaused ? 'تحويل للعربية' : 'إبقاء الإنجليزية'}
                                </button>
                            </div>
                        )}
                        {(isDaggerAlifInput || hasWildcardPosition) && (
                            <button
                                type="button"
                                onMouseDown={(e) => {
                                    e.preventDefault();
                                    handleSelectRecent(query.trim());
                                }}
                                className="w-full px-3 py-2.5 bg-accent/10 hover:bg-accent/15 border-b border-border-subtle flex items-center justify-between gap-2 text-right transition-colors cursor-pointer"
                            >
                                <div className="min-w-0">
                                    <div className="flex items-center gap-1.5 text-xs sm:text-sm font-bold text-text-primary flex-wrap">
                                        {isDaggerAlifInput && (
                                            <span className="text-accent-text font-uthmani text-base leading-none">ـٰ</span>
                                        )}
                                        <span className="truncate">
                                            {isDaggerAlifInput ? 'بحث بالألف الخنجرية' : 'بحث موضعي في الكلمات'}
                                            {hasWildcardPosition ? ` (${positionLabelAr})` : ''}:{' '}
                                            <strong className={`${isDaggerAlifInput ? 'font-uthmani text-base' : ''} text-accent-text`}>
                                                «{isDaggerAlifInput ? formattedDaggerPreview : parsedPositionInput.query}»
                                            </strong>
                                        </span>
                                    </div>
                                    <div className="text-[10px] sm:text-[11px] text-text-muted mt-0.5 truncate">
                                        {isDaggerAlifInput
                                            ? hasWildcardPosition
                                                ? `الكلمات في الرسم العثماني (${positionLabelAr}) مع ملخص شيفرة الهدهد`
                                                : 'الرسم العثماني (يشمل كل صور ـٰ) مع ملخص شيفرة الهدهد — أضف * قبل النمط للنهاية'
                                            : `يعرض فقط الكلمات التي يقع فيها النمط في ${positionLabelAr} مع ملخص شيفرة الهدهد`}
                                    </div>
                                </div>
                                <span className="shrink-0 text-[10px] px-2 py-0.5 rounded-md bg-accent/20 text-accent-text font-bold border border-accent/30">
                                    بحث
                                </span>
                            </button>
                        )}
                        {detectedNumber === null && !isDaggerAlifInput && !hasWildcardPosition && (
                            <div className="px-3 py-2 bg-surface-subtle/40 border-b border-border-subtle space-y-1.5">
                                <div className="flex items-center justify-between gap-2 text-[11px]">
                                    <span className="font-bold text-text-secondary">أمثلة بحث سريعة</span>
                                    <button
                                        type="button"
                                        onMouseDown={(e) => {
                                            e.preventDefault();
                                            setShowDropdown(false);
                                            setShowHelpPanel(true);
                                        }}
                                        className="text-primary font-semibold hover:underline cursor-pointer"
                                    >
                                        كل الاختصارات
                                    </button>
                                </div>
                                <div className="flex items-center gap-1.5 flex-wrap">
                                    {[
                                        'سورة يوسف حرف الجيم',
                                        'الرحمة في جزء عم',
                                        'الصبر في سورة البقرة',
                                        'البقرة آية 255',
                                        'جذر رحم',
                                    ].map((exampleQuery) => (
                                        <button
                                            key={exampleQuery}
                                            type="button"
                                            onMouseDown={(e) => {
                                                e.preventDefault();
                                                handleSelectRecent(exampleQuery);
                                            }}
                                            className="px-2.5 py-1 rounded-lg bg-surface hover:bg-surface-hover border border-border-default/70 text-[11px] font-medium text-text-primary hover:text-primary transition-colors cursor-pointer"
                                        >
                                            {exampleQuery}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}
                        {detectedNumber === null && textJummalHint && (
                            <div className="px-3 py-1.5 bg-surface-subtle/50 border-b border-border-subtle flex items-center justify-between gap-2 flex-wrap text-[11px] text-text-muted">
                                <div className="flex items-center gap-1 min-w-0">
                                    <span className="font-mono text-text-muted/80">∑</span>
                                    <span className="truncate">
                                        عثماني
                                        {textJummalHint.uthmaniDisplay && textJummalHint.uthmaniDisplay !== textJummalHint.cleanedQuery ? (
                                            <span className="font-uthmani text-text-secondary mr-1">«{textJummalHint.uthmaniDisplay}»</span>
                                        ) : null}
                                        :
                                    </span>
                                </div>
                                <div className="flex items-center gap-1 flex-wrap">
                                    <button
                                        type="button"
                                        onMouseDown={(e) => {
                                            e.preventDefault();
                                            const scopeCmd = textJummalHint.wordCount > 1 ? ' آية' : '';
                                            handleSelectNumberOption(`${textJummalHint.easternTotal}${scopeCmd} جمل شرقي`, textJummalHint.easternTotal);
                                        }}
                                        className="px-2 py-0.5 rounded-md bg-surface hover:bg-emerald-500/10 hover:text-emerald-700 dark:hover:text-emerald-300 border border-border-default/70 transition-colors cursor-pointer font-medium"
                                        title={`بحث في ${textJummalHint.wordCount > 1 ? 'الآيات' : 'الكلمات'} بالقيمة الشرقية (${textJummalHint.easternTotal})`}
                                    >
                                        شرقي <span className="font-mono font-bold text-text-primary">{textJummalHint.easternTotal}</span>
                                    </button>
                                    <button
                                        type="button"
                                        onMouseDown={(e) => {
                                            e.preventDefault();
                                            const scopeCmd = textJummalHint.wordCount > 1 ? ' آية' : '';
                                            handleSelectNumberOption(`${textJummalHint.westernTotal}${scopeCmd} جمل غربي`, textJummalHint.westernTotal);
                                        }}
                                        className="px-2 py-0.5 rounded-md bg-surface hover:bg-amber-500/10 hover:text-amber-700 dark:hover:text-amber-300 border border-border-default/70 transition-colors cursor-pointer font-medium"
                                        title={`بحث في ${textJummalHint.wordCount > 1 ? 'الآيات' : 'الكلمات'} بالقيمة الغربية (${textJummalHint.westernTotal})`}
                                    >
                                        غربي <span className="font-mono font-bold text-text-primary">{textJummalHint.westernTotal}</span>
                                    </button>
                                    <button
                                        type="button"
                                        onMouseDown={(e) => {
                                            e.preventDefault();
                                            const scopeCmd = textJummalHint.wordCount > 1 ? ' آية' : '';
                                            const cmd =
                                                textJummalHint.easternTotal === textJummalHint.westernTotal
                                                    ? `${textJummalHint.easternTotal}${scopeCmd} زيتونة`
                                                    : `${textJummalHint.easternTotal}/${textJummalHint.westernTotal}${scopeCmd} زيتونة`;
                                            handleSelectNumberOption(cmd, textJummalHint.easternTotal);
                                        }}
                                        className="px-2 py-0.5 rounded-md bg-surface hover:bg-teal-500/10 hover:text-teal-700 dark:hover:text-teal-300 border border-border-default/70 transition-colors cursor-pointer font-medium"
                                        title={
                                            textJummalHint.easternTotal === textJummalHint.westernTotal
                                                ? `بحث بنظام زيتونة بالقيمة ${textJummalHint.easternTotal}`
                                                : `زيتونة: شرقي (${textJummalHint.easternTotal}) قبل النور 24:35 وغربي (${textJummalHint.westernTotal}) بعدها`
                                        }
                                    >
                                        🫒 زيتونة
                                    </button>
                                    {textJummalHint.letterCount > 0 && (
                                        <button
                                            type="button"
                                            onMouseDown={(e) => {
                                                e.preventDefault();
                                                const cmd = textJummalHint.wordCount > 1
                                                    ? `${textJummalHint.letterCount} حرف آية`
                                                    : `${textJummalHint.letterCount} حروف`;
                                                handleSelectNumberOption(cmd, textJummalHint.letterCount);
                                            }}
                                            className="px-1.5 py-0.5 rounded-md bg-surface hover:bg-sky-500/10 hover:text-sky-700 dark:hover:text-sky-300 border border-border-default/70 transition-colors cursor-pointer font-mono font-semibold"
                                            title={`بحث عن ${textJummalHint.wordCount > 1 ? 'الآيات' : 'الكلمات'} ذات ${textJummalHint.letterCount} أحرف عثمانية`}
                                        >
                                            {textJummalHint.letterCount} ح
                                        </button>
                                    )}
                                </div>
                            </div>
                        )}
                        {detectedNumber !== null && (
                            <div className="border-b border-border-default">
                                {/* Matrix Header with compact Words / Ayahs Scope Switcher */}
                                <div className="px-3 py-2 bg-primary/5 border-b border-border-subtle flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-1.5 min-w-0">
                                        <span className="text-xs font-bold text-primary truncate">
                                            {isRangeInput ? `النطاق ${displayNumLabel}` : `خيارات الرقم ${displayNumLabel}`}
                                        </span>
                                        <span className="hidden sm:inline text-[10px] text-text-muted">• عثماني</span>
                                    </div>
                                    <div
                                        className="inline-flex items-center bg-surface p-0.5 rounded-lg border border-border-default text-[11px] shrink-0"
                                        role="group"
                                        aria-label="تحديد هدف البحث"
                                    >
                                        <button
                                            type="button"
                                            onMouseDown={(e) => { e.preventDefault(); setDropdownScope('word'); }}
                                            className={`px-2 py-0.5 rounded-md font-bold transition-all cursor-pointer ${
                                                dropdownScope === 'word'
                                                    ? 'bg-primary text-white shadow-2xs'
                                                    : 'text-text-secondary hover:text-text-primary'
                                            }`}
                                        >
                                            كلمات
                                        </button>
                                        <button
                                            type="button"
                                            onMouseDown={(e) => { e.preventDefault(); setDropdownScope('ayah'); }}
                                            className={`px-2 py-0.5 rounded-md font-bold transition-all cursor-pointer ${
                                                dropdownScope === 'ayah'
                                                    ? 'bg-primary text-white shadow-2xs'
                                                    : 'text-text-secondary hover:text-text-primary'
                                            }`}
                                        >
                                            آيات
                                        </button>
                                    </div>
                                </div>

                                <div className="p-1.5 space-y-1">
                                    {/* Row 1: Ayah number (only single <= 286) */}
                                    {!isRangeInput && detectedNumber <= 286 && (
                                        <button
                                            type="button"
                                            onMouseDown={(e) => { e.preventDefault(); handleSelectNumberOption(String(detectedNumber), detectedNumber); }}
                                            className="w-full px-2.5 py-2 rounded-lg hover:bg-surface-hover cursor-pointer flex items-center justify-between text-right transition-colors"
                                        >
                                            <span className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-text-primary">
                                                <span>📖</span>
                                                <span>الآيات رقم <strong className="font-mono text-primary">{detectedNumber}</strong> في السور</span>
                                            </span>
                                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-surface-subtle border border-border-default text-text-muted font-mono">
                                                الافتراضي
                                            </span>
                                        </button>
                                    )}

                                    {/* Word count row (visible directly in Ayahs scope OR for any range) */}
                                    {(dropdownScope === 'ayah' || isRangeInput) && (
                                        <button
                                            type="button"
                                            onMouseDown={(e) => {
                                                e.preventDefault();
                                                const cmd = isRangeInput
                                                    ? `${detectedNumber}-${detectedRangeEnd} كلمات`
                                                    : `${detectedNumber} كلمات`;
                                                const displayCmd = isRangeInput
                                                    ? `${detectedNumber}-${detectedRangeEnd}`
                                                    : detectedNumber;
                                                handleSelectNumberOption(cmd, displayCmd);
                                            }}
                                            className="w-full px-2.5 py-2 rounded-lg hover:bg-indigo-500/10 cursor-pointer flex items-center justify-between text-right transition-colors"
                                        >
                                            <span className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-text-primary">
                                                <span>📝</span>
                                                <span>آيات من <strong className="font-mono text-indigo-600 dark:text-indigo-400">{displayNumLabel}</strong> كلمات</span>
                                            </span>
                                            <span className="text-[11px] px-2 py-0.5 rounded-md bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 font-bold border border-indigo-500/25">
                                                عدد الكلمات
                                            </span>
                                        </button>
                                    )}

                                    {/* Letter count row (adapts to Words vs Ayahs scope, supports range!) */}
                                    <button
                                        type="button"
                                        onMouseDown={(e) => {
                                            e.preventDefault();
                                            const numPart = isRangeInput ? `${detectedNumber}-${detectedRangeEnd}` : `${detectedNumber}`;
                                            const cmd = dropdownScope === 'ayah' ? `${numPart} حرف آية` : `${numPart} حروف`;
                                            handleSelectNumberOption(cmd, numPart);
                                        }}
                                        className="w-full px-2.5 py-2 rounded-lg hover:bg-sky-500/10 cursor-pointer flex items-center justify-between text-right transition-colors"
                                    >
                                        <span className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-text-primary">
                                            <span>🔤</span>
                                            <span>
                                                {dropdownScope === 'ayah' ? 'آيات من ' : 'كلمات من '}
                                                <strong className="font-mono text-sky-600 dark:text-sky-400">{displayNumLabel}</strong> أحرف
                                            </span>
                                        </span>
                                        <span className="text-[11px] px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-700 dark:text-sky-300 font-bold border border-sky-500/25">
                                            عدد الأحرف
                                        </span>
                                    </button>

                                    {/* Jummal row (single numbers only; 3 clean buttons on 1 row adapting to dropdownScope) */}
                                    {enableJummal && !isRangeInput && (
                                        <div className="px-2.5 py-1.5 rounded-lg bg-surface-subtle/60 flex items-center justify-between gap-2 flex-wrap">
                                            <span className="flex items-center gap-2 text-xs font-semibold text-text-secondary">
                                                <span>🔢</span>
                                                <span>
                                                    {dropdownScope === 'ayah' ? 'آيات مجموعها' : 'كلمات قيمتها'}{' '}
                                                    <strong className="font-mono text-text-primary">{detectedNumber}</strong>:
                                                </span>
                                            </span>
                                            <div className="flex items-center gap-1.5">
                                                <button
                                                    type="button"
                                                    onMouseDown={(e) => {
                                                        e.preventDefault();
                                                        const scopeCmd = dropdownScope === 'ayah' ? ' آية' : '';
                                                        handleSelectNumberOption(`${detectedNumber}${scopeCmd} جمل شرقي`, detectedNumber);
                                                    }}
                                                    className="px-2.5 py-1 rounded-md text-[11px] font-bold bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 cursor-pointer transition-colors"
                                                >
                                                    شرقي
                                                </button>
                                                <button
                                                    type="button"
                                                    onMouseDown={(e) => {
                                                        e.preventDefault();
                                                        const scopeCmd = dropdownScope === 'ayah' ? ' آية' : '';
                                                        handleSelectNumberOption(`${detectedNumber}${scopeCmd} جمل غربي`, detectedNumber);
                                                    }}
                                                    className="px-2.5 py-1 rounded-md text-[11px] font-bold bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 border border-amber-500/30 cursor-pointer transition-colors"
                                                >
                                                    غربي
                                                </button>
                                                <button
                                                    type="button"
                                                    onMouseDown={(e) => {
                                                        e.preventDefault();
                                                        const scopeCmd = dropdownScope === 'ayah' ? ' آية' : '';
                                                        handleSelectNumberOption(`${detectedNumber}${scopeCmd} زيتونة`, detectedNumber);
                                                    }}
                                                    className="px-2.5 py-1 rounded-md text-[11px] font-bold bg-teal-500/15 hover:bg-teal-500/25 text-teal-700 dark:text-teal-300 border border-teal-500/30 cursor-pointer transition-colors"
                                                >
                                                    🫒 زيتونة
                                                </button>
                                            </div>
                                        </div>
                                    )}

                                    {/* Quick 1-click footer shortcut when in Word scope, OR Digit Sum when in Ayah scope */}
                                    {!isRangeInput && dropdownScope === 'word' && (
                                        <div className="px-2.5 py-1 flex items-center justify-between text-[11px] text-text-muted border-t border-border-subtle/50 mt-0.5 pt-1.5">
                                            <span>اختصار سريع للآيات:</span>
                                            <div className="flex items-center gap-1.5">
                                                <button
                                                    type="button"
                                                    onMouseDown={(e) => { e.preventDefault(); handleSelectNumberOption(`${detectedNumber} كلمات`, detectedNumber); }}
                                                    className="px-2 py-0.5 rounded bg-surface-subtle hover:bg-indigo-500/10 hover:text-indigo-700 dark:hover:text-indigo-300 border border-border-default font-semibold cursor-pointer transition-colors"
                                                >
                                                    📝 {detectedNumber} كلمات
                                                </button>
                                                <button
                                                    type="button"
                                                    onMouseDown={(e) => { e.preventDefault(); handleSelectNumberOption(`${detectedNumber} مجموع`, detectedNumber); }}
                                                    className="px-2 py-0.5 rounded bg-surface-subtle hover:bg-amber-500/10 hover:text-amber-700 dark:hover:text-amber-300 border border-border-default font-semibold cursor-pointer transition-colors"
                                                >
                                                    🧮 مجموع خانات {detectedNumber}
                                                </button>
                                            </div>
                                        </div>
                                    )}

                                    {!isRangeInput && dropdownScope === 'ayah' && (
                                        <button
                                            type="button"
                                            onMouseDown={(e) => { e.preventDefault(); handleSelectNumberOption(`${detectedNumber} مجموع`, detectedNumber); }}
                                            className="w-full px-2.5 py-1.5 rounded-lg hover:bg-amber-500/10 cursor-pointer flex items-center justify-between text-right transition-colors"
                                        >
                                            <span className="flex items-center gap-2 text-xs font-semibold text-text-secondary">
                                                <span>🧮</span>
                                                <span>آيات مجموع خانات رقمها <strong className="font-mono text-amber-600 dark:text-amber-400">{detectedNumber}</strong></span>
                                            </span>
                                            <span className="text-[10px] px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 font-bold border border-amber-500/25">
                                                مجموع الأرقام
                                            </span>
                                        </button>
                                    )}
                                </div>
                            </div>
                        )}

                        {recentSearches.length > 0 && (
                            <>
                                <div className="px-3 py-2 text-xs font-semibold text-text-muted border-b border-border-subtle bg-surface-subtle sticky top-0">
                                    عمليات البحث الأخيرة
                                </div>
                                <ul className="py-1">
                                    {recentSearches.map((s, idx) => (
                                        <li 
                                            key={idx}
                                            onMouseDown={(e) => { e.preventDefault(); handleSelectRecent(s); }}
                                            className="px-3 py-2.5 hover:bg-surface-hover cursor-pointer flex items-center justify-between group transition-colors"
                                        >
                                            <div className="flex items-center gap-2 overflow-hidden">
                                                <SearchIcon className="w-3.5 h-3.5 text-text-muted flex-shrink-0" />
                                                <span className="text-sm text-text-primary truncate">{s}</span>
                                            </div>
                                            <button
                                                type="button"
                                                onMouseDown={(e) => handleDeleteRecent(e, s)}
                                                className="p-1 text-text-muted hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-md opacity-0 group-hover:opacity-100 transition-all"
                                                title="حذف"
                                            >
                                                <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor">
                                                    <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
                                                </svg>
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            </>
                        )}
                    </div>
                )}
            </form>

            {/* Custom Permission / Voice Search Modal */}
            {modalState.show && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-fade-in" dir="rtl">
                    <div className="bg-surface border border-border-default rounded-2xl p-6 max-w-md w-full shadow-2xl text-right space-y-4">
                        <div className="flex items-center gap-3 text-primary">
                            <div className="p-2.5 bg-primary/10 rounded-full text-primary">
                                <MicrophoneIcon className="w-6 h-6" />
                            </div>
                            <h3 className="text-lg font-bold text-text-primary">{modalState.title}</h3>
                        </div>

                        <p className="text-sm text-text-secondary leading-relaxed">
                            {modalState.message}
                        </p>

                        {modalState.type === 'denied' && (
                            <div className="bg-surface-subtle p-3.5 rounded-xl border border-border-subtle text-xs text-text-muted space-y-2">
                                <div className="font-semibold text-text-primary text-sm flex items-center gap-1.5">
                                    💡 طريقة تفعيل إذن الميكروفون:
                                </div>
                                <ul className="list-disc list-inside space-y-1 pr-1 leading-normal">
                                    <li><strong>في المتصفح:</strong> انقر على رمز القفل 🔒 أو إعدادات الشريط بجوار عنوان الموقع ➔ الأذونات ➔ الميكروفون ➔ <b>سماح</b>.</li>
                                    <li><strong>في تطبيق الهاتف:</strong> الإعدادات ➔ التطبيقات ➔ تطبيق القرآن ➔ الأذونات ➔ الميكروفون ➔ <b>سماح</b>.</li>
                                </ul>
                            </div>
                        )}

                        <div className="flex items-center justify-end gap-2 pt-2">
                            {modalState.type === 'request' && (
                                <>
                                    <button
                                        onClick={requestMicrophoneAccess}
                                        className="px-5 py-2.5 bg-primary text-white rounded-xl text-sm font-bold hover:bg-primary-hover active:scale-95 transition-all shadow-xs flex items-center gap-2 cursor-pointer"
                                    >
                                        <MicrophoneIcon className="w-4 h-4" />
                                        <span>السماح بالوصول</span>
                                    </button>
                                    <button
                                        onClick={() => setModalState({ show: false, type: 'request', title: '', message: '' })}
                                        className="px-4 py-2.5 bg-surface-subtle text-text-muted border border-border-default rounded-xl text-sm font-semibold hover:bg-surface-hover hover:text-text-primary active:scale-95 transition-all cursor-pointer"
                                    >
                                        عدم السماح
                                    </button>
                                </>
                            )}

                            {modalState.type === 'denied' && (
                                <>
                                    <button
                                        onClick={requestMicrophoneAccess}
                                        className="px-4 py-2 bg-primary text-white rounded-xl text-sm font-semibold hover:bg-primary-hover active:scale-95 transition-all shadow-xs cursor-pointer"
                                    >
                                        إعادة المحاولة
                                    </button>
                                    <button
                                        onClick={() => setModalState({ show: false, type: 'request', title: '', message: '' })}
                                        className="px-4 py-2 bg-surface-subtle text-text-primary border border-border-default rounded-xl text-sm font-semibold hover:bg-surface-hover active:scale-95 transition-all cursor-pointer"
                                    >
                                        إلغاء
                                    </button>
                                </>
                            )}

                            {modalState.type === 'unsupported' && (
                                <button
                                    onClick={() => setModalState({ show: false, type: 'request', title: '', message: '' })}
                                    className="px-4 py-2 bg-surface-subtle text-text-primary border border-border-default rounded-xl text-sm font-semibold hover:bg-surface-hover active:scale-95 transition-all cursor-pointer"
                                >
                                    حسناً، فهمت
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </>
    );
};

export default SearchForm;