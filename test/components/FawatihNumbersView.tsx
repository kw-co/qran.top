import React, { useState, useMemo, useEffect } from 'react';
import {
    NOORANI_LETTERS_MUSHAF_ORDER,
    QURANIC_FAWATIH_MUSHAF_ORDER,
    analyzeNumberMath,
    solveStrictRepresentations,
    solveBalanceScales,
    analyzeNooraniSetReverse,
    scanQuranAyahsForLetterSet,
    analyzeQuranWordsAndFawatihMap,
    getFatihahVal,
    getNooraniLetterVal,
    type JummalSystem,
    type StrictRepresentation,
    type OrderedBlock,
    type BalanceScaleSolution,
    type EastWestComparison,
    type Fawatih29MapEntry
} from '../utils/fawatihNumberEngine';
import { calculateAyahJummal } from '../utils/jummalEngine';
import type { SurahData } from '../types';
import {
    ChevronLeftIcon,
    SearchIcon,
    CopyIcon,
    CheckIcon,
    ClearIcon,
    PlusIcon,
    MinusIcon
} from './icons';

interface FawatihNumbersViewProps {
    initialNumber?: number;
    simpleCleanData?: SurahData[];
    uthmaniData?: SurahData[];
    onSearch?: (query: string, sourceEdition?: string) => void;
}

type ViewMode = 'zaytouna' | 'eastern' | 'western' | 'compare';
type ScaleRuleTab = 'east_vs_west' | 'fawatih_min' | 'letters_min';
type RuleTab = 'unique_fawatih' | 'hameem_repeat' | 'unique_letters' | 'mushaf_29';
type RefTab = 'fawatih' | 'letters';

const PRESET_CHIPS: { label: string; value: string }[] = [
    { label: '1', value: '1' },
    { label: '5', value: '5' },
    { label: '14', value: '14' },
    { label: '19', value: '19' },
    { label: '24', value: '24' },
    { label: '29', value: '29' },
    { label: '30', value: '30' },
    { label: '48', value: '48' },
    { label: '60', value: '60' },
    { label: '66 (الله)', value: 'الله' },
    { label: '71', value: '71' },
    { label: '114', value: '114' },
    { label: '146', value: '146' },
    { label: '604', value: '604' },
    { label: '1000', value: '1000' },
    { label: '6236', value: '6236' },
    { label: '10000', value: '10000' },
];

export const FawatihNumbersView: React.FC<FawatihNumbersViewProps> = ({
    initialNumber,
    simpleCleanData = [],
    uthmaniData = []
}) => {
    const [rawInput, setRawInput] = useState<string>(() =>
        initialNumber && !isNaN(initialNumber) && initialNumber > 0 ? String(initialNumber) : '114'
    );
    const [viewMode, setViewMode] = useState<ViewMode>('zaytouna');
    const [scaleTab, setScaleTab] = useState<ScaleRuleTab>('east_vs_west');
    const [ewScope, setEwScope] = useState<'fawatih' | 'letters'>('fawatih');
    const [activeRule, setActiveRule] = useState<RuleTab>('unique_fawatih');
    const [copiedId, setCopiedId] = useState<string | null>(null);
    const [showAllResults, setShowAllResults] = useState<boolean>(false);
    const [showAllScales, setShowAllScales] = useState<boolean>(false);
    const [showAllEW, setShowAllEW] = useState<boolean>(false);
    const [showAllWE, setShowAllWE] = useState<boolean>(false);
    const [showRef, setShowRef] = useState<boolean>(false);
    const [refTab, setRefTab] = useState<RefTab>('fawatih');
    const [wordJummalDirection, setWordJummalDirection] = useState<'eastern' | 'western'>('eastern');
    const [noSharedLetters, setNoSharedLetters] = useState<boolean>(true);

    // خريطة فواتح السور الـ 29 وتوليد العدد من الفواتح الحاضنة
    const [selectedCorpusWords, setSelectedCorpusWords] = useState<string[]>([]);
    const [showAllCorpusWords, setShowAllCorpusWords] = useState<boolean>(false);
    const [manualFawatihSurahs, setManualFawatihSurahs] = useState<number[] | undefined>(undefined);
    const [hoveredMapSurah, setHoveredMapSurah] = useState<Fawatih29MapEntry | null>(null);
    const [activeFawatihGenTab, setActiveFawatihGenTab] = useState<'direct' | 'balance' | 'slots29' | 'max_fawatih' | 'max_letters'>('direct');

    // مختبر الهندسة العكسية لمجموعة أحرف نورانية
    const [showReverseLab, setShowReverseLab] = useState<boolean>(false);
    const [revLetters, setRevLetters] = useState<string[]>(['ع', 'س', 'ق', 'ص', 'ط']);
    const [revRepeat, setRevRepeat] = useState<number>(7);
    const [companionWord, setCompanionWord] = useState<string>('موتي');
    const [showAyahScan, setShowAyahScan] = useState<boolean>(false);

    useEffect(() => {
        if (initialNumber && !isNaN(initialNumber) && initialNumber > 0) {
            setRawInput(String(initialNumber));
        }
    }, [initialNumber]);

    // إذا كان المدخل أرقاماً يُؤخذ كعدد؛ وإذا كان حروفاً عربية يُحسب بالجُمَّل (لينتج أي كلمة من المصحف!)
    const activeSystem: JummalSystem = viewMode === 'compare' ? 'zaytouna' : viewMode;

    const effectiveWordDirection: 'eastern' | 'western' =
        viewMode === 'western' ? 'western' : viewMode === 'eastern' ? 'eastern' : wordJummalDirection;

    const parsedInput = useMemo(() => {
        const trimmed = rawInput.trim();
        if (!trimmed) return { targetNumber: 0, isWord: false, wordText: '', easternVal: 0, westernVal: 0 };

        const normalizedDigits = trimmed.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d).toString());
        if (/^[0-9]+$/.test(normalizedDigits)) {
            const num = Math.min(999999, parseInt(normalizedDigits, 10) || 0);
            return { targetNumber: num, isWord: false, wordText: '', easternVal: num, westernVal: num };
        }

        // حساب قيمة الكلمة أو الجملة العربية بالجمل المشرقي والمغربي
        const eastAnalysis = calculateAyahJummal(trimmed, 'eastern');
        const westAnalysis = calculateAyahJummal(trimmed, 'western');
        const activeVal = effectiveWordDirection === 'western' ? westAnalysis.total : eastAnalysis.total;

        return {
            targetNumber: Math.min(999999, activeVal),
            isWord: true,
            wordText: trimmed,
            easternVal: eastAnalysis.total,
            westernVal: westAnalysis.total,
        };
    }, [rawInput, effectiveWordDirection]);

    const targetNumber = parsedInput.targetNumber;

    const selectValue = (val: string | number) => {
        setRawInput(String(val));
        setShowAllResults(false);
        setShowAllScales(false);
        setShowAllEW(false);
        setShowAllWE(false);
        setSelectedCorpusWords([]);
        setShowAllCorpusWords(false);
        setManualFawatihSurahs(undefined);
        setHoveredMapSurah(null);
    };

    const effectiveUthmani = useMemo(
        () => (uthmaniData && uthmaniData.length > 0 ? uthmaniData : simpleCleanData),
        [uthmaniData, simpleCleanData]
    );

    useEffect(() => {
        setSelectedCorpusWords([]);
        setShowAllCorpusWords(false);
        setManualFawatihSurahs(undefined);
        setHoveredMapSurah(null);
    }, [targetNumber, activeSystem]);

    const fawatihMapAnalysis = useMemo(() => {
        if (targetNumber <= 0 || effectiveUthmani.length === 0) return null;
        return analyzeQuranWordsAndFawatihMap(
            targetNumber,
            activeSystem,
            effectiveUthmani,
            selectedCorpusWords,
            manualFawatihSurahs,
            noSharedLetters
        );
    }, [targetNumber, activeSystem, effectiveUthmani, selectedCorpusWords, manualFawatihSurahs, noSharedLetters]);

    useEffect(() => {
        if (!fawatihMapAnalysis) return;
        const mapCounts: Record<'direct' | 'balance' | 'slots29' | 'max_fawatih' | 'max_letters', number> = {
            direct: fawatihMapAnalysis.directSumsFromActive.length,
            balance: fawatihMapAnalysis.balancesFromActive.length,
            slots29: fawatihMapAnalysis.slots29FromActive.length,
            max_fawatih: fawatihMapAnalysis.maxRepeatFawatihFromActive.length,
            max_letters: fawatihMapAnalysis.maxRepeatLettersFromActive.length,
        };
        if (mapCounts[activeFawatihGenTab] === 0) {
            const firstAvail = (['direct', 'max_fawatih', 'slots29', 'balance', 'max_letters'] as const).find(k => mapCounts[k] > 0);
            if (firstAvail) setActiveFawatihGenTab(firstAvail);
        }
    }, [fawatihMapAnalysis]);

    const toggleCorpusWord = (cleanWord: string) => {
        setManualFawatihSurahs(undefined);
        setSelectedCorpusWords(prev =>
            prev.includes(cleanWord) ? prev.filter(w => w !== cleanWord) : [...prev, cleanWord]
        );
    };

    const toggleMapSurah = (surahNum: number) => {
        const baseList =
            manualFawatihSurahs !== undefined
                ? manualFawatihSurahs
                : (fawatihMapAnalysis?.surahStats.filter(s => s.isMentioned).map(s => s.surah) ?? []);
        const nextList = baseList.includes(surahNum)
            ? baseList.filter(s => s !== surahNum)
            : [...baseList, surahNum];
        setManualFawatihSurahs(nextList);
    };

    // 1. التحليل الرياضي والمقابل النوراني
    const mathAnalysis = useMemo(() => {
        if (targetNumber <= 0) return null;
        return analyzeNumberMath(targetNumber, activeSystem);
    }, [targetNumber, activeSystem]);

    // 2. الميزان ذو الكفتين (جمع + وطرح −)
    const balanceScales = useMemo(() => {
        if (targetNumber <= 0) return null;
        return solveBalanceScales(targetNumber, activeSystem, noSharedLetters);
    }, [targetNumber, activeSystem, noSharedLetters]);

    // التبديل التلقائي إذا كان فرز شرق/غرب فارغاً في الفواتح والحروف معاً
    useEffect(() => {
        if (!balanceScales) return;
        const ewTotal =
            balanceScales.eastVsWestFawatih.eastMinusWestCount +
            balanceScales.eastVsWestFawatih.westMinusEastCount +
            balanceScales.eastVsWestLetters.eastMinusWestCount +
            balanceScales.eastVsWestLetters.westMinusEastCount;
        const mapCounts: Record<ScaleRuleTab, number> = {
            east_vs_west: ewTotal,
            fawatih_min: balanceScales.fawatihMinWeights.length,
            letters_min: balanceScales.lettersMinWeights.length,
        };
        if (mapCounts[scaleTab] === 0) {
            const first = (['east_vs_west', 'fawatih_min', 'letters_min'] as ScaleRuleTab[]).find(k => mapCounts[k] > 0);
            if (first) setScaleTab(first);
        }
    }, [balanceScales]);

    const activeEW: EastWestComparison | null = useMemo(() => {
        if (!balanceScales) return null;
        return ewScope === 'fawatih' ? balanceScales.eastVsWestFawatih : balanceScales.eastVsWestLetters;
    }, [balanceScales, ewScope]);

    const activeScaleList: BalanceScaleSolution[] = useMemo(() => {
        if (!balanceScales) return [];
        switch (scaleTab) {
            case 'east_vs_west': return balanceScales.eastVsWestBalances;
            case 'fawatih_min': return balanceScales.fawatihMinWeights;
            case 'letters_min': return balanceScales.lettersMinWeights;
        }
    }, [balanceScales, scaleTab]);

    // 3. التمثيلات بالجمع المرتّب بترتيب المصحف
    const strictResults = useMemo(() => {
        if (targetNumber <= 0) return null;
        return solveStrictRepresentations(targetNumber, activeSystem, noSharedLetters);
    }, [targetNumber, activeSystem, noSharedLetters]);

    const compareResults = useMemo(() => {
        if (viewMode !== 'compare' || targetNumber <= 0) return null;
        return {
            zaytouna: solveStrictRepresentations(targetNumber, 'zaytouna', noSharedLetters),
            eastern: solveStrictRepresentations(targetNumber, 'eastern', noSharedLetters),
            western: solveStrictRepresentations(targetNumber, 'western', noSharedLetters),
        };
    }, [viewMode, targetNumber, noSharedLetters]);

    const activeList: StrictRepresentation[] = useMemo(() => {
        if (!strictResults) return [];
        switch (activeRule) {
            case 'unique_fawatih': return strictResults.uniqueOrderedFawatih;
            case 'hameem_repeat': return strictResults.haMeemRepeatOrdered;
            case 'unique_letters': return strictResults.uniqueOrderedNooraniLetters;
            case 'mushaf_29': return strictResults.mushaf29Ordered;
        }
    }, [strictResults, activeRule]);

    // 4. تحليل الهندسة العكسية للأحرف النورانية المختارة
    const reverseAnalysis = useMemo(() => {
        if (!showReverseLab || revLetters.length === 0) return null;
        return analyzeNooraniSetReverse(revLetters, revRepeat);
    }, [showReverseLab, revLetters, revRepeat]);

    const companionJummal = useMemo(() => {
        const w = companionWord.trim();
        if (!showReverseLab || !w) return null;
        const sysDir: 'eastern' | 'western' = activeSystem === 'western' ? 'western' : 'eastern';
        const res = calculateAyahJummal(w, sysDir);
        return {
            word: w,
            single: res.total,
            repeated: res.total * revRepeat,
        };
    }, [showReverseLab, companionWord, activeSystem, revRepeat]);

    const ayahsLetterScan = useMemo(() => {
        if (!showReverseLab || !showAyahScan || revLetters.length === 0 || simpleCleanData.length === 0) {
            return null;
        }
        return scanQuranAyahsForLetterSet(simpleCleanData, revLetters, 12);
    }, [showReverseLab, showAyahScan, revLetters, simpleCleanData]);

    const toggleRevLetter = (ch: string) => {
        setRevLetters(prev =>
            prev.includes(ch) ? prev.filter(x => x !== ch) : [...prev, ch]
        );
        setShowAyahScan(false);
    };

    useEffect(() => {
        if (!strictResults || viewMode === 'compare') return;
        const counts: Record<RuleTab, number> = {
            unique_fawatih: strictResults.uniqueOrderedFawatih.length,
            hameem_repeat: strictResults.haMeemRepeatOrdered.length,
            unique_letters: strictResults.uniqueOrderedNooraniLetters.length,
            mushaf_29: strictResults.mushaf29Ordered.length,
        };
        if (counts[activeRule] === 0) {
            const firstAvailable = (['unique_fawatih', 'hameem_repeat', 'unique_letters', 'mushaf_29'] as RuleTab[])
                .find(k => counts[k] > 0);
            if (firstAvailable) {
                setActiveRule(firstAvailable);
            }
        }
    }, [strictResults]);

    const handleCopy = (id: string, text: string) => {
        if (!navigator?.clipboard) return;
        navigator.clipboard.writeText(text).then(() => {
            setCopiedId(id);
            setTimeout(() => setCopiedId(null), 1600);
        }).catch(() => {});
    };

    const handleSearchJummal = (num: number, sys: JummalSystem) => {
        window.location.hash = `#/search/number/${num}?jummal=${sys}&jscope=all`;
    };

    const renderBlock = (block: OrderedBlock, idx: number, total: number, panVariant: 'neutral' | 'right' | 'left' = 'neutral') => {
        const borderCls =
            panVariant === 'right'
                ? 'border-emerald-500/40 bg-emerald-500/5 dark:bg-emerald-950/20'
                : panVariant === 'left'
                ? 'border-rose-500/40 bg-rose-500/5 dark:bg-rose-950/20'
                : 'border-border/80 bg-surface-50 dark:bg-surface-950';

        const textCls =
            panVariant === 'left'
                ? 'text-rose-700 dark:text-rose-300'
                : 'text-emerald-700 dark:text-emerald-300';

        return (
            <React.Fragment key={`${block.text}_${idx}`}>
                <div className={`inline-flex flex-col items-center border px-2.5 py-1.5 rounded-xl min-w-[50px] ${borderCls}`}>
                    <div className="flex items-baseline gap-1">
                        <span className={`font-serif text-xl font-bold ${textCls}`}>
                            {block.text}
                        </span>
                        {block.repeatCount > 1 && (
                            <span className="font-mono text-xs font-bold text-amber-600 dark:text-amber-400">
                                ×{block.repeatCount}
                            </span>
                        )}
                    </div>
                    <span className="font-mono text-[11px] font-semibold text-text-primary">
                        {block.value * block.repeatCount}
                    </span>
                    <span className="text-[10px] text-text-tertiary">
                        {block.surahLabel}
                    </span>
                </div>
                {idx < total - 1 && (
                    <span className="font-mono text-base text-text-tertiary font-bold">+</span>
                )}
            </React.Fragment>
        );
    };

    const renderBalanceVisual = (sol: BalanceScaleSolution, isPrimary: boolean, compact = false, listIdx = 0) => (
        <div
            key={`${sol.id}_${listIdx}`}
            className={`rounded-2xl border ${compact ? 'p-3 space-y-2.5' : 'p-4 space-y-3'} transition-all ${
                isPrimary
                    ? 'bg-surface-50 dark:bg-surface-950 border-amber-500/50 shadow-sm'
                    : 'bg-surface-100/70 dark:bg-surface-900/70 border-border/70'
            }`}
        >
            {/* شريط علوي للميزان */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                    <span className="font-mono font-bold px-2 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300">
                        {sol.totalWeights} {sol.totalWeights === 1 ? 'وزن' : sol.totalWeights === 2 ? 'وزنان' : sol.totalWeights <= 10 ? 'أوزان' : 'وزناً'}
                    </span>
                    {!compact && sol.eastWestLabel && (
                        <span className="text-[11px] font-semibold text-text-secondary">
                            {sol.eastWestLabel}
                        </span>
                    )}
                </div>

                <button
                    onClick={() => handleCopy(sol.id, sol.expression)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-1 rounded-lg hover:bg-surface-200 dark:hover:bg-surface-800 text-text-secondary transition-colors"
                >
                    {copiedId === sol.id ? (
                        <>
                            <CheckIcon className="w-3.5 h-3.5 text-emerald-600" />
                            <span className="text-emerald-600">نُسخ</span>
                        </>
                    ) : (
                        <>
                            <CopyIcon className="w-3.5 h-3.5" />
                            <span>نسخ</span>
                        </>
                    )}
                </button>
            </div>

            {/* الكفتان */}
            <div
                className={compact ? 'grid grid-cols-1 gap-2' : 'grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] items-center gap-3'}
                dir="rtl"
            >
                {/* كفة اليمين (+) */}
                <div className="border border-emerald-500/30 bg-emerald-500/5 dark:bg-emerald-950/10 rounded-xl p-2.5 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-emerald-700 dark:text-emerald-300">كفّة الجمع (+)</span>
                        <span className="font-mono font-bold text-emerald-700 dark:text-emerald-300">+{sol.rightSum}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                        {sol.rightPan.map((b, i) => renderBlock(b, i, sol.rightPan.length, 'right'))}
                    </div>
                </div>

                {/* محور الميزان الوسطي */}
                {!compact && (
                    <div className="flex md:flex-col items-center justify-center gap-1 px-2 py-1">
                        <span className="text-xl">⚖️</span>
                        <span className="font-mono text-xs font-bold text-text-tertiary">
                            {sol.leftPan.length > 0 ? '−' : '='}
                        </span>
                        <span className="font-mono text-sm font-bold text-amber-700 dark:text-amber-300 px-2.5 py-0.5 rounded-lg bg-amber-500/10 border border-amber-500/30">
                            {sol.targetNumber}
                        </span>
                    </div>
                )}

                {/* كفة اليسار (-) */}
                <div className={`border rounded-xl p-2.5 space-y-2 ${
                    sol.leftPan.length > 0
                        ? 'border-rose-500/30 bg-rose-500/5 dark:bg-rose-950/10'
                        : 'border-border/50 bg-surface-100/50 dark:bg-surface-900/50'
                }`}>
                    <div className="flex items-center justify-between text-xs">
                        <span className={`font-bold ${sol.leftPan.length > 0 ? 'text-rose-700 dark:text-rose-300' : 'text-text-tertiary'}`}>
                            كفّة الطرح (−)
                        </span>
                        <span className={`font-mono font-bold ${sol.leftPan.length > 0 ? 'text-rose-700 dark:text-rose-300' : 'text-text-tertiary'}`}>
                            {sol.leftSum > 0 ? `−${sol.leftSum}` : '0'}
                        </span>
                    </div>
                    {sol.leftPan.length > 0 ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                            {sol.leftPan.map((b, i) => renderBlock(b, i, sol.leftPan.length, 'left'))}
                        </div>
                    ) : (
                        <div className="text-xs text-text-tertiary py-1 text-center">وزن مباشر دون طرح</div>
                    )}
                </div>
            </div>
        </div>
    );

    const renderRepresentationRow = (rep: StrictRepresentation, index: number) => (
        <div
            key={`${rep.id}_${index}`}
            className="bg-surface-100 dark:bg-surface-900 border border-border/70 rounded-2xl p-3.5 sm:p-4 space-y-2.5 hover:border-emerald-500/40 transition-colors"
        >
            <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-text-tertiary">#{index + 1}</span>
                    {rep.isTailOnlyHaMeem && (
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300">
                            حم وما بعدها فقط
                        </span>
                    )}
                    <span className="text-text-tertiary font-mono">
                        {rep.totalItemsCount} {rep.ruleType === 'unique_letters' ? 'حروف' : 'فواتح'}
                    </span>
                </div>

                <button
                    onClick={() => handleCopy(rep.id, `${rep.expression} = ${rep.targetNumber}`)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-1 rounded-lg hover:bg-surface-200 dark:hover:bg-surface-800 text-text-secondary transition-colors"
                >
                    {copiedId === rep.id ? (
                        <>
                            <CheckIcon className="w-3.5 h-3.5 text-emerald-600" />
                            <span className="text-emerald-600">نُسخ</span>
                        </>
                    ) : (
                        <>
                            <CopyIcon className="w-3.5 h-3.5" />
                            <span>نسخ</span>
                        </>
                    )}
                </button>
            </div>

            <div className="flex flex-wrap items-center gap-2" dir="rtl">
                {rep.blocks.map((b, i) => renderBlock(b, i, rep.blocks.length))}
                <span className="font-mono text-lg text-text-tertiary font-bold">=</span>
                <span className="font-mono text-xl font-bold text-emerald-700 dark:text-emerald-400 px-2.5 py-1 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
                    {rep.targetNumber}
                </span>
            </div>
        </div>
    );

    const visibleList = showAllResults ? activeList : activeList.slice(0, 6);
    const visibleScales = showAllScales ? activeScaleList : activeScaleList.slice(0, 4);

    return (
        <div className="min-h-screen bg-surface-50 dark:bg-surface-950 text-text-primary pb-20 font-sans antialiased">
            {/* شريط علوي مختصر */}
            <header className="sticky top-0 z-30 bg-surface-50/95 dark:bg-surface-950/95 backdrop-blur-md border-b border-border/40 py-3 px-4 sm:px-6">
                <div className="max-w-5xl mx-auto flex items-center justify-between gap-3">
                    <button
                        onClick={() => { window.location.hash = '#/structure'; }}
                        className="inline-flex items-center gap-1.5 text-sm font-semibold text-text-secondary hover:text-primary transition-colors py-1.5 px-2.5 rounded-lg hover:bg-surface-200/60 dark:hover:bg-surface-800/60"
                    >
                        <ChevronLeftIcon className="w-4 h-4 rotate-180" />
                        <span>بنية المصحف</span>
                    </button>

                    <h1 className="text-sm sm:text-base font-bold text-text-primary truncate">
                        تمثيل الأعداد وموازين فواتح السور
                    </h1>

                    <button
                        onClick={() => targetNumber > 0 && handleSearchJummal(targetNumber, activeSystem)}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-primary/10 text-primary hover:bg-primary hover:text-white transition-all"
                    >
                        <SearchIcon className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">بحث بالمصحف</span>
                    </button>
                </div>
            </header>

            <main className="max-w-5xl mx-auto px-4 sm:px-6 pt-5 space-y-5">
                {/* 1. لوحة الإدخال (رقم أو كلمة من المصحف) + النظام */}
                <section className="bg-surface-100 dark:bg-surface-900 border border-border/60 rounded-2xl p-4 sm:p-5 space-y-4">
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                        {/* إدخال عدد أو كلمة */}
                        <div className="relative flex-1 flex items-center">
                            <input
                                id="fawatih-num-input"
                                type="text"
                                value={rawInput}
                                onChange={(e) => selectValue(e.target.value)}
                                placeholder="أدخل عدداً (114، 10000) أو كلمة (الله، زيتونة)..."
                                className="w-full text-xl sm:text-2xl font-bold px-4 py-2 bg-surface-50 dark:bg-surface-950 border border-border rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 text-center text-text-primary"
                            />
                            {rawInput && (
                                <button
                                    onClick={() => setRawInput('')}
                                    className="absolute left-3 p-1 text-text-tertiary hover:text-text-primary"
                                    title="مسح"
                                >
                                    <ClearIcon className="w-4 h-4" />
                                </button>
                            )}
                        </div>

                        {/* أزرار +/- */}
                        <div className="flex items-center justify-center gap-1.5">
                            <button onClick={() => selectValue(Math.max(1, targetNumber - 10))} className="px-2.5 py-2 text-xs font-mono font-bold bg-surface-200 dark:bg-surface-800 hover:bg-surface-300 dark:hover:bg-surface-700 rounded-lg">-10</button>
                            <button onClick={() => selectValue(Math.max(1, targetNumber - 1))} className="p-2 bg-surface-200 dark:bg-surface-800 hover:bg-surface-300 dark:hover:bg-surface-700 rounded-lg" title="-1"><MinusIcon className="w-4 h-4" /></button>
                            <button onClick={() => selectValue(targetNumber + 1)} className="p-2 bg-surface-200 dark:bg-surface-800 hover:bg-surface-300 dark:hover:bg-surface-700 rounded-lg" title="+1"><PlusIcon className="w-4 h-4" /></button>
                            <button onClick={() => selectValue(targetNumber + 10)} className="px-2.5 py-2 text-xs font-mono font-bold bg-surface-200 dark:bg-surface-800 hover:bg-surface-300 dark:hover:bg-surface-700 rounded-lg">+10</button>
                        </div>

                        {/* اختيار النظام */}
                        <div className="grid grid-cols-4 gap-1.5 sm:w-[340px]">
                            <button
                                onClick={() => setViewMode('zaytouna')}
                                className={`py-2 px-1.5 rounded-xl text-xs font-bold border transition-all ${
                                    viewMode === 'zaytouna'
                                        ? 'bg-amber-500/15 border-amber-500 text-amber-700 dark:text-amber-300'
                                        : 'bg-surface-50 dark:bg-surface-950 border-border/70 text-text-secondary'
                                }`}
                            >
                                زيتونة 🫒
                            </button>
                            <button
                                onClick={() => setViewMode('eastern')}
                                className={`py-2 px-1.5 rounded-xl text-xs font-bold border transition-all ${
                                    viewMode === 'eastern'
                                        ? 'bg-primary/15 border-primary text-primary'
                                        : 'bg-surface-50 dark:bg-surface-950 border-border/70 text-text-secondary'
                                }`}
                            >
                                مشرقي
                            </button>
                            <button
                                onClick={() => setViewMode('western')}
                                className={`py-2 px-1.5 rounded-xl text-xs font-bold border transition-all ${
                                    viewMode === 'western'
                                        ? 'bg-primary/15 border-primary text-primary'
                                        : 'bg-surface-50 dark:bg-surface-950 border-border/70 text-text-secondary'
                                }`}
                            >
                                مغربي
                            </button>
                            <button
                                onClick={() => setViewMode('compare')}
                                className={`py-2 px-1.5 rounded-xl text-xs font-bold border transition-all ${
                                    viewMode === 'compare'
                                        ? 'bg-purple-500/15 border-purple-500 text-purple-700 dark:text-purple-300'
                                        : 'bg-surface-50 dark:bg-surface-950 border-border/70 text-text-secondary'
                                }`}
                            >
                                مقارنة
                            </button>
                        </div>
                    </div>

                    {/* شريط نتيجة الكلمة إذا أدخل المستخدم كلمة قرآنية */}
                    {parsedInput.isWord && (
                        <div className="flex flex-wrap items-center justify-between gap-2 bg-emerald-500/10 border border-emerald-500/30 rounded-xl px-3.5 py-2 text-xs">
                            <div className="flex items-center gap-2">
                                <span className="font-bold text-emerald-700 dark:text-emerald-300">«{parsedInput.wordText}»</span>
                                <span className="font-mono font-bold text-text-primary">= {targetNumber}</span>
                                {parsedInput.easternVal !== parsedInput.westernVal && (
                                    <span className="text-text-tertiary font-mono">
                                        (شرقي: {parsedInput.easternVal} · غربي: {parsedInput.westernVal})
                                    </span>
                                )}
                            </div>
                            {parsedInput.easternVal !== parsedInput.westernVal && (viewMode === 'zaytouna' || viewMode === 'compare') && (
                                <div className="flex items-center gap-1">
                                    <button
                                        onClick={() => setWordJummalDirection('eastern')}
                                        className={`px-2 py-0.5 rounded font-semibold ${wordJummalDirection === 'eastern' ? 'bg-emerald-600 text-white' : 'bg-surface-50 dark:bg-surface-950 text-text-secondary'}`}
                                    >
                                        وزن الشرقي ({parsedInput.easternVal})
                                    </button>
                                    <button
                                        onClick={() => setWordJummalDirection('western')}
                                        className={`px-2 py-0.5 rounded font-semibold ${wordJummalDirection === 'western' ? 'bg-amber-600 text-white' : 'bg-surface-50 dark:bg-surface-950 text-text-secondary'}`}
                                    >
                                        وزن الغربي ({parsedInput.westernVal})
                                    </button>
                                </div>
                            )}
                        </div>
                    )}

                    {/* أرقام وكلمات سريعة + زر الهندسة العكسية */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-border/40">
                        <div className="flex flex-wrap items-center gap-1.5">
                            {PRESET_CHIPS.map(chip => {
                                const isMatch = rawInput.trim() === chip.value;
                                return (
                                    <button
                                        key={chip.value}
                                        onClick={() => selectValue(chip.value)}
                                        className={`font-mono text-xs px-2.5 py-1 rounded-lg border transition-all ${
                                            isMatch
                                                ? 'bg-emerald-600 text-white border-emerald-600 font-bold'
                                                : 'bg-surface-50 dark:bg-surface-950 border-border/60 text-text-secondary hover:border-emerald-500/50'
                                        }`}
                                    >
                                        {chip.label}
                                    </button>
                                );
                            })}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            <button
                                onClick={() => setNoSharedLetters(v => !v)}
                                className={`text-xs font-bold px-3 py-1.5 rounded-xl border transition-all ${
                                    noSharedLetters
                                        ? 'bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 border-emerald-600/50'
                                        : 'bg-surface-50 dark:bg-surface-950 text-text-secondary border-border/70 hover:border-emerald-500/40'
                                }`}
                                title="منع الجمع بين فاتحتين تشتركان في حرف نوراني واحد (مثلاً: طس ≠ طسم، الم ≠ حم)"
                            >
                                {noSharedLetters ? '✓ منع تقاطع الحروف (الم ≠ حم، طس ≠ طسم)' : 'السماح بتقاطع الحروف بين الفواتح'}
                            </button>

                            <button
                                onClick={() => setShowReverseLab(v => !v)}
                                className={`text-xs font-bold px-3 py-1.5 rounded-xl border transition-all ${
                                    showReverseLab
                                        ? 'bg-purple-600 text-white border-purple-600'
                                        : 'bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/35 hover:bg-purple-500/20'
                                }`}
                            >
                                {showReverseLab ? 'إخفاء الهندسة العكسية ▲' : 'الهندسة العكسية: ع س ق ص ط × 7 ▼'}
                            </button>
                        </div>
                    </div>
                </section>

                {/* 1.5 مختبر الهندسة العكسية لمجموعة أحرف نورانية (ع س ق ص ط × 7) */}
                {showReverseLab && (
                    <section className="bg-surface-100 dark:bg-surface-900 border border-purple-500/35 rounded-2xl p-4 sm:p-5 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <h2 className="text-sm font-bold text-text-primary">
                                الهندسة العكسية لمجموعة حروف نورانية في المصحف
                            </h2>
                            <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                    onClick={() => { setRevLetters(['ع', 'س', 'ق', 'ص', 'ط']); setRevRepeat(7); setShowAyahScan(false); }}
                                    className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-purple-600/15 text-purple-700 dark:text-purple-300 border border-purple-500/30 hover:bg-purple-600/25"
                                >
                                    ع س ق ص ط × 7
                                </button>
                                <button
                                    onClick={() => { setRevLetters(['ع', 'س', 'ق']); setRevRepeat(7); setShowAyahScan(false); }}
                                    className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-surface-50 dark:bg-surface-950 text-text-secondary border border-border/70 hover:border-purple-500/40"
                                >
                                    عسق × 7
                                </button>
                                <button
                                    onClick={() => { setRevLetters(['ح', 'م']); setRevRepeat(7); setShowAyahScan(false); }}
                                    className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-surface-50 dark:bg-surface-950 text-text-secondary border border-border/70 hover:border-purple-500/40"
                                >
                                    حم × 7
                                </button>
                                <button
                                    onClick={() => { setRevLetters(['ا', 'ل', 'م', 'ر', 'ك', 'هـ', 'ي', 'ح', 'ن']); setRevRepeat(1); setShowAyahScan(false); }}
                                    className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-surface-50 dark:bg-surface-950 text-text-secondary border border-border/70 hover:border-purple-500/40"
                                >
                                    الـ 9 الباقية
                                </button>
                            </div>
                        </div>

                        {/* منتقي الحروف الـ 14 + عدد التكرار */}
                        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
                            <div className="flex flex-wrap gap-1.5" dir="rtl">
                                {NOORANI_LETTERS_MUSHAF_ORDER.map(l => {
                                    const active = revLetters.includes(l.char);
                                    return (
                                        <button
                                            key={l.char}
                                            onClick={() => toggleRevLetter(l.char)}
                                            className={`w-9 h-9 rounded-xl font-serif text-lg font-bold border transition-all ${
                                                active
                                                    ? 'bg-purple-600 text-white border-purple-600 shadow-xs'
                                                    : 'bg-surface-50 dark:bg-surface-950 text-text-secondary border-border/70 hover:border-purple-500/50'
                                            }`}
                                            title={`${l.name} — ${l.firstSurahName}`}
                                        >
                                            {l.char}
                                        </button>
                                    );
                                })}
                            </div>

                            <div className="flex items-center gap-2 shrink-0 bg-surface-50 dark:bg-surface-950 px-3 py-1.5 rounded-xl border border-border/70">
                                <span className="text-xs font-bold text-text-secondary">التكرار:</span>
                                <button onClick={() => setRevRepeat(r => Math.max(1, r - 1))} className="p-1 rounded bg-surface-200 dark:bg-surface-800 hover:bg-surface-300"><MinusIcon className="w-3.5 h-3.5" /></button>
                                <span className="font-mono text-sm font-bold text-purple-700 dark:text-purple-300 min-w-[34px] text-center" dir="ltr">×{revRepeat}</span>
                                <button onClick={() => setRevRepeat(r => Math.min(99, r + 1))} className="p-1 rounded bg-surface-200 dark:bg-surface-800 hover:bg-surface-300"><PlusIcon className="w-3.5 h-3.5" /></button>
                            </div>
                        </div>

                        {reverseAnalysis && (
                            <div className="space-y-4">
                                {/* 1. الجذر القرآني في الفواتح */}
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                    <div className="bg-surface-50 dark:bg-surface-950 border border-border/70 rounded-xl p-3 space-y-2">
                                        <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300 block">
                                            فواتح قرآنية كاملة من هذه الحروف ({reverseAnalysis.fullSubsetFawatih.length}):
                                        </span>
                                        {reverseAnalysis.fullSubsetFawatih.length > 0 ? (
                                            <div className="flex flex-wrap gap-1.5">
                                                {reverseAnalysis.fullSubsetFawatih.map(f => (
                                                    <span
                                                        key={f.text}
                                                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs"
                                                    >
                                                        <span className="font-serif text-base font-bold text-emerald-700 dark:text-emerald-300">{f.text}</span>
                                                        <span className="text-[11px] text-text-secondary">{f.surahLabel}</span>
                                                    </span>
                                                ))}
                                            </div>
                                        ) : (
                                            <span className="text-xs text-text-tertiary">لا توجد فاتحة كاملة محصورة في هذه الحروف وحدها.</span>
                                        )}
                                    </div>

                                    <div className="bg-surface-50 dark:bg-surface-950 border border-border/70 rounded-xl p-3 space-y-2">
                                        <span className="text-xs font-bold text-text-secondary block">
                                            فواتح أخرى تشترك معها ({reverseAnalysis.intersectingFawatih.length}):
                                        </span>
                                        <div className="flex flex-wrap gap-1.5">
                                            {reverseAnalysis.intersectingFawatih.map(f => (
                                                <span
                                                    key={f.text}
                                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-surface-100 dark:bg-surface-900 border border-border/70 text-xs"
                                                >
                                                    <span className="font-serif font-bold text-text-primary">{f.text}</span>
                                                    <span className="text-[10px] text-emerald-600 dark:text-emerald-400">({f.matchedLetters.join('،')})</span>
                                                    <span className="text-[10px] text-text-tertiary">{f.surahLabel}</span>
                                                </span>
                                            ))}
                                        </div>
                                    </div>
                                </div>

                                {/* 2. جدول الأرقام والقابلية على 7 في الأنظمة الثلاثة */}
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                    {([
                                        { key: 'zaytouna', title: 'زيتونة 🫒', data: reverseAnalysis.systems.zaytouna },
                                        { key: 'eastern', title: 'مشرقي', data: reverseAnalysis.systems.eastern },
                                        { key: 'western', title: 'مغربي', data: reverseAnalysis.systems.western },
                                    ] as const).map(col => (
                                        <div key={col.key} className="bg-surface-50 dark:bg-surface-950 border border-border/70 rounded-xl p-3 space-y-2.5">
                                            <div className="flex items-center justify-between border-b border-border/50 pb-1.5">
                                                <span className="text-xs font-bold text-text-primary">{col.title}</span>
                                                <span className="text-[11px] font-mono text-text-tertiary">
                                                    الباقي ({reverseAnalysis.complementLetters.length}): {col.data.complementSum}
                                                    {col.data.complementTags.find(t => t.divisor === 7) ? ` (7×${col.data.complementSum / 7})` : ''}
                                                </span>
                                            </div>

                                            {/* ×1 */}
                                            <div className="flex items-center justify-between gap-2">
                                                <div>
                                                    <span className="text-[11px] text-text-tertiary block">مجموع منفرد (×1)</span>
                                                    <span className="font-mono text-base font-bold text-text-primary">{col.data.singleSum}</span>
                                                    {col.data.singleIsPrime && <span className="mr-1.5 text-[10px] font-bold text-purple-600">أولي</span>}
                                                </div>
                                                <button
                                                    onClick={() => { setViewMode(col.key); selectValue(col.data.singleSum); }}
                                                    className="text-[11px] font-bold px-2 py-1 rounded-lg bg-primary/10 text-primary hover:bg-primary hover:text-white transition-colors"
                                                >
                                                    إلى الميزان ↑
                                                </button>
                                            </div>
                                            {col.data.singleTags.length > 0 && (
                                                <div className="flex flex-wrap gap-1">
                                                    {col.data.singleTags.map(t => (
                                                        <span key={t.divisor} className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" dir="ltr">
                                                            {t.label}
                                                        </span>
                                                    ))}
                                                </div>
                                            )}

                                            {/* ×revRepeat */}
                                            {revRepeat > 1 && (
                                                <div className="pt-2 border-t border-border/40 space-y-1.5">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <div>
                                                            <span className="text-[11px] text-text-tertiary block">مكرر (×{revRepeat})</span>
                                                            <span className="font-mono text-base font-bold text-amber-700 dark:text-amber-300">{col.data.repeatedSum}</span>
                                                        </div>
                                                        <button
                                                            onClick={() => { setViewMode(col.key); selectValue(col.data.repeatedSum); }}
                                                            className="text-[11px] font-bold px-2 py-1 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-600 hover:text-white transition-colors"
                                                        >
                                                            إلى الميزان ↑
                                                        </button>
                                                    </div>
                                                    {col.data.repeatedTags.length > 0 && (
                                                        <div className="flex flex-wrap gap-1">
                                                            {col.data.repeatedTags.map(t => (
                                                                <span key={t.divisor} className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-800 dark:text-amber-300" dir="ltr">
                                                                    {t.label}
                                                                </span>
                                                            ))}
                                                        </div>
                                                    )}
                                                </div>
                                            )}

                                            {/* فرز الشرق مقابل الغرب داخل المجموعة نفسها */}
                                            {(col.data.eastBranchLetters.length > 0 && col.data.westBranchLetters.length > 0) && (
                                                <div className="pt-2 border-t border-border/40 text-[11px] space-y-1">
                                                    <div className="flex items-center justify-between font-mono">
                                                        <span className="text-text-secondary">شرق ({col.data.eastBranchLetters.join(' ')})</span>
                                                        <span className="font-bold text-text-primary">{col.data.eastBranchSum}</span>
                                                    </div>
                                                    <div className="flex items-center justify-between font-mono">
                                                        <span className="text-text-secondary">غرب ({col.data.westBranchLetters.join(' ')})</span>
                                                        <span className="font-bold text-text-primary">{col.data.westBranchSum}</span>
                                                    </div>
                                                    <div className="flex items-center justify-between font-mono text-purple-700 dark:text-purple-300 font-bold">
                                                        <span>الفارق |غرب − شرق|</span>
                                                        <span>{col.data.branchDiff}</span>
                                                    </div>
                                                    {col.data.branchDiffNotes.length > 0 && (
                                                        <div className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                                                            {col.data.branchDiffNotes.join(' · ')}
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    ))}
                                </div>

                                {/* 3. ربط كلمة مرافقة (مثل: موتي) + فحص آيات المصحف الجامعة */}
                                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-1">
                                    <div className="flex flex-wrap items-center gap-2 bg-surface-50 dark:bg-surface-950 border border-border/70 rounded-xl px-3 py-2 text-xs">
                                        <span className="font-bold text-text-secondary">كلمة مرافقة:</span>
                                        <input
                                            type="text"
                                            value={companionWord}
                                            onChange={e => setCompanionWord(e.target.value)}
                                            className="w-24 px-2 py-0.5 rounded-lg bg-surface-100 dark:bg-surface-900 border border-border text-center font-bold"
                                        />
                                        {companionJummal && companionJummal.single > 0 && (
                                            <>
                                                <button
                                                    onClick={() => selectValue(companionJummal.single)}
                                                    className="font-mono font-bold px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white transition-colors"
                                                    title="وزن الكلمة منفردة في الميزان"
                                                >
                                                    = {companionJummal.single}
                                                    {companionJummal.single % 19 === 0 ? ` (19×${companionJummal.single / 19})` : ''}
                                                </button>
                                                {revRepeat > 1 && (
                                                    <button
                                                        onClick={() => selectValue(companionJummal.repeated)}
                                                        className="font-mono font-bold px-2 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-600 hover:text-white transition-colors"
                                                        title="وزن التكرار في الميزان"
                                                    >
                                                        ×{revRepeat} = {companionJummal.repeated}
                                                    </button>
                                                )}
                                            </>
                                        )}
                                    </div>

                                    {simpleCleanData.length > 0 && (
                                        <button
                                            onClick={() => setShowAyahScan(v => !v)}
                                            className="px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 transition-colors"
                                        >
                                            {showAyahScan ? 'إخفاء آيات المصحف ▲' : `الآيات الجامعة لهذه الأحرف في المصحف ▼`}
                                        </button>
                                    )}
                                </div>

                                {/* نتائج مسح المصحف الفعلي */}
                                {showAyahScan && ayahsLetterScan && (
                                    <div className="bg-surface-50 dark:bg-surface-950 border border-emerald-500/30 rounded-xl p-3.5 space-y-3">
                                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                            <span className="font-bold text-text-primary">
                                                الآيات التي تجتمع فيها جميع الحروف ({revLetters.join('، ')}):{' '}
                                                <span className="font-mono text-emerald-600 dark:text-emerald-400">{ayahsLetterScan.totalMatchingAyahs}</span> آية
                                            </span>
                                            <div className="flex items-center gap-2 font-mono text-[11px] text-text-secondary">
                                                <span>في الحواميم (40–46): {ayahsLetterScan.hawameemCount}</span>
                                                <span>·</span>
                                                <span>من 7 كلمات: {ayahsLetterScan.sevenWordCount}</span>
                                            </div>
                                        </div>

                                        {ayahsLetterScan.highlightedAyahs.length > 0 ? (
                                            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                                                {ayahsLetterScan.highlightedAyahs.map(a => (
                                                    <a
                                                        key={`${a.surahNumber}_${a.ayahNumber}`}
                                                        href={`#/surah/${a.surahNumber}?ayah=${a.ayahNumber}`}
                                                        className="block p-2.5 rounded-xl bg-surface-100 dark:bg-surface-900 border border-border/60 hover:border-emerald-500/50 transition-colors space-y-1"
                                                    >
                                                        <div className="flex items-center justify-between text-[11px]">
                                                            <span className="font-bold text-emerald-700 dark:text-emerald-300">
                                                                {a.surahName} ({a.surahNumber}:{a.ayahNumber})
                                                            </span>
                                                            <div className="flex items-center gap-1.5">
                                                                {a.isShura && <span className="px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-700 dark:text-purple-300 font-bold">الشورى (عسق)</span>}
                                                                {a.wordCount === 7 && <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 font-bold">7 كلمات</span>}
                                                                <span className="font-mono text-text-tertiary">{a.wordCount} كلمة</span>
                                                            </div>
                                                        </div>
                                                        <p className="font-serif text-base text-text-primary leading-relaxed" dir="rtl">
                                                            {a.text}
                                                        </p>
                                                    </a>
                                                ))}
                                            </div>
                                        ) : (
                                            <p className="text-xs text-text-tertiary text-center py-2">لا توجد آية جامعة لكل الحروف المختارة دفعة واحدة.</p>
                                        )}
                                    </div>
                                )}
                            </div>
                        )}
                    </section>
                )}

                {/* 1.8 خريطة فواتح السور الـ 29 للكلمات القرآنية المساوية للعدد + توليد العدد منها */}
                {targetNumber > 0 && fawatihMapAnalysis && (
                    <section className="bg-surface-100 dark:bg-surface-900 border border-emerald-500/35 rounded-2xl p-4 sm:p-5 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                                <span className="text-lg">🗺️</span>
                                <h2 className="text-sm font-bold text-text-primary">
                                    خريطة الفواتح الـ 29 للكلمات المساوية للعدد{' '}
                                    <span className="font-mono text-emerald-600 dark:text-emerald-400">{targetNumber}</span>{' '}
                                    وتوليد العدد منها
                                </h2>
                            </div>
                            <button
                                onClick={() => handleSearchJummal(targetNumber, activeSystem)}
                                className="inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white transition-colors"
                            >
                                <SearchIcon className="w-3.5 h-3.5" />
                                <span>عرض الآيات ({fawatihMapAnalysis.matchedWords.length} كلمة)</span>
                            </button>
                        </div>

                        {/* أ) الكلمات القرآنية التي مجموعها = targetNumber */}
                        <div className="space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                <span className="font-bold text-text-secondary">
                                    الكلمات القرآنية المساوية للعدد {targetNumber}:
                                    {selectedCorpusWords.length > 0 && (
                                        <span className="mr-1.5 text-emerald-600 dark:text-emerald-400">
                                            (مصفّى على {selectedCorpusWords.length})
                                        </span>
                                    )}
                                </span>
                                {fawatihMapAnalysis.matchedWords.length > 18 && (
                                    <button
                                        onClick={() => setShowAllCorpusWords(v => !v)}
                                        className="text-[11px] font-bold text-primary hover:underline"
                                    >
                                        {showAllCorpusWords
                                            ? 'عرض أقل'
                                            : `عرض الكل (${fawatihMapAnalysis.matchedWords.length})`}
                                    </button>
                                )}
                            </div>

                            {fawatihMapAnalysis.matchedWords.length > 0 ? (
                                <div className="flex flex-wrap items-center gap-1.5" dir="rtl">
                                    <button
                                        onClick={() => {
                                            setSelectedCorpusWords([]);
                                            setManualFawatihSurahs(undefined);
                                        }}
                                        className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-all ${
                                            selectedCorpusWords.length === 0
                                                ? 'bg-emerald-600 text-white border-emerald-600'
                                                : 'bg-surface-50 dark:bg-surface-950 border-border/70 text-text-secondary hover:border-emerald-500/50'
                                        }`}
                                    >
                                        الكل ({fawatihMapAnalysis.matchedWords.length})
                                    </button>
                                    {(showAllCorpusWords
                                        ? fawatihMapAnalysis.matchedWords
                                        : fawatihMapAnalysis.matchedWords.slice(0, 18)
                                    ).map(w => {
                                        const isSelected = selectedCorpusWords.includes(w.cleanWord);
                                        return (
                                            <button
                                                key={w.cleanWord}
                                                onClick={() => toggleCorpusWord(w.cleanWord)}
                                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs border transition-all ${
                                                    isSelected
                                                        ? 'bg-emerald-600 text-white border-emerald-600 font-bold'
                                                        : 'bg-surface-50 dark:bg-surface-950 border-border/70 text-text-primary hover:border-emerald-500/50'
                                                }`}
                                                title={`وردت ${w.occurrences} مرة في ${w.ayahsCount} آية (${w.fawatihSurahsCount} من سور الفواتح)`}
                                            >
                                                <span className="font-serif text-sm">{w.word}</span>
                                                <span
                                                    className={`font-mono text-[10px] px-1 rounded ${
                                                        isSelected
                                                            ? 'bg-white/20 text-white'
                                                            : 'bg-surface-200 dark:bg-surface-800 text-text-tertiary'
                                                    }`}
                                                >
                                                    {w.occurrences}
                                                </span>
                                            </button>
                                        );
                                    })}
                                </div>
                            ) : (
                                <div className="text-xs text-text-tertiary bg-surface-50 dark:bg-surface-950 border border-border/60 rounded-xl px-3 py-2">
                                    لا توجد كلمة قرآنية مفردة قيمتها {targetNumber} في هذا النظام؛ يمكنك تحديد السور يدوياً من الخريطة أدناه لتوليد العدد.
                                </div>
                            )}
                        </div>

                        {/* ب) خريطة السور الـ 29 النورانية */}
                        <div className="bg-surface-50 dark:bg-surface-950 border border-border/70 rounded-xl p-3 space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-bold text-text-primary">
                                        السور الـ 29 (اضغط لتشغيل/تعطيل أي سورة في التوليد):
                                    </span>
                                    <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold">
                                        نشط: {fawatihMapAnalysis.activeSurahsCount} / 29
                                    </span>
                                </div>
                                {manualFawatihSurahs !== undefined && (
                                    <button
                                        onClick={() => setManualFawatihSurahs(undefined)}
                                        className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 hover:bg-amber-600 hover:text-white transition-colors"
                                    >
                                        إعادة الضبط للسور الحاضنة
                                    </button>
                                )}
                            </div>

                            {hoveredMapSurah && (
                                <div className="flex flex-wrap items-center justify-between gap-2 text-xs px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/25">
                                    <div className="flex items-center gap-2">
                                        <span className="font-bold text-text-primary">
                                            سورة {hoveredMapSurah.name} ({hoveredMapSurah.surah})
                                        </span>
                                        <span className="font-serif text-base font-bold text-emerald-700 dark:text-emerald-300">
                                            «{hoveredMapSurah.letters}»
                                        </span>
                                        <span className="font-mono text-[11px] text-text-secondary">
                                            = {hoveredMapSurah.fatihahValue}
                                        </span>
                                    </div>
                                    <span className="font-mono text-[11px] text-text-secondary">
                                        {hoveredMapSurah.occurrences > 0
                                            ? `${hoveredMapSurah.occurrences} موضع في ${hoveredMapSurah.ayahsCount} آية`
                                            : 'لم يرد بها اللفظ'}
                                    </span>
                                </div>
                            )}

                            <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5" dir="rtl">
                                {fawatihMapAnalysis.surahStats.map(s => {
                                    const active = s.isActiveForSolve;
                                    const mentioned = s.isMentioned;
                                    return (
                                        <button
                                            key={s.surah}
                                            type="button"
                                            onClick={() => toggleMapSurah(s.surah)}
                                            onMouseEnter={() => setHoveredMapSurah(s)}
                                            onMouseLeave={() => setHoveredMapSurah(null)}
                                            className={`relative flex flex-col items-center justify-center p-1.5 rounded-xl border text-center transition-all ${
                                                active && mentioned
                                                    ? 'bg-emerald-600/15 border-emerald-600 text-emerald-800 dark:text-emerald-200 shadow-xs'
                                                    : active && !mentioned
                                                    ? 'bg-amber-500/15 border-amber-500 border-dashed text-amber-800 dark:text-amber-200'
                                                    : !active && mentioned
                                                    ? 'bg-surface-100 dark:bg-surface-900 border-rose-500/40 text-text-tertiary opacity-65'
                                                    : 'bg-surface-100/60 dark:bg-surface-900/60 border-border/50 text-text-tertiary opacity-50 hover:opacity-90'
                                            }`}
                                            title={`سورة ${s.name} (${s.surah}) — ${s.letters} (${s.fatihahValue})`}
                                        >
                                            <span className="font-serif text-sm font-bold leading-tight">
                                                {s.letters}
                                            </span>
                                            <span className="font-mono text-[10px] opacity-80">
                                                {s.surah}
                                                {s.occurrences > 0 ? ` · ${s.occurrences}` : ''}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>

                            {(fawatihMapAnalysis.activeUniqueFawatih.length > 0 || fawatihMapAnalysis.activeUniqueLetters.length > 0) && (
                                <div className="space-y-2 pt-2 border-t border-border/40 text-[11px]">
                                    {fawatihMapAnalysis.activeUniqueFawatih.length > 0 && (
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            <span className="font-bold text-text-secondary">الفواتح النشطة:</span>
                                            {fawatihMapAnalysis.activeUniqueFawatih.map(f => (
                                                <span
                                                    key={f.text}
                                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-surface-100 dark:bg-surface-900 border border-border/70 font-serif font-bold text-emerald-700 dark:text-emerald-300"
                                                >
                                                    <span>{f.text}</span>
                                                    <span className="font-mono text-[10px] text-text-tertiary">({f.value})</span>
                                                </span>
                                            ))}
                                        </div>
                                    )}
                                    {fawatihMapAnalysis.activeUniqueLetters.length > 0 && (
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            <span className="font-bold text-text-secondary">الأحرف النورانية في الشبكة ({fawatihMapAnalysis.activeUniqueLetters.length}):</span>
                                            {fawatihMapAnalysis.activeUniqueLetters.map(l => (
                                                <span
                                                    key={l.char}
                                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/10 border border-amber-500/30 font-serif font-bold text-amber-800 dark:text-amber-300"
                                                    title={`حرف ${l.char} — ورد في ${l.surahCount} من الفواتح النشطة`}
                                                >
                                                    <span>{l.char}</span>
                                                    <span className="font-mono text-[10px] text-text-tertiary">({l.value})</span>
                                                </span>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* ج) توليد العدد من هذه الفواتح والأحرف الحاضنة */}
                        <div className="space-y-3">
                            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                                <button
                                    onClick={() => setActiveFawatihGenTab('direct')}
                                    className={`flex items-center justify-between px-3 py-2 rounded-xl border text-xs font-bold transition-all ${
                                        activeFawatihGenTab === 'direct'
                                            ? 'bg-emerald-600 text-white border-emerald-600'
                                            : 'bg-surface-50 dark:bg-surface-950 border-border/70 text-text-secondary hover:border-emerald-500/40'
                                    }`}
                                >
                                    <span className="truncate">جمع مباشر (+)</span>
                                    <span className="font-mono text-[11px] opacity-85">
                                        {fawatihMapAnalysis.directSumsFromActive.length}
                                    </span>
                                </button>
                                <button
                                    onClick={() => setActiveFawatihGenTab('balance')}
                                    className={`flex items-center justify-between px-3 py-2 rounded-xl border text-xs font-bold transition-all ${
                                        activeFawatihGenTab === 'balance'
                                            ? 'bg-emerald-600 text-white border-emerald-600'
                                            : 'bg-surface-50 dark:bg-surface-950 border-border/70 text-text-secondary hover:border-emerald-500/40'
                                    }`}
                                >
                                    <span className="truncate">ميزان (+ و −)</span>
                                    <span className="font-mono text-[11px] opacity-85">
                                        {fawatihMapAnalysis.balancesFromActive.length}
                                    </span>
                                </button>
                                <button
                                    onClick={() => setActiveFawatihGenTab('slots29')}
                                    className={`flex items-center justify-between px-3 py-2 rounded-xl border text-xs font-bold transition-all ${
                                        activeFawatihGenTab === 'slots29'
                                            ? 'bg-emerald-600 text-white border-emerald-600'
                                            : 'bg-surface-50 dark:bg-surface-950 border-border/70 text-text-secondary hover:border-emerald-500/40'
                                    }`}
                                >
                                    <span className="truncate">مواضع السور (29)</span>
                                    <span className="font-mono text-[11px] opacity-85">
                                        {fawatihMapAnalysis.slots29FromActive.length}
                                    </span>
                                </button>
                                <button
                                    onClick={() => setActiveFawatihGenTab('max_fawatih')}
                                    className={`flex items-center justify-between px-3 py-2 rounded-xl border text-xs font-bold transition-all ${
                                        activeFawatihGenTab === 'max_fawatih'
                                            ? 'bg-amber-600 text-white border-amber-600'
                                            : 'bg-surface-50 dark:bg-surface-950 border-border/70 text-text-secondary hover:border-amber-500/40'
                                    }`}
                                >
                                    <span className="truncate">أكبر تكرار للفواتح</span>
                                    <span className="font-mono text-[11px] opacity-85">
                                        {fawatihMapAnalysis.maxRepeatFawatihFromActive.length}
                                    </span>
                                </button>
                                <button
                                    onClick={() => setActiveFawatihGenTab('max_letters')}
                                    className={`flex items-center justify-between px-3 py-2 rounded-xl border text-xs font-bold transition-all col-span-2 sm:col-span-1 ${
                                        activeFawatihGenTab === 'max_letters'
                                            ? 'bg-amber-600 text-white border-amber-600'
                                            : 'bg-surface-50 dark:bg-surface-950 border-border/70 text-text-secondary hover:border-amber-500/40'
                                    }`}
                                >
                                    <span className="truncate">أكبر تكرار للأحرف</span>
                                    <span className="font-mono text-[11px] opacity-85">
                                        {fawatihMapAnalysis.maxRepeatLettersFromActive.length}
                                    </span>
                                </button>
                            </div>

                            {(() => {
                                const list =
                                    activeFawatihGenTab === 'direct'
                                        ? fawatihMapAnalysis.directSumsFromActive
                                        : activeFawatihGenTab === 'balance'
                                        ? fawatihMapAnalysis.balancesFromActive
                                        : activeFawatihGenTab === 'slots29'
                                        ? fawatihMapAnalysis.slots29FromActive
                                        : activeFawatihGenTab === 'max_fawatih'
                                        ? fawatihMapAnalysis.maxRepeatFawatihFromActive
                                        : fawatihMapAnalysis.maxRepeatLettersFromActive;

                                if (list.length > 0) {
                                    return (
                                        <div className="space-y-2.5">
                                            {list.map((sol, idx) => renderBalanceVisual(sol, idx === 0, false, idx))}
                                        </div>
                                    );
                                }
                                return (
                                    <div className="text-center py-4 px-3 text-xs text-text-secondary bg-surface-50 dark:bg-surface-950 rounded-xl border border-border/60">
                                        {fawatihMapAnalysis.activeSurahsCount === 0
                                            ? 'لم ترد الكلمات في سور الفواتح الـ 29؛ اضغط على أي سورة في الخريطة لتجربة توليد العدد منها.'
                                            : 'لا يوجد توليد مطابق بهذا التبويب من الفواتح النشطة وحدها؛ جرّب التبويب المجاور أو فعّل سوراً إضافية من الخريطة.'}
                                    </div>
                                );
                            })()}
                        </div>
                    </section>
                )}

                {/* 2. الميزان ذو الكفتين (حزورة الأوزان: الجمع + والطرح −) */}
                {targetNumber > 0 && balanceScales && (
                    <section className="bg-surface-100 dark:bg-surface-900 border border-amber-500/35 rounded-2xl p-4 sm:p-5 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                                <span className="text-lg">⚖️</span>
                                <h2 className="text-sm font-bold text-text-primary">
                                    ميزان الأوزان ذو الكفتين للعدد <span className="font-mono text-amber-600 dark:text-amber-400">{targetNumber}</span>
                                </h2>
                            </div>
                            <span className="text-[11px] text-text-tertiary font-mono">
                                الحروف الـ 14 تغطي 1..{balanceScales.maxUniqueLettersCoverage} بدون تكرار
                            </span>
                        </div>

                        {/* قواعد فرز كفة الجمع وكفة الطرح */}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <button
                                onClick={() => { setScaleTab('east_vs_west'); setShowAllScales(false); }}
                                className={`flex items-center justify-between px-3 py-2 rounded-xl border text-xs font-bold transition-all ${
                                    scaleTab === 'east_vs_west'
                                        ? 'bg-amber-600 text-white border-amber-600'
                                        : 'bg-surface-50 dark:bg-surface-950 border-border/70 text-text-secondary hover:border-amber-500/40'
                                }`}
                            >
                                <span>الاحتمالان: شرق ⟷ غرب</span>
                                <span className="font-mono text-[11px] opacity-85" dir="ltr">
                                    {activeEW ? `${activeEW.eastMinusWestCount} | ${activeEW.westMinusEastCount}` : 0}
                                </span>
                            </button>

                            <button
                                onClick={() => { setScaleTab('fawatih_min'); setShowAllScales(false); }}
                                className={`flex items-center justify-between px-3 py-2 rounded-xl border text-xs font-bold transition-all ${
                                    scaleTab === 'fawatih_min'
                                        ? 'bg-amber-600 text-white border-amber-600'
                                        : 'bg-surface-50 dark:bg-surface-950 border-border/70 text-text-secondary hover:border-amber-500/40'
                                }`}
                            >
                                <span>أقل أوزان من الفواتح</span>
                                <span className="font-mono text-[11px] opacity-80">{balanceScales.fawatihMinWeights.length}</span>
                            </button>

                            <button
                                onClick={() => { setScaleTab('letters_min'); setShowAllScales(false); }}
                                className={`flex items-center justify-between px-3 py-2 rounded-xl border text-xs font-bold transition-all ${
                                    scaleTab === 'letters_min'
                                        ? 'bg-amber-600 text-white border-amber-600'
                                        : 'bg-surface-50 dark:bg-surface-950 border-border/70 text-text-secondary hover:border-amber-500/40'
                                }`}
                            >
                                <span>أقل أوزان من الحروف الـ 14</span>
                                <span className="font-mono text-[11px] opacity-80">{balanceScales.lettersMinWeights.length}</span>
                            </button>
                        </div>

                        {/* عرض الكفتين */}
                        {scaleTab === 'east_vs_west' && activeEW ? (
                            <div className="space-y-4">
                                {/* تبديل الفواتح (14) ⟷ الحروف النورانية (14) + ملخص المقارنة */}
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="inline-flex items-center gap-1.5 bg-surface-50 dark:bg-surface-950 p-1 rounded-xl border border-border/70">
                                        <button
                                            onClick={() => { setEwScope('fawatih'); setShowAllEW(false); setShowAllWE(false); }}
                                            className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors ${
                                                ewScope === 'fawatih'
                                                    ? 'bg-emerald-600 text-white'
                                                    : 'text-text-secondary hover:text-text-primary'
                                            }`}
                                        >
                                            فواتح السور (14) · {balanceScales.eastVsWestFawatih.eastMinusWestCount + balanceScales.eastVsWestFawatih.westMinusEastCount}
                                        </button>
                                        <button
                                            onClick={() => { setEwScope('letters'); setShowAllEW(false); setShowAllWE(false); }}
                                            className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors ${
                                                ewScope === 'letters'
                                                    ? 'bg-emerald-600 text-white'
                                                    : 'text-text-secondary hover:text-text-primary'
                                            }`}
                                        >
                                            الحروف النورانية (14) · {balanceScales.eastVsWestLetters.eastMinusWestCount + balanceScales.eastVsWestLetters.westMinusEastCount}
                                        </button>
                                    </div>

                                    {activeEW.winnerDirection !== 'none' && (
                                        <div className="text-xs font-bold px-3 py-1 rounded-lg bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30">
                                            {activeEW.winnerDirection === 'east_positive'
                                                ? `🏆 الشرق (+) أقل أوزاناً (${activeEW.eastMinusWestMinWeights})`
                                                : activeEW.winnerDirection === 'west_positive'
                                                ? `🏆 الغرب (+) أقل أوزاناً (${activeEW.westMinusEastMinWeights})`
                                                : `⚖️ تعادل في أقل الأوزان (${activeEW.eastMinusWestMinWeights})`}
                                            {activeEW.eastMinusWestCount > 0 && activeEW.westMinusEastCount > 0 && activeEW.eastMinusWestCount !== activeEW.westMinusEastCount && (
                                                <span className="font-normal opacity-90">
                                                    {' · '}
                                                    {activeEW.eastMinusWestCount < activeEW.westMinusEastCount
                                                        ? `الشرق (+) أقل احتمالات (${activeEW.eastMinusWestCount} مقابل ${activeEW.westMinusEastCount})`
                                                        : `الغرب (+) أقل احتمالات (${activeEW.westMinusEastCount} مقابل ${activeEW.eastMinusWestCount})`}
                                                </span>
                                            )}
                                        </div>
                                    )}
                                </div>

                                {/* مقارنة الاحتمالين جنباً إلى جنب */}
                                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                                    {/* الاحتمال 1: الشرق (+) − الغرب (−) */}
                                    <div className={`rounded-2xl border p-3.5 space-y-3 ${
                                        activeEW.winnerDirection === 'east_positive'
                                            ? 'bg-emerald-500/5 border-emerald-500/50'
                                            : 'bg-surface-50/70 dark:bg-surface-950/70 border-border/70'
                                    }`}>
                                        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border/50">
                                            <div className="flex items-center gap-1.5">
                                                <span className="text-xs font-bold text-text-primary">
                                                    1. الشرق (+) − الغرب (−)
                                                </span>
                                                {activeEW.winnerDirection === 'east_positive' && (
                                                    <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400">🏆</span>
                                                )}
                                            </div>
                                            <div className="flex items-center gap-2 font-mono text-[11px]">
                                                <span className="px-2 py-0.5 rounded bg-surface-200 dark:bg-surface-800 text-text-primary font-bold">
                                                    أقل عدد: {activeEW.eastMinusWestMinWeights ?? '—'}
                                                </span>
                                                <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold">
                                                    الاحتمالات: {activeEW.eastMinusWestCount}
                                                </span>
                                            </div>
                                        </div>

                                        {activeEW.eastMinusWest.length > 0 ? (
                                            <div className="space-y-2.5">
                                                {(showAllEW ? activeEW.eastMinusWest : activeEW.eastMinusWest.slice(0, 3)).map((sol, idx) =>
                                                    renderBalanceVisual(sol, idx === 0, true, idx)
                                                )}
                                                {activeEW.eastMinusWest.length > 3 && (
                                                    <button
                                                        onClick={() => setShowAllEW(!showAllEW)}
                                                        className="w-full py-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-surface-100 dark:bg-surface-900 border border-border/60 rounded-xl hover:bg-surface-200 dark:hover:bg-surface-800 transition-colors"
                                                    >
                                                        {showAllEW ? 'عرض أقل' : `عرض المزيد (${activeEW.eastMinusWest.length} من أصل ${activeEW.eastMinusWestCount})`}
                                                    </button>
                                                )}
                                            </div>
                                        ) : (
                                            <div className="py-6 text-center text-xs text-text-tertiary">
                                                لا يوجد حل مباشر بهذا الاتجاه
                                            </div>
                                        )}
                                    </div>

                                    {/* الاحتمال 2: الغرب (+) − الشرق (−) */}
                                    <div className={`rounded-2xl border p-3.5 space-y-3 ${
                                        activeEW.winnerDirection === 'west_positive'
                                            ? 'bg-emerald-500/5 border-emerald-500/50'
                                            : 'bg-surface-50/70 dark:bg-surface-950/70 border-border/70'
                                    }`}>
                                        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border/50">
                                            <div className="flex items-center gap-1.5">
                                                <span className="text-xs font-bold text-text-primary">
                                                    2. الغرب (+) − الشرق (−)
                                                </span>
                                                {activeEW.winnerDirection === 'west_positive' && (
                                                    <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400">🏆</span>
                                                )}
                                            </div>
                                            <div className="flex items-center gap-2 font-mono text-[11px]">
                                                <span className="px-2 py-0.5 rounded bg-surface-200 dark:bg-surface-800 text-text-primary font-bold">
                                                    أقل عدد: {activeEW.westMinusEastMinWeights ?? '—'}
                                                </span>
                                                <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold">
                                                    الاحتمالات: {activeEW.westMinusEastCount}
                                                </span>
                                            </div>
                                        </div>

                                        {activeEW.westMinusEast.length > 0 ? (
                                            <div className="space-y-2.5">
                                                {(showAllWE ? activeEW.westMinusEast : activeEW.westMinusEast.slice(0, 3)).map((sol, idx) =>
                                                    renderBalanceVisual(sol, idx === 0, true, idx)
                                                )}
                                                {activeEW.westMinusEast.length > 3 && (
                                                    <button
                                                        onClick={() => setShowAllWE(!showAllWE)}
                                                        className="w-full py-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-surface-100 dark:bg-surface-900 border border-border/60 rounded-xl hover:bg-surface-200 dark:hover:bg-surface-800 transition-colors"
                                                    >
                                                        {showAllWE ? 'عرض أقل' : `عرض المزيد (${activeEW.westMinusEast.length} من أصل ${activeEW.westMinusEastCount})`}
                                                    </button>
                                                )}
                                            </div>
                                        ) : (
                                            <div className="py-6 text-center text-xs text-text-tertiary">
                                                لا يوجد حل مباشر بهذا الاتجاه
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        ) : visibleScales.length > 0 ? (
                            <div className="space-y-3">
                                {visibleScales.map((sol, idx) => renderBalanceVisual(sol, idx === 0, false, idx))}
                                {activeScaleList.length > 4 && (
                                    <button
                                        onClick={() => setShowAllScales(!showAllScales)}
                                        className="w-full py-2 text-xs font-bold text-amber-700 dark:text-amber-300 bg-surface-50 dark:bg-surface-950 border border-border/70 rounded-xl hover:bg-surface-200 dark:hover:bg-surface-800 transition-colors"
                                    >
                                        {showAllScales ? 'عرض أقل' : `عرض المزيد من الموازين (${activeScaleList.length})`}
                                    </button>
                                )}
                            </div>
                        ) : (
                            <div className="text-center py-4 text-xs text-text-secondary bg-surface-50 dark:bg-surface-950 rounded-xl border border-border/60">
                                لا يوجد فرز شرقي/غربي مباشر لهذا العدد، اختر «أقل أوزان من الفواتح» أو «الحروف الـ 14».
                            </div>
                        )}
                    </section>
                )}

                {/* 3. التحليل الرياضي للعدد + القواسم ومقابلها النوراني */}
                {mathAnalysis && (
                    <section className="bg-surface-100 dark:bg-surface-900 border border-border/60 rounded-2xl p-4 sm:p-5 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <h2 className="text-sm font-bold text-text-primary">
                                التحليل الرياضي والمقابل النوراني للعدد <span className="font-mono text-primary">{mathAnalysis.number}</span>
                            </h2>

                            {mathAnalysis.directMatches.length > 0 && (
                                <div className="flex flex-wrap items-center gap-1.5">
                                    {mathAnalysis.directMatches.map((m, i) => (
                                        <span
                                            key={i}
                                            className="inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30"
                                        >
                                            <span className="font-serif text-base">{m.text}</span>
                                            <span className="text-[11px] font-normal opacity-80">({m.detail})</span>
                                        </span>
                                    ))}
                                </div>
                            )}
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                            <div className="bg-surface-50 dark:bg-surface-950 border border-border/70 rounded-xl p-3">
                                <span className="text-[11px] text-text-tertiary block">التصنيف</span>
                                <div className="flex items-center gap-1.5 mt-0.5">
                                    <span className={`text-sm font-bold ${
                                        mathAnalysis.classification === 'prime'
                                            ? 'text-emerald-600 dark:text-emerald-400'
                                            : mathAnalysis.classification === 'composite'
                                            ? 'text-amber-600 dark:text-amber-400'
                                            : 'text-text-secondary'
                                    }`}>
                                        {mathAnalysis.classification === 'prime'
                                            ? 'عدد أولي'
                                            : mathAnalysis.classification === 'composite'
                                            ? 'عدد مركّب'
                                            : 'محايد (1)'}
                                    </span>
                                    <span className="text-xs text-text-tertiary">· {mathAnalysis.isEven ? 'زوجي' : 'فردي'}</span>
                                </div>
                            </div>

                            <div className="bg-surface-50 dark:bg-surface-950 border border-border/70 rounded-xl p-3">
                                <span className="text-[11px] text-text-tertiary block">العوامل الأولية</span>
                                <div className="font-mono text-xs sm:text-sm font-bold text-text-primary mt-0.5 flex flex-wrap items-center gap-1" dir="ltr">
                                    {mathAnalysis.classification === 'unity' ? '1' : mathAnalysis.primeFactors.map((pf, idx) => (
                                        <React.Fragment key={pf.prime}>
                                            <button
                                                onClick={() => selectValue(pf.prime)}
                                                className="hover:text-primary underline-offset-2 hover:underline"
                                                title={`مقابله النوراني: ${pf.directEquivalent}`}
                                            >
                                                {pf.prime}{pf.power > 1 ? `^${pf.power}` : ''}
                                            </button>
                                            {idx < mathAnalysis.primeFactors.length - 1 && <span>×</span>}
                                        </React.Fragment>
                                    ))}
                                </div>
                            </div>

                            <div className="bg-surface-50 dark:bg-surface-950 border border-border/70 rounded-xl p-3">
                                <span className="text-[11px] text-text-tertiary block">القواسم</span>
                                <span className="font-mono text-sm font-bold text-text-primary mt-0.5 block">
                                    {mathAnalysis.divisorsCount} قاسماً <span className="text-xs font-normal text-text-tertiary">(Σ {mathAnalysis.divisorsSum})</span>
                                </span>
                            </div>

                            <div className="bg-surface-50 dark:bg-surface-950 border border-border/70 rounded-xl p-3">
                                <span className="text-[11px] text-text-tertiary block">الميزان الرقمي</span>
                                <span className="font-mono text-sm font-bold text-text-primary mt-0.5 block">
                                    جذر {mathAnalysis.digitalRoot} <span className="text-xs font-normal text-text-tertiary">(خانات {mathAnalysis.digitSum})</span>
                                </span>
                            </div>
                        </div>

                        <div className="space-y-2">
                            <span className="text-xs font-semibold text-text-secondary block">
                                القواسم ومقابلها من الحروف النورانية والفواتح:
                            </span>
                            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                                {mathAnalysis.divisors.map(div => (
                                    <button
                                        key={div.value}
                                        onClick={() => selectValue(div.value)}
                                        className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-right transition-all ${
                                            div.value === targetNumber
                                                ? 'bg-emerald-600/10 border-emerald-600/40'
                                                : 'bg-surface-50 dark:bg-surface-950 border-border/70 hover:border-primary/50'
                                        }`}
                                    >
                                        <div className="flex items-center gap-1.5">
                                            <span className="font-mono text-sm font-bold text-text-primary">
                                                {div.value}
                                            </span>
                                            {div.isPrime && (
                                                <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold">أولي</span>
                                            )}
                                        </div>
                                        <span className="font-serif text-sm font-bold text-emerald-700 dark:text-emerald-300 truncate" dir="rtl">
                                            {div.orderedNooraniExpr}
                                        </span>
                                    </button>
                                ))}
                            </div>
                        </div>
                    </section>
                )}

                {/* 4. التمثيل بالجمع المرتّب بترتيب المصحف */}
                {targetNumber > 0 && strictResults && (
                    <section className="space-y-3">
                        <h2 className="text-sm font-bold text-text-primary px-1">
                            التمثيل بالجمع المباشر وفق شروط الترتيب المصحفي:
                        </h2>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                            {[
                                { id: 'unique_fawatih' as RuleTab, label: 'فواتح مرتبة بدون تكرار', count: strictResults.uniqueOrderedFawatih.length },
                                { id: 'hameem_repeat' as RuleTab, label: 'تكرار «حم» وما بعدها', count: strictResults.haMeemRepeatOrdered.length },
                                { id: 'unique_letters' as RuleTab, label: 'حروف نورانية بدون تكرار', count: strictResults.uniqueOrderedNooraniLetters.length },
                                { id: 'mushaf_29' as RuleTab, label: 'سلسلة الـ 29 سورة', count: strictResults.mushaf29Ordered.length },
                            ].map(tab => (
                                <button
                                    key={tab.id}
                                    onClick={() => { setActiveRule(tab.id); setShowAllResults(false); }}
                                    className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-xs font-bold transition-all ${
                                        activeRule === tab.id
                                            ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                                            : 'bg-surface-100 dark:bg-surface-900 border-border/70 text-text-secondary hover:border-border'
                                    }`}
                                >
                                    <span className="truncate">{tab.label}</span>
                                    <span className={`font-mono text-[11px] px-1.5 py-0.5 rounded ${
                                        activeRule === tab.id ? 'bg-white/20 text-white' : 'bg-surface-200 dark:bg-surface-800 text-text-tertiary'
                                    }`}>
                                        {tab.count}
                                    </span>
                                </button>
                            ))}
                        </div>

                        {viewMode === 'compare' && compareResults ? (
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                {([
                                    { key: 'zaytouna', title: 'زيتونة 🫒', data: compareResults.zaytouna },
                                    { key: 'eastern', title: 'مشرقي (س=60، ص=90)', data: compareResults.eastern },
                                    { key: 'western', title: 'مغربي (س=300، ص=60)', data: compareResults.western },
                                ] as const).map(col => {
                                    const list =
                                        activeRule === 'unique_fawatih' ? col.data.uniqueOrderedFawatih :
                                        activeRule === 'hameem_repeat' ? col.data.haMeemRepeatOrdered :
                                        activeRule === 'unique_letters' ? col.data.uniqueOrderedNooraniLetters :
                                        col.data.mushaf29Ordered;
                                    return (
                                        <div key={col.key} className="bg-surface-100 dark:bg-surface-900 border border-border/70 rounded-2xl p-4 space-y-3">
                                            <div className="flex items-center justify-between border-b border-border/50 pb-2">
                                                <span className="text-xs font-bold text-text-primary">{col.title}</span>
                                                <span className="font-mono text-xs text-text-tertiary">{list.length}</span>
                                            </div>
                                            {list.length > 0 ? (
                                                <div className="space-y-2">
                                                    {list.slice(0, 4).map((item, idx) => (
                                                        <div key={`${col.key}_${item.id}_${idx}`} className="bg-surface-50 dark:bg-surface-950 border border-border/60 rounded-xl p-2.5 space-y-1">
                                                            <div className="font-serif text-base font-bold text-emerald-700 dark:text-emerald-300" dir="rtl">
                                                                {item.expression} = {targetNumber}
                                                            </div>
                                                            <div className="text-[11px] text-text-tertiary">
                                                                #{idx + 1} · {item.compactLetters}
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            ) : (
                                                <p className="text-xs text-text-tertiary py-4 text-center">لا يوجد تمثيل بهذا الشرط</p>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className="space-y-2.5">
                                {visibleList.length > 0 ? (
                                    <>
                                        {visibleList.map((rep, idx) => renderRepresentationRow(rep, idx))}
                                        {activeList.length > 6 && (
                                            <button
                                                onClick={() => setShowAllResults(!showAllResults)}
                                                className="w-full py-2.5 text-xs font-bold text-primary bg-surface-100 dark:bg-surface-900 hover:bg-surface-200 dark:hover:bg-surface-800 border border-border/60 rounded-xl transition-colors"
                                            >
                                                {showAllResults ? 'عرض أقل' : `عرض جميع النتائج (${activeList.length})`}
                                            </button>
                                        )}
                                    </>
                                ) : (
                                    <div className="bg-surface-100 dark:bg-surface-900 border border-border/60 rounded-2xl p-5 text-center space-y-2.5">
                                        <p className="text-xs sm:text-sm font-semibold text-text-secondary">
                                            لا يوجد تمثيل بالجمع المباشر للعدد <span className="font-mono">{targetNumber}</span> بهذا الشرط؛ استخدم «ميزان الكفتين» أعلاه أو اختر شرطاً آخر:
                                        </p>
                                        <div className="flex flex-wrap justify-center gap-2">
                                            {strictResults.haMeemRepeatOrdered.length > 0 && activeRule !== 'hameem_repeat' && (
                                                <button onClick={() => setActiveRule('hameem_repeat')} className="text-xs font-bold px-3 py-1.5 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                                                    تكرار «حم» ({strictResults.haMeemRepeatOrdered.length}) ⟵
                                                </button>
                                            )}
                                            {strictResults.uniqueOrderedNooraniLetters.length > 0 && activeRule !== 'unique_letters' && (
                                                <button onClick={() => setActiveRule('unique_letters')} className="text-xs font-bold px-3 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                                                    الحروف النورانية ({strictResults.uniqueOrderedNooraniLetters.length}) ⟵
                                                </button>
                                            )}
                                            {strictResults.mushaf29Ordered.length > 0 && activeRule !== 'mushaf_29' && (
                                                <button onClick={() => setActiveRule('mushaf_29')} className="text-xs font-bold px-3 py-1.5 rounded-lg bg-primary/15 text-primary border border-primary/30">
                                                    سلسلة الـ 29 سورة ({strictResults.mushaf29Ordered.length}) ⟵
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}
                    </section>
                )}

                {/* 5. مرجع الترتيب المصحفي المختصر */}
                <section className="pt-2">
                    <button
                        onClick={() => setShowRef(!showRef)}
                        className="w-full flex items-center justify-between px-4 py-3 bg-surface-100 dark:bg-surface-900 border border-border/60 rounded-2xl text-xs font-bold text-text-secondary hover:text-text-primary transition-colors"
                    >
                        <span>مرجع الأوزان والمكاييل النورانية (14 فاتحة · 14 حرفاً بترتيب المصحف)</span>
                        <span>{showRef ? '▲' : '▼'}</span>
                    </button>

                    {showRef && (
                        <div className="mt-2 bg-surface-100 dark:bg-surface-900 border border-border/60 rounded-2xl p-4 space-y-4">
                            <div className="flex gap-2">
                                <button
                                    onClick={() => setRefTab('fawatih')}
                                    className={`text-xs font-bold px-3 py-1.5 rounded-lg ${refTab === 'fawatih' ? 'bg-emerald-600 text-white' : 'bg-surface-200 dark:bg-surface-800 text-text-secondary'}`}
                                >
                                    الفواتح الـ 14 (2 ⟵ 68)
                                </button>
                                <button
                                    onClick={() => setRefTab('letters')}
                                    className={`text-xs font-bold px-3 py-1.5 rounded-lg ${refTab === 'letters' ? 'bg-emerald-600 text-white' : 'bg-surface-200 dark:bg-surface-800 text-text-secondary'}`}
                                >
                                    الحروف الـ 14 بترتيب المصحف
                                </button>
                            </div>

                            {refTab === 'fawatih' ? (
                                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2">
                                    {QURANIC_FAWATIH_MUSHAF_ORDER.map(f => {
                                        const val = getFatihahVal(f, activeSystem);
                                        return (
                                            <button
                                                key={f.id}
                                                onClick={() => selectValue(val)}
                                                className="bg-surface-50 dark:bg-surface-950 border border-border/70 hover:border-emerald-500 rounded-xl p-2.5 text-center space-y-0.5 transition-all"
                                            >
                                                <span className="text-[10px] font-mono text-text-tertiary block">
                                                    #{f.mushafOrder} · {f.zaytounaBranch === 'eastern' ? 'شرق' : f.zaytounaBranch === 'western' ? 'غرب' : 'محايد'}
                                                </span>
                                                <span className="font-serif text-xl font-bold text-emerald-700 dark:text-emerald-300 block">{f.text}</span>
                                                <span className="font-mono text-xs font-bold text-text-primary block">{val}</span>
                                            </button>
                                        );
                                    })}
                                </div>
                            ) : (
                                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2">
                                    {NOORANI_LETTERS_MUSHAF_ORDER.map(l => {
                                        const val = getNooraniLetterVal(l, activeSystem);
                                        return (
                                            <button
                                                key={l.char}
                                                onClick={() => selectValue(val)}
                                                className="bg-surface-50 dark:bg-surface-950 border border-border/70 hover:border-emerald-500 rounded-xl p-2.5 text-center space-y-0.5 transition-all"
                                            >
                                                <span className="text-[10px] font-mono text-text-tertiary block">#{l.mushafOrder} · س{l.firstSurahNumber}</span>
                                                <span className="font-serif text-xl font-bold text-emerald-700 dark:text-emerald-300 block">{l.char}</span>
                                                <span className="font-mono text-xs font-bold text-text-primary block">{val}</span>
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    )}
                </section>
            </main>
        </div>
    );
};

export default FawatihNumbersView;
