import React, { useState, useEffect, useMemo } from 'react';
import type { Ayah, SurahReference } from '../types';
import SurahListItem from './SurahListItem';
import {
  ClearIcon,
  SearchIcon,
  CopyIcon,
  CheckIcon,
  SparklesIcon,
  ArrowLeftIcon,
  PlayIcon,
  PauseIcon,
} from './icons';
import { useSettingsContext } from '../contexts/SettingsContext';
import { useResearchData } from '../hooks/useResearchData';
import { normalizeArabicText, formatSurahNameForDisplay, normalizeDigits } from '../utils/text';
import type { PageMetadata } from '../data/madinahPagesData';
import type { SajdahInfo } from '../data/quranSymbolsData';

interface HomeTabBundleData {
  allPages: PageMetadata[];
  allSajdahs: SajdahInfo[];
  sajdahDuaa: {
    primary: string;
    primarySource: string;
    secondary: string;
    secondarySource: string;
    ruling: string;
  };
  juzNames: Record<number, { title: string; commonName: string; summary: string }>;
  juzPageRanges: Record<number, { madinahStart: number; madinahEnd: number; surahs: string[] }>;
}
import {
  UnifiedPageBadge,
  UnifiedJuzBadge,
  UnifiedHizbBadge,
  UnifiedPageIcon,
  UnifiedJuzIcon,
  UnifiedHizbIcon,
  UnifiedAyahIcon,
} from './QuranUnifiedBadges';

interface HomeViewProps {
  surahList: SurahReference[];
  juzList: { number: number; startAyah: number; startSurah: number; startSurahName: string }[];
  hizbList: { number: number; startAyah: number; startSurah: number; startSurahName: string }[];
  onStartPlayback?: (ayahs: Ayah[], audioEditionIdentifier: string, startIndex?: number, options?: any) => void;
  onPlayPause?: () => void;
  activeJuzNumber?: number | null;
  activeHizbNumber?: number | null;
  isAudioPlaying?: boolean;
  isAudioLoading?: boolean;
}

type ActiveTab = 'surahs' | 'pages' | 'juz' | 'hizbs' | 'symbols';

// Stop/Waqf and notation symbols dictionary
const QURAN_NOTATION_SIGNS = [
  {
    symbol: 'م',
    name: 'الوقف اللازم',
    meaning: 'يلزم الوقف عنده قطعا للبس المعنى، وإذا وصل القارئ يوهم معنى غير مراد.',
    example: '﴿إِنَّمَا يَسْتَجِيبُ الَّذِينَ يَسْمَعُونَ ۘ وَالْمَوْتَىٰ يَبْعَثُهُمُ اللَّهُ﴾ [الأنعام: 36]'
  },
  {
    symbol: 'لا',
    name: 'الوقف الممنوع',
    meaning: 'يمنع الوقف عليه لأن ما بعده متصل بما قبله لفظاً ومعنى، فلا يحسن الوقف إلا إذا كان رأس آية.',
    example: '﴿الَّذِينَ تَتَوَفَّاهُمُ الْمَلَائِكَةُ طَيِّبِينَ ۙ يَقُولُونَ سَلَامٌ عَلَيْكُمُ﴾ [النحل: 32]'
  },
  {
    symbol: 'ج',
    name: 'الوقف الجائز',
    meaning: 'يجوز الوقف والوصل باستواء الطرفين، ولا يترتب على أحدهما فساد في المعنى.',
    example: '﴿نَحْنُ نَقُصُّ عَلَيْكَ نَبَأَهُم بِالْحَقِّ ۚ إِنَّهُمْ فِتْيَةٌ آمَنُوا بِرَبِّهِمْ﴾ [الكهف: 13]'
  },
  {
    symbol: 'صلى',
    name: 'الوصل أولى مع جواز الوقف',
    meaning: 'يجوز الوقف مع كون الاستمرار في القراءة والوصل أتم وأولى لمعنى الآية.',
    example: '﴿وَإِن يَمْسَسْكَ اللَّهُ بِضُرٍّ فَلَا كَاشِفَ لَهُ إِلَّا هُوَ ۖ وَإِن يَمْسَسْكَ بِخَيْرٍ﴾ [الأنعام: 17]'
  },
  {
    symbol: 'قلى',
    name: 'الوقف أولى مع جواز الوصل',
    meaning: 'يجوز الوصل مع كون الوقف أتم وأظهر للتمام، وهو أولى.',
    example: '﴿قُل رَّبِّي أَعْلَمُ بِعِدَّتِهِم مَّا يَعْلَمُهُمْ إِلَّا قَلِيلٌ ۗ فَلَا تُمَارِ فِيهِمْ﴾ [الكهف: 22]'
  },
  {
    symbol: '∴ ∴',
    name: 'تعانق الوقف (المراقبة)',
    meaning: 'نقطتان ثلاثيتان؛ إذا وُقف على الموضع الأول امتنع الوقف على الموضع الثاني، والعكس بالعكس.',
    example: '﴿ذَٰلِكَ الْكِتَابُ لَا رَيْبَ ۛ فِيهِ ۛ هُدًى لِّلْمُتَّقِينَ﴾ [البقرة: 2]'
  },
  {
    symbol: '۞',
    name: 'علامة الحزب وأرباعه',
    meaning: 'تشير إلى بداية الحزب الجديد أو ربع الحزب أو نصفه أو ثلاثة أرباعه (240 ربعاً في القرآن).',
    example: 'توضع في حاشية الآية أو مطلعها للإشارة لمقدار التقسيم القرآني.'
  },
  {
    symbol: '۩',
    name: 'علامة سجدة التلاوة',
    meaning: 'توضع عند ختام الآية التي فيها أمر بالسجود أو خضوع الخلائق لله تعالى، ويُسن عندها السجود.',
    example: 'تكررت في المصحف الشريف 15 مرة في 14 سورة كريمة.'
  }
];

const HomeView: React.FC<HomeViewProps> = ({
  surahList,
  juzList,
  hizbList,
  onStartPlayback,
  onPlayPause,
  activeJuzNumber,
  activeHizbNumber,
  isAudioPlaying,
  isAudioLoading,
}) => {
  const [activeTab, setActiveTab] = useState<ActiveTab>('surahs');
  const [searchFilter, setSearchFilter] = useState('');
  
  // Pages Tab Filter States
  const [pageSearchQuery, setPageSearchQuery] = useState('');
  const [pageQuickFilter, setPageQuickFilter] = useState<'all' | 'sajdah' | 'juz_start'>('all');
  
  // Duaa copy state
  const [copiedDuaaPrimary, setCopiedDuaaPrimary] = useState(false);
  const [copiedDuaaSecondary, setCopiedDuaaSecondary] = useState(false);

  const { setFontStyle, setSelectedEdition, selectedAudioEdition } = useSettingsContext();
  const researchData = useResearchData();
  const [tabBundleData, setTabBundleData] = useState<HomeTabBundleData | null>(null);

  const handlePlayJuz = (juzNumber: number) => {
    if (activeJuzNumber === juzNumber && onPlayPause) {
      onPlayPause();
      return;
    }
    if (onStartPlayback) {
      onStartPlayback([], selectedAudioEdition, 0, {
        targetJuzNumber: juzNumber,
        resetRepeat: true,
      });
    }
  };

  const handlePlayHizb = (hizbNumber: number) => {
    if (activeHizbNumber === hizbNumber && onPlayPause) {
      onPlayPause();
      return;
    }
    if (onStartPlayback) {
      onStartPlayback([], selectedAudioEdition, 0, {
        targetHizbNumber: hizbNumber,
        resetRepeat: true,
      });
    }
  };

  useEffect(() => {
    if (activeTab !== 'pages' && activeTab !== 'juz' && activeTab !== 'symbols') return;
    if (tabBundleData) return;
    let isMounted = true;
    Promise.all([
      import('../data/madinahPagesData'),
      import('../data/quranSymbolsData'),
    ]).then(([pagesMod, symbolsMod]) => {
      if (!isMounted) return;
      setTabBundleData({
        allPages: pagesMod.ALL_604_PAGES_METADATA,
        allSajdahs: symbolsMod.ALL_15_SAJDAHS,
        sajdahDuaa: symbolsMod.SAJDAH_DUAA,
        juzNames: symbolsMod.JUZ_NAMES,
        juzPageRanges: symbolsMod.JUZ_PAGE_RANGES,
      });
    }).catch(() => {});
    return () => { isMounted = false; };
  }, [activeTab, tabBundleData]);

  // Listen to live typing from search bar
  useEffect(() => {
    const handleLiveSearch = (e: any) => {
      const q = typeof e?.detail?.query === 'string' ? e.detail.query : '';
      setSearchFilter(q);
      if (q.trim()) {
        setActiveTab('surahs');
      }
    };

    window.addEventListener('quran-live-search', handleLiveSearch);
    return () => window.removeEventListener('quran-live-search', handleLiveSearch);
  }, []);

  // Sync tab with URL hash if specified (e.g. #/?tab=symbols)
  useEffect(() => {
    const checkHashTab = () => {
      const hash = window.location.hash;
      if (hash.includes('tab=symbols') || hash.includes('tab=sajdah')) {
        setActiveTab('symbols');
      } else if (hash.includes('tab=pages')) {
        setActiveTab('pages');
      } else if (hash.includes('tab=juz')) {
        setActiveTab('juz');
      } else if (hash.includes('tab=hizbs')) {
        setActiveTab('hizbs');
      }
    };
    checkHashTab();
    window.addEventListener('hashchange', checkHashTab);
    return () => window.removeEventListener('hashchange', checkHashTab);
  }, []);

  const enableUthmaniPageMode = () => {
    setFontStyle('uthmani');
    setSelectedEdition('quran-uthmani-quran-academy');
  };

  const handleCopyDuaa = (text: string, isPrimary: boolean) => {
    navigator.clipboard.writeText(text).then(() => {
      if (isPrimary) {
        setCopiedDuaaPrimary(true);
        setTimeout(() => setCopiedDuaaPrimary(false), 2000);
      } else {
        setCopiedDuaaSecondary(true);
        setTimeout(() => setCopiedDuaaSecondary(false), 2000);
      }
    });
  };

  // Filter surahs in real-time when user types in search bar
  const filteredSurahs = useMemo(() => {
    const trimmed = searchFilter.trim();
    if (!trimmed) return surahList;

    const normQ = normalizeArabicText(trimmed);
    const cleanQ = trimmed.replace(/^(سُورَةُ|سورة)\s*/, '').trim();
    const normCleanQ = normalizeArabicText(cleanQ);
    const queryNum = parseInt(normalizeDigits(trimmed), 10);

    return surahList.filter(surah => {
      if (!isNaN(queryNum) && surah.number === queryNum) return true;
      const rawName = surah.name || '';
      const normName = normalizeArabicText(rawName);
      const cleanName = formatSurahNameForDisplay(rawName);
      const normCleanName = normalizeArabicText(cleanName);
      const eng = (surah.englishName || '').toLowerCase();
      const engTrans = (surah.englishNameTranslation || '').toLowerCase();
      const lower = trimmed.toLowerCase();

      return (
        normName.includes(normQ) ||
        normCleanName.includes(normCleanQ) ||
        normName.includes(normCleanQ) ||
        normCleanName.includes(normQ) ||
        eng.includes(lower) ||
        engTrans.includes(lower)
      );
    });
  }, [surahList, searchFilter]);

  // Filtered pages for Pages tab
  const filteredPages = useMemo(() => {
    if (!tabBundleData) return [];
    let result = tabBundleData.allPages;

    if (pageQuickFilter === 'sajdah') {
      result = result.filter(p => !!p.sajdah);
    } else if (pageQuickFilter === 'juz_start') {
      result = result.filter(p => p.isJuzStart);
    }

    const q = pageSearchQuery.trim();
    if (q) {
      const qNum = parseInt(normalizeDigits(q), 10);
      const normQ = normalizeArabicText(q);
      result = result.filter(p => {
        if (!isNaN(qNum) && p.pageNumber === qNum) return true;
        const normSurah = normalizeArabicText(p.surahName);
        return normSurah.includes(normQ);
      });
    }

    return result;
  }, [tabBundleData, pageQuickFilter, pageSearchQuery]);

  const TabButton: React.FC<{ tab: ActiveTab; label: string; icon?: React.ReactNode; badge?: string | number }> = ({ 
    tab, label, icon, badge 
  }) => (
    <button
      onClick={() => setActiveTab(tab)}
      className={`flex-1 flex items-center justify-center gap-1.5 sm:gap-2 py-3 px-2 text-xs sm:text-base md:text-lg font-semibold transition-all duration-200 border-b-4 cursor-pointer whitespace-nowrap ${
        activeTab === tab
          ? 'text-primary border-primary bg-primary/5 font-bold'
          : 'text-text-muted border-transparent hover:text-text-primary hover:border-border-default'
      }`}
      aria-current={activeTab === tab}
    >
      {icon && <span className="flex-shrink-0">{icon}</span>}
      <span>{label}</span>
      {badge !== undefined && (
        <span className={`px-1.5 py-0.2 rounded-full text-[10px] sm:text-xs font-mono font-bold ${
          activeTab === tab ? 'bg-primary text-white' : 'bg-surface-subtle text-text-muted border border-border-subtle'
        }`}>
          {badge}
        </span>
      )}
    </button>
  );

  return (
    <div className="w-full max-w-7xl mx-auto px-3 sm:px-4 py-3 animate-fade-in space-y-4" dir="rtl">
      {/* Live Surah Search Feedback Indicator */}
      {searchFilter.trim() && (
        <div className="flex items-center justify-between px-4 py-2.5 bg-primary/10 border border-primary/25 rounded-xl text-xs md:text-sm text-primary font-bold animate-fade-in shadow-2xs">
          <div className="flex items-center gap-2">
            <SearchIcon className="w-4 h-4 shrink-0 text-primary" />
            <span>
              تصفية السور: «{searchFilter.trim()}» ({filteredSurahs.length} سورة)
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setSearchFilter('');
              window.dispatchEvent(new CustomEvent('quran-live-search', { detail: { query: '' } }));
              const input = document.getElementById('search-quran-input') as HTMLInputElement | null;
              if (input) input.value = '';
            }}
            className="flex items-center gap-1 text-xs px-2 py-1 rounded-lg bg-surface text-text-secondary hover:text-text-primary border border-border-default hover:bg-surface-hover cursor-pointer transition-colors"
          >
            <ClearIcon className="w-3.5 h-3.5" />
            <span>إلغاء التصفية</span>
          </button>
        </div>
      )}

      {/* Tabs Bar: Surahs, Pages, Juz, Hizbs, and Symbols & Sajdahs */}
      <div className="bg-surface rounded-2xl shadow-xs border border-border-default overflow-hidden">
        <div className="flex items-stretch overflow-x-auto no-scrollbar">
          <TabButton tab="surahs" label="السور" badge={114} />
          <TabButton 
            tab="pages" 
            label="صفحات" 
            icon={<UnifiedPageIcon className="w-4 h-4 sm:w-5 sm:h-5 text-primary" />} 
            badge={604} 
          />
          <TabButton 
            tab="juz" 
            label="الأجزاء" 
            icon={<UnifiedJuzIcon className="w-4 h-4 sm:w-5 sm:h-5 text-accent-text" />} 
            badge={30} 
          />
          <TabButton 
            tab="hizbs" 
            label="الأحزاب" 
            icon={<UnifiedHizbIcon className="w-4 h-4 sm:w-5 sm:h-5 text-secondary-text" />} 
            badge={60} 
          />
          <TabButton 
            tab="symbols" 
            label="الرموز والسجدات" 
            icon={<span className="text-base sm:text-lg font-serif text-accent-text font-bold">۩</span>} 
            badge={15}
          />
        </div>
      </div>

      {/* TAB 1: السور (Surahs) */}
      {activeTab === 'surahs' && (
        <div className="animate-fade-in">
          <ul className="grid gap-2.5 sm:gap-3 grid-cols-2 min-[450px]:grid-cols-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
            {filteredSurahs.length > 0 ? (
              filteredSurahs.map(surah => (
                <SurahListItem
                  key={surah.number}
                  surah={surah}
                  surahResearch={researchData ? researchData[surah.number] : null}
                />
              ))
            ) : (
              <li className="col-span-full py-12 text-center text-text-secondary bg-surface rounded-2xl border border-border-default p-6 space-y-2">
                <p className="text-base font-bold text-text-primary">
                  لم يتم العثور على سورة باسم «{searchFilter.trim()}»
                </p>
                <p className="text-xs text-text-muted">
                  اضغط مفتاح Enter أو زر البحث في الأعلى للبحث الشامل في آيات المصحف الشريف
                </p>
              </li>
            )}
          </ul>
        </div>
      )}

      {/* TAB 2: صفحات (Pages - Explained & Interactive) */}
      {activeTab === 'pages' && (
        <div className="animate-fade-in space-y-3">
          {/* Explanatory Header & Filter Bar */}
          <div className="bg-surface rounded-2xl p-3.5 sm:p-4 border border-border-default shadow-xs space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-text-primary font-quran-title">
                  صفحات المصحف الشريف (604 صفحة)
                </h2>
                <p className="text-xs text-text-secondary mt-0.5">
                  مرتبة بحسب مصحف المدينة النبوية، مع بيان السورة والجزء ومواضع سجدات التلاوة ومطالع الأجزاء.
                </p>
              </div>

              {/* Quick Filter Chips */}
              <div className="inline-flex items-center gap-1.5 bg-surface-subtle p-1 rounded-xl border border-border-subtle text-xs self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => setPageQuickFilter('all')}
                  className={`px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                    pageQuickFilter === 'all'
                      ? 'bg-primary text-white shadow-xs'
                      : 'text-text-secondary hover:text-text-primary'
                  }`}
                >
                  الكل (604)
                </button>
                <button
                  type="button"
                  onClick={() => setPageQuickFilter('sajdah')}
                  className={`px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer flex items-center gap-1 ${
                    pageQuickFilter === 'sajdah'
                      ? 'bg-accent text-white shadow-xs'
                      : 'text-accent-text hover:bg-accent/12'
                  }`}
                  title="صفحات سجدات التلاوة الـ 15"
                >
                  <span>السجدات</span>
                  <span className="font-serif">۩ (15)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPageQuickFilter('juz_start')}
                  className={`px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                    pageQuickFilter === 'juz_start'
                      ? 'bg-primary text-white shadow-xs'
                      : 'text-text-secondary hover:text-text-primary'
                  }`}
                  title="صفحات بداية الأجزاء الثلاثين"
                >
                  مطالع الأجزاء (30)
                </button>
              </div>
            </div>

            {/* Live Search within Pages */}
            <div className="relative">
              <input
                type="text"
                value={pageSearchQuery}
                onChange={(e) => setPageSearchQuery(e.target.value)}
                placeholder="ابحث برقم الصفحة (مثال: 450) أو اسم السورة (مثال: الكهف)..."
                className="w-full pl-9 pr-3.5 py-2 rounded-xl text-xs sm:text-sm bg-surface-subtle border border-border-default focus:border-primary focus:ring-1 focus:ring-primary focus:outline-hidden transition-all text-text-primary"
              />
              {pageSearchQuery && (
                <button
                  type="button"
                  onClick={() => setPageSearchQuery('')}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary cursor-pointer"
                  title="مسح البحث"
                >
                  <ClearIcon className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Grid of 604 Pages with rich explanations */}
          <ul className="grid gap-2 sm:gap-2.5 grid-cols-3 min-[450px]:grid-cols-4 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8 xl:grid-cols-10">
            {filteredPages.map(pageMeta => {
              const { pageNumber, surahName, juzNumber, isJuzStart, sajdah } = pageMeta;
              return (
                <li key={`page-${pageNumber}`} className="cv-auto-card">
                  <a
                    href={`#/page/${pageNumber}`}
                    onClick={(e) => {
                      e.preventDefault();
                      enableUthmaniPageMode();
                      window.location.hash = `#/page/${pageNumber}`;
                    }}
                    className={`group relative flex flex-col justify-between p-2 sm:p-2.5 rounded-xl border transition-all duration-200 cursor-pointer h-full ${
                      sajdah
                        ? 'bg-accent/8 hover:bg-accent/15 border-accent/40 shadow-xs ring-1 ring-accent/20'
                        : isJuzStart
                        ? 'bg-primary/6 hover:bg-primary/12 border-primary/40 shadow-xs'
                        : 'bg-surface hover:bg-surface-hover border-border-default hover:border-primary/50 shadow-2xs'
                    }`}
                    title={`صفحة ${pageNumber} • سورة ${surahName} • الجزء ${juzNumber}${sajdah ? ` • سجدة تلاوة: آية ${sajdah.ayahNumber}` : ''}`}
                    aria-label={`صفحة ${pageNumber}`}
                  >
                    {/* Top row: Unified Page Badge & Juz/Sajdah Badges */}
                    <div className="flex items-center justify-between gap-1">
                      <UnifiedPageBadge pageNumber={pageNumber} asSpan size="sm" />

                      {sajdah ? (
                        <span 
                          className="text-xs font-serif text-accent-text font-bold bg-accent/15 px-1 py-0.2 rounded"
                          title={`سجدة تلاوة: سورة ${sajdah.surahName} (${sajdah.ayahNumber})`}
                        >
                          ۩
                        </span>
                      ) : (
                        <UnifiedJuzBadge juzNumber={juzNumber} asSpan size="sm" />
                      )}
                    </div>

                    {/* Bottom row: Surah Name on that page */}
                    <div className="mt-1 pt-1 border-t border-border-subtle/50 text-right">
                      <span className="text-[11px] sm:text-xs font-bold text-text-primary group-hover:text-primary transition-colors block truncate">
                        {surahName}
                      </span>
                    </div>
                  </a>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* TAB 3: الأجزاء (Juz - Rich Pedagogical Cards) */}
      {activeTab === 'juz' && (
        <div className="animate-fade-in space-y-3">
          <div className="bg-surface rounded-2xl p-3.5 sm:p-4 border border-border-default shadow-xs">
            <h2 className="text-base sm:text-lg font-bold text-text-primary font-quran-title">
              أجزاء القرآن الكريم الثلاثون (30 جزءاً)
            </h2>
            <p className="text-xs text-text-secondary mt-0.5">
              مبيّنة بأسمائها الشائعة (مثل جزء عمّ وجزء تبارك)، نطاق صفحاتها وسورها، وموجز هدايات وموضوعات كل جزء.
            </p>
          </div>

          <div className="grid gap-3 sm:gap-4 grid-cols-1 md:grid-cols-2 lg:grid-cols-3">
            {juzList.map(juz => {
              const nameInfo = tabBundleData?.juzNames[juz.number] || { title: `الجزء ${juz.number}`, commonName: `الجزء ${juz.number}`, summary: '' };
              const pageRange = tabBundleData?.juzPageRanges[juz.number] || { madinahStart: 1, madinahEnd: 21, surahs: [] };
              const sajdahsInJuz = tabBundleData ? tabBundleData.allSajdahs.filter(s => s.juz === juz.number) : [];
              const isThisJuzActive = activeJuzNumber === juz.number;
              const isThisJuzPlaying = isThisJuzActive && Boolean(isAudioPlaying);
              const isThisJuzLoading = isThisJuzActive && Boolean(isAudioLoading);

              return (
                <div
                  key={`juz-card-${juz.number}`}
                  className={`cv-auto-item bg-surface border rounded-2xl p-4 transition-all duration-200 shadow-xs hover:shadow-md flex flex-col justify-between space-y-3 ${
                    isThisJuzActive
                      ? 'border-secondary/60 ring-1 ring-secondary/25'
                      : 'border-border-default hover:border-primary/50'
                  }`}
                >
                  <div className="space-y-2">
                    {/* Header */}
                    <div className="flex items-start justify-between gap-2 border-b border-border-subtle pb-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-base sm:text-lg font-bold text-text-primary">
                            {nameInfo.title}
                          </span>
                          <span className="text-xs font-bold text-primary-text bg-primary/10 px-2 py-0.5 rounded-lg">
                            {nameInfo.commonName}
                          </span>
                        </div>
                        <span className="inline-flex items-center gap-1.5 text-xs text-text-muted mt-1" title={`صفحات الجزء في مصحف المدينة: ${pageRange.madinahStart} إلى ${pageRange.madinahEnd}`}>
                          <UnifiedPageIcon className="w-3.5 h-3.5 text-primary flex-shrink-0" />
                          <span className="font-mono font-semibold text-text-secondary">{pageRange.madinahStart}–{pageRange.madinahEnd}</span>
                          <span>(مصحف المدينة)</span>
                        </span>
                      </div>
                      <UnifiedJuzBadge juzNumber={juz.number} asSpan size="lg" />
                    </div>

                    {/* Surahs included */}
                    <div className="text-xs text-text-secondary">
                      <span className="font-bold text-text-primary">السور المندرجة: </span>
                      <span>{pageRange.surahs.join('، ')}</span>
                    </div>

                    {/* Summary */}
                    {nameInfo.summary && (
                      <p className="text-xs text-text-secondary leading-relaxed bg-surface-subtle p-2.5 rounded-xl border border-border-subtle">
                        {nameInfo.summary}
                      </p>
                    )}

                    {/* Sajdah Indicator if present */}
                    {sajdahsInJuz.length > 0 && (
                      <div className="flex items-center gap-1.5 text-xs text-accent-text bg-accent/10 border border-accent/25 px-2.5 py-1 rounded-lg">
                        <span className="font-serif font-bold text-sm">۩</span>
                        <span className="font-semibold">
                          يشتمل على {sajdahsInJuz.length} سجدة تلاوة: {sajdahsInJuz.map(s => `سورة ${s.surahName}`).join('، ')}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Juz Actions: Read + Audio Playback */}
                  <div className="flex items-center gap-2">
                    <a
                      href={`#/surah/${juz.startSurah}?ayah=${juz.startAyah}&navOnly=true`}
                      onClick={(e) => {
                        e.preventDefault();
                        enableUthmaniPageMode();
                        window.location.hash = `#/surah/${juz.startSurah}?ayah=${juz.startAyah}&navOnly=true`;
                      }}
                      className="flex-1 min-w-0 py-2 px-3 rounded-xl bg-primary text-white hover:bg-primary-hover font-bold text-xs sm:text-sm text-center flex items-center justify-center gap-1.5 transition-all shadow-xs cursor-pointer active:scale-98"
                    >
                      <span className="truncate">قراءة الجزء من مطلع {formatSurahNameForDisplay(juz.startSurahName)}</span>
                      <ArrowLeftIcon className="w-4 h-4 shrink-0" />
                    </a>

                    {onStartPlayback && (
                      <button
                        type="button"
                        onClick={() => handlePlayJuz(juz.number)}
                        className={`shrink-0 py-2 px-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 border transition-all shadow-xs cursor-pointer active:scale-95 ${
                          isThisJuzPlaying
                            ? 'bg-secondary text-white hover:bg-secondary-hover border-secondary'
                            : isThisJuzActive
                            ? 'bg-secondary/15 text-secondary-text hover:bg-secondary/25 border-secondary/40'
                            : 'bg-primary/10 text-primary-text hover:bg-primary/20 border-primary/25'
                        }`}
                        title={
                          isThisJuzPlaying
                            ? `إيقاف مؤقت لتلاوة ${nameInfo.title}`
                            : isThisJuzActive
                            ? `متابعة تلاوة ${nameInfo.title}`
                            : `تشغيل القراءة الصوتية لـ ${nameInfo.title}`
                        }
                        aria-label={
                          isThisJuzPlaying
                            ? `إيقاف مؤقت لتلاوة ${nameInfo.title}`
                            : isThisJuzActive
                            ? `متابعة تلاوة ${nameInfo.title}`
                            : `تشغيل القراءة الصوتية لـ ${nameInfo.title}`
                        }
                        aria-pressed={isThisJuzPlaying}
                      >
                        {isThisJuzLoading ? (
                          <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin shrink-0" />
                        ) : isThisJuzPlaying ? (
                          <PauseIcon className="w-4 h-4 shrink-0" />
                        ) : (
                          <PlayIcon className="w-4 h-4 shrink-0" />
                        )}
                        <span>{isThisJuzPlaying ? 'إيقاف' : isThisJuzActive ? 'متابعة' : 'استماع'}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 4: الأحزاب (Hizbs - 60 Hizbs) */}
      {activeTab === 'hizbs' && (
        <div className="animate-fade-in space-y-3">
          <div className="bg-surface rounded-2xl p-3.5 sm:p-4 border border-border-default shadow-xs">
            <h2 className="text-base sm:text-lg font-bold text-text-primary font-quran-title">
              أحزاب القرآن الكريم الستون (60 حزباً)
            </h2>
            <p className="text-xs text-text-secondary mt-0.5">
              كل جزء ينقسم إلى حزبين، وكل حزب ينقسم إلى 4 أرباع (بداية الحزب، ربع، نصف، ثلاثة أرباع).
            </p>
          </div>

          <div className="grid gap-2.5 sm:gap-3 grid-cols-2 min-[450px]:grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
            {hizbList.map(hizb => {
              const belongingJuz = Math.floor((hizb.number - 1) / 2) + 1;
              const isThisHizbActive = activeHizbNumber === hizb.number;
              const isThisHizbPlaying = isThisHizbActive && Boolean(isAudioPlaying);
              const isThisHizbLoading = isThisHizbActive && Boolean(isAudioLoading);

              return (
                <div
                  key={`hizb-${hizb.number}`}
                  className={`cv-auto-card bg-surface border rounded-xl p-3 transition-all duration-200 shadow-2xs hover:shadow-xs flex flex-col justify-between space-y-2 text-right ${
                    isThisHizbActive
                      ? 'border-secondary/60 ring-1 ring-secondary/25'
                      : 'border-border-default hover:border-primary/50'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-sm sm:text-base text-text-primary">
                        الحزب {hizb.number}
                      </span>
                      <UnifiedHizbBadge hizbNumber={hizb.number} asSpan size="md" />
                    </div>

                    <div className="flex items-center gap-1 text-[11px] text-text-muted">
                      <UnifiedJuzBadge juzNumber={belongingJuz} asSpan size="sm" />
                      <span>الجزء {belongingJuz}</span>
                    </div>

                    <span className="text-xs text-text-secondary font-medium flex items-center gap-1.5 flex-wrap">
                      <span>يبدأ من سورة {formatSurahNameForDisplay(hizb.startSurahName)}</span>
                      <span className="inline-flex items-center gap-0.5 text-text-muted font-mono" title={`الآية ${hizb.startAyah}`}>
                        <UnifiedAyahIcon className="w-3.5 h-3.5 text-ayah" />
                        <span>{hizb.startAyah}</span>
                      </span>
                    </span>
                  </div>

                  {/* Hizb Actions: Read + Audio Playback */}
                  <div className="flex items-center gap-1.5">
                    <a
                      href={`#/surah/${hizb.startSurah}?ayah=${hizb.startAyah}&navOnly=true`}
                      onClick={(e) => {
                        e.preventDefault();
                        enableUthmaniPageMode();
                        window.location.hash = `#/surah/${hizb.startSurah}?ayah=${hizb.startAyah}&navOnly=true`;
                      }}
                      title={`قراءة الحزب ${hizb.number}`}
                      aria-label={`قراءة الحزب ${hizb.number}`}
                      className="flex-1 min-w-0 py-1.5 px-2 rounded-lg bg-surface-subtle hover:bg-primary hover:text-white text-text-primary font-bold text-xs text-center border border-border-default hover:border-primary transition-all flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <span>قراءة</span>
                      <ArrowLeftIcon className="w-3.5 h-3.5 shrink-0" />
                    </a>

                    {onStartPlayback && (
                      <button
                        type="button"
                        onClick={() => handlePlayHizb(hizb.number)}
                        className={`flex-1 min-w-0 py-1.5 px-2 rounded-lg font-bold text-xs flex items-center justify-center gap-1 border transition-all cursor-pointer active:scale-95 whitespace-nowrap ${
                          isThisHizbPlaying
                            ? 'bg-secondary text-white hover:bg-secondary-hover border-secondary'
                            : isThisHizbActive
                            ? 'bg-secondary/15 text-secondary-text hover:bg-secondary/25 border-secondary/40'
                            : 'bg-primary/10 text-primary-text hover:bg-primary/20 border-primary/25'
                        }`}
                        title={
                          isThisHizbPlaying
                            ? `إيقاف مؤقت لتلاوة الحزب ${hizb.number}`
                            : isThisHizbActive
                            ? `متابعة تلاوة الحزب ${hizb.number}`
                            : `تشغيل القراءة الصوتية للحزب ${hizb.number}`
                        }
                        aria-label={
                          isThisHizbPlaying
                            ? `إيقاف مؤقت لتلاوة الحزب ${hizb.number}`
                            : isThisHizbActive
                            ? `متابعة تلاوة الحزب ${hizb.number}`
                            : `تشغيل القراءة الصوتية للحزب ${hizb.number}`
                        }
                        aria-pressed={isThisHizbPlaying}
                      >
                        {isThisHizbLoading ? (
                          <span className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin shrink-0" />
                        ) : isThisHizbPlaying ? (
                          <PauseIcon className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <PlayIcon className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>{isThisHizbPlaying ? 'إيقاف' : isThisHizbActive ? 'متابعة' : 'استماع'}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 5: الرموز والعلامات القرآنية وسجدات التلاوة (Integrated Symbols Tab) */}
      {activeTab === 'symbols' && (
        <div className="animate-fade-in space-y-6">
          {/* Section 1: علامات وضوابط الوقف في المصحف الشريف */}
          <section className="bg-surface rounded-2xl p-4 sm:p-5 border border-border-default shadow-xs space-y-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="p-1.5 rounded-lg bg-primary/10 text-primary">
                  <SparklesIcon className="w-5 h-5" />
                </span>
                <h2 className="text-lg sm:text-xl font-bold text-text-primary font-quran-title">
                  علامات الوقف والمصطلحات في المصحف الشريف
                </h2>
              </div>
              <p className="text-xs sm:text-sm text-text-secondary mt-1">
                دليل شامل لعلامات وضوابط الوقف والوصل المعتمدة في مصحف المدينة النبوية لمعرفة المعنى التام وتجنب الوقف الممنوع.
              </p>
            </div>

            <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
              {QURAN_NOTATION_SIGNS.map((sign, idx) => (
                <div 
                  key={`sign-${idx}`}
                  className="bg-surface-subtle rounded-xl p-3 border border-border-subtle space-y-2 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-base font-bold text-text-primary">
                        {sign.name}
                      </span>
                      <span className="w-8 h-8 rounded-lg bg-accent/14 text-accent-text font-serif font-bold text-lg flex items-center justify-center border border-accent/25">
                        {sign.symbol}
                      </span>
                    </div>
                    <p className="text-xs text-text-secondary leading-relaxed">
                      {sign.meaning}
                    </p>
                  </div>
                  <div className="pt-2 border-t border-border-subtle/60 text-[11px] text-text-muted font-uthmani">
                    {sign.example}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Section 2: دعاء سجود التلاوة وأحكامه الفقهية */}
          <section className="bg-gradient-to-br from-accent/8 via-primary/5 to-transparent rounded-2xl p-4 sm:p-5 border border-accent/25 shadow-xs space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <span className="text-2xl font-serif text-accent-text">۩</span>
                <div>
                  <h3 className="text-base sm:text-lg font-bold text-text-primary font-quran-title">
                    أدعية سجود التلاوة وصفتها
                  </h3>
                  <p className="text-xs text-text-secondary">
                    يُسن للمسلم عند تلاوة آية السجدة أو سماعها أن يسجد سجدة واحدة ويقول ما تيسر من هذه الأدعية النبوية.
                  </p>
                </div>
              </div>
            </div>

            <div className="grid gap-3 grid-cols-1 md:grid-cols-2">
              {/* Primary Duaa */}
              <div className="bg-surface rounded-xl p-3.5 border border-border-default flex flex-col justify-between space-y-2.5">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-bold text-primary-text">الدعاء المأثور الأول (الأشهر)</span>
                    <button
                      type="button"
                      onClick={() => tabBundleData && handleCopyDuaa(tabBundleData.sajdahDuaa.primary, true)}
                      className="inline-flex items-center gap-1 text-[11px] text-text-muted hover:text-primary transition-colors cursor-pointer"
                    >
                      {copiedDuaaPrimary ? <CheckIcon className="w-3.5 h-3.5 text-primary-text" /> : <CopyIcon className="w-3.5 h-3.5" />}
                      <span>{copiedDuaaPrimary ? 'تم النسخ' : 'نسخ'}</span>
                    </button>
                  </div>
                  <p className="text-sm font-uthmani text-text-primary leading-relaxed">
                    «{tabBundleData?.sajdahDuaa.primary || ''}»
                  </p>
                </div>
                <span className="text-[11px] text-text-muted block pt-1 border-t border-border-subtle">
                  {tabBundleData?.sajdahDuaa.primarySource || ''}
                </span>
              </div>

              {/* Secondary Duaa */}
              <div className="bg-surface rounded-xl p-3.5 border border-border-default flex flex-col justify-between space-y-2.5">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-bold text-primary-text">الدعاء المأثور الثاني (دعاء داود عليه السلام)</span>
                    <button
                      type="button"
                      onClick={() => tabBundleData && handleCopyDuaa(tabBundleData.sajdahDuaa.secondary, false)}
                      className="inline-flex items-center gap-1 text-[11px] text-text-muted hover:text-primary transition-colors cursor-pointer"
                    >
                      {copiedDuaaSecondary ? <CheckIcon className="w-3.5 h-3.5 text-primary-text" /> : <CopyIcon className="w-3.5 h-3.5" />}
                      <span>{copiedDuaaSecondary ? 'تم النسخ' : 'نسخ'}</span>
                    </button>
                  </div>
                  <p className="text-sm font-uthmani text-text-primary leading-relaxed">
                    «{tabBundleData?.sajdahDuaa.secondary || ''}»
                  </p>
                </div>
                <span className="text-[11px] text-text-muted block pt-1 border-t border-border-subtle">
                  {tabBundleData?.sajdahDuaa.secondarySource || ''}
                </span>
              </div>
            </div>

            {/* Ruling */}
            <p className="text-xs text-text-secondary leading-relaxed bg-surface/70 p-3 rounded-xl border border-border-subtle">
              <strong className="text-text-primary font-bold">الحكم الفقهي: </strong>
              {tabBundleData?.sajdahDuaa.ruling || ''}
            </p>
          </section>

          {/* Section 3: سجدات التلاوة الـ 15 كاملة ومفصلة */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <h3 className="text-base sm:text-lg font-bold text-text-primary font-quran-title">
                  سجدات التلاوة الـ 15 في القرآن الكريم
                </h3>
                <p className="text-xs text-text-secondary">
                  مواضع السجود الـ 15 كاملة بنصوص آياتها ومواضعها وأحكامها الفقهية ودلالاتها الإيمانية.
                </p>
              </div>
              <span className="text-xs font-mono font-bold px-2 py-1 rounded-lg bg-accent/14 text-accent-text border border-accent/25">
                15 سجدة في 14 سورة
              </span>
            </div>

            <div className="grid gap-3 grid-cols-1 md:grid-cols-2 lg:grid-cols-3">
              {(tabBundleData?.allSajdahs || []).map((sajdah: SajdahInfo) => (
                <div 
                  key={`sajdah-card-${sajdah.sajdahNumber}`}
                  className="bg-surface rounded-2xl border border-border-default hover:border-accent/45 p-4 transition-all duration-200 shadow-xs hover:shadow-md flex flex-col justify-between space-y-3"
                >
                  <div className="space-y-2">
                    {/* Top Row */}
                    <div className="flex items-center justify-between border-b border-border-subtle pb-2">
                      <div className="flex items-center gap-2">
                        <span className="w-7 h-7 rounded-lg bg-accent/14 text-accent-text font-bold font-mono text-xs flex items-center justify-center">
                          {sajdah.sajdahNumber}
                        </span>
                        <div>
                          <span className="font-bold text-sm sm:text-base text-text-primary block">
                            سورة {sajdah.surahName}
                          </span>
                          <div className="flex items-center gap-2.5 text-[11px] text-text-muted mt-0.5 flex-wrap">
                            <span className="inline-flex items-center gap-1" title={`الآية ${sajdah.ayahNumber}`}>
                              <UnifiedAyahIcon className="w-3.5 h-3.5 text-ayah" />
                              <span className="font-mono font-semibold">{sajdah.ayahNumber}</span>
                            </span>
                            <span className="inline-flex items-center gap-1" title={`الصفحة ${sajdah.madinahPage}`}>
                              <UnifiedPageIcon className="w-3.5 h-3.5 text-primary" />
                              <span className="font-mono font-semibold">{sajdah.madinahPage}</span>
                            </span>
                            <span className="inline-flex items-center gap-1" title={`الجزء ${sajdah.juz}`}>
                              <UnifiedJuzIcon className="w-3.5 h-3.5 text-accent-text" />
                              <span className="font-mono font-semibold">{sajdah.juz}</span>
                            </span>
                          </div>
                        </div>
                      </div>

                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        sajdah.agreementType === 'متفق عليها'
                          ? 'bg-primary/14 text-primary-text'
                          : 'bg-secondary/14 text-secondary-text'
                      }`}>
                        {sajdah.agreementType}
                      </span>
                    </div>

                    {/* Ayah Text in Uthmani Script */}
                    <div className="bg-surface-subtle p-3 rounded-xl border border-border-subtle text-right">
                      <p className="text-sm font-uthmani text-text-primary leading-relaxed">
                        {sajdah.ayahText}
                      </p>
                      <div className="mt-2 pt-1 border-t border-border-subtle/50 flex items-center justify-between text-xs">
                        <span className="text-text-muted text-[11px]">موضع السجود:</span>
                        <span className="font-bold text-accent-text font-uthmani">
                          «{sajdah.sajdahWord}»
                        </span>
                      </div>
                    </div>

                    {/* Significance & Fiqh Note */}
                    <p className="text-xs text-text-secondary leading-relaxed">
                      {sajdah.significance}
                    </p>
                  </div>

                  {/* Direct Navigate to Ayah Button */}
                  <a
                    href={`#/page/${sajdah.madinahPage}?ayah=${sajdah.ayahNumber}`}
                    onClick={(e) => {
                      e.preventDefault();
                      enableUthmaniPageMode();
                      window.location.hash = `#/page/${sajdah.madinahPage}?ayah=${sajdah.ayahNumber}`;
                    }}
                    className="w-full py-2 px-3 rounded-xl bg-accent text-white hover:bg-accent-hover font-bold text-xs text-center flex items-center justify-center gap-1.5 transition-all shadow-xs cursor-pointer active:scale-98"
                  >
                    <UnifiedPageIcon className="w-3.5 h-3.5" />
                    <span>الانتقال لموضع السجدة ({sajdah.madinahPage})</span>
                    <ArrowLeftIcon className="w-3.5 h-3.5" />
                  </a>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* Real links: the #/ routes are invisible to search engines */}
      <footer className="mt-10 pt-4 border-t border-border-subtle text-center text-xs text-text-muted space-y-2">
        <h1 className="text-base font-bold text-text-primary">قرآن توب | الباحث في المصحف الشريف</h1>
        <ul className="max-w-xl mx-auto space-y-1 leading-relaxed">
          <li><strong>بحث دقيق:</strong> بالكلمة والجملة والجذر والصوت، مع فلاتر للسورة والجزء، ويجد الكلمة حتى لو اختلف رسمها العثماني عن الإملاء.</li>
          <li><strong>سريع:</strong> يبحث في آيات المصحف كلها على جهازك مباشرة، بدون انتظار خادم.</li>
          <li><strong>بدون إنترنت:</strong> بعد أول زيارة يمكنك القراءة والبحث وأنت غير متصل.</li>
          <li><strong>مجاني بالكامل دائماً إن شاء الله،</strong> بدون إعلانات وبدون حساب.</li>
        </ul>
        <nav aria-label="صفحات الموقع" className="flex flex-wrap justify-center gap-x-4 gap-y-1">
          <a href="/surahs.html" className="hover:underline">سور القرآن مكتوبة</a>
          <a href="./qran-top-manual.html" className="hover:underline">دليل الاستخدام</a>
          <a href="./idea.html" className="hover:underline">فكرة التطبيق</a>
          <a href="./disclaimer.html" className="hover:underline">المصادر وإخلاء المسؤولية</a>
          <a href="./Privacy-Policy.html" className="hover:underline">سياسة الخصوصية</a>
        </nav>
      </footer>
    </div>
  );
};

export default HomeView;
