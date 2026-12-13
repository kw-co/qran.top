import React from 'react';
import { useTheme, Theme } from '../../hooks/useTheme';
import { useSettingsContext } from '../../contexts/SettingsContext';
import type { MushafFrameStyle } from '../../types';
import { CheckIcon } from '../icons';
import PWAInstallCard from '../PWAInstallButton';

const THEME_OPTIONS: { id: Theme; name: string; desc: string; bgClass: string; textClass: string }[] = [
    { id: 'light', name: 'ورقي دافئ', desc: 'مريح للقراءة النهارية', bgClass: 'bg-[#FAF7F2]', textClass: 'text-[#2A2521]' },
    { id: 'dark', name: 'كحلي ليلي', desc: 'مهدئ في الإضاءة الخافتة', bgClass: 'bg-[#0F172A]', textClass: 'text-[#F8FAFC]' },
    { id: 'duha', name: 'أكاديمي ناصع', desc: 'أبيض بتباين واضح', bgClass: 'bg-[#F8FAFC]', textClass: 'text-[#0F172A]' },
    { id: 'isha', name: 'زيتي ليلي', desc: 'داكن هادئ للعين', bgClass: 'bg-[#0B130E]', textClass: 'text-[#ECFDF5]' },
];

const FRAME_OPTIONS: { id: MushafFrameStyle; name: string; desc: string }[] = [
    { id: 'borderless', name: 'بدون إطار', desc: 'أكبر مساحة ممكنة للنص' },
    { id: 'minimal', name: 'إطار ناعم', desc: 'حدود بسيطة خفيفة' },
    { id: 'classic', name: 'إطار مذهب', desc: 'هامش مصحف تقليدي' },
    { id: 'ornate', name: 'إطار تراثي', desc: 'زوايا مقوسة كلاسيكية' },
];

const AppearanceSettings: React.FC = () => {
    const { theme } = useTheme();
    const {
        mushafFrameStyle, setMushafFrameStyle,
        hideMushafFrames, setHideMushafFrames,
        showBottomNavBar, setShowBottomNavBar
    } = useSettingsContext();

    const handleSelectTheme = (themeId: Theme) => {
        try {
            localStorage.setItem('theme', themeId);
            const themeClassesToRemove = ['dark', 'theme-light', 'theme-dark', 'theme-duha', 'theme-isha'];
            document.documentElement.classList.remove(...themeClassesToRemove);
            document.documentElement.classList.add(`theme-${themeId}`);
            if (themeId === 'dark' || themeId === 'isha') {
                document.documentElement.classList.add('dark');
            }
            window.dispatchEvent(new Event('storage'));
            window.location.reload();
        } catch {}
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
                    <h2 className="text-lg font-bold text-text-primary">٢. ألوان التطبيق</h2>
                    <p className="text-xs text-text-muted mt-0.5">اختر المظهر النهاري أو الليلي الأنسب لإضاءة المكان.</p>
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
                                        ? 'bg-surface border-primary ring-1 ring-primary/20'
                                        : 'bg-surface border-border-default hover:bg-surface-hover/50'
                                }`}
                            >
                                <div className="flex items-center justify-between gap-2 w-full">
                                    <span className="font-bold text-sm text-text-primary">{item.name}</span>
                                    {isCurrent && <CheckIcon className="w-4 h-4 text-primary shrink-0" />}
                                </div>
                                <p className="text-xs text-text-muted mt-1">{item.desc}</p>
                                <div className={`mt-3 p-2 rounded-lg text-center text-xs font-semibold ${item.bgClass} ${item.textClass} border border-black/10`}>
                                    ﴿ الحَمْدُ لِلَّهِ ﴾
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
                                            ? 'border-2 border-amber-600/70 bg-amber-500/5 rounded'
                                            : item.id === 'minimal'
                                            ? 'border border-border-default bg-surface rounded-lg'
                                            : item.id === 'borderless'
                                            ? 'border-none bg-surface-subtle/50 rounded'
                                            : 'border-2 border-dashed border-amber-700/60 bg-amber-500/10 rounded-xl'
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
