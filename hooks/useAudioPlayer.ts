import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import type { Ayah, QuranEdition, SurahData } from '../types';
import { getAudioUrl, getBismillahAudioUrl, getFallbackAudioUrls, getSurahAudioUrl, getGlobalAyahNumber, getSurahAndAyahFromGlobalNumber } from '../utils/audio';
import { ALL_AUDIO_EDITIONS, DEFAULT_PRIMARY_AUDIO_EDITION, DEFAULT_SECONDARY_AUDIO_EDITION } from '../data/audioEditions';
import { QURAN_INDEX } from '../quranIndex';
import { JUZ_INDEX, HIZB_INDEX } from '../quranPartitions';

interface PartitionBounds {
    startSurah: number;
    startAyah: number;
    nextSurah: number | null;
    nextAyah: number | null;
}

const getJuzBounds = (juzNumber: number): PartitionBounds | null => {
    const juz = JUZ_INDEX.find(j => j.number === juzNumber);
    if (!juz) return null;
    const nextJuz = JUZ_INDEX.find(j => j.number === juzNumber + 1) || null;
    return {
        startSurah: juz.startSurah,
        startAyah: juz.startAyah,
        nextSurah: nextJuz ? nextJuz.startSurah : null,
        nextAyah: nextJuz ? nextJuz.startAyah : null,
    };
};

const getHizbBounds = (hizbNumber: number): PartitionBounds | null => {
    const hizb = HIZB_INDEX.find(h => h.number === hizbNumber);
    if (!hizb) return null;
    const nextHizb = HIZB_INDEX.find(h => h.number === hizbNumber + 1) || null;
    return {
        startSurah: hizb.startSurah,
        startAyah: hizb.startAyah,
        nextSurah: nextHizb ? nextHizb.startSurah : null,
        nextAyah: nextHizb ? nextHizb.startAyah : null,
    };
};

const getPartitionBounds = (juzNumber?: number, hizbNumber?: number): PartitionBounds | null => {
    if (hizbNumber) return getHizbBounds(hizbNumber);
    if (juzNumber) return getJuzBounds(juzNumber);
    return null;
};

const isSurahInPartitionBounds = (surahNum: number, bounds: PartitionBounds): boolean => {
    if (surahNum < bounds.startSurah) return false;
    if (bounds.nextSurah === null) return true;
    if (surahNum < bounds.nextSurah) return true;
    return surahNum === bounds.nextSurah && (bounds.nextAyah ?? 1) > 1;
};

const isAyahInPartitionBounds = (surahNum: number, ayahNum: number, bounds: PartitionBounds): boolean => {
    if (ayahNum === 0) {
        const startsAtSurahBeginning = surahNum > bounds.startSurah || (surahNum === bounds.startSurah && bounds.startAyah === 1);
        const beforeNextPartition = bounds.nextSurah === null || surahNum < bounds.nextSurah || (surahNum === bounds.nextSurah && (bounds.nextAyah ?? 1) > 1);
        return startsAtSurahBeginning && beforeNextPartition;
    }
    const afterStart = surahNum > bounds.startSurah || (surahNum === bounds.startSurah && ayahNum >= bounds.startAyah);
    const beforeEnd = bounds.nextSurah === null || surahNum < bounds.nextSurah || (surahNum === bounds.nextSurah && ayahNum < (bounds.nextAyah ?? 1));
    return afterStart && beforeEnd;
};

type GetSurahAyahTimingsFn = typeof import('../data/surahTimings').getSurahAyahTimings;
let cachedGetSurahAyahTimings: GetSurahAyahTimingsFn | null = null;
let surahTimingsPromise: Promise<GetSurahAyahTimingsFn> | null = null;

const loadSurahAyahTimings = (): Promise<GetSurahAyahTimingsFn> => {
    if (cachedGetSurahAyahTimings) {
        return Promise.resolve(cachedGetSurahAyahTimings);
    }
    if (!surahTimingsPromise) {
        surahTimingsPromise = import('../data/surahTimings').then(mod => {
            cachedGetSurahAyahTimings = mod.getSurahAyahTimings;
            return mod.getSurahAyahTimings;
        });
    }
    return surahTimingsPromise;
};

export interface PlaybackOptions {
    isExplicitPlaylist?: boolean;
    repeatAyahTarget?: number;
    repeatPlaylistTarget?: number;
    delaySeconds?: number;
    targetSurahNumber?: number;
    targetAyahInSurah?: number;
    targetJuzNumber?: number;
    targetHizbNumber?: number;
    resetRepeat?: boolean;
}

export const useAudioPlayer = (
    currentPath: string,
    allQuranData: { [key: string]: SurahData[] } | null,
    selectedAudioEdition: string,
    setSelectedAudioEdition: (id: string) => void,
    fetchCustomEditionData: (id: string) => void
) => {
    const [playbackInfo, setPlaybackInfo] = useState<{
        playlist: Ayah[]; 
        currentIndex: number; 
        isPlaying: boolean;
        activeEditionIdentifier?: string;
        playbackScope?: 'ayah' | 'surah';
        activeJuzNumber?: number;
        activeHizbNumber?: number;
        trigger?: { 
            ayahsForPlaylist: Ayah[]; 
            audioEditionIdentifier: string; 
            startIndex?: number; 
            options?: PlaybackOptions;
        };
        isExplicitPlaylist?: boolean;
    } | null>(null);

    // Dhikr / Repetition settings
    const [repeatAyahTarget, setRepeatAyahTarget] = useState<number>(1); // 1 = play once, 3, 7, 10, 33, 100, 0 = infinite loop
    const [currentAyahRepeatCount, setCurrentAyahRepeatCount] = useState<number>(1); // 1-indexed counter
    const [repeatPlaylistTarget, setRepeatPlaylistTarget] = useState<number>(1); // 1 = play once, 3, 5, 0 = infinite loop
    const [currentPlaylistCycle, setCurrentPlaylistCycle] = useState<number>(1); // 1-indexed
    const [delaySeconds, setDelaySeconds] = useState<number>(0); // pause between repetitions in seconds
    const [playbackSpeed, setPlaybackSpeed] = useState<number>(1); // 0.75, 1, 1.25, 1.5

    const handleStartPlayback = useCallback((
        ayahsForPlaylist: Ayah[], 
        audioEditionIdentifier: string, 
        startIndex: number = 0,
        options?: PlaybackOptions
    ) => {
        console.log('[AudioPlayer] Starting playback. ayahsForPlaylist length:', ayahsForPlaylist.length, 'startIndex:', startIndex, 'options:', options);
        
        let effectiveEdition = ALL_AUDIO_EDITIONS.find(e => e.identifier === audioEditionIdentifier);
        if (!effectiveEdition) {
            const fallback = ALL_AUDIO_EDITIONS.find(e => e.identifier === DEFAULT_PRIMARY_AUDIO_EDITION)
                || ALL_AUDIO_EDITIONS.find(e => e.identifier === DEFAULT_SECONDARY_AUDIO_EDITION)
                || ALL_AUDIO_EDITIONS[0];
            if (fallback) {
                setSelectedAudioEdition(fallback.identifier);
                handleStartPlayback(ayahsForPlaylist, fallback.identifier, startIndex, options);
            }
            return;
        }

        const [path] = currentPath.substring(1).split('?');
        const pathParts = path.split('/').filter(Boolean);
        const isAyahOnlyRoute = [
            'search', 'hm', 'hawameem', 'saved', 'research',
            'noorani', 'noorani-ayahs',
            'letter-matrix', 'alphabet-matrix', 'matrix',
            'mizan', 'mizan-waw', 'waw-balance',
            'word-analysis', 'analysis',
        ].includes(pathParts[0] || '');

        // In Search and isolated ayah-by-ayah tools, users expect exact standalone ayah playback.
        // Automatically use the secondary default verse-by-verse reciter (Muhammad Ayyub) instead of
        // slicing full-surah audio, while keeping Surah & Mushaf page reading on Muhammad Al-Faqih.
        if (effectiveEdition.playbackScope === 'surah' && (options?.isExplicitPlaylist || isAyahOnlyRoute)) {
            const fallbackAyahReciter = ALL_AUDIO_EDITIONS.find(e => e.identifier === DEFAULT_SECONDARY_AUDIO_EDITION && e.playbackScope !== 'surah')
                || ALL_AUDIO_EDITIONS.find(e => e.playbackScope !== 'surah');
            if (fallbackAyahReciter) {
                effectiveEdition = fallbackAyahReciter;
            }
        }

        // Apply Dhikr options (or cleanly reset back to normal 1x reading when requested)
        if (options?.resetRepeat) {
            setRepeatAyahTarget(options.repeatAyahTarget ?? 1);
            setRepeatPlaylistTarget(options.repeatPlaylistTarget ?? 1);
            setDelaySeconds(options.delaySeconds ?? 0);
        } else {
            if (options?.repeatAyahTarget !== undefined) {
                setRepeatAyahTarget(options.repeatAyahTarget);
            }
            if (options?.repeatPlaylistTarget !== undefined) {
                setRepeatPlaylistTarget(options.repeatPlaylistTarget);
            }
            if (options?.delaySeconds !== undefined) {
                setDelaySeconds(options.delaySeconds);
            }
        }
        setCurrentAyahRepeatCount(1);
        setCurrentPlaylistCycle(1);

        // Full-Surah single-file mode (e.g., MP3Quran reciters like Sheikh Muhammad Al-Faqih)
        if (effectiveEdition.playbackScope === 'surah') {
            const startSurahPlaybackWithTimings = (getSurahAyahTimingsFn: GetSurahAyahTimingsFn) => {
                const partitionBounds = getPartitionBounds(options?.targetJuzNumber, options?.targetHizbNumber);
                let targetSurahNumber: number | null = options?.targetSurahNumber ?? (partitionBounds ? partitionBounds.startSurah : null);
                let targetAyahInSurah: number | null = options?.targetAyahInSurah ?? null;

                if (!targetSurahNumber && pathParts[0] === 'surah' && pathParts[1]) {
                    const parsed = parseInt(pathParts[1], 10);
                    if (!isNaN(parsed) && parsed >= 1 && parsed <= 114) {
                        targetSurahNumber = parsed;
                    }
                }

                if (ayahsForPlaylist && ayahsForPlaylist.length > 0) {
                    const refAyah = ayahsForPlaylist[startIndex] || ayahsForPlaylist[0];
                    if (!targetSurahNumber) {
                        if (refAyah?.surah?.number) {
                            targetSurahNumber = refAyah.surah.number;
                        } else if (refAyah?.number) {
                            targetSurahNumber = getSurahAndAyahFromGlobalNumber(refAyah.number).surahNumber;
                        }
                    }
                    if (targetAyahInSurah === null && refAyah?.numberInSurah) {
                        targetAyahInSurah = refAyah.numberInSurah;
                    }
                } else if (targetAyahInSurah === null && startIndex > 0 && pathParts[0] === 'surah') {
                    targetAyahInSurah = startIndex + 1;
                }

                if (!targetSurahNumber && pathParts[0] === 'page' && pathParts[1]) {
                    const pageNum = parseInt(pathParts[1], 10);
                    const uthmaniData = allQuranData?.['quran-uthmani-quran-academy'] || allQuranData?.['quran-uthmani'] || allQuranData?.['quran-simple-clean'];
                    if (uthmaniData && !isNaN(pageNum)) {
                        const allOnPage = uthmaniData.flatMap(s =>
                            s.ayahs
                                .filter(a => a.page === pageNum)
                                .map(a => ({ surahNum: s.number, ayah: a }))
                        );
                        const picked = allOnPage[startIndex] || allOnPage[0];
                        if (picked) {
                            targetSurahNumber = picked.surahNum;
                            targetAyahInSurah = picked.ayah.numberInSurah;
                        }
                    }
                }

                if (!targetSurahNumber) {
                    targetSurahNumber = 1;
                }

                const startSurahIdx = Math.max(0, QURAN_INDEX.findIndex(s => s.number === (partitionBounds ? partitionBounds.startSurah : targetSurahNumber)));
                const candidateSurahs = partitionBounds
                    ? QURAN_INDEX.filter(s => isSurahInPartitionBounds(s.number, partitionBounds))
                    : QURAN_INDEX.slice(startSurahIdx);
                const surahPlaylist: Ayah[] = [];
                let initialTrackIndex = 0;

                for (const s of candidateSurahs) {
                    const audioUrl = getSurahAudioUrl(s.number, effectiveEdition!);
                    if (!audioUrl) continue;
                    const surahMeta = {
                        number: s.number,
                        name: s.name,
                        englishName: s.englishName,
                        englishNameTranslation: s.englishNameTranslation,
                        revelationType: s.revelationType,
                        numberOfAyahs: s.numberOfAyahs,
                    };
                    const timings = getSurahAyahTimingsFn(effectiveEdition!.identifier, s.number);

                    if (timings && timings.length > 0) {
                        const qSurahData = (allQuranData?.['quran-uthmani-quran-academy'] || allQuranData?.['quran-simple-clean'])?.find(qs => qs.number === s.number);
                        for (const seg of timings) {
                            if (partitionBounds && !isAyahInPartitionBounds(s.number, seg.ayah, partitionBounds)) {
                                continue;
                            }
                            const globalNum = seg.ayah > 0 ? getGlobalAyahNumber(s.number, seg.ayah) : 0;
                            const textVal = seg.ayah === 0
                                ? 'البسملة'
                                : (qSurahData?.ayahs.find(a => a.numberInSurah === seg.ayah)?.text || `الآية ${seg.ayah}`);
                            if (
                                s.number === targetSurahNumber &&
                                targetAyahInSurah !== null &&
                                seg.ayah === targetAyahInSurah
                            ) {
                                initialTrackIndex = surahPlaylist.length;
                            }
                            const segmentAyah: Ayah = {
                                number: globalNum,
                                numberInSurah: seg.ayah,
                                text: textVal,
                                audio: audioUrl,
                                startMs: seg.startMs,
                                endMs: seg.endMs,
                                surah: surahMeta,
                            };
                            segmentAyah.audioSecondary = getFallbackAudioUrls(segmentAyah, effectiveEdition!, audioUrl);
                            surahPlaylist.push(segmentAyah);
                        }
                    } else {
                        const untimedFallbackRef: Ayah = {
                            number: getGlobalAyahNumber(s.number, 1),
                            numberInSurah: 1,
                            surah: surahMeta,
                        };
                        surahPlaylist.push({
                            number: 0,
                            numberInSurah: 0,
                            text: 'تلاوة السورة كاملة',
                            audio: audioUrl,
                            audioSecondary: getFallbackAudioUrls(untimedFallbackRef, effectiveEdition!, audioUrl),
                            surah: surahMeta,
                        });
                    }
                }

                if (surahPlaylist.length > 0) {
                    const targetSurahMeta = QURAN_INDEX.find(s => s.number === targetSurahNumber);
                    const hasTimingsForTarget = Boolean(getSurahAyahTimingsFn(effectiveEdition!.identifier, targetSurahNumber)?.length);
                    if (typeof window !== 'undefined' && !hasTimingsForTarget && startIndex > 0 && targetSurahMeta) {
                        window.dispatchEvent(new CustomEvent('app-toast', {
                            detail: {
                                message: `تشغيل ${targetSurahMeta.name} كاملة بصوت ${effectiveEdition!.name}`,
                                type: 'info',
                            }
                        }));
                    }
                    setPlaybackInfo({
                        playlist: surahPlaylist,
                        currentIndex: initialTrackIndex,
                        isPlaying: true,
                        activeEditionIdentifier: effectiveEdition!.identifier,
                        playbackScope: 'surah',
                        activeJuzNumber: options?.targetJuzNumber,
                        activeHizbNumber: options?.targetHizbNumber,
                        isExplicitPlaylist: false,
                    });
                } else {
                    setPlaybackInfo(null);
                }
            };

            if (cachedGetSurahAyahTimings) {
                startSurahPlaybackWithTimings(cachedGetSurahAyahTimings);
            } else {
                loadSurahAyahTimings()
                    .then(startSurahPlaybackWithTimings)
                    .catch(err => {
                        console.warn('[AudioPlayer] Failed to load surah timings chunk:', err);
                        startSurahPlaybackWithTimings(() => null);
                    });
            }
            return;
        }

        const audioEditionDetails = effectiveEdition;

        const getPlaylistData = () => {

            // CRITICAL FIX: If explicit ayahs are provided (such as search results, bookmarked ayahs, or user-selected items):
            // We MUST use ayahsForPlaylist as the playlist, and NEVER discard it for allAyahsContinuous!
            if (ayahsForPlaylist && ayahsForPlaylist.length > 0) {
                return ayahsForPlaylist.slice(startIndex);
            }

            const uthmaniData = allQuranData?.['quran-uthmani-quran-academy'] || allQuranData?.['quran-uthmani'] || allQuranData?.['quran-simple-clean'];

            // Case -1: Explicit Juz or Hizb Playback (exact partition boundaries)
            const partitionBounds = getPartitionBounds(options?.targetJuzNumber, options?.targetHizbNumber);
            if (partitionBounds) {
                const partitionAyahs: Ayah[] = [];
                if (uthmaniData && uthmaniData.length > 0) {
                    for (const surah of uthmaniData) {
                        if (!isSurahInPartitionBounds(surah.number, partitionBounds)) continue;
                        const surahMeta = {
                            number: surah.number,
                            name: surah.name,
                            englishName: surah.englishName,
                            englishNameTranslation: surah.englishNameTranslation,
                            revelationType: surah.revelationType,
                            numberOfAyahs: surah.numberOfAyahs,
                        };
                        for (const ayah of surah.ayahs) {
                            if (isAyahInPartitionBounds(surah.number, ayah.numberInSurah, partitionBounds)) {
                                partitionAyahs.push({ ...ayah, surah: surahMeta });
                            }
                        }
                    }
                } else {
                    for (const surah of QURAN_INDEX) {
                        if (!isSurahInPartitionBounds(surah.number, partitionBounds)) continue;
                        const surahMeta = {
                            number: surah.number,
                            name: surah.name,
                            englishName: surah.englishName,
                            englishNameTranslation: surah.englishNameTranslation,
                            revelationType: surah.revelationType,
                            numberOfAyahs: surah.numberOfAyahs,
                        };
                        for (let a = 1; a <= surah.numberOfAyahs; a++) {
                            if (isAyahInPartitionBounds(surah.number, a, partitionBounds)) {
                                partitionAyahs.push({
                                    number: getGlobalAyahNumber(surah.number, a),
                                    numberInSurah: a,
                                    text: `الآية ${a}`,
                                    surah: surahMeta,
                                });
                            }
                        }
                    }
                }
                return partitionAyahs;
            }

            if (!uthmaniData) return [];

            const allAyahsContinuous = uthmaniData.flatMap(surah => 
                surah.ayahs.map(ayah => ({
                    ...ayah,
                    surah: { 
                        number: surah.number, 
                        name: surah.name, 
                        englishName: surah.englishName, 
                        englishNameTranslation: surah.englishNameTranslation, 
                        revelationType: surah.revelationType, 
                        numberOfAyahs: surah.numberOfAyahs 
                    }
                }))
            );

            // Case 0: Explicit DOM Surah+Ayah position (continuous through end of Mushaf)
            if (options?.targetSurahNumber && options?.targetAyahInSurah) {
                const exactIndex = allAyahsContinuous.findIndex(
                    a => a.surah?.number === options.targetSurahNumber && a.numberInSurah === options.targetAyahInSurah
                );
                if (exactIndex !== -1) {
                    return allAyahsContinuous.slice(exactIndex);
                }
            }

            // Case 1: Surah Playback
            if (pathParts[0] === 'surah' && pathParts[1]) {
                const surahNumber = parseInt(pathParts[1], 10);
                const firstIndex = allAyahsContinuous.findIndex(a => a.surah?.number === surahNumber);
                if (firstIndex !== -1) {
                    return allAyahsContinuous.slice(firstIndex + startIndex);
                }
            }
            
            // Case 2: Page Playback
            if (pathParts[0] === 'page' && pathParts[1]) {
                const pageNumber = parseInt(pathParts[1], 10);
                const firstIndex = allAyahsContinuous.findIndex(a => a.page === pageNumber);
                if (firstIndex !== -1) {
                    return allAyahsContinuous.slice(firstIndex + startIndex);
                }
            }

            return [];
        };

        const generatePlaylist = (basePlaylist: Ayah[]) => {
            if (basePlaylist.length === 0) return null;
            
            let finalPlaylist = basePlaylist.map(ayah => {
                let enrichedAyah = { ...ayah };
                if (!enrichedAyah.surah && enrichedAyah.number) {
                    const resolved = getSurahAndAyahFromGlobalNumber(enrichedAyah.number);
                    enrichedAyah.surah = {
                        number: resolved.surahNumber,
                        name: resolved.surahName || 'سورة',
                        englishName: '',
                        englishNameTranslation: '',
                        numberOfAyahs: 0,
                        revelationType: 'Meccan'
                    };
                    if (!enrichedAyah.numberInSurah) {
                        enrichedAyah.numberInSurah = resolved.numberInSurah;
                    }
                }

                let audioUrl = getAudioUrl(enrichedAyah, audioEditionDetails);
                
                if (audioEditionDetails.sourceApi === 'alquran.cloud') {
                    const audioData = allQuranData?.[audioEditionDetails.identifier];
                    const audioSurah = audioData?.find(s => s.number === enrichedAyah.surah?.number);
                    const audioAyah = audioSurah?.ayahs.find(a => a.numberInSurah === enrichedAyah.numberInSurah);
                    if (audioAyah?.audio) {
                        audioUrl = String(audioAyah.audio).replace('http://', 'https://');
                    }
                }

                if (!audioUrl && enrichedAyah.surah) {
                    const globalNum = enrichedAyah.number || getGlobalAyahNumber(enrichedAyah.surah.number, enrichedAyah.numberInSurah);
                    audioUrl = `https://cdn.islamic.network/quran/audio/128/${audioEditionDetails.identifier || DEFAULT_SECONDARY_AUDIO_EDITION}/${globalNum}.mp3`;
                }

                const fallbackUrls = getFallbackAudioUrls(enrichedAyah, audioEditionDetails, audioUrl);

                return { 
                    ...enrichedAyah, 
                    audio: audioUrl,
                    audioSecondary: fallbackUrls.length > 0 ? fallbackUrls : undefined
                } as Ayah;
            }).filter((item): item is Ayah & { audio: string } => !!item.audio);

            // Bismillah should ONLY be added when reading full surah from start in Surah or Page mode,
            // never in search results or custom selected playlist!
            const isSearchOrFiltered = isAyahOnlyRoute || (ayahsForPlaylist && ayahsForPlaylist.length > 0);

            const firstAyahOfPlaylist = basePlaylist[0];
            const surahForPlaylist = firstAyahOfPlaylist?.surah;
            const needsBismillah = !isSearchOrFiltered && startIndex === 0 && firstAyahOfPlaylist?.numberInSurah === 1 && surahForPlaylist && surahForPlaylist.number !== 1 && surahForPlaylist.number !== 9;
            
            if (needsBismillah) {
                const bismillahAudioUrl = getBismillahAudioUrl(audioEditionDetails);
                if (bismillahAudioUrl) {
                    const bismillahBase: Ayah = { number: 0, numberInSurah: 0, text: 'البسملة', surah: surahForPlaylist };
                    finalPlaylist.unshift({
                        ...bismillahBase,
                        audio: bismillahAudioUrl,
                        audioSecondary: getFallbackAudioUrls(bismillahBase, audioEditionDetails, bismillahAudioUrl),
                    });
                }
            }
            return finalPlaylist;
        };

        const playlistBase = getPlaylistData();
        const finalPlaylist = generatePlaylist(playlistBase);
        
        console.log('[AudioPlayer] Generated finalPlaylist length:', finalPlaylist?.length);
        if (finalPlaylist && finalPlaylist.length > 0) {
            let initialTrackIndex = 0;
            if ((options?.targetJuzNumber || options?.targetHizbNumber) && options.targetSurahNumber !== undefined && options.targetAyahInSurah !== undefined) {
                const foundIdx = finalPlaylist.findIndex(
                    a => a.surah?.number === options.targetSurahNumber && a.numberInSurah === options.targetAyahInSurah
                );
                if (foundIdx !== -1) {
                    initialTrackIndex = foundIdx;
                }
            }
            setPlaybackInfo({ 
                playlist: finalPlaylist, 
                currentIndex: initialTrackIndex, 
                isPlaying: true,
                activeEditionIdentifier: audioEditionDetails.identifier,
                playbackScope: 'ayah',
                activeJuzNumber: options?.targetJuzNumber,
                activeHizbNumber: options?.targetHizbNumber,
                isExplicitPlaylist: ayahsForPlaylist && ayahsForPlaylist.length > 0 
            });
        } else if (audioEditionDetails.sourceApi === 'alquran.cloud' && !allQuranData?.[audioEditionDetails.identifier]) {
            fetchCustomEditionData(audioEditionDetails.identifier);
            setPlaybackInfo({ 
                playlist: [], 
                currentIndex: 0, 
                isPlaying: false, 
                activeEditionIdentifier: audioEditionDetails.identifier,
                playbackScope: 'ayah',
                activeJuzNumber: options?.targetJuzNumber,
                activeHizbNumber: options?.targetHizbNumber,
                trigger: { ayahsForPlaylist, audioEditionIdentifier: audioEditionDetails.identifier, startIndex, options } 
            });
        } else {
            console.warn("[useAudioPlayer] Could not generate playlist for audio playback.");
            setPlaybackInfo(null);
        }
    }, [allQuranData, fetchCustomEditionData, currentPath, setSelectedAudioEdition]);

    useEffect(() => {
        if (playbackInfo?.trigger && allQuranData?.[playbackInfo.trigger.audioEditionIdentifier]) {
            handleStartPlayback(
                playbackInfo.trigger.ayahsForPlaylist, 
                playbackInfo.trigger.audioEditionIdentifier, 
                playbackInfo.trigger.startIndex,
                playbackInfo.trigger.options
            );
        }
    }, [playbackInfo, allQuranData, handleStartPlayback]);

    const handlePlayPause = useCallback(() => {
        setPlaybackInfo(p => p ? { ...p, isPlaying: !p.isPlaying } : null);
    }, []);

    const handlePlay = useCallback(() => {
        setPlaybackInfo(p => p ? { ...p, isPlaying: true } : null);
    }, []);

    const handlePause = useCallback(() => {
        setPlaybackInfo(p => p ? { ...p, isPlaying: false } : null);
    }, []);

    const handleClosePlayback = useCallback(() => {
        setPlaybackInfo(null);
        setRepeatAyahTarget(1);
        setRepeatPlaylistTarget(1);
        setDelaySeconds(0);
        setCurrentAyahRepeatCount(1);
        setCurrentPlaylistCycle(1);
    }, []);

    // Handles what happens when an ayah finishes playing
    const handleAyahEnded = useCallback((repeatSameAudioCallback?: () => void) => {
        // 1. Check if current ayah needs repeating (0 = infinite repeat)
        const isInfiniteAyahRepeat = repeatAyahTarget === 0;
        if (isInfiniteAyahRepeat || currentAyahRepeatCount < repeatAyahTarget) {
            setCurrentAyahRepeatCount(prev => prev + 1);
            if (repeatSameAudioCallback) {
                if (delaySeconds > 0) {
                    setTimeout(() => {
                        repeatSameAudioCallback();
                    }, delaySeconds * 1000);
                } else {
                    repeatSameAudioCallback();
                }
            }
            return { action: 'repeat' as const };
        }

        // 2. Target repeat count reached for this ayah! Reset ayah counter for the next ayah
        setCurrentAyahRepeatCount(1);

        // 3. Move to next ayah in playlist
        setPlaybackInfo(p => {
            if (!p) return null;
            const nextIndex = p.currentIndex + 1;
            if (nextIndex < p.playlist.length) {
                return { ...p, currentIndex: nextIndex };
            }

            // 4. End of playlist reached! Check playlist repeat target
            const isInfinitePlaylistRepeat = repeatPlaylistTarget === 0;
            if (isInfinitePlaylistRepeat || currentPlaylistCycle < repeatPlaylistTarget) {
                setCurrentPlaylistCycle(prev => prev + 1);
                return { ...p, currentIndex: 0 };
            }

            // 5. All cycles finished! Stop playback
            return null;
        });

        return { action: 'next' as const };
    }, [repeatAyahTarget, currentAyahRepeatCount, repeatPlaylistTarget, currentPlaylistCycle, delaySeconds]);

    const handleNext = useCallback(() => {
        setCurrentAyahRepeatCount(1);
        setPlaybackInfo(p => {
            if (!p) return null;
            const nextIndex = p.currentIndex + 1;
            if (nextIndex < p.playlist.length) {
                return { ...p, currentIndex: nextIndex };
            }
            // Loop if playlist repeat is enabled
            if (repeatPlaylistTarget === 0 || currentPlaylistCycle < repeatPlaylistTarget) {
                setCurrentPlaylistCycle(prev => prev + 1);
                return { ...p, currentIndex: 0 };
            }
            return null;
        });
    }, [repeatPlaylistTarget, currentPlaylistCycle]);

    const handlePrev = useCallback(() => {
        setCurrentAyahRepeatCount(1);
        setPlaybackInfo(p => {
            if (!p) return null;
            const prevIndex = p.currentIndex - 1;
            if (prevIndex >= 0) {
                return { ...p, currentIndex: prevIndex };
            }
            return p;
        });
    }, []);

    const handleSeekToIndex = useCallback((targetIndex: number) => {
        setCurrentAyahRepeatCount(1);
        setPlaybackInfo(p => {
            if (!p || targetIndex < 0 || targetIndex >= p.playlist.length || p.currentIndex === targetIndex) {
                return p;
            }
            return { ...p, currentIndex: targetIndex };
        });
    }, []);

    const playbackInfoRef = useRef(playbackInfo);
    useEffect(() => {
        playbackInfoRef.current = playbackInfo;
    }, [playbackInfo]);

    const handleFallbackToSecondaryReciter = useCallback((): boolean => {
        const current = playbackInfoRef.current;
        if (!current || current.playlist.length === 0) return false;
        if (current.activeEditionIdentifier === DEFAULT_SECONDARY_AUDIO_EDITION) return false;

        const secondaryEdition = ALL_AUDIO_EDITIONS.find(e => e.identifier === DEFAULT_SECONDARY_AUDIO_EDITION);
        if (!secondaryEdition) return false;

        const currentEditionName = ALL_AUDIO_EDITIONS.find(e => e.identifier === current.activeEditionIdentifier)?.name || 'المصدر الحالي';
        const currentItem = current.playlist[current.currentIndex];
        let nextPlaylist: Ayah[] = [];

        if (current.isExplicitPlaylist) {
            nextPlaylist = current.playlist.slice(current.currentIndex).map((item): Ayah => {
                const { startMs: _s, endMs: _e, ...rest } = item;
                const primaryUrl = getAudioUrl(rest, secondaryEdition);
                const fallbackUrls = getFallbackAudioUrls(rest, secondaryEdition, primaryUrl);
                return {
                    ...rest,
                    audio: primaryUrl || fallbackUrls[0],
                    audioSecondary: fallbackUrls.length > 0 ? fallbackUrls : undefined,
                };
            }).filter((item): item is Ayah & { audio: string } => Boolean(item.audio));
        } else {
            const targetSurah = currentItem?.surah?.number || 1;
            const targetAyahInSurah = currentItem?.numberInSurah ?? 1;
            const isBismillahStart = targetAyahInSurah === 0;
            const effectiveStartAyah = Math.max(1, targetAyahInSurah);
            const partitionBounds = getPartitionBounds(current.activeJuzNumber, current.activeHizbNumber);
            const uthmaniData = allQuranData?.['quran-uthmani-quran-academy'] || allQuranData?.['quran-uthmani'] || allQuranData?.['quran-simple-clean'];

            if (uthmaniData && uthmaniData.length > 0) {
                for (const surah of uthmaniData) {
                    if (surah.number < targetSurah) continue;
                    if (partitionBounds && !isSurahInPartitionBounds(surah.number, partitionBounds)) continue;
                    const surahMeta = {
                        number: surah.number,
                        name: surah.name,
                        englishName: surah.englishName,
                        englishNameTranslation: surah.englishNameTranslation,
                        revelationType: surah.revelationType,
                        numberOfAyahs: surah.numberOfAyahs,
                    };
                    for (const ayah of surah.ayahs) {
                        if (surah.number === targetSurah && ayah.numberInSurah < effectiveStartAyah) continue;
                        if (partitionBounds && !isAyahInPartitionBounds(surah.number, ayah.numberInSurah, partitionBounds)) continue;
                        const enriched: Ayah = { ...ayah, surah: surahMeta };
                        const primaryUrl = getAudioUrl(enriched, secondaryEdition);
                        const fallbackUrls = getFallbackAudioUrls(enriched, secondaryEdition, primaryUrl);
                        if (primaryUrl) {
                            nextPlaylist.push({
                                ...enriched,
                                audio: primaryUrl,
                                audioSecondary: fallbackUrls,
                            });
                        }
                    }
                }
            } else {
                for (const surah of QURAN_INDEX) {
                    if (surah.number < targetSurah) continue;
                    if (partitionBounds && !isSurahInPartitionBounds(surah.number, partitionBounds)) continue;
                    const surahMeta = {
                        number: surah.number,
                        name: surah.name,
                        englishName: surah.englishName,
                        englishNameTranslation: surah.englishNameTranslation,
                        revelationType: surah.revelationType,
                        numberOfAyahs: surah.numberOfAyahs,
                    };
                    const startA = surah.number === targetSurah ? effectiveStartAyah : 1;
                    for (let a = startA; a <= surah.numberOfAyahs; a++) {
                        if (partitionBounds && !isAyahInPartitionBounds(surah.number, a, partitionBounds)) continue;
                        const globalNum = getGlobalAyahNumber(surah.number, a);
                        const enriched: Ayah = {
                            number: globalNum,
                            numberInSurah: a,
                            text: `الآية ${a}`,
                            surah: surahMeta,
                        };
                        const primaryUrl = getAudioUrl(enriched, secondaryEdition);
                        const fallbackUrls = getFallbackAudioUrls(enriched, secondaryEdition, primaryUrl);
                        if (primaryUrl) {
                            nextPlaylist.push({
                                ...enriched,
                                audio: primaryUrl,
                                audioSecondary: fallbackUrls,
                            });
                        }
                    }
                }
            }

            if (isBismillahStart && targetSurah !== 1 && targetSurah !== 9) {
                const bismillahUrl = getBismillahAudioUrl(secondaryEdition);
                const surahMeta = QURAN_INDEX.find(s => s.number === targetSurah);
                if (bismillahUrl && surahMeta) {
                    const bismillahBase: Ayah = {
                        number: 0,
                        numberInSurah: 0,
                        text: 'البسملة',
                        surah: {
                            number: surahMeta.number,
                            name: surahMeta.name,
                            englishName: surahMeta.englishName,
                            englishNameTranslation: surahMeta.englishNameTranslation,
                            revelationType: surahMeta.revelationType,
                            numberOfAyahs: surahMeta.numberOfAyahs,
                        },
                    };
                    nextPlaylist.unshift({
                        ...bismillahBase,
                        audio: bismillahUrl,
                        audioSecondary: getFallbackAudioUrls(bismillahBase, secondaryEdition, bismillahUrl),
                    });
                }
            }
        }

        if (nextPlaylist.length === 0) return false;

        if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('app-toast', {
                detail: {
                    message: `تعذر الاتصال بمصدر ${currentEditionName} — تم التبديل تلقائياً إلى القارئ البديل (${secondaryEdition.name})`,
                    type: 'info',
                }
            }));
        }

        setPlaybackInfo({
            playlist: nextPlaylist,
            currentIndex: 0,
            isPlaying: true,
            activeEditionIdentifier: secondaryEdition.identifier,
            playbackScope: 'ayah',
            activeJuzNumber: current.activeJuzNumber,
            activeHizbNumber: current.activeHizbNumber,
            isExplicitPlaylist: current.isExplicitPlaylist,
        });
        return true;
    }, [allQuranData]);

    const currentPlayingItem = playbackInfo?.playlist[playbackInfo.currentIndex];
    const currentlyPlayingAyahGlobalNumber = currentPlayingItem && currentPlayingItem.number > 0 ? currentPlayingItem.number : null;
    const selectedAudioEditionDetails = useMemo(() => {
        const activeId = playbackInfo?.activeEditionIdentifier || selectedAudioEdition;
        return ALL_AUDIO_EDITIONS.find(e => e.identifier === activeId) || ALL_AUDIO_EDITIONS.find(e => e.identifier === selectedAudioEdition);
    }, [playbackInfo?.activeEditionIdentifier, selectedAudioEdition]);

    return {
        playbackInfo,
        currentlyPlayingAyahGlobalNumber,
        selectedAudioEditionDetails,
        handleStartPlayback,
        handleFallbackToSecondaryReciter,
        handlePlayPause,
        handlePlay,
        handlePause,
        handleNext,
        handlePrev,
        handleSeekToIndex,
        handleAyahEnded,
        handleClosePlayback,
        ALL_AUDIO_EDITIONS,
        // Dhikr & Controls
        repeatAyahTarget,
        setRepeatAyahTarget,
        currentAyahRepeatCount,
        repeatPlaylistTarget,
        setRepeatPlaylistTarget,
        currentPlaylistCycle,
        delaySeconds,
        setDelaySeconds,
        playbackSpeed,
        setPlaybackSpeed,
    };
};
