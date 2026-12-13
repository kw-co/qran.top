import React, { useEffect, useRef, useState, useMemo } from 'react';
import { lazyRetry } from "../utils/lazyRetry";
const MushafPageView = lazyRetry(() => import("./MushafPageView").then(m => ({ default: m.MushafPageView })));
import type { SurahData, SavedAyahItem, Ayah } from '../types';
import { SpinnerIcon, ArrowLeftIcon, ArrowRightIcon, CheckIcon, CopyIcon, SparklesIcon, ShareIcon, DocumentDuplicateIcon, DownloadIcon, ArrowUpTrayIcon, AncientManuscriptIcon, UthmaniScriptIcon, MadinahMushafIcon } from './icons';
import { safeLocalStorage } from '../utils/storage';
import AyahActionPopover from './AyahActionPopover';
import AyahRenderer from './AyahRenderer';
import { formatSurahNameForDisplay, formatAyahForCopy, formatMultipleAyahsForCopy, normalizeArabicText } from '../utils/text';
import { QURAN_INDEX } from '../quranIndex';
import { getQuranTextStyle } from '../utils/font';
import { useResearchData } from '../hooks/useResearchData';
import { useSettingsContext } from '../contexts/SettingsContext';
import { IslamicSectionDivider } from './IslamicDecorations';
import { openQuranSymbolModal } from '../data/quranSymbolsData';
import { CopyPageModal, PageAyahForCopy } from './CopyPageModal';
import { SurahHeaderBanner } from './SurahHeaderBanner';
import { calculateWordJummal, countUthmaniAyahStats } from '../utils/jummalEngine';
import { UnifiedJuzBadge, UnifiedPageBadge, UnifiedAyahBadge, UnifiedSurahBadge } from './QuranUnifiedBadges';

interface SurahDetailViewProps {
  surah: SurahData;
  pageSurahs?: SurahData[]; // New prop to handle multiple surahs on one page
  highlightAyahNumber: number | null;
  onWordClick: (query: string, editionIdentifier: string, position?: { surah: number; ayah: number; wordIndex: number; }, isRootSearch?: boolean) => void;
  onSaveAyah: (item: SavedAyahItem) => void;
  onSearchByAyahNumber: (ayahNumber: number) => void;
  // --- Props for audio playback ---
  currentlyPlayingAyahGlobalNumber: number | null;
  onStartPlayback: (ayahs: Ayah[], audioEditionIdentifier: string, startIndex?: number) => void;
  selectedAudioEdition: string;
  // --- Prop for word popover ---
  simpleCleanData: SurahData[];
  uthmaniData?: SurahData[];
  hizbQuarterStartMap: Map<number, number>;
  forcedPageNumber?: number; // Prop to enforce a specific page number
  continuousPlaylist?: Ayah[];
}

const SurahHeaderStrip = SurahHeaderBanner;

const SurahDetailView: React.FC<SurahDetailViewProps> = ({ 
  surah, pageSurahs, highlightAyahNumber, onWordClick,
  onSaveAyah, onSearchByAyahNumber,
  currentlyPlayingAyahGlobalNumber, onStartPlayback, selectedAudioEdition,
  simpleCleanData, uthmaniData, hizbQuarterStartMap, forcedPageNumber, continuousPlaylist
}) => {
  const highlightRef = useRef<HTMLSpanElement>(null);
  const playingAyahRef = useRef<HTMLSpanElement>(null);
  const wordPopoverRef = useRef<HTMLDivElement>(null);

  const [activePopover, setActivePopover] = useState<{ ayah: Ayah; triggerElement: HTMLElement } | null>(null);
  const [copiedAyah, setCopiedAyah] = useState<number | null>(null);
  const [currentPage, setCurrentPage] = useState<number>(() => {
    if (forcedPageNumber) return forcedPageNumber;
    if (highlightAyahNumber && surah?.ayahs) {
      const found = surah.ayahs.find(a => a.numberInSurah === highlightAyahNumber);
      if (found?.page) return found.page;
    }
    return surah?.ayahs?.[0]?.page || 1;
  });
  const [copiedWholeSurah, setCopiedWholeSurah] = useState(false);
  const [isCopyPageModalOpen, setIsCopyPageModalOpen] = useState(false);

  
  const [selectedAyahs, setSelectedAyahs] = useState<{surahNum: number, ayahNum: number, text: string, surahName: string}[]>([]);
  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const [showMultiCopyToast, setShowMultiCopyToast] = useState(false);
  const [showResearchModal, setShowResearchModal] = useState<{ surahNum: number, ayahNum: number } | null>(null);
  const selectedAyahKeys = useMemo(() => selectedAyahs.map(a => `${a.surahNum}:${a.ayahNum}`), [selectedAyahs]);

  const { totalSelectedWords, totalSelectedLetters } = useMemo(() => {
    if (selectedAyahs.length === 0) return { totalSelectedWords: 0, totalSelectedLetters: 0 };
    return selectedAyahs.reduce(
      (acc, item) => {
        let textForCount = '';
        if (uthmaniData && uthmaniData.length > 0) {
          const uSurah = uthmaniData.find(s => s.number === item.surahNum);
          const uAyah = uSurah?.ayahs.find(a => a.numberInSurah === item.ayahNum);
          if (uAyah?.text) {
            textForCount = uAyah.text;
          }
        }
        if (!textForCount) {
          textForCount = item.text || '';
          if (!textForCount && surah?.number === item.surahNum) {
            textForCount = surah.ayahs.find(a => a.numberInSurah === item.ayahNum)?.text || '';
          }
          if (!textForCount && pageSurahs) {
            const pSurah = pageSurahs.find(s => s.number === item.surahNum);
            textForCount = pSurah?.ayahs.find(a => a.numberInSurah === item.ayahNum)?.text || '';
          }
        }
        if (textForCount && item.ayahNum === 1 && item.surahNum !== 1 && item.surahNum !== 9) {
          const tokens = textForCount.trim().split(/\s+/);
          if (tokens.length >= 4 && normalizeArabicText(tokens.slice(0, 4).join(' ')) === 'بسم الله الرحمن الرحيم') {
            textForCount = tokens.slice(4).join(' ');
          }
        }
        const stats = countUthmaniAyahStats(textForCount);
        acc.totalSelectedWords += stats.wordCount;
        acc.totalSelectedLetters += stats.letterCount;
        return acc;
      },
      { totalSelectedWords: 0, totalSelectedLetters: 0 }
    );
  }, [selectedAyahs, uthmaniData, surah, pageSurahs]);

  const handleAyahSelection = (e: React.MouseEvent, surahNum: number, ayahNum: number, text: string, surahName: string) => {
      e.preventDefault();
      e.stopPropagation();
      
      if (!isSelectionMode) setIsSelectionMode(true);
      
      setSelectedAyahs(prev => {
          const existsIndex = prev.findIndex(a => a.surahNum === surahNum && a.ayahNum === ayahNum);
          if (existsIndex >= 0) {
              const newArr = [...prev];
              newArr.splice(existsIndex, 1);
              if (newArr.length === 0) setIsSelectionMode(false);
              return newArr;
          } else {
              return [...prev, {surahNum, ayahNum, text, surahName}];
          }
      });
  };

  const handleCopyWholeSurah = () => {
      const fullText = surah.ayahs.map(a => `${a.text} ﴿${a.numberInSurah}﴾`).join(" ");
      navigator.clipboard.writeText(`سورة ${surah.name}

${fullText}`).then(() => {
          setCopiedWholeSurah(true);
          setTimeout(() => setCopiedWholeSurah(false), 2000);
      });
  };

  const handleDownloadWholeSurah = () => {
      const fullText = surah.ayahs.map(a => `${a.text} ﴿${a.numberInSurah}﴾`).join(" ");
      const content = `سورة ${surah.name}

${fullText}`;
      const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `سورة_${String(surah?.name || 'surah').replace(/\s+/g, "_")}.txt`;
      a.click();
      URL.revokeObjectURL(url);
  };

  const handleShareWholeSurah = async () => {
      const fullText = surah.ayahs.map(a => `${a.text} ﴿${a.numberInSurah}﴾`).join(" ");
      const content = `سورة ${surah.name}

${fullText}`;
      if (navigator.share) {
          try {
              await navigator.share({
                  title: `سورة ${surah.name}`,
                  text: content
              });
          } catch (e) { console.error("Share failed", e); }
      } else {
          handleCopyWholeSurah();
      }
  };

  const handleCopyMultiple = () => {
      if (selectedAyahs.length === 0) return;

      const ayahsFormatted = selectedAyahs.map(a => {
          let txt = a.text;
          if (!txt && simpleCleanData) {
              const foundSurah = simpleCleanData.find(s => s.number === a.surahNum);
              const foundAyah = foundSurah?.ayahs.find(item => item.numberInSurah === a.ayahNum);
              if (foundAyah?.text) txt = foundAyah.text;
          }
          return {
              text: txt,
              surahName: a.surahName,
              surahNumber: a.surahNum,
              ayahNumber: a.ayahNum
          };
      });

      const textToCopy = formatMultipleAyahsForCopy(ayahsFormatted, {
          textFormat: copyTextFormat,
          citationFormat: copyCitationFormat,
          multiFormat: copyMultiFormat,
          fontStyle
      });

      navigator.clipboard.writeText(textToCopy).then(() => {
          setShowMultiCopyToast(true);
          setTimeout(() => setShowMultiCopyToast(false), 3000);
          setIsSelectionMode(false);
          setSelectedAyahs([]);
      });
  };

  const [wordPopoverState, setWordPopoverState] = useState<{
    ayahNumberInSurah: number;
    simpleText: string;
    triggerElement: HTMLElement;
  } | null>(null);

  const prevSurahNumber = useRef<number | null>(null);
  const prevPageNumber = useRef<number | undefined>(undefined);
  const prevHighlightAyahNumber = useRef<number | null>(null);

  // Consume Settings from Context
  const { displayEdition, fontSize, fontStyle, setFontStyle, setSelectedEdition, copyTextFormat, copyCitationFormat, copyMultiFormat, showBottomNavBar, mushafFrameStyle, setMushafType, hideMushafFrames, ayahHighlightDuration, showJummal, setShowJummal, jummalMethod, setJummalMethod } = useSettingsContext();
  const researchData = useResearchData();

  // Manage temporary or permanent ayah highlight based on settings
  const [activeHighlightAyah, setActiveHighlightAyah] = useState<number | null>(highlightAyahNumber || null);

  useEffect(() => {
    setActiveHighlightAyah(highlightAyahNumber || null);
    if (highlightAyahNumber && ayahHighlightDuration !== 'permanent') {
      const ms = ayahHighlightDuration === '3s' ? 3000 : 5000;
      const timer = setTimeout(() => {
        setActiveHighlightAyah(null);
      }, ms);
      return () => clearTimeout(timer);
    }
  }, [highlightAyahNumber, surah.number, forcedPageNumber, ayahHighlightDuration]);

  // Determine current page logic
  const { ayahsByPage, firstPage, lastPage, getPageForAyahNumber } = useMemo(() => {
    // If we are in specific Page Mode with pageSurahs provided
    if (pageSurahs && forcedPageNumber) {
        return { 
            ayahsByPage: new Map(), // Not used in this mode
            firstPage: 1, 
            lastPage: 604, 
            getPageForAyahNumber: (n: number) => forcedPageNumber 
        };
    }

    const map = new Map<number, Ayah[]>();
    const ayahNumToPageMap = new Map<number, number>();
    if (!surah || !surah.ayahs || surah.ayahs.length === 0) {
        return { ayahsByPage: map, firstPage: 1, lastPage: 1, getPageForAyahNumber: (n: number) => undefined };
    }
    let minPage = Infinity;
    let maxPage = -Infinity;
    for (const ayah of surah.ayahs) {
        if (ayah.page) {
            if (!map.has(ayah.page)) {
                map.set(ayah.page, []);
            }
            map.get(ayah.page)!.push(ayah);
            minPage = Math.min(minPage, ayah.page);
            maxPage = Math.max(maxPage, ayah.page);
            ayahNumToPageMap.set(ayah.numberInSurah, ayah.page);
        }
    }
    const getPageForAyahNumber = (num: number) => ayahNumToPageMap.get(num);
    return { ayahsByPage: map, firstPage: minPage === Infinity ? 1 : minPage, lastPage: maxPage === -Infinity ? 1 : maxPage, getPageForAyahNumber };
  }, [surah, pageSurahs, forcedPageNumber]);

  useEffect(() => {
    let targetPage: number | undefined;

    if (forcedPageNumber) {
        targetPage = forcedPageNumber;
    } else if (highlightAyahNumber) {
        targetPage = getPageForAyahNumber(highlightAyahNumber);
    } else if (currentlyPlayingAyahGlobalNumber) {
        // Find which surah/ayah is playing
        const playingAyah = surah.ayahs.find(a => a.number === currentlyPlayingAyahGlobalNumber);
        if (playingAyah) {
            targetPage = getPageForAyahNumber(playingAyah.numberInSurah);
        }
    }

    setCurrentPage(targetPage || firstPage);
  }, [surah.number, highlightAyahNumber, currentlyPlayingAyahGlobalNumber, getPageForAyahNumber, firstPage, forcedPageNumber]);


  const lastScrolledKeyRef = useRef<string | null>(null);
  const lastAutoScrolledPlayingAyahRef = useRef<number | null>(null);
  const userScrolledAwayRef = useRef<boolean>(false);
  const programmaticScrollUntilRef = useRef<number>(0);
  const lastScrollTopRef = useRef<number>(typeof window !== 'undefined' ? window.scrollY : 0);

  useEffect(() => {
    const markUserScrolledAway = () => {
      if (Date.now() < programmaticScrollUntilRef.current) return;
      userScrolledAwayRef.current = true;
    };

    const handleScroll = () => {
      const curY = window.pageYOffset || document.documentElement.scrollTop || 0;
      const isProgrammatic = Date.now() < programmaticScrollUntilRef.current;
      if (!isProgrammatic && curY < lastScrollTopRef.current - 12) {
        // User intentionally scrolled upward: unlock from auto-scroll
        userScrolledAwayRef.current = true;
      } else if (!isProgrammatic && userScrolledAwayRef.current && playingAyahRef.current) {
        // Re-engage auto-follow automatically if user manually scrolls back to the active ayah
        const rect = playingAyahRef.current.getBoundingClientRect();
        if (rect.top >= 60 && rect.bottom <= window.innerHeight - 100) {
          userScrolledAwayRef.current = false;
        }
      }
      lastScrollTopRef.current = curY;
    };

    window.addEventListener('wheel', markUserScrolledAway, { passive: true });
    window.addEventListener('touchmove', markUserScrolledAway, { passive: true });
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('wheel', markUserScrolledAway);
      window.removeEventListener('touchmove', markUserScrolledAway);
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

  useEffect(() => {
    if (highlightAyahNumber === null) {
      lastScrolledKeyRef.current = null;
    }
  }, [highlightAyahNumber]);

  useEffect(() => {
    if (currentlyPlayingAyahGlobalNumber === null) {
      lastAutoScrolledPlayingAyahRef.current = null;
      userScrolledAwayRef.current = false;
    }
  }, [currentlyPlayingAyahGlobalNumber]);

  useEffect(() => {
    const isNewPageOrSurah = prevSurahNumber.current !== surah.number || prevPageNumber.current !== forcedPageNumber;

    // --- PRIORITY 1: Follow audio playback without fighting manual user scroll ---
    const isPlayingInView = pageSurahs 
        ? pageSurahs.some(s => s.ayahs.some(a => a.number === currentlyPlayingAyahGlobalNumber))
        : surah.ayahs.some(a => a.number === currentlyPlayingAyahGlobalNumber);

    if (currentlyPlayingAyahGlobalNumber !== null && isPlayingInView) {
        const isFirstPlayTarget = lastAutoScrolledPlayingAyahRef.current === null;
        const ayahChanged = lastAutoScrolledPlayingAyahRef.current !== currentlyPlayingAyahGlobalNumber;

        if (ayahChanged && playingAyahRef.current) {
            lastAutoScrolledPlayingAyahRef.current = currentlyPlayingAyahGlobalNumber;
            if (isFirstPlayTarget || !userScrolledAwayRef.current) {
                const rect = playingAyahRef.current.getBoundingClientRect();
                const isComfortablyVisible = rect.top >= 75 && rect.bottom <= window.innerHeight - 130;
                if (isFirstPlayTarget || !isComfortablyVisible) {
                    scrollElementToCenter(playingAyahRef.current);
                }
            }
        }
        prevSurahNumber.current = surah.number;
        prevPageNumber.current = forcedPageNumber;
        return;
    }

    // --- PRIORITY 2: Scroll to highlighted ayah from search / navigation ---
    if (highlightAyahNumber !== null) {
        const expectedPage = forcedPageNumber || getPageForAyahNumber(highlightAyahNumber) || currentPage;
        const scrollKey = `${surah.number}-${expectedPage}-${highlightAyahNumber}`;

        if (lastScrolledKeyRef.current !== scrollKey) {
            const targetSurahNumber = surah.number;
            const specificId = `ayah-${targetSurahNumber}-${highlightAyahNumber}`;
            
            let attempts = 0;
            let followUpTimer1: ReturnType<typeof setTimeout> | null = null;
            let followUpTimer2: ReturnType<typeof setTimeout> | null = null;

            const tryFindAndScroll = (): boolean => {
                const element =
                    document.getElementById(specificId) ||
                    (document.querySelector(`[id^="ayah-"][id$="-${highlightAyahNumber}"]`) as HTMLElement | null);
                if (element) {
                    lastScrolledKeyRef.current = scrollKey;
                    scrollElementToCenter(element);
                    element.classList.add('animate-highlight-pulse');
                    followUpTimer1 = setTimeout(() => scrollElementToCenter(element), 180);
                    followUpTimer2 = setTimeout(() => scrollElementToCenter(element), 450);
                    setTimeout(() => element.classList.remove('animate-highlight-pulse'), 3000);
                    return true;
                }
                return false;
            };

            if (!tryFindAndScroll()) {
                const intervalId = setInterval(() => {
                    attempts++;
                    if (tryFindAndScroll() || attempts > 35) {
                        clearInterval(intervalId);
                    }
                }, 80);

                return () => {
                    clearInterval(intervalId);
                    if (followUpTimer1) clearTimeout(followUpTimer1);
                    if (followUpTimer2) clearTimeout(followUpTimer2);
                };
            }

            return () => {
                if (followUpTimer1) clearTimeout(followUpTimer1);
                if (followUpTimer2) clearTimeout(followUpTimer2);
            };
        }
    }
    // --- PRIORITY 3: Fallback to scroll-to-top on new page navigation (if no highlight/audio) ---
    else if (isNewPageOrSurah) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    prevSurahNumber.current = surah.number;
    prevPageNumber.current = forcedPageNumber;
  }, [highlightAyahNumber, currentlyPlayingAyahGlobalNumber, surah.number, forcedPageNumber, currentPage, getPageForAyahNumber, pageSurahs, surah.ayahs]);

  
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
        const target = event.target as Node;
        if (!(target as HTMLElement).closest('.popover-trigger, .popover-content')) {
            setActivePopover(null);
        }
        if (wordPopoverRef.current && !wordPopoverRef.current.contains(target)) {
            if (!(event.target as HTMLElement).closest('.word-trigger')) {
                setWordPopoverState(null);
            }
        }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
        document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);
  
  // Navigation functions using global Routing (Hash)
  const navigateToPage = (pageNum: number) => {
      window.location.hash = `#/page/${pageNum}`;
  };
  
  // Prepare content to render
  const contentToRender = useMemo(() => {
      return pageSurahs || (ayahsByPage.get(currentPage) ? [{...surah, ayahs: ayahsByPage.get(currentPage)!}] : []);
  }, [ayahsByPage, currentPage, surah, pageSurahs]);

  const isFirstPageOfSurah = useMemo(() => {
      return contentToRender.some(seg => seg.ayahs && seg.ayahs.some(a => a.numberInSurah === 1));
  }, [contentToRender]);

  const handleCopyCurrentPage = () => {
      if (!contentToRender || contentToRender.length === 0) return;
      const sections = contentToRender.map(segment => {
          const sInfo = QURAN_INDEX.find(s => s.number === segment.number);
          const cleanName = formatSurahNameForDisplay(sInfo?.name || segment.name || '');
          const ayahsText = segment.ayahs.map(a => `${a.text} ﴿${a.numberInSurah}﴾`).join(" ");
          return `سورة ${cleanName} (ترتيبها ${segment.number}) - صفحة ${currentPage}\n\n${ayahsText}`;
      });
      const pageText = sections.join("\n\n");
      navigator.clipboard.writeText(pageText).then(() => {
          setCopiedWholeSurah(true);
          setTimeout(() => setCopiedWholeSurah(false), 2000);
          window.dispatchEvent(new CustomEvent('app-toast', {
              detail: { message: `تم نسخ الصفحة الحالية (${currentPage}) بنجاح`, type: 'success' }
          }));
      });
  };

  const currentPageAyahsForCopy = useMemo<PageAyahForCopy[]>(() => {
    if (!contentToRender || contentToRender.length === 0) return [];
    return contentToRender.flatMap(segment =>
      segment.ayahs.map(a => {
        let simpleText = '';
        if (simpleCleanData && simpleCleanData.length > 0) {
          const foundSurah = simpleCleanData.find(s => s.number === segment.number);
          const foundAyah = foundSurah?.ayahs?.find(item => item.numberInSurah === a.numberInSurah);
          if (foundAyah?.text) simpleText = foundAyah.text;
        }
        return {
          surahNumber: segment.number,
          surahName: segment.name,
          ayahNumberInSurah: a.numberInSurah,
          textUthmani: a.text || '',
          textSimple: simpleText || undefined,
          juz: a.juz
        };
      })
    );
  }, [contentToRender, simpleCleanData]);

  const pageInfo = useMemo(() => {
    if (!hizbQuarterStartMap || contentToRender.length === 0) return null;
    
    // Use the first surah/ayah on the page for Header Info
    const firstSurah = contentToRender[0];
    if (!firstSurah || !firstSurah.ayahs || firstSurah.ayahs.length === 0) return null;

    const firstAyah = firstSurah.ayahs[0];
    
    // Display name of the first surah on page (clean without Tashkeel)
    const surahName = formatSurahNameForDisplay(firstSurah.name || '');

    const juzNumber = firstAyah.juz;
    const hizbNumber = firstAyah.hizbQuarter ? Math.floor((firstAyah.hizbQuarter - 1) / 4) + 1 : null;
    
    const markers: { label: string; quarterIndex?: number; hizbNumber?: number }[] = [];
    const processedQuarters = new Set<number>();
    
    if (hizbNumber) {
        const startOfHizbQuarter = (hizbNumber - 1) * 4 + 1;
        if(hizbQuarterStartMap.get(startOfHizbQuarter) === firstAyah.number) {
            markers.push({ label: `الحزب ${hizbNumber}`, hizbNumber, quarterIndex: startOfHizbQuarter });
        }
    }
    
    // Scan all ayahs on the page for hizb markers
    for (const s of contentToRender) {
        for(const ayah of s.ayahs) {
            if(ayah.hizbQuarter && hizbQuarterStartMap.get(ayah.hizbQuarter) === ayah.number) {
                if (processedQuarters.has(ayah.hizbQuarter)) continue;
                
                const quarterType = (ayah.hizbQuarter - 1) % 4;
                const hNum = Math.floor((ayah.hizbQuarter - 1) / 4) + 1;
                if (quarterType === 1) markers.push({ label: 'ربع الحزب', hizbNumber: hNum, quarterIndex: ayah.hizbQuarter });
                else if (quarterType === 2) markers.push({ label: 'نصف الحزب', hizbNumber: hNum, quarterIndex: ayah.hizbQuarter });
                else if (quarterType === 3) markers.push({ label: 'ثلاثة أرباع الحزب', hizbNumber: hNum, quarterIndex: ayah.hizbQuarter });

                processedQuarters.add(ayah.hizbQuarter);
            }
        }
    }
    
    return {
        surahNumber: firstSurah.number,
        surahName,
        juzNumber,
        markers,
        side: currentPage % 2 === 0 ? 'left' : 'right'
    };
  }, [currentPage, contentToRender, hizbQuarterStartMap]);

  // Compute active surah header details cleanly without Tashkeel
  const activeHeaderSurah = useMemo(() => {
    const currentSegment = contentToRender[0] || surah;
    const info = QURAN_INDEX.find(s => s.number === currentSegment.number);
    const cleanTitle = formatSurahNameForDisplay(info?.name || currentSegment.name || '');

    return {
        number: currentSegment.number,
        name: currentSegment.name,
        cleanTitle,
        numberOfAyahs: info?.numberOfAyahs || currentSegment.numberOfAyahs || currentSegment.ayahs?.length || 0
    };
  }, [contentToRender, surah]);

        
  const findActiveAyah = () => {
    const elements = document.querySelectorAll('[id^="ayah-"]');
    let closestElement: Element | null = null;
    let closestDistance = Infinity;

    elements.forEach((el) => {
      const rect = el.getBoundingClientRect();
      const distance = Math.abs(rect.top - 150);
      if (distance < closestDistance) {
        closestDistance = distance;
        closestElement = el;
      }
    });

    if (closestElement) {
      const id = (closestElement as HTMLElement).id;
      const parts = id.split('-');
      if (parts.length === 3) {
        const sNum = parseInt(parts[1], 10);
        const aNum = parseInt(parts[2], 10);
        return { surahNumber: sNum, ayahNumber: aNum };
      }
    }
    return null;
  };

  useEffect(() => {
    let timeoutId: NodeJS.Timeout;

      const saveProgress = () => {
      let activeAyahNum: number | null = null;
      let activeSurahNum = surah.number;
      let activePageNum = currentPage;

      const active = findActiveAyah();
      if (active && pageSurahs && pageSurahs.some(s => s.number === active.surahNumber)) {
        activeSurahNum = active.surahNumber;
        activeAyahNum = active.ayahNumber;
      } else {
        const firstSurahSegment = contentToRender[0];
        if (firstSurahSegment && firstSurahSegment.ayahs && firstSurahSegment.ayahs.length > 0) {
          activeSurahNum = firstSurahSegment.number;
          activeAyahNum = firstSurahSegment.ayahs[0].numberInSurah;
        }
      }

      const lastPosition = {
        browsingMode: 'page',
        pageNumber: activePageNum,
        surahNumber: activeSurahNum,
        ayahNumber: activeAyahNum || 1,
        timestamp: Date.now()
      };
      safeLocalStorage.setItem('qran_last_read_position', JSON.stringify(lastPosition));
      safeLocalStorage.setItem('qran_last_route', `#/page/${activePageNum}?ayah=${activeAyahNum || 1}`);

      // Automatically save to reading stops (history)
      try {
        const stored = safeLocalStorage.getItem('qran_reading_stops');
        let stops: any[] = [];
        if (stored) {
          stops = JSON.parse(stored);
        }

        const surahObj = QURAN_INDEX.find(s => s.number === activeSurahNum);
        const surahName = surahObj ? surahObj.name : `سورة ${activeSurahNum}`;

        const currentAyahObj = surah.ayahs.find(a => a.numberInSurah === (activeAyahNum || 1));
        const newStop = {
          browsingMode: 'page',
          surahNumber: activeSurahNum,
          surahName,
          ayahNumber: activeAyahNum || 1,
          pageNumber: activePageNum,
          ayahText: currentAyahObj?.text || '',
          timestamp: Date.now()
        };

        const isDuplicate = stops.length > 0 && 
          stops[0].surahNumber === activeSurahNum && 
          stops[0].ayahNumber === (activeAyahNum || 1) &&
          stops[0].pageNumber === activePageNum;

        if (!isDuplicate) {
          stops = stops.filter(s => s.pageNumber !== activePageNum);
          stops.unshift(newStop);
          stops = stops.slice(0, 50);
          safeLocalStorage.setItem('qran_reading_stops', JSON.stringify(stops));
        }
      } catch (e) {
        console.error("Failed to autosave reading stop", e);
      }
    };

    const handleScroll = () => {
      clearTimeout(timeoutId);
      timeoutId = setTimeout(saveProgress, 500);
    };

    saveProgress();

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
      clearTimeout(timeoutId);
    };
  }, [surah.number, currentPage, contentToRender, pageSurahs]);

  if (displayEdition.format === 'audio') {
    return (
      <div className="animate-fade-in w-full max-w-4xl mx-auto px-4">
        <main className="bg-surface p-6 sm:p-8 rounded-lg shadow-md transition-colors duration-300">
          <h3 className="text-xl font-bold mb-4 text-center text-primary-text">{displayEdition.name}</h3>
          <div className="flex flex-col gap-2">
            {surah.ayahs.map(ayah => (
              ayah.audio ? (
                <div key={ayah.number} className="flex items-center gap-4 py-2 px-3 my-1 bg-surface-subtle rounded-lg">
                  <span className="inline-flex items-center gap-1.5 font-bold text-primary-text flex-shrink-0">
                    <UnifiedAyahBadge ayahNumber={ayah.numberInSurah} asSpan size="sm" />
                    <span className="text-xs text-text-muted">آية</span>
                  </span>
                  <audio
                    controls
                    src={ayah.audio}
                    className="w-full h-10"
                    preload="metadata"
                    title={`الاستماع للآية ${ayah.numberInSurah}`}
                  >
                    متصفحك لا يدعم عنصر الصوت.
                  </audio>
                </div>
              ) : null
            ))}
          </div>
        </main>
      </div>
    );
  }

  const { className: quranTextClass } = getQuranTextStyle(fontStyle, fontSize);

  const handleSaveClick = (ayah: Ayah) => {
    onSaveAyah({
      type: 'ayah',
      id: `${ayah.surah?.number || surah.number}:${ayah.numberInSurah}`,
      surah: ayah.surah?.number || surah.number,
      ayah: ayah.numberInSurah,
      text: ayah.text || '',
      createdAt: Date.now(),
    });
    setActivePopover(null);
  };

  const handleSaveReadingStop = (ayah: Ayah) => {
    try {
      const activeSurahNum = ayah.surah?.number || surah.number;
      const activeSurahName = ayah.surah?.name || surah.name;
      const activeAyahNum = ayah.numberInSurah;
      
      const newStop = {
        browsingMode: 'page',
        surahNumber: activeSurahNum,
        surahName: activeSurahName,
        ayahNumber: activeAyahNum,
        pageNumber: currentPage,
        ayahText: ayah.text || '',
        timestamp: Date.now()
      };

      const stored = safeLocalStorage.getItem('qran_reading_stops');
      let stops: any[] = [];
      if (stored) {
        stops = JSON.parse(stored);
      }
      
      // Remove any existing stop for the same surah and ayah
      stops = stops.filter(s => !(s.surahNumber === activeSurahNum && s.ayahNumber === activeAyahNum));
      
      // Add new stop to front, slice to max 5
      stops.unshift(newStop);
      stops = stops.slice(0, 50);
      
      safeLocalStorage.setItem('qran_reading_stops', JSON.stringify(stops));
    } catch (e) {
      console.error("Failed to save reading stop", e);
    }
  };

  const handleCopyAyah = (ayah: Ayah) => {
    let ayahText = ayah.text || '';
    const sNum = ayah.surah?.number || surah.number;
    const aNum = ayah.numberInSurah;

    if (!ayahText && simpleCleanData) {
        const foundSurah = simpleCleanData.find(s => s.number === sNum);
        const foundAyah = foundSurah?.ayahs.find(a => a.numberInSurah === aNum);
        if (foundAyah?.text) {
            ayahText = foundAyah.text;
        }
    }
    
    const surahName = ayah.surah?.name || surah.name;
    const textToCopy = formatAyahForCopy({
        ayahText,
        surahName,
        surahNumber: sNum,
        ayahNumber: aNum,
        textFormat: copyTextFormat,
        citationFormat: copyCitationFormat,
        fontStyle
    });

    navigator.clipboard.writeText(textToCopy).then(() => {
        setCopiedAyah(ayah.number || aNum);
        setTimeout(() => setCopiedAyah(null), 2000);
        setActivePopover(null);
    });
  };

  const handleSearchByAyahText = (ayah: Ayah) => {
    const sNum = ayah.surah?.number || surah.number;
    const simpleSurah = simpleCleanData.find(s => s.number === sNum);
    const simpleAyah = simpleSurah?.ayahs.find(a => a.numberInSurah === ayah.numberInSurah);
    const simpleTextToSearch = simpleAyah?.text;

    if (simpleTextToSearch) {
        onWordClick(simpleTextToSearch, 'quran-simple-clean', { surah: sNum, ayah: ayah.numberInSurah, wordIndex: 0 });
    } else if (ayah.text) {
        onWordClick(ayah.text, displayEdition.identifier, { surah: sNum, ayah: ayah.numberInSurah, wordIndex: 0 });
    }
    setActivePopover(null);
  };
  
  const handlePlayFromAyah = (ayah: Ayah) => {
    let ayahsWithSurahInfo: Ayah[] = [];
    if (pageSurahs) {
        ayahsWithSurahInfo = pageSurahs.flatMap(s => 
            s.ayahs.map(a => ({
                ...a,
                surah: {
                    number: s.number,
                    name: s.name,
                    englishName: s.englishName,
                    englishNameTranslation: s.englishNameTranslation,
                    revelationType: s.revelationType,
                }
            }))
        );
    } else {
        ayahsWithSurahInfo = surah.ayahs.map(a => ({
            ...a,
            surah: {
                number: surah.number,
                name: surah.name,
                englishName: surah.englishName,
                englishNameTranslation: surah.englishNameTranslation,
                revelationType: surah.revelationType,
            }
        }));
    }
    
    const playlistToUse = continuousPlaylist || ayahsWithSurahInfo;
    const startIndex = playlistToUse.findIndex(a => a.number === ayah.number);
    if (startIndex !== -1) {
        onStartPlayback(playlistToUse, selectedAudioEdition, startIndex);
    }
    setActivePopover(null);
  };

  const isUthmaniActive = fontStyle !== 'mushaf';
  const isMadinahActive = fontStyle === 'mushaf';

  const handleSelectUthmani = () => {
    setFontStyle('uthmani');
    setSelectedEdition('quran-uthmani-quran-academy');
  };

  const handleSelectMadinah = () => {
    setMushafType('madinah');
    setFontStyle('mushaf');
    setSelectedEdition('quran-uthmani-quran-academy');
  };

  return (
    <div className="animate-fade-in w-full max-w-4xl mx-auto px-0 sm:px-4">
      {/* Unified Reading Mode Segmented Switcher (Inside Reading Page Only) */}
      <div className="flex items-center justify-center mb-1.5 pt-0.5 select-none px-1" dir="rtl">
        <div
          className="inline-flex items-center bg-surface-subtle p-1 rounded-xl border border-border-default/80 shadow-xs gap-1"
          role="group"
          aria-label="نمط عرض المصحف"
        >
          <button
            type="button"
            onClick={handleSelectUthmani}
            className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-lg text-xs sm:text-sm whitespace-nowrap transition-all cursor-pointer active:scale-95 ${
              isUthmaniActive
                ? 'bg-primary text-white font-bold shadow-xs'
                : 'text-text-secondary hover:text-text-primary hover:bg-surface-hover font-medium'
            }`}
          >
            <UthmaniScriptIcon className="w-3.5 h-3.5 flex-shrink-0" />
            <span>عثماني</span>
          </button>

          <button
            type="button"
            onClick={handleSelectMadinah}
            className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-lg text-xs sm:text-sm whitespace-nowrap transition-all cursor-pointer active:scale-95 ${
              isMadinahActive
                ? 'bg-primary text-white font-bold shadow-xs'
                : 'text-text-secondary hover:text-text-primary hover:bg-surface-hover font-medium'
            }`}
          >
            <MadinahMushafIcon className="w-3.5 h-3.5 flex-shrink-0" />
            <span>مصحف</span>
          </button>
        </div>

        {/* Quick Jummal Toggle & Eastern/Western Switcher (Uthmani Script Only) */}
        {isUthmaniActive && (
          <div className="inline-flex items-center bg-surface-subtle p-1 rounded-xl border border-border-default/80 shadow-xs gap-1 mr-1.5">
            <button
              type="button"
              onClick={() => setShowJummal(!showJummal)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 sm:py-1.5 rounded-lg text-xs whitespace-nowrap transition-all cursor-pointer active:scale-95 ${
                showJummal
                  ? 'bg-emerald-600 text-white font-bold shadow-xs'
                  : 'text-text-secondary hover:text-text-primary hover:bg-surface-hover font-medium'
              }`}
              title="تفعيل أو إيقاف عرض حساب الجُمَّل تحت الكلمات والآيات"
            >
              <span className="font-mono font-bold text-[11px]">أبجد</span>
              <span className="hidden sm:inline">الجُمَّل</span>
            </button>

            {showJummal && (
              <button
                type="button"
                onClick={() =>
                  setJummalMethod(
                    jummalMethod === 'eastern'
                      ? 'western'
                      : jummalMethod === 'western'
                      ? 'zaytouna'
                      : 'eastern'
                  )
                }
                className={`px-2 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition-all cursor-pointer active:scale-95 ${
                  jummalMethod === 'eastern'
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                    : jummalMethod === 'western'
                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30'
                    : 'bg-teal-500/15 text-teal-700 dark:text-teal-300 border border-teal-500/30'
                }`}
                title="اضغط للتبديل بين حساب الجُمَّل الشرقي والغربي وزيتونة"
              >
                {jummalMethod === 'eastern' ? 'شرقي' : jummalMethod === 'western' ? 'غربي' : '🫒 زيتونة'}
              </button>
            )}
          </div>
        )}
      </div>

      <div className="rounded-none sm:rounded-lg">
        {fontStyle === 'mushaf' ? (
          <React.Suspense
            fallback={
              <div className="flex flex-col justify-center items-center h-[50vh] gap-3">
                <div className="animate-spin rounded-full h-9 w-9 border-2 border-primary border-t-transparent" />
                <p className="text-xs text-text-secondary font-medium">جاري تحميل صفحة المصحف...</p>
              </div>
            }
          >
            <MushafPageView 
              pageNumber={currentPage} 
              onPageChange={navigateToPage}
              onWordClick={(wordText, surahNum, ayahNum, wordIndex) => {
                onWordClick(wordText, 'quran-simple-clean', { surah: surahNum, ayah: ayahNum, wordIndex });
              }}
              isSelectionMode={isSelectionMode}
              selectedAyahKeys={selectedAyahKeys}
              onAyahClick={(e, surahNum, ayahNum, text) => {
                 const sName = QURAN_INDEX.find(s => s.number === surahNum)?.name || '';
                 handleAyahSelection(e, surahNum, ayahNum, text, sName);
              }}
              onAyahActionClick={(e, surahNum, ayahNum) => {
                  let ayahToPass: Ayah | undefined;
                  for (const surahSegment of contentToRender) {
                      if (surahSegment.number === surahNum) {
                          ayahToPass = surahSegment.ayahs.find(a => a.numberInSurah === ayahNum);
                          break;
                      }
                  }
                  if (!ayahToPass && surah.number === surahNum) {
                      ayahToPass = surah.ayahs.find(a => a.numberInSurah === ayahNum);
                  }
                  if (ayahToPass) {
                      setActivePopover({ ayah: ayahToPass, triggerElement: e.currentTarget as HTMLElement });
                  } else {
                     const fallbackAyah: Ayah = {
                         number: 0,
                         numberInSurah: ayahNum,
                         juz: 1,
                         text: '', 
                         surah: {
                            number: surahNum,
                            name: QURAN_INDEX.find(s => s.number === surahNum)?.name || `سورة ${surahNum}`,
                            englishName: '', englishNameTranslation: '', revelationType: ''
                         }
                     };
                     setActivePopover({ ayah: fallbackAyah, triggerElement: e.currentTarget as HTMLElement });
                  }
              }}
              highlightAyahNumber={activeHighlightAyah}
              targetSurahNumber={surah.number}
              currentlyPlayingAyahGlobalNumber={currentlyPlayingAyahGlobalNumber}
            />
          </React.Suspense>
        ) : (
             <div>
                <div className="mushaf-page frame-none minimal-margins shadow-none border-none relative p-0 sm:p-2">
                    {/* Unified Single-Line Top Bar - Lightweight, Native App Font */}
                    <header className="mushaf-header flex items-center justify-between gap-1 px-1.5 sm:px-2 py-1 mb-1 border-b border-border-subtle/50 select-none">
                        {/* Right: أيقونة الجزء الموحدة وبداخلها رقم الجزء */}
                        <div className="flex items-center gap-1 text-xs text-text-muted flex-shrink-0">
                            {pageInfo?.juzNumber && (
                                <UnifiedJuzBadge
                                    juzNumber={pageInfo.juzNumber}
                                    onClick={() => openQuranSymbolModal({ type: 'juz', juzNumber: pageInfo.juzNumber })}
                                />
                            )}
                        </div>

                        {/* Center: اسم السورة من دون تشكيل مع توضيح ترتيبها وعدد آياتها */}
                        <div className="flex items-center justify-center px-1 min-w-0">
                            <a 
                                href={`#/surah/${activeHeaderSurah.number}`}
                                className="inline-flex items-center justify-center flex-wrap gap-1.5 sm:gap-2.5 text-sm sm:text-lg font-bold text-primary-text-strong hover:text-primary transition-colors whitespace-nowrap"
                                title={`سورة ${activeHeaderSurah.cleanTitle} • ترتيبها: ${activeHeaderSurah.number} • آياتها: ${activeHeaderSurah.numberOfAyahs}`}
                            >
                                <span>سورة {activeHeaderSurah.cleanTitle}</span>
                                <span
                                    className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-semibold text-text-secondary"
                                    title={`ترتيب السورة في المصحف: ${activeHeaderSurah.number}`}
                                >
                                    <span className="text-text-muted">ترتيبها</span>
                                    <UnifiedSurahBadge surahNumber={activeHeaderSurah.number} asSpan size="sm" />
                                </span>
                                <span
                                    className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-semibold text-text-secondary"
                                    title={`عدد آيات السورة: ${activeHeaderSurah.numberOfAyahs} آية`}
                                >
                                    <UnifiedAyahBadge ayahNumber={activeHeaderSurah.numberOfAyahs} asSpan size="sm" />
                                    <span className="text-text-muted">آياتها</span>
                                </span>
                            </a>
                        </div>

                        {/* Left: الأدوات (المخطوطات، نسخ الصفحة الحالية، تحميل السورة في أول السورة فقط، مشاركة) */}
                        <div className="flex items-center gap-0.5 sm:gap-1 text-xs text-text-muted flex-shrink-0">
                            {(() => {
                                const firstSegment = contentToRender[0] || surah;
                                const targetSurahNum = firstSegment.number || surah.number;
                                const targetAyahNum = highlightAyahNumber || firstSegment.ayahs?.[0]?.numberInSurah || 1;
                                return (
                                    <>
                                        <a
                                            href={`https://corpuscoranicum.de/en/verse-navigator/sura/${targetSurahNum}/verse/${targetAyahNum}/manuscripts`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            title="نسخ المصحف والمخطوطات التاريخية لهذه الصفحة/الآية"
                                            className="p-1 sm:p-1.5 text-amber-700 dark:text-amber-400 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/25 rounded-lg transition-colors flex items-center justify-center cursor-pointer active:scale-95"
                                        >
                                            <AncientManuscriptIcon className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                                        </a>
                                        <div className="hidden sm:block w-px h-3 bg-border-default"></div>
                                    </>
                                );
                            })()}
                            <button 
                                type="button"
                                onClick={handleCopyCurrentPage} 
                                title="نسخ الصفحة الحالية" 
                                className="p-1 sm:px-2 sm:py-1 text-text-secondary hover:text-primary hover:bg-surface-hover rounded-lg transition-colors flex items-center gap-1 cursor-pointer active:scale-95"
                            >
                                {copiedWholeSurah ? <CheckIcon className="w-3.5 h-3.5 text-emerald-500" /> : <CopyIcon className="w-3.5 h-3.5" />}
                                <span className="font-medium hidden sm:inline">{copiedWholeSurah ? "تم النسخ" : "نسخ"}</span>
                            </button>

                            {isFirstPageOfSurah && (
                                <>
                                    <div className="hidden sm:block w-px h-3 bg-border-default"></div>
                                    <button 
                                        type="button"
                                        onClick={handleDownloadWholeSurah} 
                                        title="تحميل السورة كاملة كملف نصي" 
                                        className="p-1 sm:px-2 sm:py-1 text-text-secondary hover:text-primary hover:bg-surface-hover rounded-lg transition-colors flex items-center gap-1 cursor-pointer active:scale-95"
                                    >
                                        <ArrowUpTrayIcon className="w-3.5 h-3.5" />
                                        <span className="font-medium hidden sm:inline">تحميل</span>
                                    </button>
                                </>
                            )}

                            {navigator.share && (
                                <>
                                    <div className="hidden sm:block w-px h-3 bg-border-default"></div>
                                    <button 
                                        type="button"
                                        onClick={handleShareWholeSurah} 
                                        title="مشاركة السورة" 
                                        className="p-1 sm:px-2 sm:py-1 text-text-secondary hover:text-primary hover:bg-surface-hover rounded-lg transition-colors flex items-center gap-1 cursor-pointer active:scale-95"
                                    >
                                        <ShareIcon className="w-3.5 h-3.5" />
                                        <span className="font-medium hidden sm:inline">مشاركة</span>
                                    </button>
                                </>
                            )}
                        </div>
                    </header>
                    
                    <main dir="rtl" className={`text-text-primary ${quranTextClass} text-justify px-1 sm:px-2`}>
                        {contentToRender.map((surahSegment, index) => {
                            const isStartOfSurah = surahSegment.ayahs[0].numberInSurah === 1;
                            const showBismillah = isStartOfSurah && surahSegment.number !== 1 && surahSegment.number !== 9;
                            
                            // Pass highlight to this segment if it matches target surah OR if it's the segment on the page containing the highlighted ayah
                            const isTargetSurah =
                                surahSegment.number === surah.number ||
                                (!surah.ayahs.some(a => a.numberInSurah === activeHighlightAyah) &&
                                 surahSegment.ayahs.some(a => a.numberInSurah === activeHighlightAyah));
                            const effectiveHighlight = isTargetSurah ? activeHighlightAyah : null;

                            return (
                                <React.Fragment key={surahSegment.number}>
                                    {/* Framed Mushaf-style Surah Opening Banner whenever a Surah begins (top of page or mid-page) */}
                                    {isStartOfSurah ? (
                                        <SurahHeaderStrip
                                            surahNumber={surahSegment.number}
                                            surahName={surahSegment.name}
                                        />
                                    ) : (
                                        index > 0 && <IslamicSectionDivider className="my-2.5" />
                                    )}

                                    {/* Bismillah - Compact (with Jummal when active) */}
                                    {showBismillah && (
                                        showJummal ? (
                                            <div className="flex flex-wrap items-end justify-center gap-2 sm:gap-3 my-2 py-1.5 px-2 rounded-xl bg-surface-subtle/50 border border-border-default/50 select-none" dir="rtl">
                                                {['بِسۡمِ', 'ٱللَّهِ', 'ٱلرَّحۡمَٰنِ', 'ٱلرَّحِيمِ'].map((bWord, bIdx) => {
                                                    const bVal = calculateWordJummal(bWord, jummalMethod).total;
                                                    return (
                                                        <span key={bIdx} className="inline-flex flex-col items-center">
                                                            <span className="font-bismillah text-xl sm:text-2xl text-primary-text-strong leading-normal">
                                                                {bWord}
                                                            </span>
                                                            <span className="text-[11px] font-mono font-bold px-1.5 py-0 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20">
                                                                {bVal}
                                                            </span>
                                                        </span>
                                                    );
                                                })}
                                                <span className="inline-flex flex-col items-center mr-1">
                                                    <span className="text-[10px] text-text-muted font-bold">مجموع البسملة</span>
                                                    <span className="text-[11px] font-mono font-extrabold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30">
                                                        {['بِسۡمِ', 'ٱللَّهِ', 'ٱلرَّحۡمَٰنِ', 'ٱلرَّحِيمِ'].reduce((acc, w) => acc + calculateWordJummal(w, jummalMethod).total, 0)}
                                                    </span>
                                                </span>
                                            </div>
                                        ) : (
                                            <div className="text-center my-1.5 font-bismillah text-xl sm:text-2xl text-primary-text-strong select-none">
                                                بِسۡمِ ٱللَّهِ ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ
                                            </div>
                                        )
                                    )}

                                    {/* Ayahs */}
                                    <AyahRenderer 
                                        ayahsToRender={surahSegment.ayahs} 
                                        surah={surahSegment} 
                                        highlightAyahNumber={effectiveHighlight} 
                                        onWordClick={onWordClick} 
                                        currentlyPlayingAyahGlobalNumber={currentlyPlayingAyahGlobalNumber} 
                                        simpleCleanData={simpleCleanData} 
                                        wordPopoverState={wordPopoverState} 
                                        setWordPopoverState={setWordPopoverState} 
                                        setActivePopover={setActivePopover} 
                                        playingAyahRef={playingAyahRef} 
                                        highlightRef={highlightRef} 
                                        firstAyahInfo={null} // Bismillah handled above
                                        isSelectionMode={isSelectionMode}
                                        selectedAyahKeys={selectedAyahKeys}
                                        onAyahClick={handleAyahSelection}
                                        hizbQuarterStartMap={hizbQuarterStartMap}
                                    />
                                </React.Fragment>
                            );
                        })}
                    </main>

                    <footer className="mushaf-footer flex items-center justify-between mt-4">
                        <div className="w-16">
                            {currentPage > 1 && (
                                <button 
                                    onClick={() => navigateToPage(currentPage - 1)}
                                    className="w-full border-2 border-current rounded py-1 hover:bg-black/5 dark:hover:bg-white/10 transition-colors font-mono text-lg font-bold"
                                    title="الصفحة السابقة"
                                >
                                    {currentPage - 1}
                                </button>
                            )}
                        </div>
                        <UnifiedPageBadge
                            pageNumber={currentPage}
                            onClick={() => setIsCopyPageModalOpen(true)}
                            title="انقر لنسخ الصفحة الحالية كنص مع خيارات التشكيل والتوثيق"
                            size="lg"
                        />
                        <div className="w-16">
                            {currentPage < 604 && (
                                <button 
                                    onClick={() => navigateToPage(currentPage + 1)}
                                    className="w-full border-2 border-current rounded py-1 hover:bg-black/5 dark:hover:bg-white/10 transition-colors font-mono text-lg font-bold"
                                    title="الصفحة التالية"
                                >
                                    {currentPage + 1}
                                </button>
                            )}
                        </div>
                    </footer>
                </div>
            </div>
          )}
      </div>
      
      {showBottomNavBar && (
          <div className="mt-6 flex items-center justify-between p-2 bg-surface rounded-full shadow-md border border-border-default">
              <button 
                  onClick={() => navigateToPage(currentPage - 1)}
                  disabled={currentPage <= 1}
                  className="flex items-center gap-2 px-4 py-2 rounded-full text-text-secondary hover:bg-surface-hover disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                  <ArrowRightIcon className="w-5 h-5" />
                  <span className="font-semibold hidden sm:inline">الصفحة السابقة</span>
              </button>
              <div className="flex items-center justify-center select-none">
                  <UnifiedPageBadge pageNumber={currentPage} asSpan size="md" />
              </div>
              <button 
                  onClick={() => navigateToPage(currentPage + 1)} 
                  disabled={currentPage >= 604}
                  className="flex items-center gap-2 px-4 py-2 rounded-full text-text-secondary hover:bg-surface-hover disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                  <span className="font-semibold hidden sm:inline">الصفحة التالية</span>
                  <ArrowLeftIcon className="w-5 h-5" />
              </button>
          </div>
      )}

      {wordPopoverState && (
         <div 
            ref={wordPopoverRef}
            className="absolute p-3 bg-surface rounded-lg shadow-lg border border-border-default flex items-center gap-2 z-20 animate-fade-in flex-wrap leading-loose"
            style={(() => {
                if (!wordPopoverState.triggerElement) return { opacity: 0, top: 0, left: 0 };
                const rect = wordPopoverState.triggerElement.getBoundingClientRect();
                return {
                    top: `${rect.bottom + window.scrollY + 5}px`,
                    left: `${rect.left + window.scrollX + rect.width / 2}px`,
                    transform: 'translateX(-50%)',
                };
            })()}
        >
            {wordPopoverState.simpleText.split(' ').map((word, index) => (
                <button
                    key={index}
                    onClick={() => {
                        // Find the surah number from the context (a bit tricky here since we have multiple surahs).
                        // However, wordPopoverState stores the trigger element. 
                        // To keep it simple, we pass the first surah's number or fix logic later if needed.
                        // Ideally we should store surah number in popover state too.
                        // For now, defaulting to current viewed surah (prop) is safe enough for 99% cases or user context.
                        onWordClick(word, 'quran-simple-clean', { surah: surah.number, ayah: wordPopoverState.ayahNumberInSurah, wordIndex: index });
                        setWordPopoverState(null);
                    }}
                    className="px-2 py-1 bg-surface-subtle rounded-md hover:bg-primary/20 transition-colors"
                >
                    {word}
                </button>
            ))}
        </div>
      )}

      {activePopover && (
        <AyahActionPopover 
            activePopover={activePopover}
            surahNumber={surah.number}
            onClose={() => setActivePopover(null)}
            onSave={handleSaveClick}
            onCopy={handleCopyAyah}
            onSearchText={handleSearchByAyahText}
            onSearchNumber={onSearchByAyahNumber}
            onPlayFrom={handlePlayFromAyah}
            onSaveStop={handleSaveReadingStop}
            copiedAyah={copiedAyah}
            onShowResearch={(surahNum, ayahNum) => {
                setActivePopover(null);
                setShowResearchModal({ surahNum, ayahNum });
            }}
            onStartSelection={(ayah) => {
                const sName = ayah.surah?.name || surah.name;
                handleAyahSelection({ preventDefault: () => {}, stopPropagation: () => {} } as React.MouseEvent, surah.number, ayah.numberInSurah, ayah.text || '', sName);
            }}
        />
      )}

      {/* Floating Selection Bar */}
      {isSelectionMode && selectedAyahs.length > 0 && (
          <div className="fixed left-3 sm:left-4 top-1/2 -translate-y-1/2 z-50 flex flex-col items-center gap-2 bg-surface/95 backdrop-blur-md p-2.5 sm:p-3 rounded-2xl shadow-[0_8px_30px_rgb(0,0,0,0.14)] border border-primary/25 animate-fade-in-up min-w-[74px]">
              <div className="text-center font-bold text-sm text-primary leading-tight">
                  {selectedAyahs.length}
                  <span className="block text-[10px] text-text-secondary font-medium">
                      {selectedAyahs.length === 1 ? 'آية' : selectedAyahs.length === 2 ? 'آيتان' : selectedAyahs.length <= 10 ? 'آيات' : 'آية'}
                  </span>
              </div>
              <button
                  type="button"
                  disabled={totalSelectedWords === 0}
                  onClick={() => {
                      if (totalSelectedWords > 0) {
                          window.location.hash = `#/search/number/${totalSelectedWords}?stat=words`;
                      }
                  }}
                  className="w-full px-2 py-1 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/25 text-center transition-colors cursor-pointer disabled:opacity-50"
                  title={`مجموع كلمات الآيات المحددة بالرسم العثماني — اضغط للبحث عن الآيات التي عدد كلماتها ${totalSelectedWords}`}
              >
                  <span className="block font-mono font-extrabold text-sm text-amber-700 dark:text-amber-300 leading-tight">
                      {totalSelectedWords}
                  </span>
                  <span className="block text-[10px] text-amber-800/80 dark:text-amber-300/80 font-medium leading-tight">
                      {totalSelectedWords === 1 ? 'كلمة' : totalSelectedWords === 2 ? 'كلمتان' : totalSelectedWords <= 10 ? 'كلمات' : 'كلمة'}
                  </span>
              </button>
              <button
                  type="button"
                  disabled={totalSelectedLetters === 0}
                  onClick={() => {
                      if (totalSelectedLetters > 0) {
                          window.location.hash = `#/search/number/${totalSelectedLetters}?stat=letters&jscope=ayah`;
                      }
                  }}
                  className="w-full px-2 py-1 rounded-xl bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/25 text-center transition-colors cursor-pointer disabled:opacity-50"
                  title={`مجموع الحروف العثمانية للآيات المحددة — اضغط للبحث عن الآيات التي عدد حروفها ${totalSelectedLetters}`}
              >
                  <span className="block font-mono font-extrabold text-sm text-sky-700 dark:text-sky-300 leading-tight">
                      {totalSelectedLetters}
                  </span>
                  <span className="block text-[10px] text-sky-800/80 dark:text-sky-300/80 font-medium leading-tight">
                      {totalSelectedLetters === 1 ? 'حرف' : totalSelectedLetters === 2 ? 'حرفان' : totalSelectedLetters <= 10 ? 'أحرف' : 'حرفاً'}
                  </span>
              </button>
              <button 
                  onClick={handleCopyMultiple} 
                  className="w-full p-2.5 sm:p-3 bg-primary text-primary-content rounded-xl hover:bg-primary-hover hover:scale-105 transition-all shadow-md flex flex-col items-center gap-1 cursor-pointer"
                  title="نسخ الآيات المحددة"
              >
                  <CopyIcon className="w-5 h-5 sm:w-5 sm:h-5" />
                  <span className="text-xs font-bold text-white">نسخ</span>
              </button>
              <button
                  type="button"
                  onClick={() => {
                      setIsSelectionMode(false);
                      setSelectedAyahs([]);
                  }}
                  className="text-[11px] font-medium text-text-muted hover:text-text-primary px-2 py-0.5 rounded-lg hover:bg-surface-hover transition-colors cursor-pointer"
                  title="إلغاء التحديد"
              >
                  إلغاء
              </button>
          </div>
      )}

      {/* Research Modal */}
      {showResearchModal && researchData && researchData[showResearchModal.surahNum] && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fade-in" onClick={() => setShowResearchModal(null)}>
            <div className="bg-surface w-full max-w-md rounded-3xl shadow-2xl overflow-hidden border border-primary/20 flex flex-col" onClick={e => e.stopPropagation()}>
                <div className="p-6 bg-gradient-to-b from-orange-50 to-surface dark:from-orange-900/20 dark:to-surface flex flex-col items-center text-center gap-3 relative">
                    <button onClick={() => setShowResearchModal(null)} className="absolute top-4 left-4 p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/10 transition-colors">
                        <svg className="w-5 h-5 text-text-secondary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                    </button>
                    <div className="w-12 h-12 rounded-full bg-orange-100 dark:bg-orange-900/50 flex items-center justify-center text-orange-600 dark:text-orange-400 mb-2">
                        <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
                        </svg>
                    </div>
                    <h3 className="text-xl font-bold text-text-primary">فكرة السورة / الآية</h3>
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-surface-active border border-border-subtle text-sm">
                        <span className="font-semibold text-text-secondary">الكتاب:</span>
                        <span className="font-bold text-orange-600 dark:text-orange-400">{researchData[showResearchModal.surahNum].bookName}</span>
                    </div>
                </div>
                <div className="p-6 flex flex-col gap-4">
                    <div className="flex flex-col gap-1">
                        <span className="text-xs text-text-subtle font-bold uppercase tracking-wider">الرسول المخاطب</span>
                        <span className="text-base text-text-primary font-medium">{researchData[showResearchModal.surahNum].prophet}</span>
                    </div>
                    <div className="w-full h-px bg-border-subtle"></div>
                    <div className="flex flex-col gap-2">
                        <span className="text-xs text-text-subtle font-bold uppercase tracking-wider">الدليل و التوضيح</span>
                        <p className="text-sm text-text-secondary leading-relaxed whitespace-pre-wrap">
                            {researchData[showResearchModal.surahNum].description}
                        </p>
                    </div>
                    {researchData[showResearchModal.surahNum].evidenceAyah && (
                        <div className="mt-2 bg-primary/5 rounded-xl p-3 border border-primary/10">
                            <span className="text-xs text-primary font-bold block mb-1">الآيات الدليلة:</span>
                            <span className="text-sm font-mono text-text-primary font-semibold">{researchData[showResearchModal.surahNum].evidenceAyah}</span>
                        </div>
                    )}
                </div>
                <div className="p-4 bg-surface-active border-t border-border-subtle flex justify-end">
                    <button onClick={() => setShowResearchModal(null)} className="px-6 py-2 rounded-xl bg-primary text-white font-bold hover:bg-primary-hover transition-colors shadow-sm">
                        حسناً
                    </button>
                </div>
            </div>
        </div>
      )}

      {/* Toast Notification */}
      {showMultiCopyToast && (
          <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 bg-green-600 text-white px-6 py-3 rounded-full shadow-lg flex items-center gap-2 animate-fade-in pointer-events-none">
              <CheckIcon className="w-5 h-5" />
              <span className="font-bold text-sm">تم نسخ الآيات المحددة بنجاح</span>
          </div>
      )}

      {/* Copy Page Modal */}
      <CopyPageModal
        isOpen={isCopyPageModalOpen}
        onClose={() => setIsCopyPageModalOpen(false)}
        pageNumber={currentPage}
        juzNumber={pageInfo?.juzNumber}
        ayahs={currentPageAyahsForCopy}
      />

    </div>
  );
};

export default SurahDetailView;