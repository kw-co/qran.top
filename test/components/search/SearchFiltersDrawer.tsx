import React, { useState, useMemo } from 'react';
import { ChevronDownIcon, ChevronUpIcon, ClearIcon, CheckIcon } from '../icons';
import FormattedDiacriticWord from './FormattedDiacriticWord';
import { analyzeWordDiacritics, HARAKAH_CATEGORY_META } from '../../utils/diacriticSorting';

export interface PhraseFilterItem {
    phrase: string;
    count: number;
}

export interface DiacriticVariantItem {
    word: string;
    count: number;
}

export type DrawerSortOrder = 'alpha' | 'freq' | 'ending' | 'length';

export interface SearchFiltersDrawerProps {
    phraseFilters: PhraseFilterItem[];
    activePhraseFilter: string;
    setActivePhraseFilter: (filter: string) => void;
    diacriticVariants: DiacriticVariantItem[];
    activeDiacriticFilter: string;
    setActiveDiacriticFilter: (filter: string) => void;
    resultsCount: number;
    totalResultsCount?: number;
    activeTab?: 'phrases' | 'diacritics';
    onTabChange?: (tab: 'phrases' | 'diacritics') => void;
    sortOrder?: DrawerSortOrder;
    onSortOrderChange?: (sort: DrawerSortOrder) => void;
}

export const SearchFiltersDrawer: React.FC<SearchFiltersDrawerProps> = ({
    phraseFilters,
    activePhraseFilter,
    setActivePhraseFilter,
    diacriticVariants,
    activeDiacriticFilter,
    setActiveDiacriticFilter,
    resultsCount,
    totalResultsCount,
    activeTab: externalActiveTab,
    onTabChange,
    sortOrder: externalSortOrder,
    onSortOrderChange,
}) => {
    const totalCount = totalResultsCount ?? resultsCount;

    // Active phrase filter tokens
    const currentPhraseFilters = activePhraseFilter === 'all' || !activePhraseFilter
        ? []
        : activePhraseFilter.split(',').map(s => s.trim()).filter(Boolean);

    // Active diacritic filter tokens
    const currentDiacriticFilters = !activeDiacriticFilter || activeDiacriticFilter.trim() === ''
        ? []
        : activeDiacriticFilter.split(',').map(s => s.trim()).filter(Boolean);

    const hasPhrases = phraseFilters.length > 0 || currentPhraseFilters.length > 0;
    const hasDiacritics = diacriticVariants.length >= 2 || currentDiacriticFilters.length > 0;

    // Internal state with sync to optional external props
    const [internalTab, setInternalTab] = useState<'phrases' | 'diacritics'>('diacritics');
    const [internalSort, setInternalSort] = useState<DrawerSortOrder>('alpha');
    const [isExpanded, setIsExpanded] = useState<boolean>(false);
    
    // Zoom control for diacritic words in chips (default: large)
    const [diacriticFontSize, setDiacriticFontSize] = useState<'md' | 'lg' | 'xl'>('lg');

    const activeTab = externalActiveTab || internalTab;
    const sortOrder = externalSortOrder || internalSort;

    const handleTabChange = (tab: 'phrases' | 'diacritics') => {
        setInternalTab(tab);
        if (onTabChange) onTabChange(tab);
    };

    const handleSortChange = (sort: DrawerSortOrder) => {
        setInternalSort(sort);
        if (onSortOrderChange) onSortOrderChange(sort);
    };

    const togglePhrase = (phrase: string) => {
        if (currentPhraseFilters.includes(phrase)) {
            const next = currentPhraseFilters.filter(p => p !== phrase);
            setActivePhraseFilter(next.length === 0 ? 'all' : next.join(','));
        } else {
            const next = [...currentPhraseFilters, phrase];
            setActivePhraseFilter(next.join(','));
        }
    };

    const toggleDiacritic = (word: string) => {
        if (currentDiacriticFilters.includes(word)) {
            const next = currentDiacriticFilters.filter(p => p !== word);
            setActiveDiacriticFilter(next.join(','));
        } else {
            const next = [...currentDiacriticFilters, word];
            setActiveDiacriticFilter(next.join(','));
        }
    };

    const isPhraseActive = currentPhraseFilters.length > 0;
    const isDiacriticActive = currentDiacriticFilters.length > 0;
    const hasAnyActiveFilter = isPhraseActive || isDiacriticActive;

    // Sort phrases: Default is ALPHABETICAL (أ - ي)
    const sortedPhrases = useMemo(() => {
        const copy = [...phraseFilters];
        if (sortOrder === 'alpha') {
            return copy.sort((a, b) => a.phrase.localeCompare(b.phrase, 'ar'));
        } else if (sortOrder === 'length') {
            return copy.sort((a, b) => a.phrase.length - b.phrase.length || b.count - a.count);
        } else {
            return copy.sort((a, b) => b.count - a.count || a.phrase.localeCompare(b.phrase, 'ar'));
        }
    }, [phraseFilters, sortOrder]);

    // Sort diacritics
    const sortedDiacritics = useMemo(() => {
        const copy = [...diacriticVariants];
        if (sortOrder === 'alpha') {
            return copy.sort((a, b) => {
                const anaA = analyzeWordDiacritics(a.word);
                const anaB = analyzeWordDiacritics(b.word);
                return anaA.plainWord.localeCompare(anaB.plainWord, 'ar') || a.word.localeCompare(b.word, 'ar');
            });
        } else if (sortOrder === 'ending') {
            return copy.sort((a, b) => {
                const anaA = analyzeWordDiacritics(a.word);
                const anaB = analyzeWordDiacritics(b.word);
                const orderA = HARAKAH_CATEGORY_META[anaA.endingCategory].order;
                const orderB = HARAKAH_CATEGORY_META[anaB.endingCategory].order;
                if (orderA !== orderB) return orderA - orderB;
                if (anaA.endingSubRank !== anaB.endingSubRank) return anaA.endingSubRank - anaB.endingSubRank;
                return b.count - a.count;
            });
        } else if (sortOrder === 'length') {
            return copy.sort((a, b) => {
                const anaA = analyzeWordDiacritics(a.word);
                const anaB = analyzeWordDiacritics(b.word);
                return anaA.letterCount - anaB.letterCount || b.count - a.count;
            });
        } else {
            return copy.sort((a, b) => b.count - a.count || a.word.localeCompare(b.word, 'ar'));
        }
    }, [diacriticVariants, sortOrder]);

    // Ensure all active filters are always shown in collapsed preview so none are hidden
    const collapsedPhrases = useMemo(() => {
        const top = sortedPhrases.slice(0, 6);
        const topSet = new Set(top.map(p => p.phrase));
        const activeExtras = sortedPhrases.slice(6).filter(p => currentPhraseFilters.includes(p.phrase) && !topSet.has(p.phrase));
        return [...top, ...activeExtras];
    }, [sortedPhrases, currentPhraseFilters]);

    const collapsedDiacritics = useMemo(() => {
        const top = sortedDiacritics.slice(0, 5);
        const topSet = new Set(top.map(d => d.word));
        const activeExtras = sortedDiacritics.slice(5).filter(d => currentDiacriticFilters.includes(d.word) && !topSet.has(d.word));
        return [...top, ...activeExtras];
    }, [sortedDiacritics, currentDiacriticFilters]);

    // If neither filter is relevant, do not render (AFTER all hooks)
    if (!hasPhrases && !hasDiacritics) {
        return null;
    }

    // Effective active tab fallback if current tab has no items
    const effectiveTab: 'phrases' | 'diacritics' = 
        (activeTab === 'phrases' && !hasPhrases && hasDiacritics) ? 'diacritics' :
        (activeTab === 'diacritics' && !hasDiacritics && hasPhrases) ? 'phrases' : activeTab;

    const activeListCount = effectiveTab === 'phrases' ? sortedPhrases.length : sortedDiacritics.length;

    // Determine font size classes based on diacriticFontSize state
    const diacriticTextClass = 
        diacriticFontSize === 'xl' ? 'text-2xl sm:text-3xl' :
        diacriticFontSize === 'md' ? 'text-lg sm:text-xl' :
        'text-xl sm:text-2xl';

    return (
        <div className="mb-5 pb-4 border-b border-border-default/80">
            {/* Top Bar: Tabs + Active Badges + Expand Toggle */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 mb-2.5">
                {/* Tabs */}
                <div className="flex items-center gap-1.5 p-1 bg-surface-subtle border border-border-default rounded-xl">
                    {hasDiacritics && (
                        <button
                            type="button"
                            onClick={() => handleTabChange('diacritics')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                                effectiveTab === 'diacritics'
                                    ? 'bg-surface text-primary shadow-2xs border border-border-default'
                                    : 'text-text-secondary hover:text-text-primary'
                            }`}
                        >
                            <span>شيفرة الهدهد</span>
                            <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                                effectiveTab === 'diacritics' ? 'bg-primary/10 text-primary' : 'bg-surface-hover text-text-muted'
                            }`}>
                                {diacriticVariants.length}
                            </span>
                            {isDiacriticActive && (
                                <span className="w-2 h-2 rounded-full bg-primary animate-pulse" title="فلتر مفعّل" />
                            )}
                        </button>
                    )}

                    {hasPhrases && (
                        <button
                            type="button"
                            onClick={() => handleTabChange('phrases')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                                effectiveTab === 'phrases'
                                    ? 'bg-surface text-primary shadow-2xs border border-border-default'
                                    : 'text-text-secondary hover:text-text-primary'
                            }`}
                        >
                            <span>التراكيب والسياقات</span>
                            <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                                effectiveTab === 'phrases' ? 'bg-primary/10 text-primary' : 'bg-surface-hover text-text-muted'
                            }`}>
                                {phraseFilters.length}
                            </span>
                            {isPhraseActive && (
                                <span className="w-2 h-2 rounded-full bg-primary animate-pulse" title="فلتر مفعّل" />
                            )}
                        </button>
                    )}
                </div>

                {/* Right controls: Reset + Expand/Collapse Button */}
                <div className="flex items-center gap-2">
                    {hasAnyActiveFilter && (
                        <button
                            type="button"
                            onClick={() => {
                                setActivePhraseFilter('all');
                                setActiveDiacriticFilter('');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-rose-600 dark:text-rose-400 bg-rose-500/10 hover:bg-rose-500/20 rounded-lg transition-colors cursor-pointer"
                            title="إلغاء جميع الفلاتر والعودة لكامل النتائج"
                        >
                            <ClearIcon className="w-3.5 h-3.5" />
                            <span>إلغاء الفلتر</span>
                        </button>
                    )}

                    <button
                        type="button"
                        onClick={() => setIsExpanded(!isExpanded)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-border-default bg-surface hover:bg-surface-hover text-xs font-bold text-text-primary transition-all cursor-pointer shadow-2xs"
                        aria-expanded={isExpanded}
                        aria-label={isExpanded ? 'طي سحاب الفلاتر' : 'توسيع سحاب الفلاتر'}
                    >
                        <span>{isExpanded ? 'طي السحاب' : `سحاب الفلاتر (${activeListCount})`}</span>
                        {isExpanded ? (
                            <ChevronUpIcon className="w-4 h-4 text-primary" />
                        ) : (
                            <ChevronDownIcon className="w-4 h-4 text-primary" />
                        )}
                    </button>
                </div>
            </div>

            {/* Collapsed Peek Preview (Single line preview so the user immediately understands what options exist) */}
            {!isExpanded && (
                <div className="flex items-center gap-2 flex-wrap min-h-11 overflow-hidden relative pt-0.5">
                    {effectiveTab === 'phrases' ? (
                        <>
                            <button
                                type="button"
                                onClick={() => setActivePhraseFilter('all')}
                                className={`px-2.5 py-1.5 rounded-lg text-xs transition-all cursor-pointer ${
                                    currentPhraseFilters.length === 0
                                        ? 'bg-primary text-white font-bold shadow-2xs'
                                        : 'bg-surface-subtle text-text-secondary hover:bg-surface-hover'
                                }`}
                            >
                                كل النتائج ({totalCount})
                            </button>
                            {collapsedPhrases.map(({ phrase, count }) => {
                                const isActive = currentPhraseFilters.includes(phrase);
                                return (
                                    <button
                                        key={phrase}
                                        type="button"
                                        onClick={() => togglePhrase(phrase)}
                                        className={`px-2.5 py-1.5 rounded-lg text-xs transition-all cursor-pointer flex items-center gap-1 ${
                                            isActive
                                                ? 'bg-primary text-white font-bold shadow-2xs'
                                                : 'bg-surface-subtle text-text-secondary hover:bg-surface-hover hover:text-text-primary'
                                        }`}
                                    >
                                        {isActive && <CheckIcon className="w-3 h-3 text-white" />}
                                        <span>{phrase}</span>
                                        <span className="text-[10px] opacity-75 font-mono">({count})</span>
                                    </button>
                                );
                            })}
                            {sortedPhrases.length > collapsedPhrases.length && (
                                <button
                                    type="button"
                                    onClick={() => setIsExpanded(true)}
                                    className="text-xs text-primary font-semibold hover:underline px-1 py-1"
                                >
                                    +{sortedPhrases.length - collapsedPhrases.length} المزيد...
                                </button>
                            )}
                        </>
                    ) : (
                        <>
                            <button
                                type="button"
                                onClick={() => setActiveDiacriticFilter('')}
                                className={`px-3 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                                    currentDiacriticFilters.length === 0
                                        ? 'bg-primary text-white font-bold shadow-2xs'
                                        : 'bg-surface-subtle text-text-secondary hover:bg-surface-hover'
                                }`}
                            >
                                كل الحالات ({totalCount})
                            </button>
                            {collapsedDiacritics.map(({ word, count }) => {
                                const isActive = currentDiacriticFilters.includes(word);
                                return (
                                    <button
                                        key={word}
                                        type="button"
                                        onClick={() => toggleDiacritic(word)}
                                        className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer flex items-center gap-2 border ${
                                            isActive
                                                ? 'bg-primary text-white border-primary shadow-xs ring-1 ring-primary'
                                                : 'bg-surface border-border-default text-text-primary hover:bg-surface-hover hover:border-primary/40'
                                        }`}
                                    >
                                        {isActive && <CheckIcon className="w-3.5 h-3.5 text-white shrink-0" />}
                                        <FormattedDiacriticWord
                                            word={word}
                                            isActive={isActive}
                                            fontSizeClass="text-xl sm:text-2xl"
                                        />
                                        <span className={`px-1.5 py-0.5 rounded-md text-[11px] font-mono shrink-0 ${
                                            isActive ? 'bg-white/20 text-white' : 'bg-surface-subtle text-text-muted border border-border-default/60'
                                        }`}>
                                            {count}
                                        </span>
                                    </button>
                                );
                            })}
                            {sortedDiacritics.length > collapsedDiacritics.length && (
                                <button
                                    type="button"
                                    onClick={() => setIsExpanded(true)}
                                    className="text-xs text-primary font-bold hover:underline px-1 py-1"
                                >
                                    +{sortedDiacritics.length - collapsedDiacritics.length} المزيد...
                                </button>
                            )}
                        </>
                    )}
                </div>
            )}

            {/* Expanded Drawer: The dedicated scrollable rectangle */}
            {isExpanded && (
                <div className="mt-2.5 p-3.5 sm:p-5 bg-surface-subtle/80 border border-border-default rounded-2xl shadow-xs animate-fade-in">
                    {/* Header toolbar inside the expanded box */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pb-3 mb-3 border-b border-border-default/60">
                        {/* Sort Options: Default is Alphabetical */}
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="text-text-muted font-medium">ترتيب المفردات:</span>
                            <div className="inline-flex flex-wrap rounded-lg border border-border-default bg-surface p-0.5">
                                <button
                                    type="button"
                                    onClick={() => handleSortChange('alpha')}
                                    className={`px-2.5 py-1 rounded-md font-semibold transition-all cursor-pointer ${
                                        sortOrder === 'alpha'
                                            ? 'bg-primary text-white shadow-2xs'
                                            : 'text-text-secondary hover:text-text-primary'
                                    }`}
                                >
                                    أبجدياً (أ - ي)
                                </button>
                                <button
                                    type="button"
                                    onClick={() => handleSortChange('freq')}
                                    className={`px-2.5 py-1 rounded-md font-semibold transition-all cursor-pointer ${
                                        sortOrder === 'freq'
                                            ? 'bg-primary text-white shadow-2xs'
                                            : 'text-text-secondary hover:text-text-primary'
                                    }`}
                                >
                                    الأكثر تكراراً
                                </button>
                                {effectiveTab === 'diacritics' && (
                                    <button
                                        type="button"
                                        onClick={() => handleSortChange('ending')}
                                        className={`px-2.5 py-1 rounded-md font-semibold transition-all cursor-pointer ${
                                            sortOrder === 'ending'
                                                ? 'bg-primary text-white shadow-2xs'
                                                : 'text-text-secondary hover:text-text-primary'
                                        }`}
                                    >
                                        حركة الآخر
                                    </button>
                                )}
                                <button
                                    type="button"
                                    onClick={() => handleSortChange('length')}
                                    className={`px-2.5 py-1 rounded-md font-semibold transition-all cursor-pointer ${
                                        sortOrder === 'length'
                                            ? 'bg-primary text-white shadow-2xs'
                                            : 'text-text-secondary hover:text-text-primary'
                                    }`}
                                >
                                    حسب الطول
                                </button>
                            </div>

                            {/* Font size zoom controls for diacritics */}
                            {effectiveTab === 'diacritics' && (
                                <div className="inline-flex items-center gap-1 mr-2 border-r border-border-default pr-2">
                                    <span className="text-text-muted text-[11px]">حجم الخط:</span>
                                    <div className="inline-flex rounded-md border border-border-default bg-surface p-0.5">
                                        <button
                                            type="button"
                                            onClick={() => setDiacriticFontSize('md')}
                                            className={`px-2 py-0.5 rounded text-[11px] font-bold transition-all cursor-pointer ${
                                                diacriticFontSize === 'md' ? 'bg-primary text-white' : 'text-text-secondary hover:text-text-primary'
                                            }`}
                                            title="حجم خط عادي"
                                        >
                                            عادي
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setDiacriticFontSize('lg')}
                                            className={`px-2 py-0.5 rounded text-[11px] font-bold transition-all cursor-pointer ${
                                                diacriticFontSize === 'lg' ? 'bg-primary text-white' : 'text-text-secondary hover:text-text-primary'
                                            }`}
                                            title="حجم خط كبير (واضح)"
                                        >
                                            كبير
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setDiacriticFontSize('xl')}
                                            className={`px-2 py-0.5 rounded text-[11px] font-bold transition-all cursor-pointer ${
                                                diacriticFontSize === 'xl' ? 'bg-primary text-white' : 'text-text-secondary hover:text-text-primary'
                                            }`}
                                            title="حجم خط فائق الوضوح"
                                        >
                                            فائق
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Reset current tab filter */}
                        <div className="flex items-center gap-2">
                            {effectiveTab === 'phrases' && currentPhraseFilters.length > 0 && (
                                <button
                                    type="button"
                                    onClick={() => setActivePhraseFilter('all')}
                                    className="text-xs text-primary font-medium hover:underline cursor-pointer"
                                >
                                    إلغاء تحديد التراكيب ({currentPhraseFilters.length})
                                </button>
                            )}
                            {effectiveTab === 'diacritics' && currentDiacriticFilters.length > 0 && (
                                <button
                                    type="button"
                                    onClick={() => setActiveDiacriticFilter('')}
                                    className="text-xs text-primary font-medium hover:underline cursor-pointer"
                                >
                                    إلغاء تحديد التشكيل ({currentDiacriticFilters.length})
                                </button>
                            )}
                        </div>
                    </div>

                    {/* Scrollable list of chips */}
                    <div className="max-h-72 sm:max-h-96 overflow-y-auto pr-1 flex flex-wrap gap-2.5 content-start">
                        {effectiveTab === 'phrases' ? (
                            <>
                                <button
                                    type="button"
                                    onClick={() => setActivePhraseFilter('all')}
                                    className={`px-3 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                                        currentPhraseFilters.length === 0
                                            ? 'bg-primary text-white font-bold shadow-2xs'
                                            : 'bg-surface border border-border-default text-text-secondary hover:bg-surface-hover hover:text-text-primary'
                                    }`}
                                >
                                    عرض كل النتائج ({totalCount})
                                </button>
                                {sortedPhrases.map(({ phrase, count }) => {
                                    const isActive = currentPhraseFilters.includes(phrase);
                                    return (
                                        <button
                                            key={phrase}
                                            type="button"
                                            onClick={() => togglePhrase(phrase)}
                                            className={`px-3 py-2 rounded-xl text-xs transition-all cursor-pointer flex items-center gap-2 ${
                                                isActive
                                                    ? 'bg-primary text-white font-bold shadow-2xs ring-1 ring-primary'
                                                    : 'bg-surface border border-border-default text-text-secondary hover:bg-surface-hover hover:text-text-primary'
                                            }`}
                                        >
                                            {isActive && <CheckIcon className="w-3.5 h-3.5 text-white shrink-0" />}
                                            <span className="text-sm">{phrase}</span>
                                            <span className={`px-1.5 py-0.5 rounded text-[11px] font-mono ${
                                                isActive ? 'bg-white/20 text-white' : 'bg-surface-subtle text-text-muted border border-border-default/60'
                                            }`}>
                                                {count}
                                            </span>
                                        </button>
                                    );
                                })}
                            </>
                        ) : (
                            <>
                                <button
                                    type="button"
                                    onClick={() => setActiveDiacriticFilter('')}
                                    className={`px-4 py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                                        currentDiacriticFilters.length === 0
                                            ? 'bg-primary text-white font-bold shadow-2xs'
                                            : 'bg-surface border border-border-default text-text-secondary hover:bg-surface-hover hover:text-text-primary'
                                    }`}
                                >
                                    عرض كل الحالات ({totalCount})
                                </button>
                                {sortedDiacritics.map(({ word, count }) => {
                                    const isActive = currentDiacriticFilters.includes(word);
                                    return (
                                        <button
                                            key={word}
                                            type="button"
                                            onClick={() => toggleDiacritic(word)}
                                            className={`px-3.5 py-2 sm:py-2.5 rounded-xl transition-all cursor-pointer flex items-center gap-2.5 border shadow-2xs ${
                                                isActive
                                                    ? 'bg-primary text-white border-primary shadow-xs ring-1 ring-primary'
                                                    : 'bg-surface border-border-default text-text-primary hover:bg-surface-hover hover:border-primary/50'
                                            }`}
                                        >
                                            {isActive && <CheckIcon className="w-4 h-4 text-white shrink-0" />}
                                            
                                            <FormattedDiacriticWord
                                                word={word}
                                                isActive={isActive}
                                                fontSizeClass={diacriticTextClass}
                                            />

                                            {/* Dedicated Count Badge */}
                                            <span
                                                className={`px-1.5 py-0.5 rounded-md text-xs font-mono shrink-0 select-none ${
                                                    isActive
                                                        ? 'bg-white/20 text-white font-semibold'
                                                        : 'bg-surface-subtle text-text-secondary border border-border-default/70'
                                                }`}
                                            >
                                                {count}
                                            </span>
                                        </button>
                                    );
                                })}
                            </>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
};

export default React.memo(SearchFiltersDrawer);

