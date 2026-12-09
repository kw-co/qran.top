import React, { useMemo, useState, useEffect } from 'react';
import type { Ayah, SurahData, QuranEdition, FontSize, FontStyleType, JummalMethod, NumericSearchMode } from '../types';
import { SparklesIcon, BookmarkIcon, CopyIcon, CheckIcon, PlayIcon, SpinnerIcon, SpeakerWaveIcon, PaperIcon, AncientManuscriptIcon } from './icons';
import { normalizeArabicText } from '../utils/text';
import * as textUtils from '../utils/text';
import { getQuranTextStyle } from '../utils/font';
import { useSettingsContext } from '../contexts/SettingsContext';
import { renderWordWithHaMeem } from '../utils/haMeemHighlight';
import { renderWordWithNoorani } from '../utils/nooraniHighlight';
import { playSmartWordAudio } from '../services/quranApiV4';
import WordActionPopover from './WordActionPopover';
import WordMorphologyModal from './WordMorphologyModal';
import JummalBreakdownPopover, { type JummalBreakdownTarget } from './JummalBreakdownPopover';
import {
    calculateWordJummal,
    countUthmaniWordLetters,
    countUthmaniAyahStats,
    stripForUthmaniJummal,
    ZAYTOUNA_PIVOT_SURAH,
    ZAYTOUNA_PIVOT_AYAH,
    findZaytounaPivotTokenIndex,
    resolveJummalDirection
} from '../utils/jummalEngine';
import { findSajdahByAyah, openQuranSymbolModal } from '../data/quranSymbolsData';
import { getDigitSumBreakdown } from '../utils/digitSum';
import { UnifiedPageBadge, UnifiedJuzBadge, UnifiedHizbBadge } from './QuranUnifiedBadges';

interface SearchResultItemProps {
  ayah: Ayah;
  queryWords: string[];
  currentQuery?: string;
  onNewSearch: (word: string, sourceEdition?: string, position?: { surah: number, ayah: number, wordIndex: number }, isRootSearch?: boolean, targetSurahNumber?: number) => void;
  displayEdition: QuranEdition;
  displayEditionData: SurahData[];
  searchEdition: string;
  fontSize: FontSize;
  fontStyle: FontStyleType;
  searchType: 'text' | 'number';
  isCurrentlyPlaying: boolean;
  isPlaybackLoading?: boolean;
  itemRef: React.RefObject<HTMLLIElement>;
  pulsingWordIndex: number;
  resultIndex: number;
  simpleAyahText: string;
  onUthmaniWordClick?: (event: React.MouseEvent<HTMLButtonElement>, resultIndex: number, simpleAyahText: string) => void;
  onSaveAyah?: (ayah: Ayah) => void;
  onCopyAyah?: (ayah: Ayah) => void;
  onPlayAyah?: (resultIndex: number) => void;
  copiedAyah?: number | null;
  imlaeiSimpleData?: SurahData[];
  simpleCleanData?: SurahData[];
  uthmaniData?: SurahData[];
    isDigitSum?: boolean;
    targetAyahNumber?: number;
    numericMode?: NumericSearchMode;
    searchRangeMax?: number;
    jummalMethod?: JummalMethod;
    zaytounaWesternTarget?: number;
    jummalScope?: 'word' | 'ayah';
    activeJummalCleanWords?: string[];
    inResultsFilter?: string;
    activeDiacriticFilter?: string;
    activePhraseFilter?: string;
    exactMatch?: boolean;
    isRootSearch?: boolean;
}

const cleanVoweledWord = (text: string | undefined | null): string => {
    if (!text) return '';
    return String(text)
        .replace(/[\u200A\u2060\u200B]/g, '')
        .replace(/[\u0610-\u061A\u06D6-\u06ED۝۞۩*٭★☆✪✦✧𖣔܍֍«»﴿﴾\(\)\[\]"'ـ]/g, ' ')
        .replace(/[ \t]+/g, ' ')
        .trim();
};

const SURAH_MUQATTAAT_MAP: Record<number, string> = {
    2: "الم",
    3: "الم",
    7: "المص",
    10: "الر",
    11: "الر",
    12: "الر",
    13: "المر",
    14: "الر",
    15: "الر",
    19: "كهيعص",
    20: "طه",
    26: "طسم",
    27: "طس",
    28: "طسم",
    29: "الم",
    30: "الم",
    31: "الم",
    32: "الم",
    36: "يس",
    38: "ص",
    40: "حم",
    41: "حم",
    42: "حم عسق",
    43: "حم",
    44: "حم",
    45: "حم",
    46: "حم",
    50: "ق",
    68: "ن"
};

const getSurahMuqattaat = (surahNumber?: number): string | null => {
    if (!surahNumber) return null;
    return SURAH_MUQATTAAT_MAP[surahNumber] || null;
};

    const SearchResultItem: React.FC<SearchResultItemProps> = ({ 
    ayah, queryWords, currentQuery, onNewSearch, displayEdition, displayEditionData, searchEdition,
    fontSize, fontStyle, searchType, isCurrentlyPlaying, isPlaybackLoading, itemRef, pulsingWordIndex,
    resultIndex, simpleAyahText, onUthmaniWordClick, onSaveAyah, onCopyAyah, onPlayAyah, copiedAyah,
    imlaeiSimpleData, simpleCleanData, uthmaniData, isDigitSum, targetAyahNumber, numericMode, searchRangeMax, jummalMethod, zaytounaWesternTarget, jummalScope, activeJummalCleanWords, inResultsFilter,
    activeDiacriticFilter, activePhraseFilter, exactMatch, isRootSearch
}) => {
    const { wordClickBehavior, enableWordAudio, enableMorphology, showMuqattaatInSearch, highlightHaMeem, highlightNoorani, highlightNooraniIncludeWaw, highlightNooraniIncludeTaaMarbuta } = useSettingsContext();

    const [activeWordPopover, setActiveWordPopover] = useState<{
        word: string;
        surahNumber: number;
        surahName?: string;
        ayahNumberInSurah: number;
        wordIndex: number;
        triggerElement: HTMLElement;
    } | null>(null);

    const [activeMorphologyModal, setActiveMorphologyModal] = useState<{
        word: string;
        surahNumber: number;
        surahName?: string;
        ayahNumberInSurah: number;
    } | null>(null);

    const [jummalPopoverTarget, setJummalPopoverTarget] = useState<JummalBreakdownTarget | null>(null);
    const [popoverJummalMethod, setPopoverJummalMethod] = useState<JummalMethod>(jummalMethod || 'eastern');

    useEffect(() => {
        if (jummalMethod) {
            setPopoverJummalMethod(jummalMethod);
        }
    }, [jummalMethod]);

    useEffect(() => {
        if (!jummalPopoverTarget) return;
        const handleOutsideClick = (e: MouseEvent) => {
            const targetEl = e.target as HTMLElement;
            if (!targetEl.closest('[role="dialog"], .jummal-trigger')) {
                setJummalPopoverTarget(null);
            }
        };
        document.addEventListener('mousedown', handleOutsideClick);
        return () => document.removeEventListener('mousedown', handleOutsideClick);
    }, [jummalPopoverTarget]);

    // Display Uthmani script in Uthmani Jummal / Word-count / Letter-count search modes, otherwise standard Imlaei with tashkeel
    const isUthmaniStatMode = numericMode === 'word_count' || numericMode === 'letter_count';
    const displayAyah = useMemo(() => {
        if (searchType === 'number' && (jummalMethod || isUthmaniStatMode) && uthmaniData && uthmaniData.length > 0 && ayah.surah) {
            const uSurah = uthmaniData.find(s => s.number === ayah.surah!.number);
            const uAyahData = uSurah?.ayahs.find(a => a.numberInSurah === ayah.numberInSurah);
            if (uAyahData && uSurah) {
                return {
                    ...uAyahData,
                    surah: {
                        number: uSurah.number,
                        name: uSurah.name,
                        englishName: uSurah.englishName,
                        englishNameTranslation: uSurah.englishNameTranslation,
                        revelationType: uSurah.revelationType,
                    }
                };
            }
        }
        if (imlaeiSimpleData && imlaeiSimpleData.length > 0 && ayah.surah) {
            const imlaeiSurah = imlaeiSimpleData.find(s => s.number === ayah.surah!.number);
            const imlaeiAyahData = imlaeiSurah?.ayahs.find(a => a.numberInSurah === ayah.numberInSurah);
            if (imlaeiAyahData && imlaeiSurah) {
                return { 
                    ...imlaeiAyahData,
                    surah: {
                        number: imlaeiSurah.number,
                        name: imlaeiSurah.name,
                        englishName: imlaeiSurah.englishName,
                        englishNameTranslation: imlaeiSurah.englishNameTranslation,
                        revelationType: imlaeiSurah.revelationType,
                    }
                };
            }
        }
        if (displayEditionData && displayEditionData.length > 0 && ayah.surah) {
            const displaySurah = displayEditionData.find(s => s.number === ayah.surah!.number);
            const displayAyahData = displaySurah?.ayahs.find(a => a.numberInSurah === ayah.numberInSurah);
            if (displayAyahData && displaySurah) {
                return { 
                    ...displayAyahData,
                    surah: {
                        number: displaySurah.number,
                        name: displaySurah.name,
                        englishName: displaySurah.englishName,
                        englishNameTranslation: displaySurah.englishNameTranslation,
                        revelationType: displaySurah.revelationType,
                    }
                };
            }
        }
        return ayah;
    }, [ayah, imlaeiSimpleData, displayEditionData, uthmaniData, searchType, jummalMethod, isUthmaniStatMode]);

    // Resolve Madinah Mushaf Page Number (1 to 604)
    const madinahPageNumber = useMemo(() => {
        if (displayAyah.page) return displayAyah.page;
        if (ayah.page) return ayah.page;
        const sNum = displayAyah.surah?.number || ayah.surah?.number;
        const aNum = displayAyah.numberInSurah || ayah.numberInSurah;
        if (sNum && aNum) {
            if (displayEditionData) {
                const s = displayEditionData.find(x => x.number === sNum);
                const a = s?.ayahs.find(x => x.numberInSurah === aNum);
                if (a?.page) return a.page;
            }
            if (simpleCleanData) {
                const s = simpleCleanData.find(x => x.number === sNum);
                const a = s?.ayahs.find(x => x.numberInSurah === aNum);
                if (a?.page) return a.page;
            }
            if (imlaeiSimpleData) {
                const s = imlaeiSimpleData.find(x => x.number === sNum);
                const a = s?.ayahs.find(x => x.numberInSurah === aNum);
                if (a?.page) return a.page;
            }
        }
        return undefined;
    }, [displayAyah.page, ayah.page, displayAyah.surah?.number, ayah.surah?.number, displayAyah.numberInSurah, ayah.numberInSurah, displayEditionData, simpleCleanData, imlaeiSimpleData]);

    // Always use Uthmani font for search results
    const { className: quranTextClass } = getQuranTextStyle('uthmani', fontSize);

    const playWordAudio = (surahNum: number, ayahNum: number, wordIdxOneBased: number, clickedWordText?: string) => {
        playSmartWordAudio(surahNum, ayahNum, wordIdxOneBased, clickedWordText);
    };

    const handleWordClick = (e: React.MouseEvent<HTMLButtonElement>, rawWord: string, wordIndex: number) => {
        e.stopPropagation();
        const cleanWord = String(rawWord)
            .replace(/<[^>]*>/g, '')
            .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u08D3-\u08FF\u200A\u2060\u200B]/g, '')
            .trim();

        if (!displayAyah.surah) return;

        // Search results are always in Imlaei mode
        const isImlaei = true;
        const shouldSearchDirectly = 
            wordClickBehavior === 'direct_search' || 
            (wordClickBehavior === 'auto' && isImlaei);

        if (shouldSearchDirectly) {
            if (enableWordAudio) {
                playWordAudio(displayAyah.surah.number, displayAyah.numberInSurah, wordIndex + 1, cleanWord);
            }
            onNewSearch(cleanWord, 'quran-simple-clean', { surah: displayAyah.surah.number, ayah: displayAyah.numberInSurah, wordIndex });
        } else {
            setActiveWordPopover({
                word: cleanWord,
                surahNumber: displayAyah.surah.number,
                surahName: displayAyah.surah.name,
                ayahNumberInSurah: displayAyah.numberInSurah,
                wordIndex,
                triggerElement: e.currentTarget
            });
        }
    };

    const renderAyahWithHighlight = () => {
        if (displayEdition.format === 'audio') {
            return <span className="text-sm text-text-muted">[مصدر صوتي، لا يتوفر عرض نصي هنا]</span>
        }

        if (!displayAyah.text) {
            return '';
        }
        
        let textToRender = String(displayAyah.text || '')
            .replace(/[\u200A\u2060\u200B]/g, '')
            .replace(/[ \t]+/g, ' ')
            .trim();

        const uthmaniRawWords = textToRender.split(' ');
        const isZaytounaPivotAyah =
            jummalMethod === 'zaytouna' &&
            displayAyah.surah?.number === ZAYTOUNA_PIVOT_SURAH &&
            displayAyah.numberInSurah === ZAYTOUNA_PIVOT_AYAH;
        const zaytounaPivotIdx = isZaytounaPivotAyah ? findZaytounaPivotTokenIndex(uthmaniRawWords) : -1;
        const alignmentInfo = textUtils.getUthmaniToImlaeiMap(uthmaniRawWords, simpleAyahText);
        const isImlaeiSearch = searchEdition === 'quran-simple-clean';

        const activeDiacriticList = activeDiacriticFilter
            ? activeDiacriticFilter.split(',').map(s => cleanVoweledWord(s)).filter(Boolean)
            : [];
        const activePhraseList = (activePhraseFilter && activePhraseFilter !== 'all')
            ? activePhraseFilter.split(',').map(s => normalizeArabicText(s)).filter(Boolean)
            : [];

        const matchedDiacriticWordIndices = new Set<number>();
        if (activeDiacriticList.length > 0) {
            const nonEmptyWords = uthmaniRawWords
                .map((w, idx) => ({ clean: cleanVoweledWord(w), idx }))
                .filter(x => x.clean.length > 0);

            for (const df of activeDiacriticList) {
                const dfParts = df.split(' ').filter(Boolean);
                if (dfParts.length === 1) {
                    for (const item of nonEmptyWords) {
                        if (item.clean === dfParts[0]) {
                            matchedDiacriticWordIndices.add(item.idx);
                        }
                    }
                } else if (dfParts.length > 1) {
                    for (let i = 0; i <= nonEmptyWords.length - dfParts.length; i++) {
                        let allMatch = true;
                        for (let j = 0; j < dfParts.length; j++) {
                            if (nonEmptyWords[i + j].clean !== dfParts[j]) {
                                allMatch = false;
                                break;
                            }
                        }
                        if (allMatch) {
                            for (let j = 0; j < dfParts.length; j++) {
                                matchedDiacriticWordIndices.add(nonEmptyWords[i + j].idx);
                            }
                        }
                    }
                }
            }
        }

        const matchedPhraseWordIndices = new Set<number>();
        if (activePhraseList.length > 0) {
            const nonEmptyNormWords = uthmaniRawWords
                .map((w, idx) => {
                    const iWord = alignmentInfo[idx]?.imlaeiWord;
                    const norm = isImlaeiSearch && iWord ? normalizeArabicText(iWord) : normalizeArabicText(w);
                    return { norm, idx };
                })
                .filter(x => x.norm.length > 0);

            for (const pf of activePhraseList) {
                const pfParts = pf.split(' ').filter(Boolean);
                if (pfParts.length === 1) {
                    for (const item of nonEmptyNormWords) {
                        if (item.norm === pfParts[0]) {
                            matchedPhraseWordIndices.add(item.idx);
                        }
                    }
                } else if (pfParts.length > 1) {
                    for (let i = 0; i <= nonEmptyNormWords.length - pfParts.length; i++) {
                        let allMatch = true;
                        for (let j = 0; j < pfParts.length; j++) {
                            if (nonEmptyNormWords[i + j].norm !== pfParts[j]) {
                                allMatch = false;
                                break;
                            }
                        }
                        if (allMatch) {
                            for (let j = 0; j < pfParts.length; j++) {
                                matchedPhraseWordIndices.add(nonEmptyNormWords[i + j].idx);
                            }
                        }
                    }
                }
            }
        }

        const wordElements = uthmaniRawWords.map((word, index) => {
            const isPulsing = index === pulsingWordIndex;

            // Use mapped click info to search the exact original Imlaei word, improving search reliability
            const handleUthmaniClick = (e: React.MouseEvent<HTMLButtonElement>) => {
                if (searchType === 'number' || !alignmentInfo[index] || alignmentInfo[index].imlaeiIndex === -1) {
                    handleWordClick(e, word, index);
                } else {
                    handleWordClick(e, alignmentInfo[index].imlaeiWord, alignmentInfo[index].imlaeiIndex);
                }
            };

            // In-results filter match check
            let isInResultsFilterMatch = false;
            if (inResultsFilter && inResultsFilter.trim().length > 0) {
                const filterTokens = normalizeArabicText(inResultsFilter.trim()).split(/\s+/).filter(Boolean);
                if (filterTokens.length > 0) {
                    const uNorm = normalizeArabicText(word);
                    const iWord = alignmentInfo[index]?.imlaeiWord;
                    const iNorm = iWord ? normalizeArabicText(iWord) : '';
                    isInResultsFilterMatch = filterTokens.some(token => (uNorm.length > 0 && uNorm.includes(token)) || (iNorm.length > 0 && iNorm.includes(token)));
                }
            }

            if (searchType === 'number') { // Number search with live filter & Uthmani Jummal / Letter-count word highlight support
                let isJummalWordMatch = false;
                let isLetterWordMatch = false;
                let matchedWordLetterCount = 0;
                const wordCtx = displayAyah.surah
                    ? {
                          surahNumber: displayAyah.surah.number,
                          ayahNumberInSurah: displayAyah.numberInSurah,
                          wordIndex: index,
                          zaytounaWordIndex: zaytounaPivotIdx,
                      }
                    : undefined;
                const effectiveDir = jummalMethod ? resolveJummalDirection(jummalMethod, wordCtx) : 'eastern';

                if (jummalMethod && jummalScope === 'word' && targetAyahNumber) {
                    if (!word.includes('۞') && !word.includes('۩') && word !== '*') {
                        const cleanUWord = stripForUthmaniJummal(word);
                        if (cleanUWord.length > 0) {
                            const wordVal = calculateWordJummal(cleanUWord, jummalMethod, wordCtx).total;
                            const effectiveWordTarget =
                                jummalMethod === 'zaytouna' && effectiveDir === 'western' && zaytounaWesternTarget
                                    ? zaytounaWesternTarget
                                    : targetAyahNumber;
                            if (wordVal === effectiveWordTarget) {
                                isJummalWordMatch = !activeJummalCleanWords || activeJummalCleanWords.length === 0 || activeJummalCleanWords.includes(cleanUWord);
                            }
                        }
                    }
                } else if (numericMode === 'letter_count' && jummalScope === 'word' && targetAyahNumber) {
                    if (!word.includes('۞') && !word.includes('۩') && word !== '*') {
                        const cleanUWord = stripForUthmaniJummal(word);
                        if (cleanUWord.length > 0) {
                            const wLetters = countUthmaniWordLetters(cleanUWord);
                            const maxLetters = searchRangeMax && searchRangeMax > targetAyahNumber ? searchRangeMax : targetAyahNumber;
                            if (wLetters >= targetAyahNumber && wLetters <= maxLetters) {
                                isLetterWordMatch = !activeJummalCleanWords || activeJummalCleanWords.length === 0 || activeJummalCleanWords.includes(cleanUWord);
                                matchedWordLetterCount = wLetters;
                            }
                        }
                    }
                }

                const isHighlightedStatWord = isJummalWordMatch || isLetterWordMatch;

                const handleNumberWordClick = (e: React.MouseEvent<HTMLButtonElement>) => {
                    if (isHighlightedStatWord && displayAyah.surah) {
                        e.stopPropagation();
                        const triggerEl = e.currentTarget;
                        setPopoverJummalMethod(jummalMethod || 'eastern');
                        setJummalPopoverTarget(prev =>
                            prev?.triggerElement === triggerEl
                                ? null
                                : {
                                      mode: 'word',
                                      word,
                                      surahNumber: displayAyah.surah!.number,
                                      surahName: (displayAyah.surah!.name || '').replace(/^(سُورَةُ|سورة)\s*/, ''),
                                      ayahNumberInSurah: displayAyah.numberInSurah,
                                      wordIndex: index,
                                      zaytounaWordIndex: zaytounaPivotIdx,
                                      triggerElement: triggerEl,
                                  }
                        );
                        return;
                    }
                    handleUthmaniClick(e);
                };

                const methodTooltipLabel =
                    jummalMethod === 'zaytouna'
                        ? `زيتونة (${effectiveDir === 'eastern' ? 'شرقي' : 'غربي'})`
                        : jummalMethod === 'eastern'
                        ? 'شرقي'
                        : 'غربي';

                return (
                    <button 
                        type="button" 
                        key={index} 
                        onClick={handleNumberWordClick} 
                        className={`${isHighlightedStatWord ? 'jummal-trigger' : 'word-trigger'} bg-transparent border-none p-0 font-inherit cursor-pointer hover:bg-primary/10 rounded-md px-1 transition-colors`}
                        aria-label={isHighlightedStatWord ? `عرض تفكيك الكلمة: ${word}` : `إظهار خيارات البحث لكلمة: ${word}`}
                        title={
                            isJummalWordMatch
                                ? `قيمتها (${methodTooltipLabel}): ${targetAyahNumber} — اضغط للتفصيل`
                                : isLetterWordMatch
                                ? `عدد حروفها (عثماني): ${matchedWordLetterCount} — اضغط لعرض الحروف`
                                : undefined
                        }
                    >
                        {isInResultsFilterMatch ? (
                            <mark className={`bg-emerald-400/40 dark:bg-emerald-400/30 text-emerald-950 dark:text-emerald-50 font-bold px-1.5 py-0.5 rounded-md ring-2 ring-emerald-500 shadow-xs inline-block ${isPulsing ? 'animate-highlight-pulse' : ''}`} title={`مطابقة التصفية: ${inResultsFilter}`}>
                                {word}
                            </mark>
                        ) : isJummalWordMatch ? (
                            <mark className={`${
                                jummalMethod === 'zaytouna'
                                    ? 'bg-teal-500/25 dark:bg-teal-500/30 ring-teal-500/50'
                                    : jummalMethod === 'eastern'
                                    ? 'bg-emerald-500/25 dark:bg-emerald-500/30 ring-emerald-500/50'
                                    : 'bg-amber-500/25 dark:bg-amber-500/30 ring-amber-500/50'
                            } text-text-primary font-bold px-1.5 py-0.5 rounded-md ring-1 shadow-2xs ${isPulsing ? 'animate-highlight-pulse' : ''}`}>
                                {word}
                            </mark>
                        ) : isLetterWordMatch ? (
                            <mark className={`bg-sky-500/25 dark:bg-sky-500/30 ring-sky-500/50 text-text-primary font-bold px-1.5 py-0.5 rounded-md ring-1 shadow-2xs ${isPulsing ? 'animate-highlight-pulse' : ''}`}>
                                {word}
                            </mark>
                        ) : (
                            <span className={isPulsing ? 'animate-highlight-pulse rounded-sm' : ''}>
                                {highlightNoorani 
                                    ? renderWordWithNoorani(word, true, 'noorani-letter-highlight', highlightNooraniIncludeWaw, highlightNooraniIncludeTaaMarbuta) 
                                    : renderWordWithHaMeem(word, highlightHaMeem)}
                            </span>
                        )}
                    </button>
                 );
            }

            let isMatch = false;
            if (searchType === 'text' && queryWords.length > 0) {
                if (activeDiacriticList.length > 0) {
                    isMatch = matchedDiacriticWordIndices.has(index);
                } else if (activePhraseList.length > 0) {
                    isMatch = matchedPhraseWordIndices.has(index);
                } else {
                    const validQueryWords = queryWords.map(normalizeArabicText).filter(q => q.length > 0);
                    if (validQueryWords.length > 0) {
                        const requireExactWord = Boolean(isRootSearch) || Boolean(exactMatch && validQueryWords.length === 1);
                        if (isImlaeiSearch) {
                            const iWord = alignmentInfo[index]?.imlaeiWord;
                            if (iWord) {
                                const iNorm = normalizeArabicText(iWord);
                                isMatch = iNorm.length > 0 && validQueryWords.some(q => requireExactWord ? iNorm === q : iNorm.includes(q));
                            }
                        } else {
                            const uNorm = normalizeArabicText(word);
                            isMatch = uNorm.length > 0 && validQueryWords.some(q => requireExactWord ? uNorm === q : uNorm.includes(q));
                        }
                    }
                }
            }

            return (
                <button
                    type="button"
                    key={index}
                    onClick={handleUthmaniClick}
                    className="word-trigger bg-transparent border-none p-0 font-inherit cursor-pointer hover:bg-primary/10 rounded-md px-1 transition-colors"
                    aria-label={`إظهار خيارات البحث لكلمة: ${word}`}
                >
                    {isInResultsFilterMatch ? (
                        <mark className={`bg-emerald-400/40 dark:bg-emerald-400/30 text-emerald-950 dark:text-emerald-50 font-bold px-1.5 py-0.5 rounded-md ring-2 ring-emerald-500 shadow-xs animate-pulse inline-block ${isPulsing ? 'animate-highlight-pulse' : ''}`} title={`مطابقة التصفية: ${inResultsFilter}`}>
                            {word}
                        </mark>
                    ) : isMatch ? (
                        <mark className={`bg-amber-400/30 dark:bg-amber-400/25 text-text-primary font-bold px-1 py-0.5 rounded-md ring-1 ring-amber-500/30 dark:ring-amber-400/30 ${isPulsing ? 'animate-highlight-pulse' : ''}`}>{word}</mark>
                    ) : (
                        <span className={isPulsing ? 'animate-highlight-pulse rounded-sm' : ''}>
                            {highlightNoorani 
                                ? renderWordWithNoorani(word, true, 'noorani-letter-highlight', highlightNooraniIncludeWaw, highlightNooraniIncludeTaaMarbuta) 
                                : renderWordWithHaMeem(word, highlightHaMeem)}
                        </span>
                    )}
                </button>
            );
        });

        return wordElements.reduce((prev, curr, index) => <>{prev}{index > 0 ? ' ' : ''}{curr}</>, <></>);
    };
    
    return (
        <li
            ref={itemRef}
            id={`search-result-ayah-${displayAyah.number}`}
            className={`p-3 sm:p-4 rounded-xl shadow-sm transition-all duration-300 hover:shadow-lg w-full max-w-full overflow-hidden break-words ${
                isCurrentlyPlaying 
                    ? 'bg-amber-100/90 dark:bg-amber-950/40 ring-2 ring-primary dark:ring-primary shadow-md scale-[1.008]' 
                    : 'bg-surface-subtle'
            }`}
        >
            <div className="flex justify-between items-start mb-2.5 gap-2">
                {/* Right Side: Surah Name + Ayah Number Medallion (and optional Muqattaat/Sajdah/DigitSum below) */}
                <div className="flex flex-col items-start gap-1.5 min-w-0">
                    {(() => {
                        const cleanSurahName = (displayAyah.surah?.name || '').replace(/^(سُورَةُ|سورة)\s*/, '');
                        return (
                            <a
                                href={`#/surah/${displayAyah.surah?.number}?ayah=${displayAyah.numberInSurah}`}
                                className="inline-flex items-center gap-1.5 text-primary-text font-bold cursor-pointer rounded-md p-1 -m-1 hover:bg-surface-hover transition-colors group"
                                aria-label={`الانتقال إلى ${cleanSurahName} الآية ${displayAyah.numberInSurah}`}
                            >
                                <span className="font-quran-title text-base sm:text-lg whitespace-nowrap">{cleanSurahName}</span>
                                <span 
                                    className="inline-flex items-center justify-center relative w-7 h-7 sm:w-7.5 sm:h-7.5 select-none text-primary align-middle group-hover:scale-110 transition-transform flex-shrink-0"
                                    title={`الآية ${displayAyah.numberInSurah}`}
                                >
                                    <svg 
                                        viewBox="0 0 40 40" 
                                        className="absolute inset-0 w-full h-full stroke-current fill-none pointer-events-none overflow-visible"
                                        aria-hidden="true"
                                    >
                                        <circle cx="20" cy="20" r="14.2" strokeWidth="1.2" />
                                        <circle cx="20" cy="20" r="11.8" strokeWidth="0.8" strokeOpacity="0.7" />
                                        <path d="M16.5 6 C17 3.2 18.5 1.2 20 1.2 C21.5 1.2 23 3.2 23.5 6 Z" fill="currentColor" strokeWidth="0.4" />
                                        <circle cx="20" cy="1" r="1" fill="currentColor" />
                                        <circle cx="16.5" cy="4.8" r="0.7" fill="currentColor" />
                                        <circle cx="23.5" cy="4.8" r="0.7" fill="currentColor" />
                                        <path d="M16.5 34 C17 36.8 18.5 38.8 20 38.8 C21.5 38.8 23 36.8 23.5 34 Z" fill="currentColor" strokeWidth="0.4" />
                                        <circle cx="20" cy="39" r="1" fill="currentColor" />
                                        <circle cx="16.5" cy="35.2" r="0.7" fill="currentColor" />
                                        <circle cx="23.5" cy="35.2" r="0.7" fill="currentColor" />
                                        <circle cx="4.5" cy="20" r="0.85" fill="currentColor" />
                                        <circle cx="35.5" cy="20" r="0.85" fill="currentColor" />
                                    </svg>
                                    <span className={`font-bold z-10 font-mono text-text-primary ${displayAyah.numberInSurah > 99 ? 'text-[10px]' : 'text-xs'}`}>
                                        {displayAyah.numberInSurah}
                                    </span>
                                </span>
                            </a>
                        );
                    })()}

                    <div className="flex items-center gap-1.5 flex-wrap">
                        {(() => {
                            const letters = getSurahMuqattaat(displayAyah.surah?.number);
                            if (!letters || !showMuqattaatInSearch) return null;
                            return (
                                <button 
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        e.preventDefault();
                                        if (displayAyah.surah) {
                                            const safeQuery = currentQuery ? encodeURIComponent(currentQuery) : '';
                                            window.location.hash = `#/search/${safeQuery}?search_edition=${searchEdition || 'quran-simple-clean'}&ts=${displayAyah.surah.number}`;
                                        }
                                    }}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] md:text-xs font-medium bg-primary/5 text-primary border border-primary/10 hover:bg-primary/10 active:scale-95 dark:bg-primary/10 dark:text-primary dark:border-primary/25 transition-all cursor-pointer select-none"
                                >
                                    <SparklesIcon className="w-2.5 h-2.5 flex-shrink-0 text-primary/70" />
                                    <span className="font-semibold">{letters}</span>
                                </button>
                            );
                        })()}

                        {(() => {
                            const sNum = displayAyah.surah?.number || 0;
                            const sajdah = findSajdahByAyah(sNum, displayAyah.numberInSurah);
                            if (!sajdah) return null;
                            return (
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        openQuranSymbolModal({ type: 'sajdah', sajdahNumber: sajdah.sajdahNumber });
                                    }}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 hover:bg-amber-500/25 transition-all cursor-pointer shadow-xs"
                                    title={`سجدة تلاوة رقم ${sajdah.sajdahNumber} من 15 (${sajdah.agreementType}) - اضغط لمعرفة التفاصيل`}
                                >
                                    <span className="text-sm font-serif leading-none">۩</span>
                                    <span>سجدة {sajdah.sajdahNumber}</span>
                                </button>
                            );
                        })()}

                        {searchType === 'number' && isDigitSum && targetAyahNumber && (() => {
                            const breakdown = getDigitSumBreakdown(displayAyah.numberInSurah, targetAyahNumber);
                            if (!breakdown) return null;
                            return (
                                <span 
                                    className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30 shadow-2xs" 
                                    title={`مجموع خانات الآية ${displayAyah.numberInSurah}: ${breakdown.formula}`}
                                >
                                    <span className="font-sans text-[11px] opacity-75">مجموع الخانات:</span>
                                    <span>{breakdown.formula}</span>
                                </span>
                            );
                        })()}

                        {searchType === 'number' && (numericMode === 'word_count' || numericMode === 'letter_count') && displayAyah.surah && (() => {
                            const stats = countUthmaniAyahStats(displayAyah.text || '');
                            const isWordCountMode = numericMode === 'word_count';
                            return (
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        const triggerEl = e.currentTarget;
                                        setPopoverJummalMethod('eastern');
                                        setJummalPopoverTarget(prev =>
                                            prev?.triggerElement === triggerEl
                                                ? null
                                                : {
                                                      mode: 'ayah',
                                                      ayahText: displayAyah.text || '',
                                                      surahNumber: displayAyah.surah!.number,
                                                      surahName: (displayAyah.surah!.name || '').replace(/^(سُورَةُ|سورة)\s*/, ''),
                                                      ayahNumberInSurah: displayAyah.numberInSurah,
                                                      triggerElement: triggerEl,
                                                  }
                                        );
                                    }}
                                    className={`jummal-trigger inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold border shadow-2xs transition-all cursor-pointer active:scale-95 ${
                                        isWordCountMode
                                            ? 'bg-indigo-500/15 text-indigo-800 dark:text-indigo-300 border-indigo-500/30 hover:bg-indigo-500/25'
                                            : 'bg-sky-500/15 text-sky-800 dark:text-sky-300 border-sky-500/30 hover:bg-sky-500/25'
                                    }`}
                                    title="اضغط لعرض تفصيل الكلمات والحروف والجُمَّل بالرسم العثماني"
                                >
                                    <span>{isWordCountMode ? '📝' : '🔤'}</span>
                                    {isWordCountMode ? (
                                        <span>
                                            <strong className="font-mono">{stats.wordCount}</strong> كلمة
                                            <span className="opacity-75 font-mono mr-1">• {stats.letterCount} ح</span>
                                        </span>
                                    ) : (
                                        <span>
                                            <strong className="font-mono">{stats.letterCount}</strong> حرفاً
                                            <span className="opacity-75 font-mono mr-1">• {stats.wordCount} ك</span>
                                        </span>
                                    )}
                                </button>
                            );
                        })()}

                        {searchType === 'number' && jummalMethod && targetAyahNumber && displayAyah.surah && (() => {
                            const isPivotAyah =
                                jummalMethod === 'zaytouna' &&
                                displayAyah.surah!.number === ZAYTOUNA_PIVOT_SURAH &&
                                displayAyah.numberInSurah === ZAYTOUNA_PIVOT_AYAH;
                            const ayahDirectionLabel =
                                jummalMethod === 'zaytouna'
                                    ? (isPivotAyah
                                        ? (zaytounaWesternTarget
                                            ? `زيتونة: شرقي ${targetAyahNumber} / غربي ${zaytounaWesternTarget}`
                                            : 'زيتونة: شرقي/غربي')
                                        : (() => {
                                            const dir = resolveJummalDirection('zaytouna', {
                                                surahNumber: displayAyah.surah!.number,
                                                ayahNumberInSurah: displayAyah.numberInSurah,
                                            });
                                            if (zaytounaWesternTarget) {
                                                return dir === 'eastern'
                                                    ? `زيتونة: شرقي (${targetAyahNumber})`
                                                    : `زيتونة: غربي (${zaytounaWesternTarget})`;
                                            }
                                            return `زيتونة: ${dir === 'eastern' ? 'شرقي' : 'غربي'}`;
                                        })())
                                    : jummalMethod === 'eastern'
                                    ? 'شرقي'
                                    : 'غربي';

                            return (
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        const triggerEl = e.currentTarget;
                                        setPopoverJummalMethod(jummalMethod);
                                        setJummalPopoverTarget(prev =>
                                            prev?.triggerElement === triggerEl
                                                ? null
                                                : {
                                                      mode: 'ayah',
                                                      ayahText: displayAyah.text || '',
                                                      surahNumber: displayAyah.surah!.number,
                                                      surahName: (displayAyah.surah!.name || '').replace(/^(سُورَةُ|سورة)\s*/, ''),
                                                      ayahNumberInSurah: displayAyah.numberInSurah,
                                                      triggerElement: triggerEl,
                                                  }
                                        );
                                    }}
                                    className={`jummal-trigger inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold border shadow-2xs transition-all cursor-pointer active:scale-95 ${
                                        jummalMethod === 'zaytouna'
                                            ? 'bg-teal-500/15 text-teal-800 dark:text-teal-300 border-teal-500/30 hover:bg-teal-500/25'
                                            : jummalMethod === 'eastern'
                                            ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/25'
                                            : 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30 hover:bg-amber-500/25'
                                    }`}
                                    title="اضغط لعرض التفكيك الكامل لحساب الجُمَّل بالرسم العثماني"
                                >
                                    <span>{jummalMethod === 'zaytouna' ? '🫒' : '🔢'}</span>
                                    {jummalScope === 'ayah' ? (
                                        <span>جُمَّل الآية ({ayahDirectionLabel}): <strong className="font-mono">{targetAyahNumber}</strong></span>
                                    ) : (
                                        <span>تفكيك الآية ({ayahDirectionLabel})</span>
                                    )}
                                </button>
                            );
                        })()}
                    </div>
                </div>

                {/* Left Side: 2 Clean Rows -> Row 1: Unified Page, Juz, Hizb Badges | Row 2: Tools directly below */}
                <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
                    {/* Row 1 (Top-Left): Page, Juz, Hizb with Unified Symbols */}
                    <div className="flex items-center gap-1">
                        {madinahPageNumber && (
                            <UnifiedPageBadge
                                pageNumber={madinahPageNumber}
                                href={`#/page/${madinahPageNumber}?surah=${displayAyah.surah?.number || ''}&ayah=${displayAyah.numberInSurah}`}
                                title={`الصفحة ${madinahPageNumber} (مصحف المدينة)`}
                                size="sm"
                            />
                        )}

                        {displayAyah.juz && (
                            <UnifiedJuzBadge
                                juzNumber={displayAyah.juz}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    openQuranSymbolModal({ type: 'juz', juzNumber: displayAyah.juz });
                                }}
                                title={`الجزء ${displayAyah.juz} - اضغط لمعرفة تفاصيل وسور هذا الجزء`}
                                size="sm"
                            />
                        )}

                        {displayAyah.hizbQuarter && (
                            <UnifiedHizbBadge
                                hizbOrQuarterNumber={displayAyah.hizbQuarter}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    openQuranSymbolModal({ type: 'hizb', quarterNumber: displayAyah.hizbQuarter });
                                }}
                                title={`الربع ${displayAyah.hizbQuarter} من 240 - اضغط لعرض التفاصيل`}
                                size="sm"
                            />
                        )}
                    </div>

                    {/* Row 2 (Bottom-Left): Action Tools directly under Page/Juz/Hizb */}
                    <div className="flex items-center gap-1.5">
                        {displayAyah.surah?.number && (
                            <a
                                href={`https://corpuscoranicum.de/en/verse-navigator/sura/${displayAyah.surah.number}/verse/${displayAyah.numberInSurah}/manuscripts`}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="p-1.5 rounded-lg text-amber-700 dark:text-amber-400 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 transition-all flex items-center justify-center shadow-2xs"
                                aria-label="نسخ المصحف التاريخية (Corpus Coranicum)"
                                title="نسخ المصحف والمخطوطات التاريخية لهذه الآية"
                            >
                                <AncientManuscriptIcon className="w-4 h-4 text-amber-700 dark:text-amber-400" />
                            </a>
                        )}
                        {onPlayAyah && (
                            <button
                                onClick={() => onPlayAyah(resultIndex)}
                                className={`p-1.5 rounded-lg border transition-all flex items-center gap-1 text-xs font-semibold ${
                                    isCurrentlyPlaying
                                        ? 'bg-primary text-white border-primary shadow-xs'
                                        : 'text-text-secondary hover:text-primary hover:bg-surface-hover border-border-default'
                                }`}
                                aria-label="تشغيل صوت الآية"
                                title="استماع لهذه الآية"
                            >
                                {isCurrentlyPlaying && isPlaybackLoading ? (
                                    <SpinnerIcon className="w-4 h-4 animate-spin text-white" />
                                ) : isCurrentlyPlaying ? (
                                    <SpeakerWaveIcon className="w-4 h-4 text-white animate-pulse" />
                                ) : (
                                    <PlayIcon className="w-4 h-4 text-primary" />
                                )}
                                <span className="hidden sm:inline">استماع</span>
                            </button>
                        )}
                        {onCopyAyah && (
                            <button
                                onClick={() => onCopyAyah(displayAyah)}
                                className="p-1.5 rounded-lg text-text-secondary hover:text-primary hover:bg-surface-hover border border-border-default transition-all flex items-center gap-1 text-xs font-semibold"
                                aria-label="نسخ الآية"
                                title="نسخ الآية مع المرجع"
                            >
                                {copiedAyah === displayAyah.number ? (
                                    <CheckIcon className="w-4 h-4 text-green-500" />
                                ) : (
                                    <CopyIcon className="w-4 h-4 text-primary" />
                                )}
                                <span className="hidden sm:inline">نسخ</span>
                            </button>
                        )}
                        {onSaveAyah && (
                            <button
                                onClick={() => onSaveAyah(displayAyah)}
                                className="p-1.5 rounded-lg text-text-secondary hover:text-primary hover:bg-surface-hover border border-border-default transition-all flex items-center gap-1 text-xs font-semibold"
                                aria-label="حفظ الآية في الدفتر"
                                title="حفظ الآية في الدفتر"
                            >
                                <BookmarkIcon className="w-4 h-4 text-primary" />
                                <span className="hidden sm:inline">حفظ</span>
                            </button>
                        )}
                    </div>
                </div>
            </div>
            <p
                dir="rtl"
                aria-label={`نص الآية ${displayAyah.numberInSurah} من سورة ${displayAyah.surah?.name}`}
                className={`${quranTextClass} text-text-primary text-justify`}
                style={{ textAlign: 'justify', textJustify: 'inter-word' }}
            >
               {renderAyahWithHighlight()}
            </p>

            {activeWordPopover && (
                <WordActionPopover
                    word={activeWordPopover.word}
                    surahNumber={activeWordPopover.surahNumber}
                    surahName={activeWordPopover.surahName}
                    ayahNumberInSurah={activeWordPopover.ayahNumberInSurah}
                    wordIndex={activeWordPopover.wordIndex}
                    triggerElement={activeWordPopover.triggerElement}
                    enableWordAudio={enableWordAudio}
                    enableMorphology={enableMorphology}
                    onClose={() => setActiveWordPopover(null)}
                    onSearchWord={(cleanWord) => {
                        if (displayAyah.surah) {
                            onNewSearch(cleanWord, 'quran-simple-clean', {
                                surah: displayAyah.surah.number,
                                ayah: displayAyah.numberInSurah,
                                wordIndex: activeWordPopover.wordIndex
                            });
                        }
                    }}
                    onPlayAudio={() => {
                        playWordAudio(
                            activeWordPopover.surahNumber,
                            activeWordPopover.ayahNumberInSurah,
                            activeWordPopover.wordIndex + 1,
                            activeWordPopover.word
                        );
                    }}
                    onOpenMorphology={() => {
                        setActiveMorphologyModal({
                            word: activeWordPopover.word,
                            surahNumber: activeWordPopover.surahNumber,
                            surahName: activeWordPopover.surahName,
                            ayahNumberInSurah: activeWordPopover.ayahNumberInSurah
                        });
                        setActiveWordPopover(null);
                    }}
                />
            )}

            {activeMorphologyModal && (
                <WordMorphologyModal
                    word={activeMorphologyModal.word}
                    surahNumber={activeMorphologyModal.surahNumber}
                    surahName={activeMorphologyModal.surahName}
                    ayahNumberInSurah={activeMorphologyModal.ayahNumberInSurah}
                    onClose={() => setActiveMorphologyModal(null)}
                    onSearchWord={(cleanWord) => {
                        if (displayAyah.surah) {
                            onNewSearch(cleanWord, 'quran-simple-clean', {
                                surah: displayAyah.surah.number,
                                ayah: displayAyah.numberInSurah,
                                wordIndex: 0
                            });
                        }
                    }}
                />
            )}
            {jummalPopoverTarget && (
                <JummalBreakdownPopover
                    target={jummalPopoverTarget}
                    jummalMethod={popoverJummalMethod}
                    onChangeMethod={setPopoverJummalMethod}
                    onClose={() => setJummalPopoverTarget(null)}
                />
            )}
        </li>
    );
};

export default React.memo(SearchResultItem);