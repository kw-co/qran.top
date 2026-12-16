import React from 'react';

// Common Arabic diacritic codepoints:
// \u064B: Fathatan, \u064C: Dammatan, \u064D: Kasratan,
// \u064E: Fatha, \u064F: Damma, \u0650: Kasra,
// \u0651: Shadda, \u0652: Sukun, \u0670: Dagger Alif
// Quranic marks: \u0653: Maddah, \u0654: Hamza Above, \u0655: Hamza Below, \u06E1: Quranic Sukun (small head of khah)
export const ARABIC_DIACRITICS_REGEX = /[\u0610-\u061A\u064B-\u0655\u0670\u06D6-\u06ED\u08D3-\u08FF]/g;

interface FormattedDiacriticWordProps {
    word: string;
    isActive?: boolean;
    className?: string;
    fontSizeClass?: string;
    useUthmaniFont?: boolean;
}

const UTHMANI_SCRIPT_MARK_REGEX = /[\u0670\u0671\u06DF-\u06ED\u08F0-\u08F2]/;

/**
 * FormattedDiacriticWord:
 * Renders an Arabic word with high typographic contrast in the distinct UI font (Tajawal),
 * and automatically switches to the Uthmani Mushaf font when displaying Uthmani script forms
 * (such as Dagger-Alif words like ٱلرَّحۡمَـٰنِ / عِمۡرَٰنَ) so every mark renders crisply.
 */
export const FormattedDiacriticWord: React.FC<FormattedDiacriticWordProps> = ({
    word,
    isActive = false,
    className = '',
    fontSizeClass = 'text-xl sm:text-2xl',
    useUthmaniFont = false,
}) => {
    const shouldUseUthmani = useUthmaniFont || UTHMANI_SCRIPT_MARK_REGEX.test(word);
    return (
        <span
            className={`${shouldUseUthmani ? 'font-uthmani' : 'quran-diacritic-word'} ${fontSizeClass} tracking-wide font-normal select-none ${
                isActive ? 'text-white' : 'text-text-primary'
            } ${className}`}
            style={
                shouldUseUthmani
                    ? undefined
                    : { fontFamily: "'Tajawal', system-ui, -apple-system, sans-serif" }
            }
            dir="rtl"
        >
            {word}
        </span>
    );
};

export default FormattedDiacriticWord;
