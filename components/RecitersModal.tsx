import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { ALL_AUDIO_EDITIONS, DEFAULT_PRIMARY_AUDIO_EDITION, DEFAULT_SECONDARY_AUDIO_EDITION } from '../data/audioEditions';
import { useSettingsContext } from '../contexts/SettingsContext';
import { SpeakerWaveIcon, SearchIcon, CheckIcon, XIcon, DownloadIcon } from './icons';
import { audioCacheService, AudioStorageStats } from '../services/audioCacheService';

interface RecitersModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSelectReciter?: (reciterIdentifier: string) => void;
}

const RecitersModal: React.FC<RecitersModalProps> = ({ isOpen, onClose, onSelectReciter }) => {
    const { selectedAudioEdition, setSelectedAudioEdition } = useSettingsContext();
    const [searchQuery, setSearchQuery] = useState('');
    const [stats, setStats] = useState<AudioStorageStats | null>(null);

    useEffect(() => {
        if (!isOpen) return;
        audioCacheService.getStorageStats().then(setStats).catch(() => {});
    }, [isOpen]);

    if (!isOpen) return null;

    const filteredReciters = ALL_AUDIO_EDITIONS.filter(r => 
        r.name.toLowerCase().includes(searchQuery.trim().toLowerCase()) ||
        r.englishName.toLowerCase().includes(searchQuery.trim().toLowerCase())
    );

    const handleSelect = (identifier: string) => {
        setSelectedAudioEdition(identifier);
        if (onSelectReciter) {
            onSelectReciter(identifier);
        }
        onClose();
    };

    const modalContent = (
        <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-[100] animate-fade-in p-3 sm:p-4"
            dir="rtl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="reciters-modal-title"
            onClick={onClose}
        >
            <div
                className="bg-surface rounded-2xl shadow-2xl w-full max-w-md mx-auto p-4 sm:p-5 border border-border-default flex flex-col max-h-[82vh] animate-scale-up text-right"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div className="flex items-center justify-between pb-3 border-b border-border-default flex-shrink-0 gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                            <SpeakerWaveIcon className="w-5 h-5" />
                        </div>
                        <div className="text-right min-w-0">
                            <h2 id="reciters-modal-title" className="text-base sm:text-lg font-bold text-text-primary leading-tight">
                                قائمة الأئمة والقراء
                            </h2>
                            <p className="text-[11px] text-text-muted mt-0.5 truncate">
                                اختر القارئ المفضل للاستماع للتلاوة
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="w-8 h-8 rounded-full hover:bg-surface-subtle text-text-muted hover:text-text-primary transition-colors cursor-pointer flex items-center justify-center shrink-0"
                        aria-label="إغلاق"
                    >
                        <XIcon className="w-4 h-4" />
                    </button>
                </div>

                {/* Search Bar */}
                <div className="py-2.5 flex-shrink-0">
                    <div className="relative">
                        <SearchIcon className="w-4 h-4 text-text-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                            id="reciter-search-input"
                            name="reciterSearch"
                            aria-label="البحث عن القارئ"
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="ابحث عن إمام أو قارئ..."
                            className="w-full pr-9 pl-3 py-2 bg-surface-subtle border border-border-default rounded-xl text-xs sm:text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all text-right"
                        />
                    </div>
                </div>

                {/* Reciter List */}
                <div className="overflow-y-auto space-y-1.5 pr-0.5 my-1 flex-1 min-h-[180px]">
                    {filteredReciters.length === 0 ? (
                        <div className="text-center py-8 text-text-muted text-xs">
                            لم يتم العثور على قارئ بهذا الاسم
                        </div>
                    ) : (
                        filteredReciters.map((reciter) => {
                            const isSelected = selectedAudioEdition === reciter.identifier;
                            const isPrimaryDefault = reciter.identifier === DEFAULT_PRIMARY_AUDIO_EDITION;
                            const isSecondaryDefault = reciter.identifier === DEFAULT_SECONDARY_AUDIO_EDITION;
                            const cachedCount = stats?.byReciter[reciter.identifier]?.completedSurahsCount || 0;
                            return (
                                <button
                                    key={reciter.identifier}
                                    type="button"
                                    onClick={() => handleSelect(reciter.identifier)}
                                    className={`w-full px-3 py-2.5 rounded-xl border text-right transition-all flex items-center justify-between gap-2 cursor-pointer ${
                                        isSelected
                                            ? 'bg-primary/10 border-primary text-primary font-bold shadow-2xs'
                                            : 'bg-surface-subtle/70 border-border-default/60 hover:bg-surface-hover hover:border-primary/40 text-text-primary'
                                    }`}
                                >
                                    <div className="flex items-center gap-2 min-w-0 flex-wrap">
                                        <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                                            isSelected ? 'bg-primary text-white' : 'bg-surface text-primary/80 border border-border-default'
                                        }`}>
                                            <SpeakerWaveIcon className="w-3.5 h-3.5" />
                                        </div>
                                        <div className="min-w-0">
                                            <div className="text-xs sm:text-sm font-bold truncate">{reciter.name}</div>
                                            <div className="text-[10px] text-text-muted flex items-center gap-1.5 flex-wrap">
                                                <span>
                                                    {isPrimaryDefault
                                                        ? 'الافتراضي'
                                                        : isSecondaryDefault
                                                        ? 'البديل'
                                                        : reciter.playbackScope === 'surah'
                                                        ? 'سورة كاملة'
                                                        : 'آية بآية'}
                                                </span>
                                                {cachedCount > 0 && (
                                                    <>
                                                        <span>·</span>
                                                        <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                                                            {cachedCount >= 114 ? 'محفوظ بالكامل' : `محفوظ ${cachedCount} سورة`}
                                                        </span>
                                                    </>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                    {isSelected && (
                                        <div className="w-5 h-5 rounded-full bg-primary text-white flex items-center justify-center flex-shrink-0">
                                            <CheckIcon className="w-3.5 h-3.5" />
                                        </div>
                                    )}
                                </button>
                            );
                        })
                    )}
                </div>

                {/* Footer */}
                <div className="pt-2.5 border-t border-border-default flex-shrink-0 flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => {
                            onClose();
                            window.location.hash = '#/settings?tab=audio';
                        }}
                        className="flex-1 py-2 px-3 rounded-xl bg-primary/10 hover:bg-primary/20 text-primary font-bold text-xs transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                    >
                        <DownloadIcon className="w-3.5 h-3.5" />
                        <span>إدارة التحميل بدون إنترنت</span>
                    </button>
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-4 py-2 rounded-xl bg-surface-subtle border border-border-default font-semibold text-xs text-text-secondary hover:bg-surface-hover transition-colors cursor-pointer"
                    >
                        إغلاق
                    </button>
                </div>
            </div>
        </div>
    );

    return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};

export default RecitersModal;
