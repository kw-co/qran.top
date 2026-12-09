import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import type { QuranEdition, FontSize, FontStyleType, WordClickBehavior, MushafType, CopyTextFormat, CopyCitationFormat, CopyMultiFormat, MushafFrameStyle, AyahHighlightDuration, JummalMethod } from '../types';
import { downloadAllMushafFonts, checkMushafFontsDownloaded, startSilentTrickleDownloadMushaf, getMushafCachedPagesCount, deleteMushafFonts } from '../utils/mushafFonts';
import { ALL_AUDIO_EDITIONS, DEFAULT_PRIMARY_AUDIO_EDITION, DEFAULT_SECONDARY_AUDIO_EDITION } from '../data/audioEditions';

const QURAN_EDITION_KEY = 'qran_app_edition';
const FONT_SIZE_KEY = 'qran_app_font_size';
const FONT_STYLE_KEY = 'qran_app_font_style';
const MUSHAF_TYPE_KEY = 'qran_app_mushaf_type';
const MUSHAF_FRAME_STYLE_KEY = 'qran_app_mushaf_frame_style';
const HIDE_MUSHAF_FRAMES_KEY = 'qran_app_hide_mushaf_frames';
const AYAH_HIGHLIGHT_DURATION_KEY = 'qran_app_ayah_highlight_duration';
const AUDIO_EDITION_KEY = 'qran_app_audio_edition';
const AUDIO_EDITION_MIGRATION_V2_KEY = 'qran_app_audio_edition_v2_migrated';
const BROWSING_MODE_KEY = 'qran_app_browsing_mode';
const TAJWEED_MODE_KEY = 'qran_app_enable_tajweed';
const WORD_AUDIO_KEY = 'qran_app_enable_word_audio_v2';
const WORD_CLICK_BEHAVIOR_KEY = 'qran_app_word_click_behavior';
const ENABLE_MORPHOLOGY_KEY = 'qran_app_enable_morphology';
const DOWNLOADING_FONTS_KEY = 'qran_app_downloading_fonts';
const COPY_TEXT_FORMAT_KEY = 'qran_app_copy_text_format';
const COPY_CITATION_FORMAT_KEY = 'qran_app_copy_citation_format';
const COPY_MULTI_FORMAT_KEY = 'qran_app_copy_multi_format';
const SHOW_BOTTOM_NAV_BAR_KEY = 'qran_app_show_bottom_nav_bar';
const SHOW_MUQATTAAT_IN_SEARCH_KEY = 'qran_app_show_muqattaat_in_search';
const SHOW_IMLAEI_TASHKEEL_KEY = 'qran_app_show_imlaei_tashkeel';
const RESEARCH_MODE_KEY = 'qran_app_research_mode_active';
const HIGHLIGHT_HA_MEEM_KEY = 'qran_app_highlight_ha_meem';
const HIGHLIGHT_NOORANI_KEY = 'qran_app_highlight_noorani';
const HIGHLIGHT_NOORANI_INCLUDE_WAW_KEY = 'qran_app_highlight_noorani_include_waw';
const HIGHLIGHT_NOORANI_INCLUDE_TAA_MARBUTA_KEY = 'qran_app_highlight_noorani_include_taa_marbuta';
const SHOW_JUMMAL_KEY = 'qran_app_show_jummal';
const JUMMAL_METHOD_KEY = 'qran_app_jummal_method';
const SHAMARLY_ENABLED_HEADER_KEY = 'qran_app_shamarly_enabled_header';
const DOWNLOADING_SHAMARLY_KEY = 'qran_app_downloading_shamarly';

const DEFAULT_EDITIONS: QuranEdition[] = [
    { identifier: "quran-simple-clean", language: "ar", name: "المصحف المبسط", englishName: "Simple Clean", format: "text", type: "quran", direction: "rtl", sourceApi: "alquran.cloud" },
    { identifier: "quran-simple", language: "ar", name: "الرسم الإملائي (مُشكل)", englishName: "Simple", format: "text", type: "quran", direction: "rtl", sourceApi: "alquran.cloud" },
    { identifier: "quran-uthmani-quran-academy", language: "ar", name: "الرسم العثماني", englishName: "Uthmani (Quran Academy)", format: "text", type: "quran", direction: "rtl", sourceApi: "alquran.cloud" }
];

export const useSettings = () => {
    const safeGetItem = (key: string, defaultValue: any) => {
        try {
            return localStorage.getItem(key) || defaultValue;
        } catch (e) {
            return defaultValue;
        }
    };

    const safeSetItem = (key: string, value: string) => {
        try {
            localStorage.setItem(key, value);
        } catch (e) {}
    };

    const [fontSize, setFontSize] = useState<FontSize>(() => safeGetItem(FONT_SIZE_KEY, 'md') as FontSize);
    
    // Always default to 'uthmani' so reading starts in Uthmani script until switched inside a page
    const [fontStyle, setFontStyle] = useState<FontStyleType>('uthmani');

    // Mushaf Type: 'madinah' | 'shamarly'
    const [mushafType, setMushafType] = useState<MushafType>(
        () => safeGetItem(MUSHAF_TYPE_KEY, 'madinah') as MushafType
    );

    const [enableShamarlyInHeader, setEnableShamarlyInHeader] = useState<boolean>(() => {
        return safeGetItem(SHAMARLY_ENABLED_HEADER_KEY, 'false') === 'true';
    });

    // Shamarly Download State
    const [shamarlyDownloadProgress, setShamarlyDownloadProgress] = useState<number>(-1);
    const [isDownloadingShamarly, setIsDownloadingShamarly] = useState<boolean>(
        () => safeGetItem(DOWNLOADING_SHAMARLY_KEY, 'false') === 'true'
    );
    const [isShamarlyDownloaded, setIsShamarlyDownloaded] = useState<boolean>(false);
    const shamarlyAbortRef = useRef<AbortController | null>(null);

    const checkShamarly = useCallback(async () => {
        try {
            const { checkShamarlyDownloaded } = await import('../utils/shamarlyMushaf');
            const res = await checkShamarlyDownloaded();
            setIsShamarlyDownloaded(res.isDownloaded);
            return res.isDownloaded;
        } catch {
            return false;
        }
    }, []);

    useEffect(() => {
        if (mushafType === 'shamarly' || isDownloadingShamarly) {
            checkShamarly();
            return;
        }
        const timer = setTimeout(() => {
            checkShamarly();
        }, 2500);
        return () => clearTimeout(timer);
    }, [checkShamarly, mushafType, isDownloadingShamarly]);

    const cancelShamarlyDownload = useCallback(() => {
        if (shamarlyAbortRef.current) {
            shamarlyAbortRef.current.abort();
            shamarlyAbortRef.current = null;
        }
        setIsDownloadingShamarly(false);
        setShamarlyDownloadProgress(-1);
        safeSetItem(DOWNLOADING_SHAMARLY_KEY, 'false');
    }, []);

    const startShamarlyDownload = useCallback(async () => {
        setIsDownloadingShamarly(true);
        safeSetItem(DOWNLOADING_SHAMARLY_KEY, 'true');
        setShamarlyDownloadProgress(0);
        shamarlyAbortRef.current = new AbortController();

        try {
            const { downloadAllShamarlyPages } = await import('../utils/shamarlyMushaf');
            await downloadAllShamarlyPages(
                (progress) => setShamarlyDownloadProgress(progress),
                shamarlyAbortRef.current.signal
            );
            setIsDownloadingShamarly(false);
            setShamarlyDownloadProgress(-1);
            safeSetItem(DOWNLOADING_SHAMARLY_KEY, 'false');
            setIsShamarlyDownloaded(true);
            setEnableShamarlyInHeader(true);
            safeSetItem(SHAMARLY_ENABLED_HEADER_KEY, 'true');
        } catch (e: any) {
            if (e.message !== 'Download cancelled') {
                console.warn('Shamarly download failed:', e);
                setIsDownloadingShamarly(false);
                setShamarlyDownloadProgress(-1);
                safeSetItem(DOWNLOADING_SHAMARLY_KEY, 'false');
                checkShamarly();
            }
        }
    }, [checkShamarly]);

    const removeShamarlyMushaf = useCallback(async () => {
        try {
            const { deleteShamarlyCache } = await import('../utils/shamarlyMushaf');
            await deleteShamarlyCache();
            setIsShamarlyDownloaded(false);
            setShamarlyDownloadProgress(-1);
            safeSetItem(DOWNLOADING_SHAMARLY_KEY, 'false');
            if (mushafType === 'shamarly') {
                setMushafType('madinah');
            }
        } catch (e) {
            console.error(e);
        }
    }, [mushafType]);

    // Resume Shamarly download on load if it was interrupted
    useEffect(() => {
        if (isDownloadingShamarly) {
            startShamarlyDownload();
        }
    }, []);

    // Mushaf Frame Style: 'classic' | 'minimal' | 'borderless' | 'ornate' | 'none'
    const [mushafFrameStyle, setMushafFrameStyle] = useState<MushafFrameStyle>(
        () => safeGetItem(MUSHAF_FRAME_STYLE_KEY, 'borderless') as MushafFrameStyle
    );

    // Minimal margins & disable decorative frames option (default true per user preference)
    const [hideMushafFrames, setHideMushafFrames] = useState<boolean>(
        () => safeGetItem(HIDE_MUSHAF_FRAMES_KEY, 'true') === 'true'
    );

    // Ayah highlight duration when navigating to an ayah: '3s' | '5s' | 'permanent'
    const [ayahHighlightDuration, setAyahHighlightDuration] = useState<AyahHighlightDuration>(
        () => safeGetItem(AYAH_HIGHLIGHT_DURATION_KEY, '5s') as AyahHighlightDuration
    );

    // Default to 'quran-simple-clean' which is loaded instantly
    const [selectedEdition, setSelectedEdition] = useState<string>(
        () => safeGetItem(QURAN_EDITION_KEY, 'quran-uthmani-quran-academy')
    );

    const activeEditions = DEFAULT_EDITIONS;

    const [selectedAudioEdition, setSelectedAudioEdition] = useState<string>(() => {
        const saved = safeGetItem(AUDIO_EDITION_KEY, '');
        const migrated = safeGetItem(AUDIO_EDITION_MIGRATION_V2_KEY, '');
        const isKnownEdition = Boolean(saved && ALL_AUDIO_EDITIONS.some(e => e.identifier === saved));

        if (!migrated) {
            safeSetItem(AUDIO_EDITION_MIGRATION_V2_KEY, 'true');
            if (!saved || !isKnownEdition || saved === DEFAULT_SECONDARY_AUDIO_EDITION || saved === 'ar.alafasy') {
                return DEFAULT_PRIMARY_AUDIO_EDITION;
            }
        }

        return isKnownEdition ? saved : DEFAULT_PRIMARY_AUDIO_EDITION;
    });

    const [enableTajweed, setEnableTajweed] = useState<boolean>(
        () => safeGetItem(TAJWEED_MODE_KEY, 'false') === 'true'
    );

    const [enableWordAudio, setEnableWordAudio] = useState<boolean>(
        () => safeGetItem(WORD_AUDIO_KEY, 'false') === 'true'
    );

    const [wordClickBehavior, setWordClickBehavior] = useState<WordClickBehavior>(
        () => safeGetItem(WORD_CLICK_BEHAVIOR_KEY, 'auto') as WordClickBehavior
    );

    const [enableMorphology, setEnableMorphology] = useState<boolean>(
        () => safeGetItem(ENABLE_MORPHOLOGY_KEY, 'true') === 'true'
    );

    const [copyTextFormat, setCopyTextFormat] = useState<CopyTextFormat>(
        () => safeGetItem(COPY_TEXT_FORMAT_KEY, 'clean') as CopyTextFormat
    );

    const [copyCitationFormat, setCopyCitationFormat] = useState<CopyCitationFormat>(
        () => safeGetItem(COPY_CITATION_FORMAT_KEY, 'none') as CopyCitationFormat
    );

    const [copyMultiFormat, setCopyMultiFormat] = useState<CopyMultiFormat>(
        () => safeGetItem(COPY_MULTI_FORMAT_KEY, 'numbers_as_separators') as CopyMultiFormat
    );

    const [showBottomNavBar, setShowBottomNavBar] = useState<boolean>(
        () => safeGetItem(SHOW_BOTTOM_NAV_BAR_KEY, 'false') === 'true'
    );
    const [showMuqattaatInSearch, setShowMuqattaatInSearch] = useState<boolean>(
        () => safeGetItem(SHOW_MUQATTAAT_IN_SEARCH_KEY, 'false') === 'true'
    );
    const [showImlaeiTashkeel, setShowImlaeiTashkeel] = useState<boolean>(
        () => safeGetItem(SHOW_IMLAEI_TASHKEEL_KEY, 'false') === 'true'
    );
    const [isResearchModeActive, setIsResearchModeActive] = useState<boolean>(
        () => safeGetItem(RESEARCH_MODE_KEY, 'false') === 'true'
    );
    const [highlightHaMeem, setHighlightHaMeem] = useState<boolean>(
        () => safeGetItem(HIGHLIGHT_HA_MEEM_KEY, 'false') === 'true'
    );
    const [highlightNoorani, setHighlightNoorani] = useState<boolean>(
        () => safeGetItem(HIGHLIGHT_NOORANI_KEY, 'false') === 'true'
    );
    const [highlightNooraniIncludeWaw, setHighlightNooraniIncludeWaw] = useState<boolean>(
        () => safeGetItem(HIGHLIGHT_NOORANI_INCLUDE_WAW_KEY, 'false') === 'true'
    );
    const [highlightNooraniIncludeTaaMarbuta, setHighlightNooraniIncludeTaaMarbuta] = useState<boolean>(
        () => safeGetItem(HIGHLIGHT_NOORANI_INCLUDE_TAA_MARBUTA_KEY, 'false') === 'true'
    );
    const [showJummal, setShowJummal] = useState<boolean>(
        () => safeGetItem(SHOW_JUMMAL_KEY, 'false') === 'true'
    );
    const [jummalMethod, setJummalMethod] = useState<JummalMethod>(() => {
        const stored = safeGetItem(JUMMAL_METHOD_KEY, 'eastern');
        if (stored === 'western' || stored === 'zaytouna') return stored;
        return 'eastern';
    });

    // Madinah Font Download State
    const [fontDownloadProgress, setFontDownloadProgress] = useState(-1);
    const [isDownloadingFonts, setIsDownloadingFonts] = useState<boolean>(
        () => safeGetItem(DOWNLOADING_FONTS_KEY, 'false') === 'true'
    );
    const [isMushafDownloaded, setIsMushafDownloaded] = useState<boolean>(false);
    const [mushafCachedPagesCount, setMushafCachedPagesCount] = useState<number>(0);
    const abortControllerRef = useRef<AbortController | null>(null);

    const checkFonts = useCallback(async () => {
        const count = await getMushafCachedPagesCount();
        setMushafCachedPagesCount(count);
        const downloaded = count >= 604 || await checkMushafFontsDownloaded();
        setIsMushafDownloaded(downloaded);
        return downloaded;
    }, []);

    useEffect(() => {
        let isMounted = true;
        // Fast synchronous check avoids scanning 604 CacheStorage keys at boot when already completed
        try {
            if (localStorage.getItem('qran_mushaf_trickle_complete_v2') === 'true') {
                setIsMushafDownloaded(true);
                setMushafCachedPagesCount(604);
                return () => { isMounted = false; };
            }
        } catch {}

        const timer = setTimeout(() => {
            if (!isMounted) return;
            checkFonts().then((alreadyDone) => {
                if (!isMounted || alreadyDone) return;
                // Automatically and silently trickle-download Madinah Mushaf pages in the background
                startSilentTrickleDownloadMushaf((cachedCount, isComplete) => {
                    if (!isMounted) return;
                    setMushafCachedPagesCount(cachedCount);
                    if (isComplete) {
                        setIsMushafDownloaded(true);
                    }
                });
            });
        }, 1800);

        return () => {
            isMounted = false;
            clearTimeout(timer);
        };
    }, [checkFonts]);

    const cancelFontDownload = useCallback(() => {
        if (abortControllerRef.current) {
            abortControllerRef.current.abort();
            abortControllerRef.current = null;
        }
        setIsDownloadingFonts(false);
        setFontDownloadProgress(-1);
        safeSetItem(DOWNLOADING_FONTS_KEY, 'false');
    }, []);

    const startFontDownload = useCallback(async () => {
        setIsDownloadingFonts(true);
        safeSetItem(DOWNLOADING_FONTS_KEY, 'true');
        setFontDownloadProgress(0);
        
        abortControllerRef.current = new AbortController();
        
        try {
            await downloadAllMushafFonts(
                (progress) => {
                    setFontDownloadProgress(progress);
                    setMushafCachedPagesCount(Math.min(604, Math.round((progress / 100) * 604)));
                },
                abortControllerRef.current.signal
            );
            // Finished successfully
            setIsDownloadingFonts(false);
            setFontDownloadProgress(-1);
            safeSetItem(DOWNLOADING_FONTS_KEY, 'false');
            setIsMushafDownloaded(true);
            setMushafCachedPagesCount(604);
            
            // Auto-activate mushaf mode
            setFontStyle('mushaf');
            setSelectedEdition('quran-uthmani-quran-academy');
            
        } catch (e: any) {
            if (e.message !== 'Download cancelled') {
                console.warn("Font download interrupted or failed:", e);
                setIsDownloadingFonts(false);
                setFontDownloadProgress(-1);
                safeSetItem(DOWNLOADING_FONTS_KEY, 'false');
                checkFonts();
            }
        }
    }, [checkFonts]);

    const removeMushafFonts = useCallback(async () => {
        await deleteMushafFonts();
        setIsMushafDownloaded(false);
        setMushafCachedPagesCount(0);
        setFontDownloadProgress(-1);
        safeSetItem(DOWNLOADING_FONTS_KEY, 'false');
        if (fontStyle === 'mushaf') {
            setFontStyle('imlai_1');
        }
    }, [fontStyle]);

    // Resume download on load if it was interrupted
    useEffect(() => {
        if (isDownloadingFonts) {
            startFontDownload();
        }
    }, []); // Only run once on mount

    useEffect(() => { safeSetItem(QURAN_EDITION_KEY, selectedEdition); }, [selectedEdition]);
    useEffect(() => { safeSetItem(FONT_SIZE_KEY, fontSize); }, [fontSize]);
    useEffect(() => { safeSetItem(FONT_STYLE_KEY, fontStyle); }, [fontStyle]);
    useEffect(() => { safeSetItem(MUSHAF_TYPE_KEY, mushafType); }, [mushafType]);
    useEffect(() => { safeSetItem(AUDIO_EDITION_KEY, selectedAudioEdition); }, [selectedAudioEdition]);
    useEffect(() => { safeSetItem(TAJWEED_MODE_KEY, String(enableTajweed)); }, [enableTajweed]);
    useEffect(() => { safeSetItem(WORD_AUDIO_KEY, String(enableWordAudio)); }, [enableWordAudio]);
    useEffect(() => { safeSetItem(WORD_CLICK_BEHAVIOR_KEY, wordClickBehavior); }, [wordClickBehavior]);
    useEffect(() => { safeSetItem(ENABLE_MORPHOLOGY_KEY, String(enableMorphology)); }, [enableMorphology]);
    useEffect(() => { safeSetItem(COPY_TEXT_FORMAT_KEY, copyTextFormat); }, [copyTextFormat]);
    useEffect(() => { safeSetItem(COPY_CITATION_FORMAT_KEY, copyCitationFormat); }, [copyCitationFormat]);
    useEffect(() => { safeSetItem(COPY_MULTI_FORMAT_KEY, copyMultiFormat); }, [copyMultiFormat]);
    useEffect(() => { safeSetItem(SHOW_BOTTOM_NAV_BAR_KEY, String(showBottomNavBar)); }, [showBottomNavBar]);
    useEffect(() => { safeSetItem(SHOW_MUQATTAAT_IN_SEARCH_KEY, String(showMuqattaatInSearch)); }, [showMuqattaatInSearch]);
    useEffect(() => { safeSetItem(SHOW_IMLAEI_TASHKEEL_KEY, String(showImlaeiTashkeel)); }, [showImlaeiTashkeel]);
    useEffect(() => { safeSetItem(RESEARCH_MODE_KEY, String(isResearchModeActive)); }, [isResearchModeActive]);
    useEffect(() => { safeSetItem(HIGHLIGHT_HA_MEEM_KEY, String(highlightHaMeem)); }, [highlightHaMeem]);
    useEffect(() => { safeSetItem(HIGHLIGHT_NOORANI_KEY, String(highlightNoorani)); }, [highlightNoorani]);
    useEffect(() => { safeSetItem(HIGHLIGHT_NOORANI_INCLUDE_WAW_KEY, String(highlightNooraniIncludeWaw)); }, [highlightNooraniIncludeWaw]);
    useEffect(() => { safeSetItem(HIGHLIGHT_NOORANI_INCLUDE_TAA_MARBUTA_KEY, String(highlightNooraniIncludeTaaMarbuta)); }, [highlightNooraniIncludeTaaMarbuta]);
    useEffect(() => { safeSetItem(SHOW_JUMMAL_KEY, String(showJummal)); }, [showJummal]);
    useEffect(() => { safeSetItem(JUMMAL_METHOD_KEY, jummalMethod); }, [jummalMethod]);
    useEffect(() => { safeSetItem(MUSHAF_FRAME_STYLE_KEY, mushafFrameStyle); }, [mushafFrameStyle]);
    useEffect(() => { safeSetItem(HIDE_MUSHAF_FRAMES_KEY, String(hideMushafFrames)); }, [hideMushafFrames]);
    useEffect(() => { safeSetItem(AYAH_HIGHLIGHT_DURATION_KEY, ayahHighlightDuration); }, [ayahHighlightDuration]);
    useEffect(() => { safeSetItem(SHAMARLY_ENABLED_HEADER_KEY, String(enableShamarlyInHeader)); }, [enableShamarlyInHeader]);

    const displayEdition = useMemo(() => {
        const found = activeEditions.find(e => e.identifier === selectedEdition) || DEFAULT_EDITIONS[0];
        if (found.name.includes('القرآن الكريم')) {
            return { ...found, name: String(found.name).replace(/القرآن الكريم/g, 'المصحف الشريف') };
        }
        return found;
    }, [activeEditions, selectedEdition]);

    const [isDownloadMushafModalOpen, setIsDownloadMushafModalOpen] = useState(false);

    const openDownloadMushafModal = useCallback(() => {
        setIsDownloadMushafModalOpen(true);
    }, []);

    const closeDownloadMushafModal = useCallback(() => {
        setIsDownloadMushafModalOpen(false);
    }, []);

    return {
        fontSize, setFontSize,
        fontStyle, setFontStyle,
        mushafType, setMushafType,
        mushafFrameStyle, setMushafFrameStyle,
        hideMushafFrames, setHideMushafFrames,
        ayahHighlightDuration, setAyahHighlightDuration,
        activeEditions,
        selectedEdition, setSelectedEdition,
        selectedAudioEdition, setSelectedAudioEdition,
        enableTajweed, setEnableTajweed,
        enableWordAudio, setEnableWordAudio,
        wordClickBehavior, setWordClickBehavior,
        copyTextFormat, setCopyTextFormat,
        copyCitationFormat, setCopyCitationFormat,
        copyMultiFormat, setCopyMultiFormat,
        enableMorphology, setEnableMorphology,
        showBottomNavBar, setShowBottomNavBar,
        showMuqattaatInSearch, setShowMuqattaatInSearch,
        showImlaeiTashkeel, setShowImlaeiTashkeel,
        displayEdition,
        fontDownloadProgress, setFontDownloadProgress,
        isDownloadingFonts, setIsDownloadingFonts,
        isMushafDownloaded,
        mushafCachedPagesCount,
        checkFonts,
        removeMushafFonts,
        cancelFontDownload, startFontDownload,
        isDownloadMushafModalOpen, setIsDownloadMushafModalOpen,
        openDownloadMushafModal, closeDownloadMushafModal,
        isResearchModeActive, setIsResearchModeActive,
        highlightHaMeem, setHighlightHaMeem,
        highlightNoorani, setHighlightNoorani,
        highlightNooraniIncludeWaw, setHighlightNooraniIncludeWaw,
        highlightNooraniIncludeTaaMarbuta, setHighlightNooraniIncludeTaaMarbuta,
        showJummal, setShowJummal,
        jummalMethod, setJummalMethod,
        isShamarlyDownloaded,
        isDownloadingShamarly,
        shamarlyDownloadProgress,
        startShamarlyDownload,
        cancelShamarlyDownload,
        removeShamarlyMushaf,
        checkShamarly,
        enableShamarlyInHeader, setEnableShamarlyInHeader
    };
};
