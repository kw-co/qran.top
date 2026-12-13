import React, { useState, useEffect, useMemo, useRef, useLayoutEffect, useCallback } from 'react';
import { fetchPageVersesV4, QuranV4Verse } from '../services/quranApiV4';
import { QURAN_INDEX } from '../quranIndex';
import { useSettingsContext } from '../contexts/SettingsContext';
import { renderWordWithHaMeem, hasHaMeem } from '../utils/haMeemHighlight';
import { renderWordWithNoorani, isWordPureNoorani } from '../utils/nooraniHighlight';
import { injectMushafFontFaces, ensurePageFontLoaded, preloadAdjacentPageFonts } from '../utils/mushafFonts';
import { openQuranSymbolModal } from '../data/quranSymbolsData';
import { CopyPageModal, PageAyahForCopy } from './CopyPageModal';
import { CopyIcon } from './icons';
import { normalizeArabicText, formatSurahNameForDisplay } from '../utils/text';
import { UnifiedJuzBadge, UnifiedPageBadge, UnifiedAyahBadge, UnifiedSurahBadge } from './QuranUnifiedBadges';
import { SurahHeaderBanner } from './SurahHeaderBanner';

interface MushafPageViewProps {
  pageNumber: number;
  onPageChange: (newPage: number) => void;
  onWordClick?: (wordText: string, surahNum: number, ayahNum: number, wordIndex: number) => void;
  isSelectionMode?: boolean;
  selectedAyahKeys?: string[];
  onAyahClick?: (e: React.MouseEvent, surahNum: number, ayahNum: number, text: string) => void;
  onAyahActionClick?: (e: React.MouseEvent, surahNum: number, ayahNum: number) => void;
  highlightAyahNumber?: number | null;
  targetSurahNumber?: number | null;
  currentlyPlayingAyahGlobalNumber?: number | null;
}

export const MushafPageView: React.FC<MushafPageViewProps> = ({
  pageNumber,
  onPageChange,
  onWordClick,
  isSelectionMode,
  selectedAyahKeys,
  onAyahClick,
  onAyahActionClick,
  highlightAyahNumber,
  targetSurahNumber,
  currentlyPlayingAyahGlobalNumber
}) => {
  const [verses, setVerses] = useState<QuranV4Verse[]>([]);
  const [loading, setLoading] = useState(true);
  const [isCopyPageModalOpen, setIsCopyPageModalOpen] = useState(false);
  const { fontStyle, mushafFrameStyle, highlightHaMeem, highlightNoorani, highlightNooraniIncludeWaw, highlightNooraniIncludeTaaMarbuta, hideMushafFrames, ayahHighlightDuration } = useSettingsContext();
  const [isFontReady, setIsFontReady] = useState(false);
  const [liveSearchQuery, setLiveSearchQuery] = useState<string>('');

  // Manage temporary or permanent ayah highlight
  const [activeHighlightAyah, setActiveHighlightAyah] = useState<number | null>(highlightAyahNumber ?? null);

  useEffect(() => {
    setActiveHighlightAyah(highlightAyahNumber ?? null);
    if (highlightAyahNumber && ayahHighlightDuration !== 'permanent') {
      const ms = ayahHighlightDuration === '3s' ? 3000 : 5000;
      const timer = setTimeout(() => {
        setActiveHighlightAyah(null);
      }, ms);
      return () => clearTimeout(timer);
    }
  }, [highlightAyahNumber, pageNumber, ayahHighlightDuration]);

  useEffect(() => {
    const handleLiveSearch = (e: any) => {
      const q = typeof e?.detail?.query === 'string' ? e.detail.query.trim() : '';
      setLiveSearchQuery(q);
    };
    window.addEventListener('quran-live-search', handleLiveSearch);
    return () => window.removeEventListener('quran-live-search', handleLiveSearch);
  }, []);

  const totalPages = 604;

  const pageAyahsForCopy = useMemo<PageAyahForCopy[]>(() => {
    return verses.map(v => {
      const [sNumStr, aNumStr] = (v.verse_key || '1:1').split(':');
      const sNum = parseInt(sNumStr, 10) || 1;
      const aNum = parseInt(aNumStr, 10) || v.verse_number || 1;
      const sName = QURAN_INDEX.find(s => s.number === sNum)?.name || `سورة ${sNum}`;
      const uthmaniText = v.text_uthmani || v.words?.filter(w => w.char_type_name === 'word').map(w => w.text_uthmani).filter(Boolean).join(' ') || '';
      return {
        surahNumber: sNum,
        surahName: sName,
        ayahNumberInSurah: aNum,
        textUthmani: uthmaniText,
        juz: v.juz_number
      };
    });
  }, [verses]);

  useEffect(() => {
    if (fontStyle === 'mushaf') {
      injectMushafFontFaces();
    } else {
      setIsFontReady(false);
    }
  }, [fontStyle]);

  useEffect(() => {
    let isMounted = true;
    setLoading(true);

    const loadDataAndFont = async () => {
      // Fetch verses data and ensure font for this page is ready simultaneously
      const [data, fontLoaded] = await Promise.all([
        fetchPageVersesV4(pageNumber),
        ensurePageFontLoaded(pageNumber)
      ]);

      if (isMounted) {
        setVerses(data);
        setIsFontReady(Boolean(fontLoaded));
        setLoading(false);
        // Preload next and previous pages in background for instant flipping
        preloadAdjacentPageFonts(pageNumber);
      }
    };

    loadDataAndFont();
    return () => { isMounted = false; };
  }, [pageNumber]);

  const lastAutoScrolledPlayingRef = useRef<number | null>(null);
  const userScrolledAwayRef = useRef<boolean>(false);
  const programmaticScrollUntilRef = useRef<number>(0);
  const lastScrollTopRef = useRef<number>(typeof window !== 'undefined' ? window.scrollY : 0);

  useEffect(() => {
    const markUserScrolled = () => {
      if (Date.now() < programmaticScrollUntilRef.current) return;
      userScrolledAwayRef.current = true;
    };
    const handleScroll = () => {
      const curY = window.pageYOffset || document.documentElement.scrollTop || 0;
      if (Date.now() >= programmaticScrollUntilRef.current && curY < lastScrollTopRef.current - 12) {
        userScrolledAwayRef.current = true;
      }
      lastScrollTopRef.current = curY;
    };
    window.addEventListener('wheel', markUserScrolled, { passive: true });
    window.addEventListener('touchmove', markUserScrolled, { passive: true });
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('wheel', markUserScrolled);
      window.removeEventListener('touchmove', markUserScrolled);
      window.removeEventListener('scroll', handleScroll);
    };
  }, []);

  const scrollElementToCenter = (element: HTMLElement) => {
    if (typeof document !== 'undefined' && document.hidden) return;
    programmaticScrollUntilRef.current = Date.now() + 900;
    try {
      const rect = element.getBoundingClientRect();
      const scrollTop = window.pageYOffset || document.documentElement.scrollTop || document.body.scrollTop || 0;
      const targetY = Math.max(0, rect.top + scrollTop - (window.innerHeight / 2) + (rect.height / 2));
      window.scrollTo({ top: targetY, behavior: 'smooth' });
    } catch {
      // ignore
    }
    try {
      element.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch {
      // ignore
    }
  };

  // Scroll to highlighted ayah when page and verses load
  useEffect(() => {
    if (highlightAyahNumber && !loading) {
      const targetSurah = targetSurahNumber || (verses.length > 0 ? parseInt(verses[0].verse_key.split(':')[0], 10) : 1);
      const elementId = `ayah-${targetSurah}-${highlightAyahNumber}`;
      
      let attempts = 0;
      let followUpTimer: ReturnType<typeof setTimeout> | null = null;
      const intervalId = setInterval(() => {
        const element =
          document.getElementById(elementId) ||
          (document.querySelector(`[id^="ayah-"][id$="-${highlightAyahNumber}"]`) as HTMLElement | null);
        attempts++;
        if (element) {
          clearInterval(intervalId);
          scrollElementToCenter(element);
          followUpTimer = setTimeout(() => scrollElementToCenter(element), 200);
        } else if (attempts > 35) {
          clearInterval(intervalId);
        }
      }, 80);

      return () => {
        clearInterval(intervalId);
        if (followUpTimer) clearTimeout(followUpTimer);
      };
    }
  }, [loading, highlightAyahNumber, targetSurahNumber, pageNumber, verses]);

  // Scroll to playing ayah during audio playback without fighting manual upward scroll
  useEffect(() => {
    if (!currentlyPlayingAyahGlobalNumber) {
      lastAutoScrolledPlayingRef.current = null;
      userScrolledAwayRef.current = false;
      return;
    }
    if (!loading && verses.length > 0 && lastAutoScrolledPlayingRef.current !== currentlyPlayingAyahGlobalNumber) {
      const isFirstTarget = lastAutoScrolledPlayingRef.current === null;
      lastAutoScrolledPlayingRef.current = currentlyPlayingAyahGlobalNumber;
      const playingVerse = verses.find(v => v.id === currentlyPlayingAyahGlobalNumber);
      if (playingVerse && (isFirstTarget || !userScrolledAwayRef.current)) {
        const sNum = parseInt(playingVerse.verse_key.split(':')[0], 10);
        const elementId = `ayah-${sNum}-${playingVerse.verse_number}`;
        const element = document.getElementById(elementId);
        if (element) {
          const rect = element.getBoundingClientRect();
          const isComfortablyVisible = rect.top >= 70 && rect.bottom <= window.innerHeight - 130;
          if (isFirstTarget || !isComfortablyVisible) {
            scrollElementToCenter(element);
          }
        }
      }
    }
  }, [currentlyPlayingAyahGlobalNumber, loading, verses]);

  const mainRef = useRef<HTMLElement>(null);

  const hasCodeV1Glyphs = useMemo(
    () => verses.some(v => v.words?.some(w => Boolean(w.code_v1))),
    [verses]
  );

  // Auto-fit all 15 lines edge-to-edge inside the Mushaf frame to maximize font size on mobile while preventing any overflow at 120% browser zoom
  const fitLinesToFrame = useCallback(() => {
    const mainEl = mainRef.current;
    if (!mainEl) return;

    const availableWidth = mainEl.clientWidth - 2;
    if (availableWidth <= 0) return;

    const useMadinahGlyphFont = fontStyle === 'mushaf' && isFontReady && hasCodeV1Glyphs;
    const basePx = useMadinahGlyphFont
      ? Math.min(38, Math.max(14, availableWidth * 0.056))
      : Math.min(30, Math.max(12, availableWidth * 0.044));

    const lineEls = Array.from(mainEl.querySelectorAll<HTMLElement>('.mushaf-line-fit'));
    if (lineEls.length === 0) return;

    // Pass 1: Reset transforms and apply uniform container-based pixel font size
    for (const el of lineEls) {
      el.style.transform = 'none';
      el.style.width = '100%';
      el.style.fontSize = `${basePx}px`;
    }

    // Measure the widest line on this page
    let maxScrollWidth = 0;
    for (const el of lineEls) {
      if (el.scrollWidth > maxScrollWidth) {
        maxScrollWidth = el.scrollWidth;
      }
    }

    // Pass 2: Scale uniform font size so the widest line fills availableWidth (enlarging on mobile if room exists, or shrinking if 120% zoom overflows)
    if (maxScrollWidth > 0) {
      const ratio = (availableWidth / maxScrollWidth) * 0.992;
      const maxAllowedPx = useMadinahGlyphFont ? 38 : 30;
      const fittedPx = Math.min(maxAllowedPx, Math.max(9.5, basePx * ratio));
      for (const el of lineEls) {
        el.style.fontSize = `${fittedPx}px`;
      }
    }

    // Pass 3: Fail-safe per-line horizontal fit if Android Chrome forced minimum text inflation still overflows
    for (const el of lineEls) {
      const sw = el.scrollWidth;
      if (sw > availableWidth + 1) {
        const lineScale = (availableWidth / sw) * 0.994;
        el.style.transformOrigin = 'right center';
        el.style.transform = `scaleX(${lineScale})`;
      }
    }
  }, [fontStyle, isFontReady, hasCodeV1Glyphs]);

  useLayoutEffect(() => {
    if (loading) return;
    fitLinesToFrame();

    const mainEl = mainRef.current;
    let ro: ResizeObserver | null = null;
    if (mainEl && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        fitLinesToFrame();
      });
      ro.observe(mainEl);
    }

    if (typeof document !== 'undefined' && (document as any).fonts?.ready) {
      (document as any).fonts.ready.then(() => {
        fitLinesToFrame();
      });
    }

    const timer = setTimeout(fitLinesToFrame, 120);
    window.addEventListener('resize', fitLinesToFrame);

    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', fitLinesToFrame);
      if (ro) ro.disconnect();
    };
  }, [loading, verses, pageNumber, isFontReady, fontStyle, fitLinesToFrame]);

  if (loading) {
    return (
      <div className="flex justify-center items-center h-96">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-primary"></div>
      </div>
    );
  }

  // Group words by line_number
  const linesMap: Record<number, any[]> = {};
  verses.forEach(verse => {
    verse.words.forEach(word => {
      const lineNum = word.line_number || 1;
      if (!linesMap[lineNum]) linesMap[lineNum] = [];
      linesMap[lineNum].push({ word, verse });
    });
  });

  const maxLines = (pageNumber === 1 || pageNumber === 2) ? 8 : 15;
  const lineNumbers = [];
  for (let i = 1; i <= maxLines; i++) lineNumbers.push(i);

  const getMissingLineInfo = (lineNum: number) => {
    const nextVerse = verses.find(v => (v.words[0]?.line_number || 1) > lineNum);
    if (nextVerse) {
        const nextSurahNum = parseInt(nextVerse.verse_key.split(':')[0], 10);
        const nextVerseNum = nextVerse.verse_number;
        if (nextVerseNum === 1) {
            const firstWordLine = nextVerse.words[0]?.line_number || 1;
            if (nextSurahNum === 1) {
                if (lineNum === firstWordLine - 1) return { type: 'chapter_header', surahNumber: 1 };
            } else if (nextSurahNum === 9) {
                if (lineNum === firstWordLine - 1) return { type: 'chapter_header', surahNumber: 9 };
            } else {
                if (lineNum === firstWordLine - 1) return { type: 'bismillah', surahNumber: nextSurahNum };
                if (lineNum === firstWordLine - 2) return { type: 'chapter_header', surahNumber: nextSurahNum };
            }
        }
    } else {
        const lastSurahOnPage = verses.length > 0 ? parseInt(verses[verses.length - 1].verse_key.split(':')[0], 10) : 1;
        const nextSurahNum = lastSurahOnPage + 1;
        if (nextSurahNum <= 114) {
             const lastPopulatedLine = Object.keys(linesMap).length > 0 ? Math.max(...Object.keys(linesMap).map(Number)) : 0;
             if (nextSurahNum === 9) {
                  if (lineNum === lastPopulatedLine + 1) return { type: 'chapter_header', surahNumber: 9 };
             } else {
                  if (lineNum === lastPopulatedLine + 1) return { type: 'chapter_header', surahNumber: nextSurahNum };
                  if (lineNum === lastPopulatedLine + 2) return { type: 'bismillah', surahNumber: nextSurahNum };
             }
        }
    }
    return null;
  };

  // Page info
  const firstVerse = verses[0];
  let surahName = '';
  let surahId = 1;
  let surahAyahsCount = 0;
  let juzNumber = 1;
  if (firstVerse) {
    surahId = parseInt(firstVerse.verse_key.split(':')[0], 10) || 1;
    const surahInfo = QURAN_INDEX.find(s => s.number === surahId);
    if (surahInfo) {
      surahName = formatSurahNameForDisplay(surahInfo.name);
      surahAyahsCount = surahInfo.numberOfAyahs;
    }
    if (firstVerse.juz_number) juzNumber = firstVerse.juz_number;
  }

  const isOddPage = pageNumber % 2 !== 0;

  const isFirstLineChapterHeader = () => {
      const line1 = linesMap[1];
      if (!line1 || line1.length === 0) {
          const missingInfo = getMissingLineInfo(1);
          return missingInfo?.type === 'chapter_header';
      }
      return line1.some(i => i.word.char_type_name === 'chapter_header');
  };

  const showSurahName = !isFirstLineChapterHeader();
  const frameClass = 'frame-none minimal-margins';

  const renderJuzBadgeButton = () => (
    <UnifiedJuzBadge
      juzNumber={juzNumber}
      onClick={() => openQuranSymbolModal({ type: 'juz', juzNumber: juzNumber })}
    />
  );

  const renderSurahNameWithNumber = () =>
    showSurahName && surahName ? (
      <span
        className="inline-flex items-center flex-wrap gap-1.5 sm:gap-2.5 font-bold text-text-primary"
        title={`سورة ${surahName} • ترتيبها: ${surahId} • آياتها: ${surahAyahsCount}`}
      >
        <span>سورة {surahName}</span>
        <span className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-semibold text-text-secondary">
          <span className="text-text-muted">ترتيبها</span>
          <UnifiedSurahBadge surahNumber={surahId} asSpan size="sm" />
        </span>
        <span
          className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-semibold text-text-secondary"
          title={`عدد آيات السورة: ${surahAyahsCount} آية`}
        >
          <UnifiedAyahBadge ayahNumber={surahAyahsCount} asSpan size="sm" />
          <span className="text-text-muted">آياتها</span>
        </span>
      </span>
    ) : (
      <span />
    );

  const renderInlineChapterHeader = (sNum: number, keyVal: string | number) => {
    const info = QURAN_INDEX.find(s => s.number === sNum);
    return (
      <SurahHeaderBanner
        key={keyVal}
        surahNumber={sNum}
        surahName={info?.name}
        compact
      />
    );
  };

  return (
    <div
      className={`mushaf-page ${frameClass} mx-auto w-full max-w-2xl relative select-text shadow-none border-none p-0 sm:p-2 overflow-hidden`}
      style={{ WebkitTextSizeAdjust: '100%', textSizeAdjust: '100%' }}
      dir="rtl"
    >
      {/* Header */}
      <header className="mushaf-header flex items-center justify-between px-1.5 sm:px-2 font-bold text-text-secondary text-xs sm:text-sm pb-1 mb-1">
        {isOddPage ? (
            <>
                {renderSurahNameWithNumber()}
                {renderJuzBadgeButton()}
            </>
        ) : (
            <>
                {renderJuzBadgeButton()}
                {renderSurahNameWithNumber()}
            </>
        )}
      </header>

      {/* Main 15 Lines */}
      <main
        ref={mainRef}
        className="flex flex-col justify-between w-full h-full overflow-hidden px-0.5 sm:px-1.5"
        style={{ minHeight: '60vh' }}
      >
        {(() => {
          const assignedAyahIds = new Set<string>();

          return lineNumbers.map((lineNum, index) => {
            const lineItems = linesMap[lineNum];
            
            if (!lineItems || lineItems.length === 0) {
               const missingInfo = getMissingLineInfo(lineNum);
               if (missingInfo) {
                   if (missingInfo.type === 'chapter_header') {
                       return renderInlineChapterHeader(missingInfo.surahNumber, `missing-${lineNum}`);
                   }
                   if (missingInfo.type === 'bismillah') {
                       return (
                           <div key={`missing-${lineNum}`} className="w-full text-center py-1 sm:py-2 font-bismillah text-xl sm:text-2xl text-amber-800 dark:text-amber-400">
                               بِسۡمِ ٱللَّهِ ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ
                           </div>
                       );
                   }
               }
               return <div key={lineNum} className="w-full h-8 sm:h-12 flex-1"></div>;
            }

            // Check if this line is a Surah Header
            const isSurahHeader = lineItems.some(i => i.word.char_type_name === 'chapter_header' || i.word.char_type_name === 'bismillah');
            
            if (isSurahHeader) {
               const type = lineItems[0].word.char_type_name;
               if (type === 'chapter_header') {
                  const sNum = parseInt(lineItems[0].verse.verse_key.split(':')[0], 10);
                  return renderInlineChapterHeader(sNum, lineNum);
               }
               if (type === 'bismillah') {
                  return (
                      <div key={lineNum} className="w-full text-center py-1 sm:py-2 font-bismillah text-xl sm:text-2xl text-amber-800 dark:text-amber-400">
                          بِسۡمِ ٱللَّهِ ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ
                      </div>
                  );
               }
            }

            // If line has very few words, center it to avoid stretching
            const shouldCenter = lineItems.length < 5;

            // Group pause marks with previous word
            const groupedItems: any[] = [];
            lineItems.forEach((item) => {
               if (item.word.char_type_name === 'pause_mark') {
                  if (groupedItems.length > 0) {
                     if (!groupedItems[groupedItems.length - 1].pauseMarks) {
                        groupedItems[groupedItems.length - 1].pauseMarks = [];
                     }
                     groupedItems[groupedItems.length - 1].pauseMarks.push(item.word);
                  } else {
                     groupedItems.push(item);
                  }
               } else {
                  groupedItems.push(item);
               }
            });

            const useMadinahGlyphFont = fontStyle === 'mushaf' && isFontReady && hasCodeV1Glyphs;
            const lineFontClass = useMadinahGlyphFont ? '' : 'uthmani-font';

            return (
              <div 
                key={lineNum} 
                className={`mushaf-line-fit w-full flex items-center whitespace-nowrap ${shouldCenter ? 'justify-center gap-2' : 'justify-between'} ${lineFontClass} leading-relaxed sm:leading-loose text-text-primary`}
                style={
                  useMadinahGlyphFont 
                    ? { padding: '0', fontSize: 'clamp(13px, 4.4vw, 32px)', justifyContent: shouldCenter ? 'center' : 'space-between' } 
                    : { padding: '0.1rem 0', fontSize: 'clamp(11px, 3.4vw, 24px)' }
                }
              >
                {groupedItems.map(({ word, verse, pauseMarks }, idx) => {
                  const isEnd = word.char_type_name === 'end';
                  const sNum = parseInt(verse.verse_key.split(':')[0], 10);
                  const ayahNum = verse.verse_number;
                  const ayahKey = `${sNum}:${ayahNum}`;

                  let ayahElementId: string | undefined = undefined;
                  if (!assignedAyahIds.has(ayahKey)) {
                      assignedAyahIds.add(ayahKey);
                      ayahElementId = `ayah-${sNum}-${ayahNum}`;
                  }

                  const isTargetSurah = !targetSurahNumber || targetSurahNumber === sNum;
                  const isHighlighted = isTargetSurah && activeHighlightAyah !== null && activeHighlightAyah !== undefined && ayahNum === activeHighlightAyah;
                  const isPlaying = currentlyPlayingAyahGlobalNumber !== null && verse.id === currentlyPlayingAyahGlobalNumber;
                  const isSelected = selectedAyahKeys?.includes(verse.verse_key);

                  let highlightClass = '';
                  if (isPlaying) {
                      highlightClass = 'bg-yellow-300/70 dark:bg-yellow-400/40 text-yellow-950 dark:text-yellow-100 ring-2 ring-yellow-500 rounded px-0.5';
                  } else if (isHighlighted) {
                      highlightClass = 'bg-amber-300/50 dark:bg-amber-400/35 text-amber-950 dark:text-amber-100 ring-2 ring-amber-500/70 rounded px-0.5 animate-highlight-pulse transition-all duration-700';
                  } else if (isSelected) {
                      highlightClass = 'bg-primary/20 dark:bg-primary/40 rounded px-0.5';
                  }
                  
                  let displayText = word.text_uthmani;
                  let wordFontClass = '';
                  const isHaMeemWord = highlightHaMeem && hasHaMeem(word.text_uthmani);
                  const isPureNooraniGlyphWord = useMadinahGlyphFont && highlightNoorani && isWordPureNoorani(word.text_uthmani, highlightNooraniIncludeWaw, highlightNooraniIncludeTaaMarbuta);
                  const isLiveSearchWord = liveSearchQuery.length > 0 && word.text_uthmani && 
                      normalizeArabicText(word.text_uthmani).includes(normalizeArabicText(liveSearchQuery));

                  if (useMadinahGlyphFont && word.code_v1) {
                      displayText = word.code_v1;
                      wordFontClass = `font-p${word.v1_page || pageNumber}`;
                  }

                  return (
                    <span 
                      key={word.id || idx}
                      id={ayahElementId}
                      className={`hover:text-amber-600 transition-all cursor-pointer shrink-0 inline-flex items-baseline ${highlightClass} ${wordFontClass} ${
                        isLiveSearchWord 
                          ? 'bg-amber-400/60 dark:bg-amber-400/45 text-amber-950 dark:text-amber-50 ring-2 ring-amber-500 rounded px-1 font-bold scale-105 shadow-xs z-10'
                          : isPureNooraniGlyphWord 
                            ? 'noorani-letter-highlight' 
                            : (isHaMeemWord ? 'text-amber-600 dark:text-amber-400 font-bold' : '')
                      }`}
                      onClick={(e) => {
                          if (isSelectionMode || e.ctrlKey || e.metaKey) {
                              const fullText = verse.words.filter((w:any) => w.char_type_name === 'word').map((w:any) => w.text_uthmani).join(' ');
                              if (onAyahClick) onAyahClick(e, sNum, verse.verse_number, fullText);
                              return;
                          }
                          if (isEnd && onAyahActionClick) {
                              onAyahActionClick(e, sNum, verse.verse_number);
                              return;
                          }
                          if (onWordClick && word.char_type_name === 'word') {
                              onWordClick(word.text_uthmani, sNum, verse.verse_number, word.position);
                          }
                      }}
                    >
                      {isEnd ? (
                          useMadinahGlyphFont && word.code_v1 ? (
                              <span className={wordFontClass}>{word.code_v1}</span>
                          ) : (
                              <span className="mx-1 text-amber-600 text-[1.1em]">{`\u06DD${word.text_uthmani || verse.verse_number.toLocaleString('ar-EG')}`}</span>
                          )
                      ) : (
                          useMadinahGlyphFont 
                            ? displayText 
                            : (highlightNoorani 
                                ? renderWordWithNoorani(displayText, true, 'noorani-letter-highlight', highlightNooraniIncludeWaw, highlightNooraniIncludeTaaMarbuta) 
                                : renderWordWithHaMeem(displayText, highlightHaMeem))
                      )}
                      {pauseMarks && pauseMarks.map((pm: any, pmidx: number) => {
                          const pmText = useMadinahGlyphFont && pm.code_v1 ? pm.code_v1 : pm.text_uthmani;
                          const pmClass = useMadinahGlyphFont && pm.code_v1 ? `font-p${pm.v1_page || pageNumber}` : '';
                          return (
                              <span key={pmidx} className={`text-amber-700/80 mx-0.5 ${pmClass}`} style={useMadinahGlyphFont ? {} : { fontSize: '0.85em', transform: 'translateY(-0.15em)' }}>{pmText}</span>
                          );
                      })}
                    </span>
                  );
                })}
              </div>
            );
          });
        })()}
      </main>

      {/* Footer */}
      <footer className="mushaf-footer flex items-center justify-between mt-4 sm:mt-6 pt-2">
         <button 
           onClick={() => pageNumber > 1 && onPageChange(pageNumber - 1)}
           disabled={pageNumber <= 1}
           className="px-3 py-1 bg-amber-100 dark:bg-slate-800 rounded disabled:opacity-50 cursor-pointer"
         >
           السابق
         </button>
         <UnifiedPageBadge
           pageNumber={pageNumber}
           onClick={() => setIsCopyPageModalOpen(true)}
           title="انقر لنسخ الصفحة الحالية كنص مع خيارات التشكيل والتوثيق"
           size="lg"
         />
         <button 
           onClick={() => pageNumber < totalPages && onPageChange(pageNumber + 1)}
           disabled={pageNumber >= totalPages}
           className="px-3 py-1 bg-amber-100 dark:bg-slate-800 rounded disabled:opacity-50 cursor-pointer"
         >
           التالي
         </button>
      </footer>

      {/* Copy Page Modal */}
      {isCopyPageModalOpen && (
        <CopyPageModal
          isOpen={isCopyPageModalOpen}
          onClose={() => setIsCopyPageModalOpen(false)}
          pageNumber={pageNumber}
          juzNumber={verses[0]?.juz_number}
          ayahs={pageAyahsForCopy}
        />
      )}
    </div>
  );
};
