import React, { useState, useEffect } from 'react';
import type { Ayah, SurahData } from '../types';
import { useSettingsContext } from '../contexts/SettingsContext';
import { fetchChapterTajweedVerses, QuranV4TajweedVerse, playSmartWordAudio } from '../services/quranApiV4';
import WordActionPopover from './WordActionPopover';
import WordMorphologyModal from './WordMorphologyModal';
import { useResearchData } from '../hooks/useResearchData';
import { LightBulbIcon } from './icons';
import { renderWordWithHaMeem, hasHaMeem } from '../utils/haMeemHighlight';
import { renderWordWithNoorani } from '../utils/nooraniHighlight';
import * as textUtils from '../utils/text';
import { findSajdahByAyah, getHizbQuarterLabel, openQuranSymbolModal } from '../data/quranSymbolsData';
import QuranSymbolPopover from './QuranSymbolPopover';
import {
    calculateWordJummal,
    calculateAyahJummal,
    findZaytounaPivotTokenIndex,
    resolveJummalDirection,
    ZAYTOUNA_PIVOT_SURAH,
    ZAYTOUNA_PIVOT_AYAH,
} from '../utils/jummalEngine';
import JummalBreakdownPopover, { JummalBreakdownTarget } from './JummalBreakdownPopover';
import { UnifiedHizbBadge } from './QuranUnifiedBadges';

interface AyahRendererProps {
    ayahsToRender: Ayah[];
    surah: SurahData;
    highlightAyahNumber: number | null;
    onWordClick: (query: string, editionIdentifier: string, position?: { surah: number; ayah: number; wordIndex: number; }, isRootSearch?: boolean) => void;
    currentlyPlayingAyahGlobalNumber: number | null;
    simpleCleanData: SurahData[];
    wordPopoverState: { ayahNumberInSurah: number; simpleText: string; triggerElement: HTMLElement; } | null;
    setWordPopoverState: (state: { ayahNumberInSurah: number; simpleText: string; triggerElement: HTMLElement; } | null) => void;
    setActivePopover: (state: { ayah: Ayah; triggerElement: HTMLElement } | null) => void;
    playingAyahRef: React.RefObject<HTMLSpanElement>;
    highlightRef: React.RefObject<HTMLSpanElement>;
    firstAyahInfo: { bismillah: string; restOfAyah: string; } | null;
    isSelectionMode?: boolean;
    selectedAyahKeys?: string[];
    onAyahClick?: (e: React.MouseEvent, surahNum: number, ayahNum: number, text: string, surahName: string) => void;
    hizbQuarterStartMap?: Map<number, number>;
}

const cleanTajweedHtml = (html: string | undefined): string => {
    if (!html) return '';
    return html
        .replace(/<span[^>]*class=['"]?end['"]?[^>]*>.*?<\/span>/gi, '')
        .replace(/[\s\u0660-\u0669\u06F0-\u06F9\u06DD\uFD3E\uFD3F]+$/, '')
        .trim();
};

/**
 * Safely splits HTML content into words without breaking open tags like <tajweed class=ham_wasl>
 */
const splitTajweedHtmlIntoWords = (html: string): string[] => {
    if (!html) return [];
    const words: string[] = [];
    let current = '';
    let inTag = false;

    for (let i = 0; i < html.length; i++) {
        const char = html[i];
        if (char === '<') {
            inTag = true;
            current += char;
        } else if (char === '>') {
            inTag = false;
            current += char;
        } else if (char === ' ' && !inTag) {
            if (current.trim()) {
                words.push(current);
            }
            current = '';
        } else {
            current += char;
        }
    }
    if (current.trim()) {
        words.push(current);
    }
    return words;
};

const AyahRenderer: React.FC<AyahRendererProps> = ({
    ayahsToRender, surah, highlightAyahNumber, onWordClick,
    currentlyPlayingAyahGlobalNumber, simpleCleanData, wordPopoverState, setWordPopoverState,
    setActivePopover, playingAyahRef, highlightRef, firstAyahInfo,
    isSelectionMode, selectedAyahKeys, onAyahClick, hizbQuarterStartMap
}) => {
    
    // Consume Settings from Context
    const { 
        displayEdition, 
        enableTajweed, 
        enableWordAudio, 
        enableMorphology, 
        fontStyle, 
        wordClickBehavior,
        highlightHaMeem,
        highlightNoorani,
        highlightNooraniIncludeWaw,
        highlightNooraniIncludeTaaMarbuta,
        showJummal,
        jummalMethod,
        setJummalMethod
    } = useSettingsContext();
    const researchData = useResearchData();

    const [v4TajweedData, setV4TajweedData] = useState<QuranV4TajweedVerse[]>([]);
    const [playingWordKey, setPlayingWordKey] = useState<string | null>(null);
    const [liveSearchQuery, setLiveSearchQuery] = useState<string>('');
    const [activeJummalTarget, setActiveJummalTarget] = useState<JummalBreakdownTarget | null>(null);

    useEffect(() => {
        if (!activeJummalTarget) return;
        const handleDown = (e: MouseEvent) => {
            const target = e.target as HTMLElement;
            if (!target.closest('[role="dialog"]') && !target.closest('.jummal-badge-trigger')) {
                setActiveJummalTarget(null);
            }
        };
        document.addEventListener('mousedown', handleDown);
        return () => document.removeEventListener('mousedown', handleDown);
    }, [activeJummalTarget]);

    useEffect(() => {
        const handleLiveSearch = (e: any) => {
            const q = typeof e?.detail?.query === 'string' ? e.detail.query.trim() : '';
            setLiveSearchQuery(q);
        };
        window.addEventListener('quran-live-search', handleLiveSearch);
        return () => window.removeEventListener('quran-live-search', handleLiveSearch);
    }, []);

    // Modals & Popovers for Word interaction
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

    const [activeSymbolPopover, setActiveSymbolPopover] = useState<{
        type: 'hizb' | 'sajdah';
        surahNumber: number;
        surahName?: string;
        ayahNumberInSurah: number;
        quarterNumber?: number;
        juzNumber?: number;
        triggerElement: HTMLElement;
    } | null>(null);

    // Fetch Tajweed data from Quran.com API v4 if enableTajweed is true
    useEffect(() => {
        let isMounted = true;
        if (enableTajweed && surah?.number) {
            fetchChapterTajweedVerses(surah.number).then((data) => {
                if (isMounted) setV4TajweedData(data);
            });
        }
        return () => { isMounted = false; };
    }, [enableTajweed, surah?.number]);

    // Function to play word-by-word audio using smart alignment
    const playWordAudio = (surahNum: number, ayahNum: number, wordIdxOneBased: number, clickedWordText?: string) => {
        try {
            const wordKey = `${surahNum}:${ayahNum}:${wordIdxOneBased}`;
            setPlayingWordKey(wordKey);
            playSmartWordAudio(surahNum, ayahNum, wordIdxOneBased, clickedWordText).finally(() => {
                setTimeout(() => setPlayingWordKey(null), 1000);
            });
        } catch (e) {
            setPlayingWordKey(null);
        }
    };

    const handleWordClickInternal = (event: React.MouseEvent<HTMLButtonElement>, word: string, wordIndex: number, ayahNumInSurah: number, currentAyahCleanedText: string) => {
        if (isSelectionMode || event.ctrlKey || event.metaKey) {
            if (onAyahClick) {
                onAyahClick(event, surah.number, ayahNumInSurah, currentAyahCleanedText, surah.name);
            }
            return;
        }

        let searchWord = String(word).replace(/<[^>]*>/g, '').replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u08D3-\u08FF\u200A\u2060\u200B]/g, '').trim();
        let targetEdition = displayEdition.identifier;
        let targetIndex = wordIndex;
        
        if (simpleCleanData && simpleCleanData[surah.number - 1]) {
            const simpleAyah = simpleCleanData[surah.number - 1].ayahs[ayahNumInSurah - 1];
            if (simpleAyah && currentAyahCleanedText) {
                // Using currentAyahCleanedText ensures the exact same token array and indices as what is displayed
                const uthmaniRawWords = String(currentAyahCleanedText).replace(/<[^>]*>/g, '').split(' ');
                const mapping = textUtils.getUthmaniToImlaeiMap(uthmaniRawWords, simpleAyah.text);
                const mapped = mapping[wordIndex];
                if (mapped && mapped.imlaeiIndex !== -1) {
                    searchWord = mapped.imlaeiWord;
                    targetEdition = 'quran-simple-clean';
                    targetIndex = mapped.imlaeiIndex;
                }
            }
        }

        const cleanWordDisplay = String(word).replace(/<[^>]*>/g, '').replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u08D3-\u08FF\u200A\u2060\u200B]/g, '').trim();

        // Intercept Quran Symbols (Rub-el-Hizb star ۞ or Sajdah ۩) so they open the symbol modal instead of the word search/morphology popover
        const isHizbSymbol = cleanWordDisplay.includes('۞') || cleanWordDisplay === '*';
        const isSajdahSymbol = cleanWordDisplay.includes('۩');

        if (isHizbSymbol || isSajdahSymbol) {
            const currentAyah = ayahsToRender.find(a => a.numberInSurah === ayahNumInSurah);
            setActiveSymbolPopover({
                type: isHizbSymbol ? 'hizb' : 'sajdah',
                surahNumber: surah.number,
                surahName: surah.name,
                ayahNumberInSurah: ayahNumInSurah,
                quarterNumber: currentAyah?.hizbQuarter,
                juzNumber: currentAyah?.juz,
                triggerElement: event.currentTarget
            });
            return;
        }

        const shouldSearchDirectly = wordClickBehavior === 'direct_search';

        if (shouldSearchDirectly) {
            if (enableWordAudio) {
                playWordAudio(surah.number, ayahNumInSurah, wordIndex + 1, cleanWordDisplay);
            }
            onWordClick(searchWord, targetEdition, { surah: surah.number, ayah: ayahNumInSurah, wordIndex: targetIndex });
        } else {
            setActiveWordPopover({
                word: searchWord, 
                surahNumber: surah.number,
                surahName: surah.name,
                ayahNumberInSurah: ayahNumInSurah,
                wordIndex: targetIndex,
                triggerElement: event.currentTarget
            });
        }
    };

    return (
        <>
            {ayahsToRender.map((ayah, index) => {
                const isHighlighted = highlightAyahNumber !== null && highlightAyahNumber !== undefined && ayah.numberInSurah === highlightAyahNumber;
                const isPlaying = ayah.number === currentlyPlayingAyahGlobalNumber;

                const baseText = (index === 0 && firstAyahInfo) ? firstAyahInfo.restOfAyah : ayah.text;
                // Remove typographical kerning spaces (\u200A) and word joiners (\u2060) that sever Uthmani words like "السماوات" and "بأفواههم"
                const sanitizedBaseText = baseText ? String(baseText).replace(/[\u200A\u2060\u200B]/g, '') : '';
                const textToDisplay = sanitizedBaseText;

                // Research Data Check
                const ayahKey = `${surah.number}:${ayah.numberInSurah}`;
                const matchingResearch = researchData ? Object.values(researchData).filter(r => r.evidenceAyah.includes(ayahKey)) : [];

                // Find matching v4 tajweed ayah if available
                const tajweedVerse = enableTajweed ? v4TajweedData.find(v => v.verse_number === ayah.numberInSurah) : null;

                // Clean trailing numbers/end markers and normalize symbols so ۞ and ۩ are separated
                const cleanedTextToDisplay = textToDisplay 
                    ? textToDisplay
                        .replace(/[\s\u0660-\u0669\u06F0-\u06F9\u06DD\uFD3E\uFD3F]+$/, '')
                        .replace(/([۞۩])/g, ' $1 ')
                        .replace(/[ \t]+/g, ' ')
                        .trim() 
                    : '';

                const isSelected = selectedAyahKeys?.includes(`${surah.number}:${ayah.numberInSurah}`);
                const sajdahInfo = findSajdahByAyah(surah.number, ayah.numberInSurah);
                const isHizbQuarterStart = ayah.hizbQuarter && hizbQuarterStartMap?.get(ayah.hizbQuarter) === ayah.number;
                const hizbQuarterInfo = isHizbQuarterStart ? getHizbQuarterLabel(ayah.hizbQuarter) : null;
                const isJummalActive = showJummal && fontStyle !== 'mushaf';
                const isZaytounaPivotAyah =
                    jummalMethod === 'zaytouna' &&
                    surah.number === ZAYTOUNA_PIVOT_SURAH &&
                    ayah.numberInSurah === ZAYTOUNA_PIVOT_AYAH;
                const ayahJummalTotal = isJummalActive
                    ? calculateAyahJummal(cleanedTextToDisplay, jummalMethod, {
                          surahNumber: surah.number,
                          ayahNumberInSurah: ayah.numberInSurah,
                      }).total
                    : 0;
                const tajweedWords =
                    enableTajweed && tajweedVerse && tajweedVerse.text_uthmani_tajweed
                        ? splitTajweedHtmlIntoWords(
                              cleanTajweedHtml(tajweedVerse.text_uthmani_tajweed)
                                  .replace(/([۞۩])/g, ' $1 ')
                                  .replace(/\s+/g, ' ')
                                  .trim()
                          )
                        : null;
                const tajweedZaytounaPivotIdx =
                    isJummalActive && isZaytounaPivotAyah && tajweedWords
                        ? findZaytounaPivotTokenIndex(tajweedWords)
                        : -1;
                const plainWords = cleanedTextToDisplay ? cleanedTextToDisplay.split(' ') : [];
                const plainZaytounaPivotIdx =
                    isJummalActive && isZaytounaPivotAyah
                        ? findZaytounaPivotTokenIndex(plainWords)
                        : -1;

                return (
                    <span key={ayah.number} className="inline">
                        <span
                            id={`ayah-${surah.number}-${ayah.numberInSurah}`}
                            ref={isPlaying ? playingAyahRef : (isHighlighted ? highlightRef : null)}
                            className={`inline rounded-md transition-all duration-700 ${
                                isPlaying 
                                    ? 'bg-yellow-300/60 dark:bg-yellow-400/30' 
                                    : isHighlighted 
                                        ? 'bg-amber-300/50 dark:bg-amber-400/35 text-amber-950 dark:text-amber-100 ring-2 ring-amber-500/70 rounded px-1' 
                                        : ''
                            } ${isSelected ? 'bg-primary/20 dark:bg-primary/40' : ''}`}
                        >
                            {/* If Tajweed is enabled and v4 tajweed data is loaded */}
                            {tajweedWords ? (
                                <span className="quran-tajweed inline">
                                    {tajweedWords.map((wordHtml, wIdx) => {
                                        const plainWord = wordHtml.replace(/<[^>]*>/g, '').trim();
                                        const wordKey = `${surah.number}:${ayah.numberInSurah}:${wIdx + 1}`;
                                        const isWordPlaying = playingWordKey === wordKey;

                                        const isHizb = plainWord.includes('۞') || plainWord === '*';
                                        const isSajdah = plainWord.includes('۩');

                                        if (isHizb) {
                                            const hInfo = ayah.hizbQuarter ? getHizbQuarterLabel(ayah.hizbQuarter) : null;
                                            const tooltip = hInfo 
                                                ? `${hInfo.fullLabel} - اضغط لمعرفة ملخص الرمز` 
                                                : 'علامة ربع الحزب (النجمة القرآنية) - اضغط لملخص الرمز';

                                            return (
                                                <React.Fragment key={wIdx}>
                                                    <UnifiedHizbBadge
                                                        hizbNumber={hInfo?.hizbNumber || ayah.hizbQuarter || 1}
                                                        title={tooltip}
                                                        className="quran-symbol-trigger mx-1 align-middle"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            setActiveSymbolPopover({
                                                                type: 'hizb',
                                                                surahNumber: surah.number,
                                                                surahName: surah.name,
                                                                ayahNumberInSurah: ayah.numberInSurah,
                                                                quarterNumber: ayah.hizbQuarter,
                                                                juzNumber: ayah.juz,
                                                                triggerElement: e.currentTarget
                                                            });
                                                        }}
                                                    />
                                                    {' '}
                                                </React.Fragment>
                                            );
                                        }

                                        if (isSajdah) {
                                            const tooltip = sajdahInfo 
                                                ? `سجدة تلاوة (السجدة رقم ${sajdahInfo.sajdahNumber} من 15) - اضغط لملخص السجدة` 
                                                : 'علامة سجدة التلاوة ۩ - اضغط لملخص السجدة';

                                            return (
                                                <React.Fragment key={wIdx}>
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            setActiveSymbolPopover({
                                                                type: 'sajdah',
                                                                surahNumber: surah.number,
                                                                surahName: surah.name,
                                                                ayahNumberInSurah: ayah.numberInSurah,
                                                                quarterNumber: ayah.hizbQuarter,
                                                                juzNumber: ayah.juz,
                                                                triggerElement: e.currentTarget
                                                            });
                                                        }}
                                                        className="quran-symbol-trigger inline-flex items-center justify-center mx-1 px-1.5 py-0.5 rounded-lg text-amber-600 dark:text-amber-400 bg-amber-500/10 hover:bg-amber-500/25 border border-amber-500/30 font-bold transition-all hover:scale-110 active:scale-95 cursor-pointer shadow-xs align-middle select-none text-base sm:text-lg font-serif"
                                                        title={tooltip}
                                                        aria-label={tooltip}
                                                    >
                                                        ۩
                                                    </button>
                                                    {' '}
                                                </React.Fragment>
                                            );
                                        }

                                        const isLiveMatch = liveSearchQuery.length > 0 && textUtils.normalizeArabicText(plainWord).includes(textUtils.normalizeArabicText(liveSearchQuery));
                                        const wordPosCtx = {
                                            surahNumber: surah.number,
                                            ayahNumberInSurah: ayah.numberInSurah,
                                            wordIndex: wIdx,
                                            zaytounaWordIndex: tajweedZaytounaPivotIdx,
                                        };
                                        const wordJummalValue = isJummalActive
                                            ? calculateWordJummal(plainWord, jummalMethod, wordPosCtx).total
                                            : 0;
                                        const wordEffectiveDir = isJummalActive
                                            ? resolveJummalDirection(jummalMethod, wordPosCtx)
                                            : 'eastern';
                                        const wordMethodHint =
                                            jummalMethod === 'zaytouna'
                                                ? `زيتونة • ${wordEffectiveDir === 'eastern' ? 'شرقي' : 'غربي'}`
                                                : jummalMethod === 'eastern'
                                                ? 'شرقي'
                                                : 'غربي';

                                        return (
                                            <React.Fragment key={wIdx}>
                                                {isJummalActive ? (
                                                    <span className="inline-flex flex-col items-center align-middle mx-0.5 sm:mx-1 my-1">
                                                        <button
                                                            onClick={(e) => handleWordClickInternal(e, plainWord, wIdx, ayah.numberInSurah, cleanedTextToDisplay)}
                                                            className={`word-trigger inline bg-transparent border-none p-0 font-inherit cursor-pointer hover:bg-primary/20 rounded-md transition-all px-0.5 leading-normal ${
                                                                isWordPlaying ? 'bg-emerald-400/40 text-emerald-900 font-bold dark:bg-emerald-500/40 scale-105' : ''
                                                            } ${highlightHaMeem && hasHaMeem(plainWord) ? 'text-amber-600 dark:text-amber-400 font-bold' : ''} ${
                                                                isLiveMatch ? 'bg-amber-400/60 dark:bg-amber-400/40 text-amber-950 dark:text-amber-50 ring-2 ring-amber-500 rounded px-1 font-bold shadow-xs scale-105 inline-block' : ''
                                                            }`}
                                                            dangerouslySetInnerHTML={{ __html: wordHtml }}
                                                            title={`خيارات الكلمة: ${plainWord}`}
                                                        />
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                setActiveJummalTarget({
                                                                    mode: 'word',
                                                                    word: plainWord,
                                                                    surahNumber: surah.number,
                                                                    surahName: surah.name,
                                                                    ayahNumberInSurah: ayah.numberInSurah,
                                                                    wordIndex: wIdx,
                                                                    zaytounaWordIndex: tajweedZaytounaPivotIdx,
                                                                    triggerElement: e.currentTarget,
                                                                });
                                                            }}
                                                            className={`jummal-badge-trigger mt-0.5 px-1.5 py-0 rounded border text-[11px] sm:text-xs font-mono font-bold leading-tight transition-all cursor-pointer select-none active:scale-95 ${
                                                                jummalMethod === 'zaytouna'
                                                                    ? 'bg-teal-500/10 hover:bg-teal-500/25 text-teal-700 dark:text-teal-300 border-teal-500/25'
                                                                    : 'bg-emerald-500/10 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 border-emerald-500/20'
                                                            }`}
                                                            title={`جُمَّل الكلمة (${wordMethodHint}): ${wordJummalValue} — اضغط لتفكيك الحروف`}
                                                        >
                                                            {wordJummalValue}
                                                        </button>
                                                    </span>
                                                ) : (
                                                    <button
                                                        onClick={(e) => handleWordClickInternal(e, plainWord, wIdx, ayah.numberInSurah, cleanedTextToDisplay)}
                                                        className={`word-trigger inline bg-transparent border-none p-0 font-inherit cursor-pointer hover:bg-primary/20 rounded-md transition-all px-0.5 ${
                                                            isWordPlaying ? 'bg-emerald-400/40 text-emerald-900 font-bold dark:bg-emerald-500/40 scale-105' : ''
                                                        } ${highlightHaMeem && hasHaMeem(plainWord) ? 'text-amber-600 dark:text-amber-400 font-bold' : ''} ${
                                                            isLiveMatch ? 'bg-amber-400/60 dark:bg-amber-400/40 text-amber-950 dark:text-amber-50 ring-2 ring-amber-500 rounded px-1 font-bold shadow-xs scale-105 inline-block' : ''
                                                        }`}
                                                        dangerouslySetInnerHTML={{ __html: wordHtml }}
                                                        title={`خيارات الكلمة: ${plainWord}`}
                                                    />
                                                )}
                                                {' '}
                                            </React.Fragment>
                                        );
                                    })}
                                </span>
                            ) : (
                                plainWords.map((word, wordIndex, arr) => {
                                    const wordKey = `${surah.number}:${ayah.numberInSurah}:${wordIndex + 1}`;
                                    const isWordPlaying = playingWordKey === wordKey;

                                    const cleanWord = word.replace(/<[^>]*>/g, '').replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u08D3-\u08FF\u200A\u2060\u200B]/g, '').trim();
                                    const isHizb = cleanWord.includes('۞') || word.includes('۞') || cleanWord === '*';
                                    const isSajdah = cleanWord.includes('۩') || word.includes('۩');

                                    if (isHizb) {
                                        const hInfo = ayah.hizbQuarter ? getHizbQuarterLabel(ayah.hizbQuarter) : null;
                                        const tooltip = hInfo 
                                            ? `${hInfo.fullLabel} - اضغط لمعرفة ملخص الرمز` 
                                            : 'علامة ربع الحزب (النجمة القرآنية) - اضغط لملخص الرمز';

                                        return (
                                            <React.Fragment key={wordIndex}>
                                                <UnifiedHizbBadge
                                                    hizbNumber={hInfo?.hizbNumber || ayah.hizbQuarter || 1}
                                                    title={tooltip}
                                                    className="quran-symbol-trigger mx-1 align-middle"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setActiveSymbolPopover({
                                                            type: 'hizb',
                                                            surahNumber: surah.number,
                                                            surahName: surah.name,
                                                            ayahNumberInSurah: ayah.numberInSurah,
                                                            quarterNumber: ayah.hizbQuarter,
                                                            juzNumber: ayah.juz,
                                                            triggerElement: e.currentTarget
                                                        });
                                                    }}
                                                />
                                                {wordIndex < arr.length - 1 && ' '}
                                            </React.Fragment>
                                        );
                                    }

                                    if (isSajdah) {
                                        const tooltip = sajdahInfo 
                                            ? `سجدة تلاوة (السجدة رقم ${sajdahInfo.sajdahNumber} من 15) - اضغط لملخص السجدة` 
                                            : 'علامة سجدة التلاوة ۩ - اضغط لملخص السجدة';

                                        return (
                                            <React.Fragment key={wordIndex}>
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setActiveSymbolPopover({
                                                            type: 'sajdah',
                                                            surahNumber: surah.number,
                                                            surahName: surah.name,
                                                            ayahNumberInSurah: ayah.numberInSurah,
                                                            quarterNumber: ayah.hizbQuarter,
                                                            juzNumber: ayah.juz,
                                                            triggerElement: e.currentTarget
                                                        });
                                                    }}
                                                    className="quran-symbol-trigger inline-flex items-center justify-center mx-1 px-1.5 py-0.5 rounded-lg text-amber-600 dark:text-amber-400 bg-amber-500/10 hover:bg-amber-500/25 border border-amber-500/30 font-bold transition-all hover:scale-110 active:scale-95 cursor-pointer shadow-xs align-middle select-none text-base sm:text-lg font-serif"
                                                    title={tooltip}
                                                    aria-label={tooltip}
                                                >
                                                    ۩
                                                </button>
                                                {wordIndex < arr.length - 1 && ' '}
                                            </React.Fragment>
                                        );
                                    }

                                    const isLiveMatch = liveSearchQuery.length > 0 && 
                                        textUtils.normalizeArabicText(cleanWord).includes(textUtils.normalizeArabicText(liveSearchQuery));
                                    const wordPosCtx = {
                                        surahNumber: surah.number,
                                        ayahNumberInSurah: ayah.numberInSurah,
                                        wordIndex,
                                        zaytounaWordIndex: plainZaytounaPivotIdx,
                                    };
                                    const wordJummalValue = isJummalActive
                                        ? calculateWordJummal(word, jummalMethod, wordPosCtx).total
                                        : 0;
                                    const wordEffectiveDir = isJummalActive
                                        ? resolveJummalDirection(jummalMethod, wordPosCtx)
                                        : 'eastern';
                                    const wordMethodHint =
                                        jummalMethod === 'zaytouna'
                                            ? `زيتونة • ${wordEffectiveDir === 'eastern' ? 'شرقي' : 'غربي'}`
                                            : jummalMethod === 'eastern'
                                            ? 'شرقي'
                                            : 'غربي';

                                    return (
                                        <React.Fragment key={wordIndex}>
                                            {isJummalActive ? (
                                                <span className="inline-flex flex-col items-center align-middle mx-0.5 sm:mx-1 my-1">
                                                    <button
                                                        onClick={(e) => handleWordClickInternal(e, word, wordIndex, ayah.numberInSurah, cleanedTextToDisplay)}
                                                        className={`word-trigger inline bg-transparent border-none p-0 font-inherit text-inherit leading-normal cursor-pointer hover:bg-primary/10 rounded-md transition-all ${
                                                            isWordPlaying ? 'bg-emerald-400/40 text-emerald-900 dark:bg-emerald-500/40 font-bold scale-105' : ''
                                                        } ${
                                                            isLiveMatch ? 'bg-amber-400/60 dark:bg-amber-400/40 text-amber-950 dark:text-amber-50 ring-2 ring-amber-500 rounded px-1 font-bold shadow-xs scale-105 inline-block' : ''
                                                        }`}
                                                        aria-label={`خيارات الكلمة: ${word}`}
                                                    >
                                                        {highlightNoorani 
                                                            ? renderWordWithNoorani(word, true, 'noorani-letter-highlight', highlightNooraniIncludeWaw, highlightNooraniIncludeTaaMarbuta) 
                                                            : renderWordWithHaMeem(word, highlightHaMeem)}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            setActiveJummalTarget({
                                                                mode: 'word',
                                                                word: cleanWord || word,
                                                                surahNumber: surah.number,
                                                                surahName: surah.name,
                                                                ayahNumberInSurah: ayah.numberInSurah,
                                                                wordIndex,
                                                                zaytounaWordIndex: plainZaytounaPivotIdx,
                                                                triggerElement: e.currentTarget,
                                                            });
                                                        }}
                                                        className={`jummal-badge-trigger mt-0.5 px-1.5 py-0 rounded border text-[11px] sm:text-xs font-mono font-bold leading-tight transition-all cursor-pointer select-none active:scale-95 ${
                                                            jummalMethod === 'zaytouna'
                                                                ? 'bg-teal-500/10 hover:bg-teal-500/25 text-teal-700 dark:text-teal-300 border-teal-500/25'
                                                                : 'bg-emerald-500/10 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 border-emerald-500/20'
                                                        }`}
                                                        title={`جُمَّل الكلمة (${wordMethodHint}): ${wordJummalValue} — اضغط لتفكيك الحروف`}
                                                    >
                                                        {wordJummalValue}
                                                    </button>
                                                </span>
                                            ) : (
                                                <button
                                                    onClick={(e) => handleWordClickInternal(e, word, wordIndex, ayah.numberInSurah, cleanedTextToDisplay)}
                                                    className={`word-trigger inline bg-transparent border-none p-0 font-inherit text-inherit leading-inherit cursor-pointer hover:bg-primary/10 rounded-md transition-all ${
                                                        isWordPlaying ? 'bg-emerald-400/40 text-emerald-900 dark:bg-emerald-500/40 font-bold scale-105' : ''
                                                    } ${
                                                        isLiveMatch ? 'bg-amber-400/60 dark:bg-amber-400/40 text-amber-950 dark:text-amber-50 ring-2 ring-amber-500 rounded px-1 font-bold shadow-xs scale-105 inline-block' : ''
                                                    }`}
                                                    aria-label={`خيارات الكلمة: ${word}`}
                                                >
                                                    {highlightNoorani 
                                                        ? renderWordWithNoorani(word, true, 'noorani-letter-highlight', highlightNooraniIncludeWaw, highlightNooraniIncludeTaaMarbuta) 
                                                        : renderWordWithHaMeem(word, highlightHaMeem)}
                                                </button>
                                            )}
                                            {wordIndex < arr.length - 1 && ' '}
                                        </React.Fragment>
                                    );
                                })
                            )}
                        </span>

                        <span className={`relative ${isJummalActive ? 'inline-flex flex-col items-center align-middle mx-1 sm:mx-1.5 my-1' : 'inline-flex items-center align-middle'}`}>
                            <button
                                onClick={(e) => {
                                    if (isSelectionMode || e.ctrlKey || e.metaKey) {
                                        if (onAyahClick) {
                                            const baseText = (ayah.numberInSurah === 1 && firstAyahInfo) ? firstAyahInfo.restOfAyah : ayah.text || '';
                                            onAyahClick(e, surah.number, ayah.numberInSurah, baseText, surah.name);
                                        }
                                        return;
                                    }
                                    setActivePopover({ ayah: ayah, triggerElement: e.currentTarget });
                                }}
                                className={`popover-trigger mx-1 select-none cursor-pointer ayah-marker ${matchingResearch.length > 0 ? 'text-orange-600 dark:text-orange-400 font-bold' : ''}`}
                                aria-label={`إجراءات للآية ${ayah.numberInSurah}`}
                                aria-haspopup="true"
                                title={`الآية ${textUtils.toEasternArabicDigits(ayah.numberInSurah)}`}
                            >
                                {/* Model 4: Double-Ring Medallion with Crown Finials */}
                                <svg 
                                    viewBox="0 0 40 40" 
                                    className="ayah-marker-medallion absolute inset-0 w-full h-full text-primary pointer-events-none stroke-current fill-none overflow-visible"
                                    aria-hidden="true"
                                >
                                    {/* Outer Ring */}
                                    <circle cx="20" cy="20" r="14.2" strokeWidth="1.2" />
                                    {/* Inner Concentric Ring */}
                                    <circle cx="20" cy="20" r="11.8" strokeWidth="0.8" strokeOpacity="0.7" />
                                    {/* Top Crown Finial (تاج علوي ثلاثي الرؤوس) */}
                                    <path d="M16.5 6 C17 3.2 18.5 1.2 20 1.2 C21.5 1.2 23 3.2 23.5 6 Z" fill="currentColor" strokeWidth="0.4" />
                                    <circle cx="20" cy="1" r="1" fill="currentColor" />
                                    <circle cx="16.5" cy="4.8" r="0.7" fill="currentColor" />
                                    <circle cx="23.5" cy="4.8" r="0.7" fill="currentColor" />
                                    {/* Bottom Crown Finial (تاج سفلي ثلاثي الرؤوس) */}
                                    <path d="M16.5 34 C17 36.8 18.5 38.8 20 38.8 C21.5 38.8 23 36.8 23.5 34 Z" fill="currentColor" strokeWidth="0.4" />
                                    <circle cx="20" cy="39" r="1" fill="currentColor" />
                                    <circle cx="16.5" cy="35.2" r="0.7" fill="currentColor" />
                                    <circle cx="23.5" cy="35.2" r="0.7" fill="currentColor" />
                                    {/* Side Accent Jewel Pips (حبتان زخرفيتان على الجانبين) */}
                                    <circle cx="4.5" cy="20" r="0.85" fill="currentColor" />
                                    <circle cx="35.5" cy="20" r="0.85" fill="currentColor" />
                                </svg>
                                <span className="ayah-marker-number-container">
                                    <span className={`ayah-marker-number-text ${ayah.numberInSurah > 99 ? 'text-[0.62em] tracking-tighter' : 'text-[0.76em]'}`}>
                                        {textUtils.toEasternArabicDigits(ayah.numberInSurah)}
                                    </span>
                                </span>
                            </button>
                            {isJummalActive && (
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        setActiveJummalTarget({
                                            mode: 'ayah',
                                            ayahText: cleanedTextToDisplay,
                                            surahNumber: surah.number,
                                            surahName: surah.name,
                                            ayahNumberInSurah: ayah.numberInSurah,
                                            triggerElement: e.currentTarget,
                                        });
                                    }}
                                    className={`jummal-badge-trigger mt-0.5 px-2 py-0.5 rounded-full border text-[11px] sm:text-xs font-mono font-extrabold leading-tight shadow-2xs transition-all cursor-pointer select-none active:scale-95 ${
                                        jummalMethod === 'zaytouna'
                                            ? 'bg-teal-500/15 hover:bg-teal-500/30 text-teal-800 dark:text-teal-300 border-teal-500/35'
                                            : 'bg-amber-500/15 hover:bg-amber-500/30 text-amber-800 dark:text-amber-300 border-amber-500/35'
                                    }`}
                                    title={`المجموع الكامل للآية ${ayah.numberInSurah} (${jummalMethod === 'zaytouna' ? (isZaytounaPivotAyah ? 'زيتونة: شرقي/غربي' : `زيتونة: ${resolveJummalDirection('zaytouna', { surahNumber: surah.number, ayahNumberInSurah: ayah.numberInSurah }) === 'eastern' ? 'شرقي' : 'غربي'}`) : jummalMethod === 'eastern' ? 'شرقي' : 'غربي'}): ${ayahJummalTotal} — اضغط للتفاصيل والنسخ`}
                                >
                                    {ayahJummalTotal}
                                </button>
                            )}
                        </span>
                    </span>
                );
            })}

            {/* Jummal Breakdown Popover (Scenario 3 Interactive Tap) */}
            {activeJummalTarget && (
                <JummalBreakdownPopover
                    target={activeJummalTarget}
                    jummalMethod={jummalMethod}
                    onChangeMethod={setJummalMethod}
                    onClose={() => setActiveJummalTarget(null)}
                />
            )}

            {/* Word Action Popover */}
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
                        onWordClick(cleanWord, displayEdition.identifier, {
                            surah: activeWordPopover.surahNumber,
                            ayah: activeWordPopover.ayahNumberInSurah,
                            wordIndex: activeWordPopover.wordIndex
                        });
                    }}
                    onPlayAudio={() => {
                        playWordAudio(activeWordPopover.surahNumber, activeWordPopover.ayahNumberInSurah, activeWordPopover.wordIndex + 1, activeWordPopover.word);
                    }}
                    onOpenMorphology={() => {
                        setActiveMorphologyModal({
                            word: activeWordPopover.word,
                            surahNumber: activeWordPopover.surahNumber,
                            surahName: activeWordPopover.surahName,
                            ayahNumberInSurah: activeWordPopover.ayahNumberInSurah
                        });
                    }}
                />
            )}

            {/* Word Morphology Modal */}
            {activeMorphologyModal && (
                <WordMorphologyModal 
                    word={activeMorphologyModal.word}
                    surahNumber={activeMorphologyModal.surahNumber}
                    surahName={activeMorphologyModal.surahName}
                    ayahNumberInSurah={activeMorphologyModal.ayahNumberInSurah}
                    onClose={() => setActiveMorphologyModal(null)}
                    onSearchWord={(cleanWord, isRoot) => {
                        onWordClick(cleanWord, displayEdition.identifier, {
                            surah: activeMorphologyModal.surahNumber,
                            ayah: activeMorphologyModal.ayahNumberInSurah,
                            wordIndex: 0
                        }, isRoot);
                    }}
                />
            )}
            {/* Quran Symbol Popover */}
            {activeSymbolPopover && (
                <QuranSymbolPopover 
                    type={activeSymbolPopover.type}
                    surahNumber={activeSymbolPopover.surahNumber}
                    surahName={activeSymbolPopover.surahName}
                    ayahNumberInSurah={activeSymbolPopover.ayahNumberInSurah}
                    quarterNumber={activeSymbolPopover.quarterNumber}
                    juzNumber={activeSymbolPopover.juzNumber}
                    triggerElement={activeSymbolPopover.triggerElement}
                    onClose={() => setActiveSymbolPopover(null)}
                />
            )}
        </>
    );
};

export default AyahRenderer;

