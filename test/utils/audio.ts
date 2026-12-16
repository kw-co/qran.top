import type { Ayah, QuranEdition } from '../types';
import { QURAN_INDEX } from '../quranIndex';
import { ALL_AUDIO_EDITIONS, DEFAULT_SECONDARY_AUDIO_EDITION } from '../data/audioEditions';

export const getGlobalAyahNumber = (surahNumber: number, numberInSurah: number): number => {
  let globalNum = 0;
  for (let i = 1; i < surahNumber; i++) {
    const surah = QURAN_INDEX.find(s => s.number === i);
    if (surah) {
      globalNum += surah.numberOfAyahs;
    }
  }
  return globalNum + numberInSurah;
};

export const getSurahAndAyahFromGlobalNumber = (globalNum: number): { surahNumber: number, numberInSurah: number, surahName?: string } => {
  let count = 0;
  for (const surah of QURAN_INDEX) {
    if (globalNum <= count + surah.numberOfAyahs) {
      return {
        surahNumber: surah.number,
        numberInSurah: globalNum - count,
        surahName: surah.name
      };
    }
    count += surah.numberOfAyahs;
  }
  return { surahNumber: 1, numberInSurah: 1, surahName: 'الفاتحة' };
};

export const getSurahAudioUrl = (surahNumber: number, audioEditionDetails: QuranEdition): string | undefined => {
  if (!surahNumber || surahNumber < 1 || surahNumber > 114) return undefined;
  const surahNumPad = surahNumber.toString().padStart(3, '0');
  if (audioEditionDetails.surahAudioBaseUrl) {
    const base = audioEditionDetails.surahAudioBaseUrl.endsWith('/')
      ? audioEditionDetails.surahAudioBaseUrl
      : `${audioEditionDetails.surahAudioBaseUrl}/`;
    return `${base}${surahNumPad}.mp3`;
  }
  if (audioEditionDetails.sourceApi === 'mp3quran.net' && audioEditionDetails.reciterIdentifier) {
    return `https://cdn.mp3quran.net/audio/${audioEditionDetails.reciterIdentifier}/${surahNumPad}.mp3`;
  }
  return undefined;
};

export const getAudioUrl = (ayah: Ayah, audioEditionDetails: QuranEdition): string | undefined => {
  if (audioEditionDetails.playbackScope === 'surah' || audioEditionDetails.sourceApi === 'mp3quran.net') {
    return undefined;
  }
  const { sourceApi, reciterIdentifier, identifier } = audioEditionDetails;
  let surahNum = ayah.surah?.number;
  let ayahNum = ayah.numberInSurah;

  if ((!surahNum || !ayahNum) && ayah.number) {
    const resolved = getSurahAndAyahFromGlobalNumber(ayah.number);
    surahNum = resolved.surahNumber;
    ayahNum = resolved.numberInSurah;
  }

  if (!surahNum || !ayahNum) return undefined;

  switch (sourceApi) {
    case 'versebyversequran.com': {
      if (!reciterIdentifier) return undefined;
      const surahNumPad = surahNum.toString().padStart(3, '0');
      const ayahNumPad = ayahNum.toString().padStart(3, '0');
      return `https://everyayah.com/data/${reciterIdentifier}/${surahNumPad}${ayahNumPad}.mp3`;
    }
    case 'islamic-network':
    case 'alquran.cloud': {
      if (ayah.audio) return String(ayah.audio).replace('http://', 'https://');
      const globalNum = ayah.number || getGlobalAyahNumber(surahNum, ayahNum);
      return `https://cdn.islamic.network/quran/audio/128/${identifier}/${globalNum}.mp3`;
    }
    default: {
      const globalNum = ayah.number || getGlobalAyahNumber(surahNum, ayahNum);
      return `https://cdn.islamic.network/quran/audio/128/${identifier || DEFAULT_SECONDARY_AUDIO_EDITION}/${globalNum}.mp3`;
    }
  }
};

export const getBismillahAudioUrl = (audioEditionDetails: QuranEdition): string | undefined => {
  if (audioEditionDetails.playbackScope === 'surah' || audioEditionDetails.sourceApi === 'mp3quran.net') {
    return undefined;
  }
  const { sourceApi, reciterIdentifier, identifier } = audioEditionDetails;
  switch (sourceApi) {
    case 'versebyversequran.com':
      return reciterIdentifier ? `https://everyayah.com/data/${reciterIdentifier}/001001.mp3` : undefined;
    case 'alquran.cloud':
    case 'islamic-network':
      return `https://cdn.islamic.network/quran/audio/128/${identifier}/1.mp3`;
    default:
      return `https://cdn.islamic.network/quran/audio/128/${identifier || DEFAULT_SECONDARY_AUDIO_EDITION}/1.mp3`;
  }
};

export const getSecondaryAudioUrl = (ayah: Ayah, identifier: string): string | undefined => {
  let surahNum = ayah.surah?.number;
  let ayahNum = ayah.numberInSurah;

  if ((!surahNum || !ayahNum) && ayah.number) {
    const resolved = getSurahAndAyahFromGlobalNumber(ayah.number);
    surahNum = resolved.surahNumber;
    ayahNum = resolved.numberInSurah;
  }

  if (!surahNum || !ayahNum) return undefined;
  const globalNum = ayah.number || getGlobalAyahNumber(surahNum, ayahNum);
  return `https://cdn.islamic.network/quran/audio/128/${identifier || DEFAULT_SECONDARY_AUDIO_EDITION}/${globalNum}.mp3`;
};

export const getFallbackAudioUrls = (
  ayah: Ayah,
  audioEditionDetails: QuranEdition,
  primaryUrl?: string
): string[] => {
  const urls: string[] = [];
  const isBismillah = ayah.number === 0 || ayah.numberInSurah === 0;

  let surahNum = isBismillah ? 1 : ayah.surah?.number;
  let ayahNum = isBismillah ? 1 : ayah.numberInSurah;

  if ((!surahNum || !ayahNum) && ayah.number && ayah.number > 0) {
    const resolved = getSurahAndAyahFromGlobalNumber(ayah.number);
    surahNum = resolved.surahNumber;
    ayahNum = resolved.numberInSurah;
  }

  if (!surahNum || !ayahNum) {
    return urls;
  }

  const surahNumPad = surahNum.toString().padStart(3, '0');
  const ayahNumPad = ayahNum.toString().padStart(3, '0');
  const globalNum = isBismillah ? 1 : (ayah.number && ayah.number > 0 ? ayah.number : getGlobalAyahNumber(surahNum, ayahNum));

  // 1. Alternate CDN mirror for the same verse-by-verse reciter
  if (audioEditionDetails.playbackScope !== 'surah' && audioEditionDetails.sourceApi !== 'mp3quran.net') {
    if (audioEditionDetails.sourceApi === 'versebyversequran.com') {
      urls.push(`https://cdn.islamic.network/quran/audio/128/${audioEditionDetails.identifier}/${globalNum}.mp3`);
    } else if (audioEditionDetails.reciterIdentifier) {
      urls.push(`https://everyayah.com/data/${audioEditionDetails.reciterIdentifier}/${surahNumPad}${ayahNumPad}.mp3`);
    }
  }

  // 2. Ready secondary default reciter (Muhammad Ayyub) dual mirrors
  const secondaryReciter = ALL_AUDIO_EDITIONS.find(e => e.identifier === DEFAULT_SECONDARY_AUDIO_EDITION);
  const secondaryReciterId = secondaryReciter?.reciterIdentifier || 'Muhammad_Ayyoub_128kbps';
  urls.push(`https://everyayah.com/data/${secondaryReciterId}/${surahNumPad}${ayahNumPad}.mp3`);
  urls.push(`https://cdn.islamic.network/quran/audio/128/${DEFAULT_SECONDARY_AUDIO_EDITION}/${globalNum}.mp3`);

  const seen = new Set<string>();
  if (primaryUrl) seen.add(primaryUrl);
  return urls.filter((url) => {
    if (!url || seen.has(url)) return false;
    seen.add(url);
    return true;
  });
};
