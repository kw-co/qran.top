import React, { useState, useEffect } from 'react';
import { TrashIcon, RefreshIcon, CheckIcon, BookOpenIcon, DownloadIcon } from '../icons';
import { useSettingsContext } from '../../contexts/SettingsContext';
import { idbGetCompressed, idbSetCompressed } from '../../utils/idb';
import { AUDIO_OFFLINE_CACHE_NAME } from '../../services/audioCacheService';

const DataAndStorageSettings: React.FC = () => {
    const {
        isMushafDownloaded,
        mushafCachedPagesCount,
        isDownloadingFonts,
        fontDownloadProgress,
        startFontDownload,
        cancelFontDownload,
        removeMushafFonts
    } = useSettingsContext();

    const [storageInfo, setStorageInfo] = useState<{ keysCount: number; estimatedKb: string; totalUsageMb?: string }>({ keysCount: 0, estimatedKb: '0' });
    const [statusMessage, setStatusMessage] = useState<string | null>(null);
    const [confirmReset, setConfirmReset] = useState(false);

    // Full offline Quran state
    const [isTextDownloaded, setIsTextDownloaded] = useState<boolean>(false);
    const [isDownloadingText, setIsDownloadingText] = useState<boolean>(false);
    const [textDownloadProgress, setTextDownloadProgress] = useState<number>(0);

    const checkOfflineTextStatus = async () => {
        try {
            const simple = await idbGetCompressed('edition_quran-simple-clean');
            const uthmani = await idbGetCompressed('edition_quran-uthmani-quran-academy');
            setIsTextDownloaded(Boolean(simple && uthmani && Array.isArray(simple) && Array.isArray(uthmani)));
        } catch {
            setIsTextDownloaded(false);
        }
    };

    const calculateStorage = async () => {
        try {
            let total = 0;
            const count = localStorage.length;
            for (let x = 0; x < count; x++) {
                const key = localStorage.key(x);
                if (key) {
                    const val = localStorage.getItem(key) || '';
                    total += key.length + val.length;
                }
            }
            const kb = (total / 1024).toFixed(1);
            let totalUsageMb: string | undefined;
            if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
                try {
                    const est = await navigator.storage.estimate();
                    if (typeof est.usage === 'number') {
                        totalUsageMb = (est.usage / (1024 * 1024)).toFixed(1);
                    }
                } catch {}
            }
            setStorageInfo({ keysCount: count, estimatedKb: kb, totalUsageMb });
        } catch {
            setStorageInfo({ keysCount: 0, estimatedKb: '0' });
        }
    };

    useEffect(() => {
        calculateStorage();
        checkOfflineTextStatus();
    }, []);

    const showNotification = (msg: string) => {
        setStatusMessage(msg);
        setTimeout(() => setStatusMessage(null), 4000);
    };

    const fetchEditionWithFallback = async (editionId: string) => {
        for (const url of [`./data/editions/${editionId}.json`, `https://api.alquran.cloud/v1/quran/${editionId}`]) {
            try {
                const res = await fetch(url);
                if (res.ok) {
                    const json = await res.json();
                    if (json?.data?.surahs) return json.data.surahs;
                }
            } catch {}
        }
        return null;
    };

    const handleDownloadAllQuranText = async () => {
        setIsDownloadingText(true);
        setTextDownloadProgress(15);
        try {
            const surahs1 = await fetchEditionWithFallback('quran-simple-clean');
            if (surahs1) {
                await idbSetCompressed('edition_quran-simple-clean', surahs1);
            }
            setTextDownloadProgress(65);

            const surahs2 = await fetchEditionWithFallback('quran-uthmani-quran-academy');
            if (surahs2) {
                await idbSetCompressed('edition_quran-uthmani-quran-academy', surahs2);
            }
            if (!surahs1 && !surahs2) {
                throw new Error('Failed to download editions');
            }
            setTextDownloadProgress(100);
            setIsTextDownloaded(true);
            showNotification('تم حفظ نصوص المصحف الشريف كاملاً للقراءة والبحث بدون إنترنت.');
        } catch {
            showNotification('تعذر تنزيل النصوص — يرجى التأكد من اتصال الإنترنت.');
        } finally {
            setIsDownloadingText(false);
        }
    };

    const handleDeleteFonts = async () => {
        await removeMushafFonts();
        await calculateStorage();
        showNotification('تم حذف صفحات مصحف المدينة المحفوظة وتفريغ مساحتها.');
    };

    const handleClearAppTempCache = async () => {
        try {
            const preserveKeys = [
                'qran_app_notebook',
                'qran_app_notebook_unified_items',
                'qran_app_collections',
                'qran_app_bookmarks',
                'theme',
                'qran_app_reading_history',
                'qran_app_build_version',
                'qran_offline_data_version',
                'qran_app_auto_cache_audio',
                'qran_app_audio_edition',
                'qran_ai_providers_v1',
                'qran_ai_providers_catalog_ver',
                'qran_gemini_api_key',
                'qran_gemini_model',
            ];
            const preserved: Record<string, string | null> = {};
            preserveKeys.forEach(k => { preserved[k] = localStorage.getItem(k); });

            // Preserve offline audio cache so user's saved recitations are NOT accidentally wiped here
            if ('caches' in window) {
                const keys = await caches.keys();
                for (const key of keys) {
                    if (key !== AUDIO_OFFLINE_CACHE_NAME) {
                        await caches.delete(key);
                    }
                }
            }

            localStorage.clear();
            preserveKeys.forEach(k => {
                const v = preserved[k];
                if (v !== null) localStorage.setItem(k, v);
            });

            await calculateStorage();
            showNotification('تم تفريغ الكاش المؤقت مع الحفاظ على الدفتر، التفضيلات، والتلاوات الصوتية المحفوظة.');
        } catch {}
    };

    const handleResetAllSettings = () => {
        try {
            const keysToRemove = [
                'qran_app_edition',
                'qran_app_font_size',
                'qran_app_font_style',
                'qran_app_audio_edition',
                'qran_app_browsing_mode',
                'qran_app_mushaf_type',
                'qran_app_word_click_behavior',
                'qran_app_enable_tajweed',
                'qran_app_downloading_fonts',
                'qran_app_hide_mushaf_frames',
                'qran_app_mushaf_frame_style',
                'qran_app_show_bottom_nav_bar',
            ];
            keysToRemove.forEach(k => localStorage.removeItem(k));
            window.location.reload();
        } catch {}
    };

    return (
        <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                    <h2 className="text-lg font-bold text-text-primary">١. النصوص والمصحف الورقي وتوفير الإنترنت</h2>
                    <p className="text-xs text-text-muted mt-0.5 leading-relaxed">
                        تُحمَّل النصوص الخفيفة أولاً تلقائياً، بينما صفحات المصحف الورقي تُحفظ فقط عند فتحها أو عند طلبك لتحميل المصحف كاملاً.
                    </p>
                </div>
                <div className="text-xs font-bold text-text-secondary bg-surface-subtle border border-border-default px-3 py-1.5 rounded-xl shrink-0">
                    التخزين الكلي: <span dir="ltr" className="text-primary">{storageInfo.totalUsageMb ? `${storageInfo.totalUsageMb} MB` : `${storageInfo.estimatedKb} KB`}</span>
                </div>
            </div>

            {/* Offline Texts & Fonts */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {/* Texts */}
                <div className="p-4 bg-surface rounded-xl border border-border-default flex flex-col justify-between gap-3">
                    <div className="space-y-1">
                        <div className="flex items-center gap-2 font-bold text-sm text-text-primary">
                            <BookOpenIcon className="w-4 h-4 text-primary shrink-0" />
                            <span>نصوص المصحف والبحث (تلقائي وأساسي)</span>
                        </div>
                        <p className="text-xs text-text-muted leading-relaxed">
                            ملفات نصية خفيفة تُحفظ تلقائياً أولاً لضمان القراءة والبحث بدون إنترنت.
                        </p>
                    </div>

                    {isDownloadingText ? (
                        <div className="space-y-1.5">
                            <div className="flex justify-between text-xs">
                                <span className="text-primary font-bold">جاري الحفظ...</span>
                                <span dir="ltr" className="font-mono font-bold text-primary">{textDownloadProgress}%</span>
                            </div>
                            <div className="w-full bg-border-subtle rounded-full h-1.5 overflow-hidden">
                                <div className="bg-primary h-1.5 transition-all" style={{ width: `${textDownloadProgress}%` }} />
                            </div>
                        </div>
                    ) : isTextDownloaded ? (
                        <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                            <CheckIcon className="w-4 h-4 shrink-0" />
                            <span>محفوظة وتعمل بدون إنترنت</span>
                        </div>
                    ) : (
                        <button
                            type="button"
                            onClick={handleDownloadAllQuranText}
                            className="min-h-[40px] w-full bg-primary text-white font-bold text-xs px-4 py-2 rounded-xl hover:bg-primary-hover transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                        >
                            <DownloadIcon className="w-4 h-4" />
                            <span>تنزيل نصوص المصحف</span>
                        </button>
                    )}
                </div>

                {/* Madinah Mushaf Fonts (On-demand or Full Download) */}
                <div className="p-4 bg-surface rounded-xl border border-border-default flex flex-col justify-between gap-3">
                    <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-sm text-text-primary">مصحف المدينة الورقي (٦٠٤ صفحة)</span>
                            {mushafCachedPagesCount > 0 && (
                                <span className="text-[11px] font-bold text-primary bg-primary/10 px-2 py-0.5 rounded-md">
                                    {mushafCachedPagesCount} / ٦٠٤
                                </span>
                            )}
                        </div>
                        <p className="text-xs text-text-muted leading-relaxed">
                            يُحفظ تلقائياً فقط للصفحات التي تتصفحها لتوفير بياناتك، أو يمكنك تحميله كاملاً (~١٨ ميجابايت).
                        </p>
                    </div>

                    {isDownloadingFonts ? (
                        <div className="space-y-1.5">
                            <div className="flex justify-between text-xs">
                                <span className="text-primary font-bold">جاري التحميل... {Math.max(0, fontDownloadProgress)}%</span>
                                <button type="button" onClick={cancelFontDownload} className="text-rose-500 hover:underline cursor-pointer">إلغاء</button>
                            </div>
                            <div className="w-full bg-border-subtle rounded-full h-1.5 overflow-hidden">
                                <div className="bg-primary h-1.5 transition-all" style={{ width: `${Math.max(0, fontDownloadProgress)}%` }} />
                            </div>
                        </div>
                    ) : isMushafDownloaded ? (
                        <div className="flex items-center justify-between text-xs">
                            <span className="text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1">
                                <CheckIcon className="w-4 h-4" /> المصحف كامل محفوظ بدون نت
                            </span>
                            <button type="button" onClick={handleDeleteFonts} className="text-rose-500 hover:underline font-bold cursor-pointer">
                                حذف الصفحات
                            </button>
                        </div>
                    ) : (
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={startFontDownload}
                                className="min-h-[40px] flex-1 bg-primary text-white font-bold text-xs px-4 py-2 rounded-xl hover:bg-primary-hover transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                            >
                                <DownloadIcon className="w-4 h-4" />
                                <span>تحميل مصحف المدينة كاملاً</span>
                            </button>
                            {mushafCachedPagesCount > 0 && (
                                <button
                                    type="button"
                                    onClick={handleDeleteFonts}
                                    className="min-h-[40px] px-3 py-2 rounded-xl border border-rose-500/35 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-xs font-bold cursor-pointer"
                                    title="حذف الصفحات المحفوظة"
                                >
                                    حذف
                                </button>
                            )}
                        </div>
                    )}
                </div>
            </div>

            {/* Maintenance actions */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                    type="button"
                    onClick={handleClearAppTempCache}
                    className="min-h-[56px] p-4 rounded-xl bg-surface border border-border-default hover:border-amber-500/50 text-right transition-all flex items-center justify-between gap-3 cursor-pointer"
                >
                    <div>
                        <div className="font-bold text-sm text-text-primary">تنظيف الملفات المؤقتة</div>
                        <div className="text-xs text-text-muted mt-0.5">مع الحفاظ على دفترك، مفضلتك، والتلاوات المحفوظة.</div>
                    </div>
                    <TrashIcon className="w-5 h-5 text-amber-600 shrink-0" />
                </button>

                <div className="min-h-[56px] p-4 rounded-xl bg-surface border border-border-default flex items-center justify-between gap-3">
                    <div>
                        <div className="font-bold text-sm text-text-primary">إعادة ضبط الإعدادات</div>
                        <div className="text-xs text-text-muted mt-0.5">استرجاع الخطوط والخيارات للوضع الأصلي.</div>
                    </div>
                    {confirmReset ? (
                        <div className="flex items-center gap-1.5 shrink-0">
                            <button
                                type="button"
                                onClick={handleResetAllSettings}
                                className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 cursor-pointer"
                            >
                                تأكيد
                            </button>
                            <button
                                type="button"
                                onClick={() => setConfirmReset(false)}
                                className="px-2.5 py-1.5 rounded-lg border border-border-default text-xs text-text-secondary cursor-pointer"
                            >
                                إلغاء
                            </button>
                        </div>
                    ) : (
                        <button
                            type="button"
                            onClick={() => setConfirmReset(true)}
                            className="p-2 rounded-lg text-rose-600 hover:bg-rose-500/10 cursor-pointer shrink-0"
                            title="إعادة ضبط الإعدادات"
                            aria-label="إعادة ضبط الإعدادات"
                        >
                            <RefreshIcon className="w-5 h-5" />
                        </button>
                    )}
                </div>
            </div>

            {statusMessage && (
                <div className="p-3 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 rounded-xl text-xs font-semibold flex items-center gap-2 justify-center border border-emerald-500/20">
                    <CheckIcon className="w-4 h-4 shrink-0" />
                    <span>{statusMessage}</span>
                </div>
            )}
        </div>
    );
};

export default DataAndStorageSettings;
