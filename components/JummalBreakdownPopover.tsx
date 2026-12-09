import React, { useRef, useState, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import type { JummalMethod } from '../types';
import {
    calculateWordJummal,
    calculateAyahJummal,
    resolveJummalDirection,
    ZAYTOUNA_PIVOT_SURAH,
    ZAYTOUNA_PIVOT_AYAH,
} from '../utils/jummalEngine';
import { ClearIcon, CopyIcon, CheckIcon, SearchIcon } from './icons';

export type JummalBreakdownTarget =
    | {
          mode: 'word';
          word: string;
          surahNumber: number;
          surahName: string;
          ayahNumberInSurah: number;
          wordIndex?: number;
          zaytounaWordIndex?: number;
          triggerElement: HTMLElement;
      }
    | {
          mode: 'ayah';
          ayahText: string;
          surahNumber: number;
          surahName: string;
          ayahNumberInSurah: number;
          triggerElement: HTMLElement;
      };

interface JummalBreakdownPopoverProps {
    target: JummalBreakdownTarget;
    jummalMethod: JummalMethod;
    onChangeMethod: (method: JummalMethod) => void;
    onClose: () => void;
}

const JummalBreakdownPopover: React.FC<JummalBreakdownPopoverProps> = ({
    target,
    jummalMethod,
    onChangeMethod,
    onClose,
}) => {
    const popoverRef = useRef<HTMLDivElement>(null);
    const [style, setStyle] = useState<React.CSSProperties>({ opacity: 0, pointerEvents: 'none' });
    const [copied, setCopied] = useState(false);

    useLayoutEffect(() => {
        if (popoverRef.current && target.triggerElement) {
            const popover = popoverRef.current;
            const triggerRect = target.triggerElement.getBoundingClientRect();
            const popoverWidth = popover.offsetWidth;
            const popoverHeight = popover.offsetHeight;
            const viewportWidth = window.innerWidth;
            const margin = 10;

            let left = triggerRect.left + window.scrollX + triggerRect.width / 2 - popoverWidth / 2;
            if (left < margin) {
                left = margin;
            } else if (left + popoverWidth > viewportWidth - margin) {
                left = viewportWidth - popoverWidth - margin;
            }

            let top = triggerRect.top + window.scrollY - popoverHeight - margin;
            if (top < window.scrollY + margin) {
                top = triggerRect.bottom + window.scrollY + margin;
            }

            setStyle({
                position: 'absolute',
                top: `${top}px`,
                left: `${left}px`,
                opacity: 1,
                pointerEvents: 'auto',
            });
        }
    }, [target, jummalMethod]);

    const isEastern = jummalMethod === 'eastern';
    const isWestern = jummalMethod === 'western';
    const isZaytouna = jummalMethod === 'zaytouna';

    const getMethodDisplayLabel = (m: JummalMethod) =>
        m === 'zaytouna' ? 'زيتونة' : m === 'eastern' ? 'الشرقي' : 'الغربي';

    if (target.mode === 'word') {
        const wordCtx = {
            surahNumber: target.surahNumber,
            ayahNumberInSurah: target.ayahNumberInSurah,
            wordIndex: target.wordIndex,
            zaytounaWordIndex: target.zaytounaWordIndex,
        };
        const analysis = calculateWordJummal(target.word, jummalMethod, wordCtx);
        const easternTotal = calculateWordJummal(target.word, 'eastern').total;
        const westernTotal = calculateWordJummal(target.word, 'western').total;
        const zaytounaDir = resolveJummalDirection('zaytouna', wordCtx);
        const zaytounaTotal = zaytounaDir === 'western' ? westernTotal : easternTotal;

        const handleCopyWordJummal = () => {
            const breakdownStr = analysis.letters.map((l) => `${l.originalChar}(${l.value})`).join(' + ');
            const dirDetail = isZaytouna ? `زيتونة - ${zaytounaDir === 'eastern' ? 'شرقي' : 'غربي'}` : getMethodDisplayLabel(jummalMethod);
            const textToCopy = `﴿${target.word}﴾ (${target.surahName}: ${target.ayahNumberInSurah})\nحساب الجُمَّل (${dirDetail}): ${analysis.total}\nتفكيك الحروف: ${breakdownStr} = ${analysis.total}`;
            navigator.clipboard.writeText(textToCopy).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1800);
            });
        };

        return createPortal(
            <div
                ref={popoverRef}
                style={style}
                dir="rtl"
                className="z-50 bg-surface rounded-2xl shadow-xl border border-emerald-500/35 p-3 w-72 sm:w-80 animate-fade-in text-text-primary backdrop-blur-md"
                role="dialog"
                aria-label={`تفكيك جُمَّل الكلمة: ${target.word}`}
            >
                {/* Header */}
                <div className="flex items-center justify-between pb-2 mb-2.5 border-b border-border-default">
                    <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-bold text-emerald-700 dark:text-emerald-300 text-lg font-quran-title truncate">
                            ﴿{target.word}﴾
                        </span>
                        <span className="text-[10px] text-text-muted bg-surface-subtle px-2 py-0.5 rounded-full font-mono shrink-0">
                            {target.surahName}:{target.ayahNumberInSurah}
                        </span>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="text-text-muted hover:text-text-primary p-1 rounded-full hover:bg-surface-hover transition-colors cursor-pointer"
                        title="إغلاق"
                    >
                        <ClearIcon className="w-4 h-4" />
                    </button>
                </div>

                {/* Method Quick Switcher (Eastern / Western / Zaytouna) */}
                <div className="grid grid-cols-3 gap-1 mb-2.5 bg-surface-subtle p-1 rounded-xl border border-border-default/60 text-[11px]">
                    <button
                        type="button"
                        onClick={() => onChangeMethod('eastern')}
                        className={`py-1 px-1.5 rounded-lg font-bold transition-all cursor-pointer flex items-center justify-between gap-1 ${
                            isEastern
                                ? 'bg-emerald-600 text-white shadow-xs'
                                : 'text-text-secondary hover:text-text-primary'
                        }`}
                    >
                        <span>شرقي</span>
                        <span className="font-mono text-[10px]">{easternTotal}</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => onChangeMethod('western')}
                        className={`py-1 px-1.5 rounded-lg font-bold transition-all cursor-pointer flex items-center justify-between gap-1 ${
                            isWestern
                                ? 'bg-amber-600 text-white shadow-xs'
                                : 'text-text-secondary hover:text-text-primary'
                        }`}
                    >
                        <span>غربي</span>
                        <span className="font-mono text-[10px]">{westernTotal}</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => onChangeMethod('zaytouna')}
                        className={`py-1 px-1.5 rounded-lg font-bold transition-all cursor-pointer flex items-center justify-between gap-1 ${
                            isZaytouna
                                ? 'bg-teal-600 text-white shadow-xs'
                                : 'text-text-secondary hover:text-text-primary'
                        }`}
                        title="شرقي قبل النور 24:35 وغربي بعدها"
                    >
                        <span>🫒 زيتونة</span>
                        <span className="font-mono text-[10px]">{zaytounaTotal}</span>
                    </button>
                </div>

                {isZaytouna && (
                    <div className="mb-2 px-2.5 py-1 rounded-lg bg-teal-500/10 border border-teal-500/25 text-[11px] font-bold text-teal-700 dark:text-teal-300 text-center">
                        🫒 زيتونة ➔ يُحسب هنا بال{zaytounaDir === 'eastern' ? 'شرقي' : 'غربي'}
                    </div>
                )}

                {/* Letter-by-letter breakdown */}
                <div className="bg-surface-subtle/70 border border-border-default rounded-xl p-2.5 mb-2.5">
                    <div className="text-[11px] text-text-muted mb-1.5 flex items-center justify-between">
                        <button
                            type="button"
                            onClick={() => {
                                if (analysis.letterCount > 0) {
                                    onClose();
                                    window.location.hash = `#/search/number/${analysis.letterCount}?stat=letters&jscope=word`;
                                }
                            }}
                            className="hover:text-sky-600 dark:hover:text-sky-400 transition-colors cursor-pointer"
                            title={`البحث عن الكلمات التي عدد حروفها ${analysis.letterCount} بالرسم العثماني`}
                        >
                            تفكيك الحروف (<span className="font-mono font-bold text-sky-600 dark:text-sky-400 underline decoration-dotted">{analysis.letterCount}</span> أحرف):
                        </button>
                        <span className="font-mono font-bold text-emerald-700 dark:text-emerald-300">
                            المجموع = {analysis.total}
                        </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-1.5">
                        {analysis.letters.map((item, idx) => (
                            <React.Fragment key={idx}>
                                <div className="inline-flex flex-col items-center px-2 py-1 rounded-lg bg-surface border border-border-default shadow-2xs min-w-[34px]">
                                    <span className="font-quran-title text-base font-bold text-text-primary leading-tight">
                                        {item.originalChar}
                                    </span>
                                    <span className="text-[10px] font-mono font-bold text-emerald-600 dark:text-emerald-400">
                                        {item.value}
                                    </span>
                                </div>
                                {idx < analysis.letters.length - 1 && (
                                    <span className="text-text-muted text-xs font-bold">+</span>
                                )}
                            </React.Fragment>
                        ))}
                    </div>
                </div>

                {/* Footer stats, search & copy */}
                <div className="flex items-center justify-between gap-1.5 text-[11px] text-text-muted pt-1">
                    <span>
                        الجذر الرقمي: <strong className="font-mono text-text-primary">{analysis.digitalRoot}</strong>
                    </span>
                    <div className="flex items-center gap-1.5">
                        <button
                            type="button"
                            onClick={() => {
                                onClose();
                                window.location.hash = `#/search/number/${analysis.total}?jummal=${jummalMethod}&jscope=word`;
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-bold transition-colors cursor-pointer"
                            title={`البحث عن الكلمات التي قيمتها ${analysis.total}`}
                        >
                            <SearchIcon className="w-3 h-3" />
                            <span>بحث</span>
                        </button>
                        <button
                            type="button"
                            onClick={handleCopyWordJummal}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-primary/10 hover:bg-primary/20 text-primary font-bold transition-colors cursor-pointer"
                        >
                            {copied ? <CheckIcon className="w-3.5 h-3.5 text-emerald-500" /> : <CopyIcon className="w-3.5 h-3.5" />}
                            <span>{copied ? 'تم النسخ' : 'نسخ'}</span>
                        </button>
                    </div>
                </div>
            </div>,
            document.body
        );
    }

    // Mode: 'ayah'
    const ayahCtx = {
        surahNumber: target.surahNumber,
        ayahNumberInSurah: target.ayahNumberInSurah,
    };
    const ayahAnalysis = calculateAyahJummal(target.ayahText, jummalMethod, ayahCtx);
    const easternAyahTotal = calculateAyahJummal(target.ayahText, 'eastern').total;
    const westernAyahTotal = calculateAyahJummal(target.ayahText, 'western').total;
    const zaytounaAyahTotal = calculateAyahJummal(target.ayahText, 'zaytouna', ayahCtx).total;
    const isPivotAyah =
        target.surahNumber === ZAYTOUNA_PIVOT_SURAH &&
        target.ayahNumberInSurah === ZAYTOUNA_PIVOT_AYAH;
    const ayahZaytounaDir = resolveJummalDirection('zaytouna', ayahCtx);

    const handleCopyAyahJummal = () => {
        const wordsStr = ayahAnalysis.words.map((w) => `${w.word} (${w.total})`).join(' + ');
        const modeDesc = isZaytouna
            ? isPivotAyah
                ? 'زيتونة: شرقي قبل كلمة زيتونة وغربي منها فما بعد'
                : `زيتونة - ${ayahZaytounaDir === 'eastern' ? 'شرقي' : 'غربي'}`
            : `الجُمَّل ${getMethodDisplayLabel(jummalMethod)}`;
        const textToCopy = `﴿${target.ayahText}﴾ [${target.surahName}: ${target.ayahNumberInSurah}]\nالمجموع الكامل للآية (${modeDesc}): ${ayahAnalysis.total}\nعدد الكلمات: ${ayahAnalysis.wordCount} | عدد الحروف: ${ayahAnalysis.letterCount}\nتفصيل الكلمات: ${wordsStr} = ${ayahAnalysis.total}`;
        navigator.clipboard.writeText(textToCopy).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
        });
    };

    return createPortal(
        <div
            ref={popoverRef}
            style={style}
            dir="rtl"
            className="z-50 bg-surface rounded-2xl shadow-xl border border-amber-500/40 p-3.5 w-80 sm:w-96 animate-fade-in text-text-primary backdrop-blur-md"
            role="dialog"
            aria-label={`مجموع جُمَّل الآية ${target.ayahNumberInSurah}`}
        >
            {/* Header */}
            <div className="flex items-center justify-between pb-2 mb-2.5 border-b border-border-default">
                <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-800 dark:text-amber-300 font-bold text-xs border border-amber-500/30">
                        الآية ﴿{target.ayahNumberInSurah}﴾
                    </span>
                    <span className="text-xs font-bold text-text-secondary truncate">
                        {target.surahName}
                    </span>
                </div>
                <button
                    type="button"
                    onClick={onClose}
                    className="text-text-muted hover:text-text-primary p-1 rounded-full hover:bg-surface-hover transition-colors cursor-pointer"
                    title="إغلاق"
                >
                    <ClearIcon className="w-4 h-4" />
                </button>
            </div>

            {/* Method Switcher (Eastern / Western / Zaytouna) */}
            <div className="grid grid-cols-3 gap-1 mb-2.5 bg-surface-subtle p-1 rounded-xl border border-border-default/60 text-[11px]">
                <button
                    type="button"
                    onClick={() => onChangeMethod('eastern')}
                    className={`py-1.5 px-1.5 rounded-lg font-bold transition-all cursor-pointer flex items-center justify-between gap-1 ${
                        isEastern
                            ? 'bg-emerald-600 text-white shadow-xs'
                            : 'text-text-secondary hover:text-text-primary'
                    }`}
                >
                    <span>شرقي</span>
                    <span className="font-mono text-[10px]">{easternAyahTotal}</span>
                </button>
                <button
                    type="button"
                    onClick={() => onChangeMethod('western')}
                    className={`py-1.5 px-1.5 rounded-lg font-bold transition-all cursor-pointer flex items-center justify-between gap-1 ${
                        isWestern
                            ? 'bg-amber-600 text-white shadow-xs'
                            : 'text-text-secondary hover:text-text-primary'
                    }`}
                >
                    <span>غربي</span>
                    <span className="font-mono text-[10px]">{westernAyahTotal}</span>
                </button>
                <button
                    type="button"
                    onClick={() => onChangeMethod('zaytouna')}
                    className={`py-1.5 px-1.5 rounded-lg font-bold transition-all cursor-pointer flex items-center justify-between gap-1 ${
                        isZaytouna
                            ? 'bg-teal-600 text-white shadow-xs'
                            : 'text-text-secondary hover:text-text-primary'
                    }`}
                    title="شرقي قبل النور 24:35 وغربي بعدها"
                >
                    <span>🫒 زيتونة</span>
                    <span className="font-mono text-[10px]">{zaytounaAyahTotal}</span>
                </button>
            </div>

            {isZaytouna && (
                <div className="mb-2 px-2.5 py-1 rounded-lg bg-teal-500/10 border border-teal-500/25 text-[11px] font-bold text-teal-700 dark:text-teal-300 text-center">
                    {isPivotAyah
                        ? '🫒 آية الفصل: ما قبل «زَيْتُونَةٍ» شرقي وما بعدها غربي'
                        : `🫒 زيتونة ➔ يُحسب هنا بال${ayahZaytounaDir === 'eastern' ? 'شرقي' : 'غربي'}`}
                </div>
            )}

            {/* Summary KPIs */}
            <div className="grid grid-cols-3 gap-2 mb-2.5 text-center">
                <div className="p-2 rounded-xl bg-amber-500/10 border border-amber-500/25">
                    <div className="text-[10px] text-text-muted">مجموع الآية</div>
                    <div className="text-base font-extrabold font-mono text-amber-700 dark:text-amber-300">
                        {ayahAnalysis.total}
                    </div>
                </div>
                <div className="p-2 rounded-xl bg-surface-subtle border border-border-default">
                    <div className="text-[10px] text-text-muted">الكلمات / الحروف</div>
                    <div className="text-xs font-bold font-mono text-text-primary mt-0.5 flex items-center justify-center gap-1">
                        <button
                            type="button"
                            onClick={() => {
                                if (ayahAnalysis.wordCount > 0) {
                                    onClose();
                                    window.location.hash = `#/search/number/${ayahAnalysis.wordCount}?stat=words`;
                                }
                            }}
                            className="hover:text-amber-600 dark:hover:text-amber-400 underline decoration-dotted cursor-pointer"
                            title={`البحث عن الآيات التي عدد كلماتها ${ayahAnalysis.wordCount}`}
                        >
                            {ayahAnalysis.wordCount} ك
                        </button>
                        <span>•</span>
                        <button
                            type="button"
                            onClick={() => {
                                if (ayahAnalysis.letterCount > 0) {
                                    onClose();
                                    window.location.hash = `#/search/number/${ayahAnalysis.letterCount}?stat=letters&jscope=ayah`;
                                }
                            }}
                            className="hover:text-sky-600 dark:hover:text-sky-400 underline decoration-dotted cursor-pointer"
                            title={`البحث عن الآيات التي عدد حروفها ${ayahAnalysis.letterCount}`}
                        >
                            {ayahAnalysis.letterCount} ح
                        </button>
                    </div>
                </div>
                <div className="p-2 rounded-xl bg-surface-subtle border border-border-default">
                    <div className="text-[10px] text-text-muted">الجذر الرقمي</div>
                    <div className="text-base font-extrabold font-mono text-emerald-600 dark:text-emerald-400">
                        {ayahAnalysis.digitalRoot}
                    </div>
                </div>
            </div>

            {/* Word-by-word mini breakdown */}
            <div className="max-h-36 overflow-y-auto bg-surface-subtle/60 border border-border-default rounded-xl p-2 mb-2.5 flex flex-wrap items-center justify-center gap-1.5">
                {ayahAnalysis.words.map((w, idx) => (
                    <div
                        key={idx}
                        className="inline-flex flex-col items-center px-2 py-1 rounded-lg bg-surface border border-border-default text-center"
                    >
                        <span className="font-quran-title text-sm text-text-primary leading-tight">{w.word}</span>
                        <span className={`text-[10px] font-mono font-bold ${
                            isZaytouna && isPivotAyah
                                ? (w.effectiveMethod === 'western' ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400')
                                : 'text-emerald-600 dark:text-emerald-400'
                        }`}>
                            {w.total}
                            {isZaytouna && isPivotAyah && (
                                <span className="mr-0.5 text-[9px] opacity-80">
                                    {w.effectiveMethod === 'western' ? 'غ' : 'ش'}
                                </span>
                            )}
                        </span>
                    </div>
                ))}
            </div>

            {/* Copy & Search Actions */}
            <div className="flex items-center gap-2">
                <button
                    type="button"
                    onClick={() => {
                        onClose();
                        window.location.hash = `#/search/number/${ayahAnalysis.total}?jummal=${jummalMethod}&jscope=ayah`;
                    }}
                    className="py-2 px-3 rounded-xl bg-surface-subtle hover:bg-surface-hover text-text-primary border border-border-default font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0"
                    title={`البحث عن الآيات التي مجموعها ${ayahAnalysis.total}`}
                >
                    <SearchIcon className="w-3.5 h-3.5" />
                    <span>آيات = {ayahAnalysis.total}</span>
                </button>
                <button
                    type="button"
                    onClick={handleCopyAyahJummal}
                    className="flex-1 py-2 px-3 rounded-xl bg-primary text-white hover:bg-primary/90 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-xs"
                >
                    {copied ? <CheckIcon className="w-4 h-4" /> : <CopyIcon className="w-4 h-4" />}
                    <span>{copied ? 'تم النسخ!' : 'نسخ الآية والتفصيل'}</span>
                </button>
            </div>
        </div>,
        document.body
    );
};

export default JummalBreakdownPopover;
