import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useSettingsContext } from '../../contexts/SettingsContext';
import { ALL_AUDIO_EDITIONS, DEFAULT_PRIMARY_AUDIO_EDITION } from '../../data/audioEditions';
import { QURAN_INDEX } from '../../quranIndex';
import { CheckIcon, DownloadIcon, TrashIcon, SpinnerIcon, SparklesIcon, SpeakerWaveIcon } from '../icons';
import { AudioDspModal } from '../AudioDspModal';
import {
    audioCacheService,
    AudioStorageStats,
    ReciterBatchProgress,
} from '../../services/audioCacheService';

function formatBytesLabel(bytes: number): string {
    if (!bytes || bytes <= 0) return '0 KB';
    if (bytes < 1024 * 1024) {
        return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    }
    return `${(bytes / (1024 * 1024)).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}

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
    const [managerReciterId, setManagerReciterId] = useState<string>(() =>
        ALL_AUDIO_EDITIONS.some(e => e.identifier === selectedAudioEdition)
            ? selectedAudioEdition
            : DEFAULT_PRIMARY_AUDIO_EDITION
    );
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
        if (ALL_AUDIO_EDITIONS.some(e => e.identifier === selectedAudioEdition)) {
            setManagerReciterId(selectedAudioEdition);
        }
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
            showToastNotice(`تم حفظ ${sMeta?.name || 'السورة'} في مكتبتك المحلية.`);
        }
    };

    const handleDeleteSingleSurah = async (surahNumber: number) => {
        await audioCacheService.clearSurahAudioCache(managerReciterId, surahNumber);
        await refreshStats();
        const sMeta = QURAN_INDEX.find(s => s.number === surahNumber);
        showToastNotice(`تم حذف ملفات ${sMeta?.name || 'السورة'} من المكتبة.`);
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

    const activeManagerReciter = ALL_AUDIO_EDITIONS.find(e => e.identifier === managerReciterId) || ALL_AUDIO_EDITIONS[0];
    const activeReciterStats = stats.byReciter[managerReciterId];
    const activeCompletedSurahs = activeReciterStats?.completedSurahsCount || 0;
    const savedSurahNumbers = activeReciterStats?.surahNumbers || [];
    const activeReciterSizeLabel = activeReciterStats ? formatBytesLabel(activeReciterStats.bytes) : '0 KB';

    const filteredSurahs = QURAN_INDEX.filter(s =>
        !surahFilter.trim() ||
        s.name.includes(surahFilter.trim()) ||
        String(s.number) === surahFilter.trim()
    );

    const isBatchDownloading = batchProgress?.status === 'downloading';

    return (
        <div className="animate-fade-in space-y-8">
            {/* Section 1: Reciter Selection (2 reciters only) */}
            <section className="space-y-3">
                <div>
                    <h2 className="text-lg font-bold text-text-primary">١. القارئ المفضل وطريقة التلاوة</h2>
                    <p className="text-xs text-text-muted mt-0.5 leading-relaxed">
                        قراءة السور والمصحف تستخدم القارئ المختار، بينما الاستماع لآية منفردة من نتائج البحث يستخدم تلقائياً نظام الآية بآية (محمد أيوب).
                    </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {ALL_AUDIO_EDITIONS.map((reciter) => {
                        const isSelected = selectedAudioEdition === reciter.identifier;
                        const isSurahMode = reciter.playbackScope === 'surah';
                        const cachedInfo = stats.byReciter[reciter.identifier];

                        return (
                            <button
                                key={reciter.identifier}
                                type="button"
                                onClick={() => setSelectedAudioEdition(reciter.identifier)}
                                className={`min-h-[76px] p-4 rounded-xl border text-right transition-all flex items-start justify-between gap-2.5 cursor-pointer ${
                                    isSelected
                                        ? 'bg-surface border-primary ring-1 ring-primary/25'
                                        : 'bg-surface border-border-default hover:bg-surface-hover/50'
                                }`}
                            >
                                <div className="min-w-0 space-y-1">
                                    <div className="flex items-center gap-2">
                                        <span className="font-bold text-sm text-text-primary">{reciter.name}</span>
                                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                                            isSurahMode
                                                ? 'bg-primary/10 text-primary'
                                                : 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
                                        }`}>
                                            {isSurahMode ? 'سورة كاملة' : 'آية بآية للبحث'}
                                        </span>
                                    </div>
                                    <p className="text-[11px] text-text-muted leading-relaxed">
                                        {isSurahMode
                                            ? 'يحمّل ملف السورة مرة واحدة ويبقى محفوظاً لتقليل استهلاك الإنترنت.'
                                            : 'آيات منفصلة مثالية للبحث والتلاوة المتقطعة.'}
                                    </p>
                                    {cachedInfo && cachedInfo.filesCount > 0 && (
                                        <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">
                                            {cachedInfo.completedSurahsCount >= 114
                                                ? 'المصحف كاملاً محفوظ في المكتبة'
                                                : isSurahMode
                                                ? `محفوظ ${cachedInfo.completedSurahsCount} سورة (${formatBytesLabel(cachedInfo.bytes)})`
                                                : `محفوظ ${cachedInfo.filesCount} مقطع آية (${formatBytesLabel(cachedInfo.bytes)})`}
                                        </div>
                                    )}
                                </div>
                                {isSelected && (
                                    <div className="w-5 h-5 rounded-full bg-primary text-white flex items-center justify-center shrink-0 mt-0.5">
                                        <CheckIcon className="w-3 h-3" />
                                    </div>
                                )}
                            </button>
                        );
                    })}
                </div>
            </section>

            {/* Section 2: Storage Freedom & Audio DSP */}
            <section className="space-y-3 pt-6 border-t border-border-default">
                <div>
                    <h2 className="text-lg font-bold text-text-primary">٢. التحكم في حفظ الإنترنت والصوت</h2>
                    <p className="text-xs text-text-muted mt-0.5">
                        اختر بين الحفظ التلقائي للاستماع بدون إنترنت لاحقاً، أو الاستماع المباشر دون تخزين على الذاكرة.
                    </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <button
                        type="button"
                        role="switch"
                        aria-checked={autoCacheEnabled}
                        onClick={handleToggleAutoCache}
                        className={`min-h-[68px] p-4 rounded-xl border text-right transition-all flex items-center justify-between gap-3 cursor-pointer ${
                            autoCacheEnabled
                                ? 'bg-surface border-primary/50 ring-1 ring-primary/15'
                                : 'bg-surface border-border-default hover:bg-surface-hover/50'
                        }`}
                    >
                        <div>
                            <div className="font-bold text-sm text-text-primary">
                                {autoCacheEnabled ? 'حفظ التلاوة تلقائياً في المكتبة' : 'الاستماع أونلاين فقط (بدون حفظ تلقائي)'}
                            </div>
                            <p className="text-xs text-text-muted mt-0.5 leading-relaxed">
                                {autoCacheEnabled
                                    ? 'عند قراءة أي سورة لأول مرة تُخزّن محلياً وتبقى معك حتى بعد تحديثات البرنامج.'
                                    : 'يتم البث من الإنترنت دون استهلاك مساحة الهاتف، ويمكنك حفظ أي سورة يدوياً.'}
                            </p>
                        </div>
                        <div className={`relative inline-flex h-6 w-10 shrink-0 items-center rounded-full transition-colors ${autoCacheEnabled ? 'bg-primary' : 'bg-surface-hover border border-border-default'}`}>
                            <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${autoCacheEnabled ? '-translate-x-5' : '-translate-x-1'}`} />
                        </div>
                    </button>

                    <button
                        type="button"
                        onClick={() => setIsDspModalOpen(true)}
                        className="min-h-[68px] p-4 rounded-xl border border-border-default bg-surface hover:bg-surface-hover/60 text-right transition-all flex items-center justify-between gap-3 cursor-pointer"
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

            {/* Section 3: Persistent Audio Library & Downloader */}
            <section className="space-y-4 pt-6 border-t border-border-default">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                        <h2 className="text-lg font-bold text-text-primary">٣. المكتبة الصوتية المحفوظة</h2>
                        <p className="text-xs text-text-muted mt-0.5">
                            جميع التلاوات المحفوظة تبقى ثابتة في مكتبة التطبيق حتى بعد التحديثات، ويمكنك حذف أي سورة أو تحميل المزيد متى شئت.
                        </p>
                    </div>
                    <div className="text-xs font-bold text-text-secondary bg-surface-subtle border border-border-default px-3 py-2 rounded-xl shrink-0">
                        إجمالي المكتبة: <span dir="ltr" className="text-primary">{stats.totalMb} MB</span> · {stats.totalFiles} ملف
                    </div>
                </div>

                <div className="p-4 sm:p-5 rounded-2xl border border-border-default bg-surface-subtle/40 space-y-4">
                    {/* Two-reciter switcher tabs for managing library */}
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                            {ALL_AUDIO_EDITIONS.map(ed => {
                                const isActiveTab = managerReciterId === ed.identifier;
                                const count = stats.byReciter[ed.identifier]?.surahNumbers.length || 0;
                                return (
                                    <button
                                        key={ed.identifier}
                                        type="button"
                                        disabled={isBatchDownloading}
                                        onClick={() => {
                                            setManagerReciterId(ed.identifier);
                                            setConfirmClearReciter(false);
                                        }}
                                        className={`min-h-[42px] px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 border ${
                                            isActiveTab
                                                ? 'bg-primary text-white border-primary shadow-xs'
                                                : 'bg-surface border-border-default text-text-secondary hover:text-text-primary'
                                        }`}
                                    >
                                        <SpeakerWaveIcon className="w-3.5 h-3.5" />
                                        <span>{ed.name}</span>
                                        {count > 0 && (
                                            <span className={`px-1.5 py-0.2 rounded-md text-[10px] font-mono ${
                                                isActiveTab ? 'bg-white/20 text-white' : 'bg-surface-subtle text-text-muted'
                                            }`}>
                                                {count}
                                            </span>
                                        )}
                                    </button>
                                );
                            })}
                        </div>

                        <div className="text-xs text-text-secondary bg-surface border border-border-default rounded-xl px-3.5 py-2 flex items-center gap-2">
                            <span>مكتبة {activeManagerReciter.name}:</span>
                            <strong className="text-primary">{activeCompletedSurahs} / ١١٤ سورة</strong>
                            {activeReciterStats && activeReciterStats.bytes > 0 && (
                                <span dir="ltr" className="text-text-muted">({activeReciterSizeLabel})</span>
                            )}
                        </div>
                    </div>

                    {/* Currently Saved Surahs List (User's Offline Library) */}
                    <div className="space-y-2">
                        <div className="flex items-center justify-between">
                            <h3 className="text-xs font-bold text-text-secondary">
                                السور المحفوظة حالياً على جهازك ({savedSurahNumbers.length})
                            </h3>
                        </div>

                        {savedSurahNumbers.length === 0 ? (
                            <div className="p-4 rounded-xl bg-surface border border-dashed border-border-default text-center text-xs text-text-muted leading-relaxed">
                                لا توجد سور محفوظة لـ {activeManagerReciter.name} بعد.
                                <br />
                                عند تشغيل أي سورة (أو تحميلها أدناه) ستظهر هنا للتحكم فيها وحذفها في أي وقت.
                            </div>
                        ) : (
                            <div className="max-h-56 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pl-1">
                                {savedSurahNumbers.map(surahNum => {
                                    const sMeta = QURAN_INDEX.find(s => s.number === surahNum);
                                    const sBytes = activeReciterStats?.surahBytes[surahNum] || 0;
                                    return (
                                        <div
                                            key={surahNum}
                                            className="px-3 py-2 rounded-xl bg-surface border border-emerald-500/30 flex items-center justify-between gap-2"
                                        >
                                            <div className="min-w-0">
                                                <div className="text-xs font-bold text-text-primary truncate">
                                                    {surahNum}. {sMeta?.name || `سورة ${surahNum}`}
                                                </div>
                                                <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1.5">
                                                    <span>محفوظة بدون نت</span>
                                                    <span>·</span>
                                                    <span dir="ltr" className="font-mono text-text-muted">{formatBytesLabel(sBytes)}</span>
                                                </div>
                                            </div>
                                            <button
                                                type="button"
                                                disabled={isBatchDownloading}
                                                onClick={() => handleDeleteSingleSurah(surahNum)}
                                                className="w-8 h-8 rounded-lg text-rose-500 hover:bg-rose-500/10 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                                                title={`حذف ${sMeta?.name || 'السورة'}`}
                                                aria-label={`حذف ${sMeta?.name || 'السورة'}`}
                                            >
                                                <TrashIcon className="w-4 h-4" />
                                            </button>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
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
                    <div className="flex flex-wrap items-center gap-2.5 pt-1">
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
                            {showSurahList ? 'إخفاء قائمة السور' : 'تحميل أو حذف سور محددة'}
                        </button>

                        {activeReciterStats && activeReciterStats.filesCount > 0 && !isBatchDownloading && (
                            confirmClearReciter ? (
                                <div className="flex items-center gap-1.5">
                                    <button
                                        type="button"
                                        onClick={handleDeleteReciterCache}
                                        className="min-h-[44px] px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 cursor-pointer"
                                    >
                                        تأكيد حذف صوتيات القارئ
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
                                    <span>حذف مكتبة القارئ</span>
                                </button>
                            )
                        )}
                    </div>

                    {/* All-114 Surahs Picker */}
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
                                    const isSurahCached = savedSurahNumbers.includes(s.number);
                                    const isDownloadingThis = singleSurahDownloading === s.number;
                                    return (
                                        <button
                                            key={s.number}
                                            type="button"
                                            disabled={isBatchDownloading || (singleSurahDownloading !== null && !isDownloadingThis)}
                                            onClick={() =>
                                                isSurahCached
                                                    ? handleDeleteSingleSurah(s.number)
                                                    : handleDownloadSingleSurah(s.number)
                                            }
                                            title={isSurahCached ? 'اضغط لحذف السورة من المكتبة' : 'اضغط لتحميل السورة محلياً'}
                                            className={`min-h-[42px] px-2.5 py-1.5 rounded-lg border text-right text-xs flex items-center justify-between gap-1.5 transition-colors cursor-pointer ${
                                                isSurahCached
                                                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-bold hover:border-rose-400 hover:text-rose-600'
                                                    : 'bg-surface border-border-default hover:border-primary/50 text-text-primary'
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
