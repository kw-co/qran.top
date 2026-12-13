import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useSettingsContext } from '../../contexts/SettingsContext';
import { ALL_AUDIO_EDITIONS, DEFAULT_PRIMARY_AUDIO_EDITION, DEFAULT_SECONDARY_AUDIO_EDITION } from '../../data/audioEditions';
import { QURAN_INDEX } from '../../quranIndex';
import { CheckIcon, DownloadIcon, TrashIcon, SpinnerIcon, SparklesIcon } from '../icons';
import { AudioDspModal } from '../AudioDspModal';
import {
    audioCacheService,
    AudioStorageStats,
    ReciterBatchProgress,
} from '../../services/audioCacheService';

const AudioSettings: React.FC = () => {
    const { selectedAudioEdition, setSelectedAudioEdition } = useSettingsContext();

    const [autoCacheEnabled, setAutoCacheEnabled] = useState<boolean>(() =>
        audioCacheService.getAutoCacheEnabled()
    );
    const [stats, setStats] = useState<AudioStorageStats>({
        totalFiles: 0,
        totalBytes: 0,
        totalMb: '0',
        byReciter: {},
    });
    const [managerReciterId, setManagerReciterId] = useState<string>(selectedAudioEdition);
    const [batchProgress, setBatchProgress] = useState<ReciterBatchProgress | null>(null);
    const batchAbortRef = useRef<AbortController | null>(null);

    const [singleSurahDownloading, setSingleSurahDownloading] = useState<number | null>(null);
    const [singleSurahPct, setSingleSurahPct] = useState<number>(0);
    const singleSurahAbortRef = useRef<AbortController | null>(null);

    const [showSurahList, setShowSurahList] = useState(false);
    const [surahFilter, setSurahFilter] = useState('');
    const [confirmClearAll, setConfirmClearAll] = useState(false);
    const [confirmClearReciter, setConfirmClearReciter] = useState(false);
    const [statusNotice, setStatusNotice] = useState<string | null>(null);
    const [isDspModalOpen, setIsDspModalOpen] = useState(false);

    const refreshStats = useCallback(async () => {
        const s = await audioCacheService.getStorageStats();
        setStats(s);
    }, []);

    useEffect(() => {
        refreshStats();
        return audioCacheService.subscribe(() => {
            refreshStats();
        });
    }, [refreshStats]);

    useEffect(() => {
        setManagerReciterId(selectedAudioEdition);
    }, [selectedAudioEdition]);

    useEffect(() => {
        return () => {
            batchAbortRef.current?.abort();
            singleSurahAbortRef.current?.abort();
        };
    }, []);

    const showToastNotice = (msg: string) => {
        setStatusNotice(msg);
        setTimeout(() => setStatusNotice(null), 4000);
    };

    const handleToggleAutoCache = () => {
        const next = !autoCacheEnabled;
        audioCacheService.setAutoCacheEnabled(next);
        setAutoCacheEnabled(next);
    };

    const handleStartBatchDownload = async () => {
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
            showToastNotice('يرجى الاتصال بالإنترنت أولاً لتحميل التلاوات.');
            return;
        }
        batchAbortRef.current?.abort();
        const controller = new AbortController();
        batchAbortRef.current = controller;

        await audioCacheService.downloadAllSurahsForReciter(
            managerReciterId,
            (prog) => {
                setBatchProgress(prog);
            },
            controller.signal
        );
        await refreshStats();
    };

    const handleCancelBatchDownload = () => {
        batchAbortRef.current?.abort();
        batchAbortRef.current = null;
    };

    const handleDownloadSingleSurah = async (surahNumber: number) => {
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
            showToastNotice('يرجى الاتصال بالإنترنت أولاً لتحميل السورة.');
            return;
        }
        const reciter = ALL_AUDIO_EDITIONS.find(e => e.identifier === managerReciterId);
        if (!reciter) return;

        singleSurahAbortRef.current?.abort();
        const controller = new AbortController();
        singleSurahAbortRef.current = controller;
        setSingleSurahDownloading(surahNumber);
        setSingleSurahPct(0);

        const ok = await audioCacheService.downloadSurahForReciter(
            reciter,
            surahNumber,
            (pct) => setSingleSurahPct(pct),
            controller.signal
        );

        setSingleSurahDownloading(null);
        setSingleSurahPct(0);
        await refreshStats();
        if (ok) {
            const sMeta = QURAN_INDEX.find(s => s.number === surahNumber);
            showToastNotice(`تم حفظ ${sMeta?.name || 'السورة'} محلياً بنجاح.`);
        }
    };

    const handleDeleteReciterCache = async () => {
        await audioCacheService.clearReciterAudioCache(managerReciterId);
        setConfirmClearReciter(false);
        await refreshStats();
        showToastNotice('تم حذف التلاوات المحفوظة لهذا القارئ.');
    };

    const handleClearAllAudio = async () => {
        await audioCacheService.clearAllAudioCache();
        setConfirmClearAll(false);
        setBatchProgress(null);
        await refreshStats();
        showToastNotice('تم مسح جميع الملفات الصوتية المحفوظة وتفريغ مساحتها.');
    };

    const activeManagerReciter = ALL_AUDIO_EDITIONS.find(e => e.identifier === managerReciterId);
    const activeReciterStats = stats.byReciter[managerReciterId];
    const activeCompletedSurahs = activeReciterStats?.completedSurahsCount || 0;
    const activeReciterMb = activeReciterStats
        ? (activeReciterStats.bytes / (1024 * 1024)).toFixed(activeReciterStats.bytes < 1024 * 1024 ? 2 : 1)
        : '0';

    const filteredSurahs = QURAN_INDEX.filter(s =>
        !surahFilter.trim() ||
        s.name.includes(surahFilter.trim()) ||
        String(s.number) === surahFilter.trim()
    );

    const isBatchDownloading = batchProgress?.status === 'downloading';

    return (
        <div className="animate-fade-in space-y-8">
            {/* Section 1: Reciter Selection */}
            <section className="space-y-3">
                <div>
                    <h2 className="text-lg font-bold text-text-primary">١. اختيار القارئ المفضل</h2>
                    <p className="text-xs text-text-muted mt-0.5 leading-relaxed">
                        يُستخدم القارئ المختار لقراءة السور والصفحات، مع التبديل التلقائي لقارئ بديل (محمد أيوب) عند الاستماع لآية منفردة في نتائج البحث.
                    </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {ALL_AUDIO_EDITIONS.map((reciter) => {
                        const isSelected = selectedAudioEdition === reciter.identifier;
                        const isPrimaryDefault = reciter.identifier === DEFAULT_PRIMARY_AUDIO_EDITION;
                        const isSecondaryDefault = reciter.identifier === DEFAULT_SECONDARY_AUDIO_EDITION;
                        const cachedInfo = stats.byReciter[reciter.identifier];

                        const roleLabel = isPrimaryDefault
                            ? 'الافتراضي'
                            : isSecondaryDefault
                            ? 'البديل للبحث'
                            : reciter.playbackScope === 'surah'
                            ? 'سورة كاملة'
                            : 'آية بآية';

                        return (
                            <button
                                key={reciter.identifier}
                                type="button"
                                onClick={() => setSelectedAudioEdition(reciter.identifier)}
                                className={`min-h-[60px] p-3.5 rounded-xl border text-right transition-all flex items-center justify-between gap-2 cursor-pointer ${
                                    isSelected
                                        ? 'bg-surface border-primary ring-1 ring-primary/20'
                                        : 'bg-surface border-border-default hover:bg-surface-hover/50'
                                }`}
                            >
                                <div className="min-w-0">
                                    <div className="font-bold text-sm text-text-primary truncate">{reciter.name}</div>
                                    <div className="text-[11px] text-text-muted mt-0.5 flex items-center gap-1.5 flex-wrap">
                                        <span>{roleLabel}</span>
                                        {cachedInfo && cachedInfo.completedSurahsCount > 0 && (
                                            <>
                                                <span>·</span>
                                                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                                                    {cachedInfo.completedSurahsCount >= 114
                                                        ? 'محفوظ بالكامل'
                                                        : `محفوظ ${cachedInfo.completedSurahsCount} سورة`}
                                                </span>
                                            </>
                                        )}
                                    </div>
                                </div>
                                {isSelected && (
                                    <div className="w-5 h-5 rounded-full bg-primary text-white flex items-center justify-center shrink-0">
                                        <CheckIcon className="w-3 h-3" />
                                    </div>
                                )}
                            </button>
                        );
                    })}
                </div>
            </section>

            {/* Section 2: Auto-Save & Audio DSP */}
            <section className="space-y-3 pt-6 border-t border-border-default">
                <div>
                    <h2 className="text-lg font-bold text-text-primary">٢. الحفظ التلقائي وجودة الصوت</h2>
                    <p className="text-xs text-text-muted mt-0.5">تحكم في حفظ التلاوات تلقائياً على جهازك أو تعديل نقاء الصوت والصدى.</p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <button
                        type="button"
                        role="switch"
                        aria-checked={autoCacheEnabled}
                        onClick={handleToggleAutoCache}
                        className={`min-h-[64px] p-4 rounded-xl border text-right transition-all flex items-center justify-between gap-3 cursor-pointer ${
                            autoCacheEnabled
                                ? 'bg-surface border-primary/50 ring-1 ring-primary/15'
                                : 'bg-surface border-border-default hover:bg-surface-hover/50'
                        }`}
                    >
                        <div>
                            <div className="font-bold text-sm text-text-primary">حفظ التلاوة تلقائياً عند الاستماع لأول مرة</div>
                            <p className="text-xs text-text-muted mt-0.5 leading-relaxed">
                                تُحفظ السورة أو الآية محلياً أثناء الاستماع، فلا تُستهلك البيانات مجدداً وتعمل لاحقاً بدون إنترنت.
                            </p>
                        </div>
                        <div className={`relative inline-flex h-6 w-10 shrink-0 items-center rounded-full transition-colors ${autoCacheEnabled ? 'bg-primary' : 'bg-surface-hover border border-border-default'}`}>
                            <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${autoCacheEnabled ? '-translate-x-5' : '-translate-x-1'}`} />
                        </div>
                    </button>

                    <button
                        type="button"
                        onClick={() => setIsDspModalOpen(true)}
                        className="min-h-[64px] p-4 rounded-xl border border-border-default bg-surface hover:bg-surface-hover/60 text-right transition-all flex items-center justify-between gap-3 cursor-pointer"
                    >
                        <div>
                            <div className="font-bold text-sm text-text-primary">الهندسة الصوتية للتلاوة</div>
                            <p className="text-xs text-text-muted mt-0.5 leading-relaxed">
                                تحسين وضوح الصوت، الصدى الخفيف، ومستويات الترددات حسب راحتك.
                            </p>
                        </div>
                        <SparklesIcon className="w-5 h-5 text-primary shrink-0" />
                    </button>
                </div>
            </section>

            {/* Section 3: Offline Reciter Downloader & Audio Storage */}
            <section className="space-y-4 pt-6 border-t border-border-default">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                        <h2 className="text-lg font-bold text-text-primary">٣. تحميل المصحف وإدارة مساحة الصوتيات</h2>
                        <p className="text-xs text-text-muted mt-0.5">
                            حمّل القرآن كاملاً أو سوراً محددة لأي قارئ للاستماع بدون إنترنت، أو امسح المحفوظات لتفريغ الذاكرة.
                        </p>
                    </div>
                    <div className="text-xs font-bold text-text-secondary bg-surface-subtle border border-border-default px-3 py-2 rounded-xl shrink-0">
                        المساحة المستخدمة: <span dir="ltr" className="text-primary">{stats.totalMb} MB</span> · {stats.totalFiles} ملف
                    </div>
                </div>

                <div className="p-4 sm:p-5 rounded-2xl border border-border-default bg-surface-subtle/40 space-y-4">
                    {/* Reciter selector for offline download */}
                    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                        <div className="flex-1 space-y-1.5">
                            <label htmlFor="offline-reciter-select" className="text-xs font-bold text-text-secondary block">
                                القارئ المطلوب تحميله أو إدارته
                            </label>
                            <select
                                id="offline-reciter-select"
                                value={managerReciterId}
                                disabled={isBatchDownloading}
                                onChange={(e) => {
                                    setManagerReciterId(e.target.value);
                                    setConfirmClearReciter(false);
                                }}
                                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-surface border border-border-default text-sm font-semibold text-text-primary focus:outline-none focus:ring-2 focus:ring-primary"
                            >
                                {ALL_AUDIO_EDITIONS.map(ed => (
                                    <option key={ed.identifier} value={ed.identifier}>
                                        {ed.name} ({ed.playbackScope === 'surah' ? 'سورة كاملة' : 'آية بآية'})
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div className="text-xs text-text-secondary bg-surface border border-border-default rounded-xl px-3.5 py-2.5 flex items-center gap-2">
                            <span>المحفوظ لـ {activeManagerReciter?.name}:</span>
                            <strong className="text-primary">{activeCompletedSurahs} / ١١٤ سورة</strong>
                            {activeReciterStats && activeReciterStats.bytes > 0 && (
                                <span dir="ltr" className="text-text-muted">({activeReciterMb} MB)</span>
                            )}
                        </div>
                    </div>

                    {/* Batch download progress */}
                    {isBatchDownloading && batchProgress && (
                        <div className="p-3.5 rounded-xl bg-surface border border-primary/30 space-y-2">
                            <div className="flex items-center justify-between text-xs">
                                <span className="font-bold text-text-primary flex items-center gap-2">
                                    <SpinnerIcon className="w-4 h-4 text-primary" />
                                    <span>جاري تحميل {batchProgress.currentSurahName} ({batchProgress.completedSurahs} / ١١٤)</span>
                                </span>
                                <span dir="ltr" className="font-mono font-bold text-primary">{batchProgress.percent}%</span>
                            </div>
                            <div className="w-full h-2 bg-surface-subtle rounded-full overflow-hidden">
                                <div
                                    className="h-2 bg-primary transition-all duration-300 rounded-full"
                                    style={{ width: `${Math.max(2, batchProgress.percent)}%` }}
                                />
                            </div>
                            <div className="flex justify-end">
                                <button
                                    type="button"
                                    onClick={handleCancelBatchDownload}
                                    className="text-xs font-bold text-rose-600 hover:underline cursor-pointer"
                                >
                                    إيقاف مؤقت للتحميل
                                </button>
                            </div>
                        </div>
                    )}

                    {/* Action buttons row */}
                    <div className="flex flex-wrap items-center gap-2.5">
                        {!isBatchDownloading && activeCompletedSurahs < 114 && (
                            <button
                                type="button"
                                onClick={handleStartBatchDownload}
                                className="min-h-[44px] px-4 py-2 rounded-xl bg-primary text-white text-xs sm:text-sm font-bold hover:bg-primary-hover active:scale-95 transition-all cursor-pointer flex items-center gap-2"
                            >
                                <DownloadIcon className="w-4 h-4" />
                                <span>
                                    {activeCompletedSurahs > 0
                                        ? `استكمال تحميل المصحف كاملاً (${114 - activeCompletedSurahs} سورة متبقية)`
                                        : 'تحميل المصحف كاملاً (١١٤ سورة)'}
                                </span>
                            </button>
                        )}

                        {activeCompletedSurahs >= 114 && (
                            <span className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 text-xs sm:text-sm font-bold flex items-center gap-2">
                                <CheckIcon className="w-4 h-4" />
                                <span>المصحف كامل محفوظ بدون إنترنت لهذا القارئ</span>
                            </span>
                        )}

                        <button
                            type="button"
                            onClick={() => setShowSurahList(!showSurahList)}
                            className="min-h-[44px] px-4 py-2 rounded-xl border border-border-default bg-surface hover:bg-surface-hover text-xs sm:text-sm font-bold text-text-primary transition-colors cursor-pointer"
                        >
                            {showSurahList ? 'إخفاء قائمة السور' : 'تحميل سور محددة'}
                        </button>

                        {activeReciterStats && activeReciterStats.filesCount > 0 && !isBatchDownloading && (
                            confirmClearReciter ? (
                                <div className="flex items-center gap-1.5">
                                    <button
                                        type="button"
                                        onClick={handleDeleteReciterCache}
                                        className="min-h-[44px] px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 cursor-pointer"
                                    >
                                        تأكيد حذف هذا القارئ
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setConfirmClearReciter(false)}
                                        className="min-h-[44px] px-3 py-2 rounded-xl border border-border-default text-xs text-text-secondary cursor-pointer"
                                    >
                                        تراجع
                                    </button>
                                </div>
                            ) : (
                                <button
                                    type="button"
                                    onClick={() => setConfirmClearReciter(true)}
                                    className="min-h-[44px] px-3.5 py-2 rounded-xl border border-rose-500/35 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5"
                                >
                                    <TrashIcon className="w-4 h-4" />
                                    <span>حذف صوتيات القارئ</span>
                                </button>
                            )
                        )}
                    </div>

                    {/* Optional per-Surah selector */}
                    {showSurahList && (
                        <div className="pt-3 border-t border-border-subtle space-y-2.5 animate-fade-in">
                            <input
                                type="search"
                                value={surahFilter}
                                onChange={(e) => setSurahFilter(e.target.value)}
                                placeholder="ابحث باسم السورة أو رقمها (مثال: الكهف، ١٨)..."
                                className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-surface border border-border-default text-xs text-text-primary focus:outline-none focus:ring-2 focus:ring-primary"
                            />
                            <div className="max-h-60 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 pl-1">
                                {filteredSurahs.map((s) => {
                                    const isSurahCached = activeReciterStats?.surahNumbers.includes(s.number);
                                    const isDownloadingThis = singleSurahDownloading === s.number;
                                    return (
                                        <button
                                            key={s.number}
                                            type="button"
                                            disabled={isBatchDownloading || (singleSurahDownloading !== null && !isDownloadingThis)}
                                            onClick={() => !isSurahCached && handleDownloadSingleSurah(s.number)}
                                            className={`min-h-[42px] px-2.5 py-1.5 rounded-lg border text-right text-xs flex items-center justify-between gap-1.5 transition-colors ${
                                                isSurahCached
                                                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-bold cursor-default'
                                                    : 'bg-surface border-border-default hover:border-primary/50 text-text-primary cursor-pointer'
                                            }`}
                                        >
                                            <span className="truncate">{s.number}. {s.name}</span>
                                            {isDownloadingThis ? (
                                                <span dir="ltr" className="font-mono text-[10px] text-primary shrink-0">{singleSurahPct}%</span>
                                            ) : isSurahCached ? (
                                                <CheckIcon className="w-3.5 h-3.5 shrink-0" />
                                            ) : (
                                                <DownloadIcon className="w-3.5 h-3.5 text-text-muted shrink-0" />
                                            )}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    {/* Global clear all audio button */}
                    {stats.totalFiles > 0 && !isBatchDownloading && (
                        <div className="pt-3 border-t border-border-subtle flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs text-text-muted">هل تريد تفريغ مساحة الهاتف من جميع الملفات الصوتية؟</span>
                            {confirmClearAll ? (
                                <div className="flex items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={handleClearAllAudio}
                                        className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 cursor-pointer"
                                    >
                                        نعم، مسح كل الصوتيات
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setConfirmClearAll(false)}
                                        className="min-h-[40px] px-3 py-1.5 rounded-xl border border-border-default text-xs text-text-secondary cursor-pointer"
                                    >
                                        إلغاء
                                    </button>
                                </div>
                            ) : (
                                <button
                                    type="button"
                                    onClick={() => setConfirmClearAll(true)}
                                    className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-rose-500/35 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-xs font-bold cursor-pointer flex items-center gap-1.5"
                                >
                                    <TrashIcon className="w-4 h-4" />
                                    <span>مسح جميع الصوتيات المحفوظة</span>
                                </button>
                            )}
                        </div>
                    )}
                </div>

                {statusNotice && (
                    <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-xs font-semibold text-center">
                        {statusNotice}
                    </div>
                )}
            </section>

            <AudioDspModal isOpen={isDspModalOpen} onClose={() => setIsDspModalOpen(false)} />
        </div>
    );
};

export default AudioSettings;
