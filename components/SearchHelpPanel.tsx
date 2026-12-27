import React, { useEffect } from 'react';
import { NATURAL_SEARCH_CATEGORIES } from '../utils/naturalSearch';
import { SearchIcon } from './icons';

interface SearchHelpPanelProps {
    isOpen: boolean;
    onClose: () => void;
    onSelectExample: (query: string) => void;
}

const SearchHelpPanel: React.FC<SearchHelpPanelProps> = ({ isOpen, onClose, onSelectExample }) => {
    useEffect(() => {
        if (!isOpen) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        document.addEventListener('keydown', onKeyDown);
        return () => document.removeEventListener('keydown', onKeyDown);
    }, [isOpen, onClose]);

    if (!isOpen) return null;

    const handlePick = (q: string) => {
        onClose();
        onSelectExample(q);
    };

    const content = (
        <div dir="rtl" className="flex flex-col max-h-[75vh] sm:max-h-[420px]">
            <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-border-subtle bg-surface sticky top-0 z-10">
                <div className="min-w-0">
                    <h3 className="text-sm font-bold text-text-primary">اختصارات البحث السريعة</h3>
                    <p className="text-[11px] text-text-muted mt-0.5">اكتب بعبارات عربية عادية — اضغط على أي مثال للتجربة</p>
                </div>
                <button
                    type="button"
                    onClick={onClose}
                    className="w-8 h-8 flex items-center justify-center rounded-lg text-text-muted hover:text-text-primary hover:bg-surface-hover transition-colors shrink-0 cursor-pointer"
                    aria-label="إغلاق"
                >
                    <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor">
                        <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
                    </svg>
                </button>
            </div>

            <div className="overflow-y-auto px-3 py-2.5 space-y-3">
                {NATURAL_SEARCH_CATEGORIES.map((category) => (
                    <section key={category.id} className="space-y-1">
                        <div className="px-1.5 text-[11px] font-bold text-text-secondary">
                            {category.title}
                        </div>
                        <div className="divide-y divide-border-subtle/70 rounded-xl border border-border-default/70 bg-surface-subtle/40 overflow-hidden">
                            {category.examples.slice(0, 2).map((example) => (
                                <button
                                    key={example.query}
                                    type="button"
                                    onClick={() => handlePick(example.query)}
                                    className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-2 text-right hover:bg-surface-hover transition-colors cursor-pointer"
                                >
                                    <div className="min-w-0">
                                        <div className="text-xs sm:text-[13px] font-bold text-text-primary truncate">
                                            {example.query}
                                        </div>
                                        <div className="text-[11px] text-text-muted truncate">
                                            {example.description}
                                        </div>
                                    </div>
                                    <span className="shrink-0 inline-flex items-center gap-1 text-[11px] font-semibold text-primary">
                                        <SearchIcon className="w-3.5 h-3.5" />
                                        <span className="hidden sm:inline">جرّب</span>
                                    </span>
                                </button>
                            ))}
                        </div>
                    </section>
                ))}
            </div>

            <div className="px-4 py-2.5 border-t border-border-subtle bg-surface-subtle/50 flex items-center justify-between gap-2">
                <span className="text-[11px] text-text-muted">المزيد من الأمثلة والتفاصيل</span>
                <a
                    href="#/manual"
                    onClick={onClose}
                    className="text-xs font-bold text-primary hover:underline whitespace-nowrap"
                >
                    فتح دليل البحث الكامل
                </a>
            </div>
        </div>
    );

    return (
        <>
            {/* Mobile bottom sheet */}
            <div className="sm:hidden fixed inset-0 z-50 flex items-end" role="dialog" aria-modal="true" aria-label="اختصارات البحث">
                <div className="fixed inset-0 bg-black/50 backdrop-blur-[1px]" onClick={onClose} />
                <div className="relative w-full bg-surface rounded-t-2xl border-t border-border-default shadow-2xl overflow-hidden pb-[env(safe-area-inset-bottom)]">
                    <div className="w-10 h-1 rounded-full bg-border-default mx-auto mt-2.5 mb-0.5" />
                    {content}
                </div>
            </div>

            {/* Desktop anchored popover */}
            <div
                className="hidden sm:block absolute top-full left-0 right-0 mt-2 bg-surface border border-border-default rounded-2xl shadow-xl z-50 overflow-hidden"
                role="dialog"
                aria-label="اختصارات البحث"
            >
                {content}
            </div>
        </>
    );
};

export default SearchHelpPanel;
