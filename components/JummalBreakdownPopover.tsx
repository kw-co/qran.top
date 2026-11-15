import React, { useRef, useState, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import type { JummalMethod } from '../types';
import { calculateWordJummal, calculateAyahJummal } from '../utils/jummalEngine';
import { ClearIcon, CopyIcon, CheckIcon } from './icons';

export type JummalBreakdownTarget =
    | {
          mode: 'word';
          word: string;
          surahNumber: number;
          surahName: string;
          ayahNumberInSurah: number;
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

    if (target.mode === 'word') {
        const analysis = calculateWordJummal(target.word, jummalMethod);
        const easternTotal = calculateWordJummal(target.word, 'eastern').total;
        const westernTotal = calculateWordJummal(target.word, 'western').total;

        const handleCopyWordJummal = () => {
            const breakdownStr = analysis.letters.map((l) => `${l.originalChar}(${l.value})`).join(' + ');
            const textToCopy = `﴿${target.word}﴾ (${target.surahName}: ${target.ayahNumberInSurah})\nحساب الجُمَّل (${isEastern ? 'الشرقي' : 'الغربي'}): ${analysis.total}\nتفكيك الحروف: ${breakdownStr} = ${analysis.total}`;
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

                {/* Method Quick Switcher */}
                <div className="grid grid-cols-2 gap-1.5 mb-2.5 bg-surface-subtle p-1 rounded-xl border border-border-default/60 text-xs">
                    <button
                        type="button"
                        onClick={() => onChangeMethod('eastern')}
                        className={`py-1 px-2 rounded-lg font-bold transition-all cursor-pointer flex items-center justify-between ${
                            isEastern
                                ? 'bg-emerald-600 text-white shadow-xs'
                                : 'text-text-secondary hover:text-text-primary'
                        }`}
                    >
                        <span>شرقي</span>
                        <span className="font-mono text-[11px]">{easternTotal}</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => onChangeMethod('western')}
                        className={`py-1 px-2 rounded-lg font-bold transition-all cursor-pointer flex items-center justify-between ${
                            !isEastern
                                ? 'bg-amber-600 text-white shadow-xs'
                                : 'text-text-secondary hover:text-text-primary'
                        }`}
                    >
                        <span>غربي</span>
                        <span className="font-mono text-[11px]">{westernTotal}</span>
                    </button>
                </div>

                {/* Letter-by-letter breakdown */}
                <div className="bg-surface-subtle/70 border border-border-default rounded-xl p-2.5 mb-2.5">
                    <div className="text-[11px] text-text-muted mb-1.5 flex items-center justify-between">
                        <span>تفكيك الحروف ({analysis.letterCount} أحرف):</span>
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

                {/* Footer stats & copy */}
                <div className="flex items-center justify-between text-[11px] text-text-muted pt-1">
                    <span>
                        الجذر الرقمي: <strong className="font-mono text-text-primary">{analysis.digitalRoot}</strong>
                    </span>
                    <button
                        type="button"
                        onClick={handleCopyWordJummal}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-primary/10 hover:bg-primary/20 text-primary font-bold transition-colors cursor-pointer"
                    >
                        {copied ? <CheckIcon className="w-3.5 h-3.5 text-emerald-500" /> : <CopyIcon className="w-3.5 h-3.5" />}
                        <span>{copied ? 'تم النسخ' : 'نسخ التفكيك'}</span>
                    </button>
                </div>
            </div>,
            document.body
        );
    }

    // Mode: 'ayah'
    const ayahAnalysis = calculateAyahJummal(target.ayahText, jummalMethod);
    const easternAyahTotal = calculateAyahJummal(target.ayahText, 'eastern').total;
    const westernAyahTotal = calculateAyahJummal(target.ayahText, 'western').total;

    const handleCopyAyahJummal = () => {
        const wordsStr = ayahAnalysis.words.map((w) => `${w.word} (${w.total})`).join(' + ');
        const textToCopy = `﴿${target.ayahText}﴾ [${target.surahName}: ${target.ayahNumberInSurah}]\nالمجموع الكامل للآية (${isEastern ? 'الجُمَّل الشرقي' : 'الجُمَّل الغربي'}): ${ayahAnalysis.total}\nعدد الكلمات: ${ayahAnalysis.wordCount} | عدد الحروف: ${ayahAnalysis.letterCount}\nتفصيل الكلمات: ${wordsStr} = ${ayahAnalysis.total}`;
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

            {/* Method Switcher */}
            <div className="grid grid-cols-2 gap-1.5 mb-2.5 bg-surface-subtle p-1 rounded-xl border border-border-default/60 text-xs">
                <button
                    type="button"
                    onClick={() => onChangeMethod('eastern')}
                    className={`py-1.5 px-2.5 rounded-lg font-bold transition-all cursor-pointer flex items-center justify-between ${
                        isEastern
                            ? 'bg-emerald-600 text-white shadow-xs'
                            : 'text-text-secondary hover:text-text-primary'
                    }`}
                >
                    <span>الجُمَّل الشرقي</span>
                    <span className="font-mono text-xs">{easternAyahTotal}</span>
                </button>
                <button
                    type="button"
                    onClick={() => onChangeMethod('western')}
                    className={`py-1.5 px-2.5 rounded-lg font-bold transition-all cursor-pointer flex items-center justify-between ${
                        !isEastern
                            ? 'bg-amber-600 text-white shadow-xs'
                            : 'text-text-secondary hover:text-text-primary'
                    }`}
                >
                    <span>الجُمَّل الغربي</span>
                    <span className="font-mono text-xs">{westernAyahTotal}</span>
                </button>
            </div>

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
                    <div className="text-xs font-bold font-mono text-text-primary mt-0.5">
                        {ayahAnalysis.wordCount} ك • {ayahAnalysis.letterCount} ح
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
                        <span className="text-[10px] font-mono font-bold text-emerald-600 dark:text-emerald-400">
                            {w.total}
                        </span>
                    </div>
                ))}
            </div>

            {/* Copy Action */}
            <button
                type="button"
                onClick={handleCopyAyahJummal}
                className="w-full py-2 px-3 rounded-xl bg-primary text-white hover:bg-primary/90 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-xs"
            >
                {copied ? <CheckIcon className="w-4 h-4" /> : <CopyIcon className="w-4 h-4" />}
                <span>{copied ? 'تم نسخ الآية مع حساب الجُمَّل!' : 'نسخ الآية مع تفصيل الجُمَّل'}</span>
            </button>
        </div>,
        document.body
    );
};

export default JummalBreakdownPopover;
