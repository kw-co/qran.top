import React from 'react';
import { useTheme, Theme, THEME_ORDER, THEME_DETAILS } from '../../hooks/useTheme';
import { useSettingsContext } from '../../contexts/SettingsContext';
import type { MushafFrameStyle } from '../../types';
import { CheckIcon } from '../icons';
import PWAInstallCard from '../PWAInstallButton';

const THEME_OPTIONS = THEME_ORDER.map(id => THEME_DETAILS[id]);

const FRAME_OPTIONS: { id: MushafFrameStyle; name: string; desc: string }[] = [
    { id: 'borderless', name: 'بدون إطار', desc: 'أكبر مساحة ممكنة للنص' },
    { id: 'minimal', name: 'إطار ناعم', desc: 'حدود بسيطة خفيفة' },
    { id: 'classic', name: 'إطار مذهب', desc: 'هامش مصحف تقليدي' },
    { id: 'ornate', name: 'إطار تراثي', desc: 'زوايا مقوسة كلاسيكية' },
];

const AppearanceSettings: React.FC = () => {
    const { theme, setTheme } = useTheme();
    const {
        mushafFrameStyle, setMushafFrameStyle,
        hideMushafFrames, setHideMushafFrames,
        showBottomNavBar, setShowBottomNavBar
    } = useSettingsContext();

    const handleSelectTheme = (themeId: Theme) => {
        setTheme(themeId);
    };

    return (
        <div className="animate-fade-in space-y-8">
            {/* Section 1: App Installation & Persistent Storage (PWA) */}
            <section className="space-y-3">
                <div>
                    <h2 className="text-lg font-bold text-text-primary">١. تثبيت التطبيق والذاكرة الدائمة</h2>
                    <p className="text-xs text-text-muted mt-0.5">
                        تثبيت التطبيق على جهازك يجعله يعمل كبرنامج مستقل ويحمي التلاوات المحفوظة من الحذف التلقائي.
                    </p>
                </div>
                <PWAInstallCard />
            </section>

            {/* Section 2: Color Themes */}
            <section className="space-y-3 pt-6 border-t border-border-default">
                <div>
                    <h2 className="text-lg font-bold text-text-primary">٢. ألوان التطبيق (٤ أنماط متناغمة)</h2>
                    <p className="text-xs text-text-muted mt-0.5">
                        أنماط مدروسة لراحة العين بترتيب متناوب (ليلي ← نهاري ← ليلي ← نهاري) وثلاثيات لونية متناغمة.
                    </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {THEME_OPTIONS.map((item) => {
                        const isCurrent = theme === item.id;
                        return (
                            <button
                                key={item.id}
                                type="button"
                                onClick={() => handleSelectTheme(item.id)}
                                className={`p-3.5 rounded-xl border text-right transition-all flex flex-col justify-between cursor-pointer ${
                                    isCurrent
                                        ? 'bg-surface border-primary ring-2 ring-primary/25'
                                        : 'bg-surface border-border-default hover:bg-surface-hover/50'
                                }`}
                            >
                                <div>
                                    <div className="flex items-center justify-between gap-2 w-full">
                                        <span className="font-bold text-sm text-text-primary">{item.shortName}</span>
                                        <div className="flex items-center gap-1.5 shrink-0">
                                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-surface-subtle text-text-muted border border-border-subtle">
                                                {item.modeLabel}
                                            </span>
                                            {isCurrent && <CheckIcon className="w-4 h-4 text-primary" />}
                                        </div>
                                    </div>
                                    <p className="text-xs text-text-muted mt-1 leading-relaxed">{item.desc}</p>
                                </div>

                                <div className="mt-3 space-y-2">
                                    {/* Miniature Quranic Preview */}
                                    <div
                                        className="p-2 rounded-lg text-center text-xs font-uthmani font-semibold border"
                                        style={{
                                            backgroundColor: item.surfaceColor,
                                            color: item.textColor,
                                            borderColor: item.isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.1)',
                                        }}
                                    >
                                        <span style={{ color: item.accentColor }}>﴿</span> الحَمْدُ لِلَّهِ <span style={{ color: item.accentColor }}>﴾</span>
                                    </div>
                                    {/* Sanzo Wada 3-Color Harmony Triad Swatches */}
                                    <div className="flex items-center justify-between text-[10px] text-text-muted" title={item.triadLabel}>
                                        <span className="truncate">{item.triadLabel}</span>
                                        <span className="inline-flex items-center gap-1 shrink-0 mr-1">
                                            <span className="w-3 h-3 rounded-full border border-black/15" style={{ backgroundColor: item.bgColor }} />
                                            <span className="w-3 h-3 rounded-full border border-black/15" style={{ backgroundColor: item.primaryColor }} />
                                            <span className="w-3 h-3 rounded-full border border-black/15" style={{ backgroundColor: item.accentColor }} />
                                        </span>
                                    </div>
                                </div>
                            </button>
                        );
                    })}
                </div>
            </section>

            {/* Section 3: Page Layout & Floating Navigation */}
            <section className="space-y-4 pt-6 border-t border-border-default">
                <div>
                    <h2 className="text-lg font-bold text-text-primary">٣. تخطيط الصفحة وشريط التنقل</h2>
                    <p className="text-xs text-text-muted mt-0.5">تحكم في شكل إطار المصحف ومساحة الهوامش.</p>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                    {FRAME_OPTIONS.map((item) => {
                        const isCurrent = (mushafFrameStyle || 'classic') === item.id;
                        return (
                            <button
                                key={item.id}
                                type="button"
                                onClick={() => setMushafFrameStyle(item.id)}
                                className={`p-3.5 rounded-xl border text-right transition-all flex flex-col justify-between cursor-pointer ${
                                    isCurrent
                                        ? 'bg-surface border-primary ring-1 ring-primary/20'
                                        : 'bg-surface border-border-default hover:bg-surface-hover/50'
                                }`}
                            >
                                <div>
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="font-bold text-sm text-text-primary">{item.name}</span>
                                        {isCurrent && <CheckIcon className="w-4 h-4 text-primary shrink-0" />}
                                    </div>
                                    <p className="text-[11px] text-text-muted mt-1">{item.desc}</p>
                                </div>
                                <div className="mt-3 pt-2 border-t border-border-subtle">
                                    <div className={`w-full py-1.5 px-2 text-center text-[11px] font-quran-title ${
                                        item.id === 'classic'
                                            ? 'border-2 border-accent/70 bg-accent/8 rounded'
                                            : item.id === 'minimal'
                                            ? 'border border-border-default bg-surface rounded-lg'
                                            : item.id === 'borderless'
                                            ? 'border-none bg-surface-subtle/50 rounded'
                                            : 'border-2 border-dashed border-accent/60 bg-accent/12 rounded-xl'
                                    }`}>
                                        ﴿ بِسۡمِ ٱللَّهِ ﴾
                                    </div>
                                </div>
                            </button>
                        );
                    })}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    <button
                        type="button"
                        role="switch"
                        aria-checked={hideMushafFrames}
                        onClick={() => setHideMushafFrames(!hideMushafFrames)}
                        className={`min-h-[56px] p-3.5 rounded-xl border text-right transition-all flex items-center justify-between gap-3 cursor-pointer ${
                            hideMushafFrames
                                ? 'bg-surface border-primary/50 ring-1 ring-primary/15'
                                : 'bg-surface border-border-default hover:bg-surface-hover/50'
                        }`}
                    >
                        <div>
                            <div className="font-bold text-sm text-text-primary">توسيع مساحة القراءة</div>
                            <p className="text-xs text-text-muted mt-0.5">تقليل الهوامش الجانبية وإخفاء البراويز لتكبير نص الآيات</p>
                        </div>
                        <div className={`relative inline-flex h-6 w-10 shrink-0 items-center rounded-full transition-colors ${hideMushafFrames ? 'bg-primary' : 'bg-surface-hover border border-border-default'}`}>
                            <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${hideMushafFrames ? '-translate-x-5' : '-translate-x-1'}`} />
                        </div>
                    </button>

                    <button
                        type="button"
                        role="switch"
                        aria-checked={showBottomNavBar}
                        onClick={() => setShowBottomNavBar(!showBottomNavBar)}
                        className={`min-h-[56px] p-3.5 rounded-xl border text-right transition-all flex items-center justify-between gap-3 cursor-pointer ${
                            showBottomNavBar
                                ? 'bg-surface border-primary/50 ring-1 ring-primary/15'
                                : 'bg-surface border-border-default hover:bg-surface-hover/50'
                        }`}
                    >
                        <div>
                            <div className="font-bold text-sm text-text-primary">شريط التنقل السريع السفلي</div>
                            <p className="text-xs text-text-muted mt-0.5">شريط منبثق أسفل الشاشة للتبديل السريع (يختفي تلقائياً أثناء الاستماع)</p>
                        </div>
                        <div className={`relative inline-flex h-6 w-10 shrink-0 items-center rounded-full transition-colors ${showBottomNavBar ? 'bg-primary' : 'bg-surface-hover border border-border-default'}`}>
                            <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${showBottomNavBar ? '-translate-x-5' : '-translate-x-1'}`} />
                        </div>
                    </button>
                </div>
            </section>
        </div>
    );
};

export default AppearanceSettings;
