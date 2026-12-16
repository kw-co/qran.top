import React from 'react';
import type { SurahReference } from '../types';
import type { ResearchData } from '../data/researchData';
import { formatSurahNameForDisplay } from '../utils/text';
import { UnifiedSurahBadge, UnifiedAyahIcon } from './QuranUnifiedBadges';

interface SurahListItemProps {
  surah: SurahReference;
  surahResearch?: ResearchData | null;
}

const SurahListItem: React.FC<SurahListItemProps> = React.memo(({ surah, surahResearch = null }) => {
  const formattedName = formatSurahNameForDisplay(surah.name);

  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    const targetHash = e.currentTarget.getAttribute('href');
    if (targetHash) {
      window.location.hash = targetHash;
    }
  };

  return (
    <li className="relative group">
      <a
        href={`#/surah/${surah.number}`}
        onClick={handleClick}
        className="flex items-center gap-2.5 p-2.5 bg-surface rounded-xl shadow-xs hover:shadow-md hover:bg-surface-hover hover:border-primary/40 transition-all duration-200 cursor-pointer border border-border-subtle h-full"
        aria-label={`سورة ${formattedName} • ترتيبها ${surah.number} • ${surah.numberOfAyahs} آية`}
        title={`سورة ${formattedName} • ترتيبها: ${surah.number} • آياتها: ${surah.numberOfAyahs} آية`}
      >
        <UnifiedSurahBadge surahNumber={surah.number} asSpan size="sm" />
        <div className="flex-grow min-w-0">
          <span className="text-sm sm:text-base text-text-primary font-bold truncate block group-hover:text-primary transition-colors" title={formattedName}>
            {formattedName}
          </span>
          <div className="flex items-center gap-1 text-[11px] text-text-muted mt-0.5">
            <UnifiedAyahIcon className="w-3.5 h-3.5 text-rose-600/85 dark:text-rose-400/85 flex-shrink-0" />
            <span className="font-mono font-semibold tabular-nums">{surah.numberOfAyahs}</span>
            <span>آية</span>
          </div>
          {surahResearch && (
            <span className="text-[10px] text-orange-600 dark:text-orange-400 truncate block mt-0.5" title={surahResearch.bookName}>
              {surahResearch.bookName} - {surahResearch.prophet}
            </span>
          )}
        </div>
      </a>
    </li>
  );
});

SurahListItem.displayName = 'SurahListItem';

export default SurahListItem;
