import React from 'react';
import { useSettingsContext } from '../../contexts/SettingsContext';
import type { FontSize, WordClickBehavior } from '../../types';
import { CheckIcon, DownloadIcon } from '../icons';
import { renderWordWithNoorani } from '../../utils/nooraniHighlight';
import { useJummalEngine } from '../../utils/jummalLoader';

const FONT_SIZES: { id: FontSize; label: string; px: string }[] = [
    { id: 'xs', label: 'صغير جداً', px: '16px' },
    { id: 'sm', label: 'صغير', px: '20px' },
    { id: 'md', label: 'متوسط', px: '24px' },
    { id: 'lg', label: 'كبير', px: '28px' },
    { id: 'xl', label: 'كبير جداً', px: '32px' },
    { id: 'xxl', label: 'ضخم', px: '40px' },
];

interface SwitchRowProps {
    id: string;
    checked: boolean;
    onChange: () => void;
    title: string;
    subtitle?: string;
}

const SwitchRow: React.FC<SwitchRowProps> = ({ id, checked, onChange, title, subtitle }) => (
    <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={id}
        onClick={onChange}
        className={`w-full min-h-[54px] p-3.5 rounded-xl border text-right transition-all flex items-center justify-between gap-3 cursor-pointer select-none ${
            checked
                ? 'bg-surface border-primary/50 ring-1 ring-primary/15'
                : 'bg-surface border-border-default hover:bg-surface-hover/50'
        }`}
    >
        <div className="min-w-0">
            <div id={id} className="font-bold text-sm text-text-primary">{title}</div>
            {subtitle && <p className="text-xs text-text-muted mt-0.5 leading-relaxed">{subtitle}</p>}
        </div>

        <div
            aria-hidden="true"
            className={`relative inline-flex h-6 w-10 shrink-0 items-center rounded-full transition-colors ${
                checked ? 'bg-primary' : 'bg-surface-hover border border-border-default'
            }`}
        >
            <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                    checked ? '-translate-x-5' : '-translate-x-1'
                }`}
            />
        </div>
    </button>
);

const ReadingSettings: React.FC = () => {
    const {
        fontSize, setFontSize,
        fontStyle, setFontStyle,
        setSelectedEdition,
        enableTajweed, setEnableTajweed,
        enableWordAudio, setEnableWordAudio,
        wordClickBehavior, setWordClickBehavior,
        enableMorphology, setEnableMorphology,
        showMuqattaatInSearch, setShowMuqattaatInSearch,
        highlightHaMeem, setHighlightHaMeem,
        highlightNoorani, setHighlightNoorani,
        highlightNooraniIncludeWaw, setHighlightNooraniIncludeWaw,
        highlightNooraniIncludeTaaMarbuta, setHighlightNooraniIncludeTaaMarbuta,
        fontDownloadProgress,
        isDownloadingFonts,
        isMushafDownloaded,
        startFontDownload,
        cancelFontDownload,
        removeMushafFonts,
        setMushafType,
        ayahHighlightDuration, setAyahHighlightDuration,
        enableJummal, setEnableJummal,
        showJummal, setShowJummal,
        jummalMethod, setJummalMethod
    } = useSettingsContext();

    const jummalEngine = useJummalEngine(enableJummal && showJummal);
    const isUthmaniSelected = fontStyle === 'uthmani';
    const isMadinahSelected = fontStyle === 'mushaf';

    return (
        <div className="animate-fade-in space-y-8">
            {/* Section 1: Mushaf Mode & Font Size */}
            <section className="space-y-4">
                <div>
                    <h2 className="text-lg font-bold text-text-primary">١. نوع المصحف وحجم الخط</h2>
                    <p className="text-xs text-text-muted mt-0.5">اختر شكل عرض السور وحجم الخط المناسب لعينك.</p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <button
                        type="button"
                        onClick={() => {
                            setFontStyle('uthmani');
                            setSelectedEdition('quran-uthmani-quran-academy');
                        }}
                        className={`p-4 rounded-xl border text-right transition-all flex flex-col justify-between cursor-pointer ${
                            isUthmaniSelected
                                ? 'bg-surface border-primary ring-1 ring-primary/20'
                                : 'bg-surface border-border-default hover:bg-surface-hover/50'
                        }`}
                    >
                        <div className="flex items-start justify-between gap-2 w-full">
                            <div>
                                <div className="font-bold text-sm text-text-primary">الرسم العثماني التفاعلي</div>
                                <p className="text-xs text-text-muted mt-1 leading-relaxed">
                                    بالتشكيل الكامل وعلامات الوقف، يدعم تكبير الخط والتجويد والضغط على الكلمات.
                                </p>
                            </div>
                            {isUthmaniSelected && (
                                <span className="w-5 h-5 rounded-full bg-primary text-white flex items-center justify-center shrink-0">
                                    <CheckIcon className="w-3 h-3" />
                                </span>
                            )}
                        </div>
                    </button>

                    <div
                        onClick={() => {
                            if (isDownloadingFonts) return;
                            setMushafType('madinah');
                            setFontStyle('mushaf');
                            setSelectedEdition('quran-uthmani-quran-academy');
                        }}
                        className={`p-4 rounded-xl border text-right transition-all flex flex-col justify-between ${
                            isDownloadingFonts ? 'cursor-default opacity-85' : 'cursor-pointer'
                        } ${
                            isMadinahSelected
                                ? 'bg-surface border-primary ring-1 ring-primary/20'
                                : 'bg-surface border-border-default hover:bg-surface-hover/50'
                        }`}
                    >
                        <div className="flex items-start justify-between gap-2 w-full">
                            <div>
                                <div className="font-bold text-sm text-text-primary">مصحف المدينة المنورة (٦٠٤ صفحة)</div>
                                <p className="text-xs text-text-muted mt-1 leading-relaxed">
                                    مطابق تماماً لصفحات المصحف المطبوع بأرقام الصفحات والأجزاء.
                                </p>
                            </div>
                            {isMadinahSelected && (
                                <span className="w-5 h-5 rounded-full bg-primary text-white flex items-center justify-center shrink-0">
                                    <CheckIcon className="w-3 h-3" />
                                </span>
                            )}
                        </div>

                        <div className="mt-3 pt-2.5 border-t border-border-subtle flex items-center justify-between text-xs" onClick={(e) => e.stopPropagation()}>
                            {!isMushafDownloaded && !isDownloadingFonts && (
                                <button
                                    type="button"
                                    onClick={() => startFontDownload()}
                                    className="w-full min-h-[38px] rounded-lg bg-primary/10 hover:bg-primary/20 text-primary font-bold text-xs transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                                >
                                    <DownloadIcon className="w-3.5 h-3.5" />
                                    <span>تحميل الصفحات للقراءة بدون إنترنت</span>
                                </button>
                            )}
                            {isMushafDownloaded && (
                                <div className="flex items-center justify-between w-full text-xs">
                                    <span className="text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1">
                                        <CheckIcon className="w-3.5 h-3.5" /> محفوظ بدون إنترنت
                                    </span>
                                    <div className="flex items-center gap-2">
                                        <button type="button" onClick={() => startFontDownload()} className="text-primary hover:underline cursor-pointer">تحديث</button>
                                        <span className="text-text-muted">·</span>
                                        <button type="button" onClick={() => removeMushafFonts()} className="text-red-500 hover:underline cursor-pointer">حذف</button>
                                    </div>
                                </div>
                            )}
                            {isDownloadingFonts && (
                                <div className="w-full space-y-1.5">
                                    <div className="flex justify-between items-center text-xs">
                                        <span className="text-primary font-bold">جاري التحميل... {Math.max(0, fontDownloadProgress)}%</span>
                                        <button type="button" onClick={() => cancelFontDownload()} className="text-red-500 hover:underline cursor-pointer">إلغاء</button>
                                    </div>
                                    <div className="w-full bg-border-subtle rounded-full h-1.5 overflow-hidden">
                                        <div className="bg-primary h-1.5 transition-all duration-300" style={{ width: `${Math.max(0, fontDownloadProgress)}%` }} />
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                </div>

                {/* Font size buttons */}
                <div className="space-y-2.5 pt-1">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-text-secondary">حجم الخط</span>
                        <span className="text-xs text-text-muted">
                            {FONT_SIZES.find(s => s.id === fontSize)?.label} · {FONT_SIZES.find(s => s.id === fontSize)?.px}
                        </span>
                    </div>
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                        {FONT_SIZES.map((size) => (
                            <button
                                key={size.id}
                                type="button"
                                onClick={() => setFontSize(size.id)}
                                className={`min-h-[46px] py-2 px-2 rounded-xl border text-center transition-all cursor-pointer text-xs ${
                                    fontSize === size.id
                                        ? 'bg-primary text-white border-primary font-bold shadow-xs'
                                        : 'bg-surface text-text-primary border-border-default hover:border-primary/40'
                                }`}
                            >
                                <div>{size.label}</div>
                                <div className="opacity-75 text-[10px] mt-0.5" dir="ltr">{size.px}</div>
                            </button>
                        ))}
                    </div>

                    {/* Live Preview */}
                    <div className="p-4 bg-surface-subtle/60 rounded-xl border border-border-default text-center">
                        <p className={`text-text-primary leading-loose font-quran-uthmani transition-all text-${fontSize}`}>
                            {highlightNoorani ? (
                                <>
                                    ﴿ {renderWordWithNoorani('أَلَمْ', true, 'noorani-letter-highlight', highlightNooraniIncludeWaw, highlightNooraniIncludeTaaMarbuta)} {renderWordWithNoorani('نَشْرَحْ', true, 'noorani-letter-highlight', highlightNooraniIncludeWaw, highlightNooraniIncludeTaaMarbuta)} {renderWordWithNoorani('لَكَ', true, 'noorani-letter-highlight', highlightNooraniIncludeWaw, highlightNooraniIncludeTaaMarbuta)} {renderWordWithNoorani('صَدْرَكَ', true, 'noorani-letter-highlight', highlightNooraniIncludeWaw, highlightNooraniIncludeTaaMarbuta)} ﴾
                                </>
                            ) : (
                                '﴿ أَلَمْ نَشْرَحْ لَكَ صَدْرَكَ ۝ وَوَضَعْنَا عَنكَ وِزْرَكَ ﴾'
                            )}
                        </p>
                        {highlightHaMeem && !highlightNoorani && (
                            <p className={`mt-2 pt-2 border-t border-border-subtle text-text-primary leading-loose font-quran-uthmani text-${fontSize}`}>
                                ﴿ <span className="text-amber-600 dark:text-amber-400 font-bold">حـٓمٓ</span> ۝ تَنزِيلُ ٱلۡكِتَٰبِ ﴾
                            </p>
                        )}
                        {enableJummal && showJummal && jummalEngine && (
                            <div className="mt-3 pt-3 border-t border-border-subtle flex flex-wrap items-end justify-center gap-3" dir="rtl">
                                {['بِسْمِ', 'ٱللَّهِ', 'ٱلرَّحْمَٰنِ', 'ٱلرَّحِيمِ'].map((w, idx) => {
                                    const wJummal = jummalEngine.calculateWordJummal(w, jummalMethod);
                                    return (
                                        <span key={idx} className="inline-flex flex-col items-center">
                                            <span className="font-quran-uthmani text-lg text-text-primary">{w}</span>
                                            <span className="text-[11px] font-mono font-bold text-emerald-700 dark:text-emerald-300">
                                                {wJummal.total}
                                            </span>
                                        </span>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </div>
            </section>

            {/* Section 2: Colors & Quranic Highlights */}
            <section className="space-y-3 pt-6 border-t border-border-default">
                <div>
                    <h2 className="text-lg font-bold text-text-primary">٢. تلوين النص وحساب الجُمَّل</h2>
                    <p className="text-xs text-text-muted mt-0.5">إظهار ألوان التجويد أو تمييز الحروف والأرقام الحسابية أثناء القراءة.</p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    <SwitchRow
                        id="switch-tajweed"
                        title="التجويد الملون"
                        subtitle="تلوين أحكام التجويد والمدود داخل الآيات"
                        checked={enableTajweed}
                        onChange={() => setEnableTajweed(!enableTajweed)}
                    />

                    <SwitchRow
                        id="switch-ha-meem"
                        title="تمييز الحرفين (حم)"
                        subtitle="تلوين حروف حـم بلون واضح لتسهيل تتبعها"
                        checked={highlightHaMeem}
                        onChange={() => setHighlightHaMeem(!highlightHaMeem)}
                    />
                </div>

                {/* Noorani Highlight + Sub-options */}
                <div className="space-y-2">
                    <SwitchRow
                        id="switch-noorani-letters"
                        title="تمييز الأحرف النورانية (١٤ حرفاً)"
                        subtitle="تلوين أحرف الفواتح باللون الذهبي داخل النص العثماني"
                        checked={highlightNoorani}
                        onChange={() => setHighlightNoorani(!highlightNoorani)}
                    />
                    {highlightNoorani && (
                        <div className="mr-4 pr-3 border-r-2 border-amber-400/50 grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <SwitchRow
                                id="switch-noorani-waw"
                                title="تضمين حرف الواو (و)"
                                checked={highlightNooraniIncludeWaw}
                                onChange={() => setHighlightNooraniIncludeWaw(!highlightNooraniIncludeWaw)}
                            />
                            <SwitchRow
                                id="switch-noorani-taa"
                                title="تضمين التاء المربوطة (ة)"
                                checked={highlightNooraniIncludeTaaMarbuta}
                                onChange={() => setHighlightNooraniIncludeTaaMarbuta(!highlightNooraniIncludeTaaMarbuta)}
                            />
                        </div>
                    )}
                </div>

                {/* Jummal Master Toggle + Sub-options */}
                <div className="space-y-2">
                    <SwitchRow
                        id="switch-enable-jummal"
                        title="تفعيل نظام الجُمَّل والحسابات الرقمية"
                        subtitle="إظهار أدوات حساب الجُمَّل (الشرقي والغربي وزيتونة) في البحث وصفحات السور — إيقافه يجعل التطبيق أخف وأسرع"
                        checked={enableJummal}
                        onChange={() => setEnableJummal(!enableJummal)}
                    />
                    {enableJummal && (
                        <div className="mr-4 pr-3 border-r-2 border-emerald-500/40 space-y-2">
                            <SwitchRow
                                id="switch-show-jummal"
                                title="عرض قيم حساب الجُمَّل تحت الكلمات"
                                subtitle="يُظهر القيمة العددية لكل كلمة ومجموع الآية تلقائياً في الخط العثماني"
                                checked={showJummal}
                                onChange={() => {
                                    const next = !showJummal;
                                    setShowJummal(next);
                                    if (next && fontStyle !== 'uthmani') {
                                        setFontStyle('uthmani');
                                        setSelectedEdition('quran-uthmani-quran-academy');
                                    }
                                }}
                            />
                            {showJummal && (
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                    {[
                                        { id: 'eastern' as const, title: 'الجُمَّل الشرقي', sub: 'الترتيب المشرقي القياسي' },
                                        { id: 'western' as const, title: 'الجُمَّل الغربي', sub: 'الترتيب المغربي والأندلسي' },
                                        { id: 'zaytouna' as const, title: 'منهج زيتونة', sub: 'شرقي ثم غربي من آية النور' },
                                    ].map((opt) => (
                                        <button
                                            key={opt.id}
                                            type="button"
                                            onClick={() => setJummalMethod(opt.id)}
                                            className={`p-3 rounded-xl border text-right transition-all flex items-center justify-between cursor-pointer ${
                                                jummalMethod === opt.id
                                                    ? 'bg-emerald-500/10 border-emerald-500/50 text-text-primary'
                                                    : 'bg-surface border-border-default hover:bg-surface-hover/50'
                                            }`}
                                        >
                                            <div>
                                                <div className="font-bold text-xs text-text-primary">{opt.title}</div>
                                                <div className="text-[11px] text-text-muted mt-0.5">{opt.sub}</div>
                                            </div>
                                            {jummalMethod === opt.id && <CheckIcon className="w-4 h-4 text-emerald-600 shrink-0" />}
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </section>

            {/* Section 3: Interaction & Search Helpers */}
            <section className="space-y-4 pt-6 border-t border-border-default">
                <div>
                    <h2 className="text-lg font-bold text-text-primary">٣. التفاعل مع الكلمات والبحث</h2>
                    <p className="text-xs text-text-muted mt-0.5">حدد ما يحدث عند الضغط على أي كلمة أو عند الانتقال إلى آية.</p>
                </div>

                <div className="space-y-2">
                    <span className="text-xs font-bold text-text-secondary block">عند الضغط على كلمة في الآية</span>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        {[
                            { id: 'auto' as WordClickBehavior, label: 'تلقائي', desc: 'بحث في الإملائي، وقائمة خيارات في المصحف' },
                            { id: 'direct_search' as WordClickBehavior, label: 'بحث فوري', desc: 'فتح جميع مواضع الكلمة مباشرة' },
                            { id: 'show_menu' as WordClickBehavior, label: 'قائمة الخيارات', desc: 'إظهار خيارات البحث والإعراب والاستماع' },
                        ].map((item) => (
                            <button
                                key={item.id}
                                type="button"
                                onClick={() => setWordClickBehavior(item.id)}
                                className={`min-h-[54px] p-3.5 rounded-xl border text-right transition-all flex items-center justify-between gap-2 cursor-pointer ${
                                    wordClickBehavior === item.id
                                        ? 'bg-surface border-primary ring-1 ring-primary/20'
                                        : 'bg-surface border-border-default hover:bg-surface-hover/50'
                                }`}
                            >
                                <div>
                                    <div className="font-bold text-sm text-text-primary">{item.label}</div>
                                    <div className="text-[11px] text-text-muted mt-0.5">{item.desc}</div>
                                </div>
                                {wordClickBehavior === item.id && <CheckIcon className="w-4 h-4 text-primary shrink-0" />}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="space-y-2">
                    <span className="text-xs font-bold text-text-secondary block">مدة تمييز الآية عند الانتقال إليها</span>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        {[
                            { id: '3s' as const, label: '٣ ثوانٍ', desc: 'إزالة التظليل سريعاً بعد الانتقال' },
                            { id: '5s' as const, label: '٥ ثوانٍ (موصى به)', desc: 'وقت مريح لتحديد الآية ثم يزول تلقائياً' },
                            { id: 'permanent' as const, label: 'تظليل مستمر', desc: 'تبقى الآية مميزة حتى تختار آية غيرها' },
                        ].map((item) => (
                            <button
                                key={item.id}
                                type="button"
                                onClick={() => setAyahHighlightDuration(item.id)}
                                className={`min-h-[54px] p-3.5 rounded-xl border text-right transition-all flex items-center justify-between gap-2 cursor-pointer ${
                                    ayahHighlightDuration === item.id
                                        ? 'bg-surface border-primary ring-1 ring-primary/20'
                                        : 'bg-surface border-border-default hover:bg-surface-hover/50'
                                }`}
                            >
                                <div>
                                    <div className="font-bold text-sm text-text-primary">{item.label}</div>
                                    <div className="text-[11px] text-text-muted mt-0.5">{item.desc}</div>
                                </div>
                                {ayahHighlightDuration === item.id && <CheckIcon className="w-4 h-4 text-primary shrink-0" />}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-1">
                    <SwitchRow
                        id="switch-word-audio"
                        title="نطق الكلمة عند الضغط"
                        subtitle="تشغيل نطق الكلمة منفردة فور لمسها"
                        checked={enableWordAudio}
                        onChange={() => setEnableWordAudio(!enableWordAudio)}
                    />
                    <SwitchRow
                        id="switch-morphology"
                        title="الجذر والإعراب"
                        subtitle="إظهار الجذر والتحليل الصرفي للكلمة"
                        checked={enableMorphology}
                        onChange={() => setEnableMorphology(!enableMorphology)}
                    />
                    <SwitchRow
                        id="switch-muqattaat"
                        title="فواتح السور بالبحث"
                        subtitle="عرض الحروف المقطعة بجانب نتائج البحث"
                        checked={showMuqattaatInSearch}
                        onChange={() => setShowMuqattaatInSearch(!showMuqattaatInSearch)}
                    />
                </div>
            </section>
        </div>
    );
};

export default ReadingSettings;
