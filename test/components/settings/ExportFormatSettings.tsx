import React, { useState, useEffect, useMemo } from 'react';
import { CheckIcon, RefreshIcon, CopyIcon } from '../icons';
import { safeLocalStorage } from '../../utils/storage';
import { useSettingsContext } from '../../contexts/SettingsContext';
import { formatAyahForCopy, formatMultipleAyahsForCopy } from '../../utils/text';
import type { CopyTextFormat, CopyCitationFormat, CopyMultiFormat } from '../../types';

const EXPORT_TEMPLATE_KEY = 'qran_app_export_template';

const DEFAULT_EXPORT_TEMPLATE = `ملخص البحث عن: "{{query}}"
- عدد الآيات المطابقة: {{ayah_count}}
- إجمالي التكرارات: {{general_occurrences}}
- المطابقات التامة: {{exact_occurrences}}
- خيار التطابق: {{exact_match_status}}

====================================

{{#results}}
"{{ayah_text}}" (سورة {{surah_name}} - الآية {{ayah_number_in_surah}})

---

{{/results}}
`;

const SAMPLE_SINGLE_AYAH = {
    text: 'وَقُل رَّبِّ زِدْنِي عِلْمًا',
    surahName: 'طه',
    surahNumber: 20,
    ayahNumber: 114
};

const SAMPLE_MULTI_AYAHS = [
    { text: 'قُلْ هُوَ اللَّهُ أَحَدٌ', surahName: 'الإخلاص', surahNumber: 112, ayahNumber: 1 },
    { text: 'اللَّهُ الصَّمَدُ', surahName: 'الإخلاص', surahNumber: 112, ayahNumber: 2 },
    { text: 'لَمْ يَلِدْ وَلَمْ يُولَدْ', surahName: 'الإخلاص', surahNumber: 112, ayahNumber: 3 },
    { text: 'وَلَمْ يَكُن لَّهُ كُفُوًا أَحَدٌ', surahName: 'الإخلاص', surahNumber: 112, ayahNumber: 4 },
];

const ExportFormatSettings: React.FC = () => {
    const {
        copyTextFormat,
        setCopyTextFormat,
        copyCitationFormat,
        setCopyCitationFormat,
        copyMultiFormat,
        setCopyMultiFormat,
        fontStyle
    } = useSettingsContext();

    const [template, setTemplate] = useState(DEFAULT_EXPORT_TEMPLATE);
    const [saveSuccess, setSaveSuccess] = useState(false);
    const [confirmResetTemplate, setConfirmResetTemplate] = useState(false);
    const [singleCopied, setSingleCopied] = useState(false);
    const [multiCopied, setMultiCopied] = useState(false);

    useEffect(() => {
        const savedTemplate = safeLocalStorage.getItem(EXPORT_TEMPLATE_KEY);
        if (savedTemplate) {
            setTemplate(savedTemplate);
        }
    }, []);

    const handleSave = () => {
        safeLocalStorage.setItem(EXPORT_TEMPLATE_KEY, template);
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 2500);
    };

    const handleReset = () => {
        setTemplate(DEFAULT_EXPORT_TEMPLATE);
        safeLocalStorage.setItem(EXPORT_TEMPLATE_KEY, DEFAULT_EXPORT_TEMPLATE);
        setConfirmResetTemplate(false);
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 2000);
    };

    const singlePreviewText = useMemo(() => {
        return formatAyahForCopy({
            ayahText: SAMPLE_SINGLE_AYAH.text,
            surahName: SAMPLE_SINGLE_AYAH.surahName,
            surahNumber: SAMPLE_SINGLE_AYAH.surahNumber,
            ayahNumber: SAMPLE_SINGLE_AYAH.ayahNumber,
            textFormat: copyTextFormat,
            citationFormat: copyCitationFormat,
            fontStyle
        });
    }, [copyTextFormat, copyCitationFormat, fontStyle]);

    const multiPreviewText = useMemo(() => {
        return formatMultipleAyahsForCopy(SAMPLE_MULTI_AYAHS, {
            textFormat: copyTextFormat,
            citationFormat: copyCitationFormat,
            multiFormat: copyMultiFormat,
            fontStyle
        });
    }, [copyTextFormat, copyCitationFormat, copyMultiFormat, fontStyle]);

    const handleCopySinglePreview = () => {
        navigator.clipboard.writeText(singlePreviewText).then(() => {
            setSingleCopied(true);
            setTimeout(() => setSingleCopied(false), 2000);
        });
    };

    const handleCopyMultiPreview = () => {
        navigator.clipboard.writeText(multiPreviewText).then(() => {
            setMultiCopied(true);
            setTimeout(() => setMultiCopied(false), 2000);
        });
    };

    return (
        <div className="space-y-5">
            <div>
                <h2 className="text-lg font-bold text-text-primary">٣. تنسيق نسخ الآيات والمشاركة</h2>
                <p className="text-xs text-text-muted mt-0.5 leading-relaxed">
                    حدد شكل النص والتوثيق عند نسخ الآيات للمشاركة في الملاحظات أو تطبيقات التواصل.
                </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-4 bg-surface-subtle/50 rounded-2xl border border-border-default">
                <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-text-secondary">التشكيل والرسم</label>
                    <select
                        value={copyTextFormat}
                        onChange={(e) => setCopyTextFormat(e.target.value as CopyTextFormat)}
                        className="w-full min-h-[42px] px-3 py-2 bg-surface border border-border-default rounded-xl text-text-primary focus:outline-none focus:ring-2 focus:ring-primary text-xs sm:text-sm"
                    >
                        <option value="clean">بدون تشكيل (مناسب للتعليقات)</option>
                        <option value="tashkeel">إملائي بالتشكيل</option>
                        <option value="current_view">حسب العرض الحالي</option>
                    </select>
                </div>

                <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-text-secondary">توثيق الآية المفردة</label>
                    <select
                        value={copyCitationFormat}
                        onChange={(e) => setCopyCitationFormat(e.target.value as CopyCitationFormat)}
                        className="w-full min-h-[42px] px-3 py-2 bg-surface border border-border-default rounded-xl text-text-primary focus:outline-none focus:ring-2 focus:ring-primary text-xs sm:text-sm"
                    >
                        <option value="none">نص الآية فقط</option>
                        <option value="number_only">مع رقم الآية: (١١٤)</option>
                        <option value="short">مختصر: (طه: ١١٤)</option>
                        <option value="long">مفصل: (سورة طه - الآية ١١٤)</option>
                        <option value="quran_brackets">أقواس قرآنية: ﴿ النص ﴾</option>
                        <option value="quran_brackets_with_ref">أقواس مع المرجع: ﴿ النص ﴾ (طه: ١١٤)</option>
                    </select>
                </div>

                <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-text-secondary">تنسيق نسخ أكثر من آية</label>
                    <select
                        value={copyMultiFormat || 'numbers_as_separators'}
                        onChange={(e) => setCopyMultiFormat(e.target.value as CopyMultiFormat)}
                        className="w-full min-h-[42px] px-3 py-2 bg-surface border border-border-default rounded-xl text-text-primary focus:outline-none focus:ring-2 focus:ring-primary text-xs sm:text-sm"
                    >
                        <option value="numbers_as_separators">فواصل بأرقام الآيات</option>
                        <option value="consecutive_with_surah">متتالي مع اسم السورة بالنهاية</option>
                        <option value="separated">كل آية في سطر منفصل</option>
                        <option value="plain_continuous">نص متواصل بدون أرقام</option>
                    </select>
                </div>
            </div>

            {/* Compact Previews */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-surface border border-border-default space-y-2.5">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-text-secondary">معاينة آية مفردة · {singlePreviewText.length} حرف</span>
                        <button
                            type="button"
                            onClick={handleCopySinglePreview}
                            className="flex items-center gap-1 px-2.5 py-1 text-xs font-bold bg-primary/10 hover:bg-primary/20 text-primary rounded-lg transition-colors cursor-pointer"
                        >
                            {singleCopied ? <CheckIcon className="w-3.5 h-3.5 text-emerald-600" /> : <CopyIcon className="w-3.5 h-3.5" />}
                            <span>{singleCopied ? 'تم النسخ' : 'تجربة'}</span>
                        </button>
                    </div>
                    <div className="p-3 bg-surface-subtle/60 rounded-lg text-xs sm:text-sm text-text-primary select-all whitespace-pre-wrap leading-relaxed">
                        {singlePreviewText}
                    </div>
                </div>

                <div className="p-4 rounded-xl bg-surface border border-border-default space-y-2.5">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-text-secondary">معاينة النسخ المتعدد · {multiPreviewText.length} حرف</span>
                        <button
                            type="button"
                            onClick={handleCopyMultiPreview}
                            className="flex items-center gap-1 px-2.5 py-1 text-xs font-bold bg-primary/10 hover:bg-primary/20 text-primary rounded-lg transition-colors cursor-pointer"
                        >
                            {multiCopied ? <CheckIcon className="w-3.5 h-3.5 text-emerald-600" /> : <CopyIcon className="w-3.5 h-3.5" />}
                            <span>{multiCopied ? 'تم النسخ' : 'تجربة'}</span>
                        </button>
                    </div>
                    <div className="p-3 bg-surface-subtle/60 rounded-lg text-xs sm:text-sm text-text-primary select-all whitespace-pre-wrap leading-relaxed">
                        {multiPreviewText}
                    </div>
                </div>
            </div>

            {/* Collapsible Advanced Search Export Template */}
            <details className="rounded-xl border border-border-default bg-surface-subtle/30 p-4">
                <summary className="cursor-pointer font-bold text-xs sm:text-sm text-text-primary select-none">
                    تخصيص قالب تصدير نتائج البحث (خيارات متقدمة)
                </summary>
                <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="space-y-3">
                        <textarea
                            id="export-template-editor"
                            name="exportTemplate"
                            value={template}
                            onChange={(e) => setTemplate(e.target.value)}
                            className="w-full h-56 p-3 font-mono text-xs border border-border-default rounded-xl bg-surface focus:outline-none focus:ring-2 focus:ring-primary text-text-primary"
                            dir="ltr"
                            aria-label="محرر قالب التصدير"
                        />
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={handleSave}
                                className="flex-1 min-h-[40px] flex items-center justify-center gap-1.5 px-4 py-2 bg-emerald-600 text-white font-bold rounded-xl hover:bg-emerald-700 transition-colors cursor-pointer text-xs"
                            >
                                <CheckIcon className="w-4 h-4" />
                                <span>حفظ القالب</span>
                            </button>
                            {confirmResetTemplate ? (
                                <button
                                    type="button"
                                    onClick={handleReset}
                                    className="min-h-[40px] px-3.5 py-2 bg-rose-600 text-white font-bold rounded-xl hover:bg-rose-700 text-xs cursor-pointer"
                                >
                                    تأكيد الإرجاع
                                </button>
                            ) : (
                                <button
                                    type="button"
                                    onClick={() => setConfirmResetTemplate(true)}
                                    className="min-h-[40px] flex items-center justify-center gap-1.5 px-4 py-2 border border-border-default bg-surface hover:bg-surface-hover text-text-secondary font-bold rounded-xl transition-colors cursor-pointer text-xs"
                                >
                                    <RefreshIcon className="w-4 h-4" />
                                    <span>افتراضي</span>
                                </button>
                            )}
                        </div>
                        {saveSuccess && (
                            <p className="text-emerald-600 dark:text-emerald-400 text-xs font-bold text-center">
                                تم تحديث قالب التصدير بنجاح.
                            </p>
                        )}
                    </div>

                    <div className="p-4 bg-surface rounded-xl border border-border-default text-xs text-text-secondary space-y-3">
                        <div className="font-bold text-text-primary">المتغيرات المتاحة</div>
                        <ul className="list-disc pr-4 space-y-1">
                            <li><code dir="ltr" className="text-primary font-mono">{`{{query}}`}</code> كلمة البحث</li>
                            <li><code dir="ltr" className="text-primary font-mono">{`{{ayah_count}}`}</code> عدد الآيات</li>
                            <li><code dir="ltr" className="text-primary font-mono">{`{{general_occurrences}}`}</code> إجمالي التكرارات</li>
                            <li><code dir="ltr" className="text-primary font-mono">{`{{#results}} ... {{/results}}`}</code> تكرار لكل آية</li>
                            <li><code dir="ltr" className="text-primary font-mono">{`{{ayah_text}}`}</code>، <code dir="ltr" className="text-primary font-mono">{`{{surah_name}}`}</code>، <code dir="ltr" className="text-primary font-mono">{`{{ayah_number_in_surah}}`}</code></li>
                        </ul>
                    </div>
                </div>
            </details>
        </div>
    );
};

export default ExportFormatSettings;
