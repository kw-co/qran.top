import React, { useState, useEffect } from 'react';
import { BookOpenIcon, SpeakerWaveIcon, SunIcon, FolderIcon, SparklesIcon } from './icons';
import ReadingSettings from './settings/ReadingSettings';
import AppearanceSettings from './settings/AppearanceSettings';
import AudioSettings from './settings/AudioSettings';
import DataAndFilesSettings from './settings/DataAndFilesSettings';
import AiSearchSettings from './settings/AiSearchSettings';

interface SettingsViewProps {
    onExportNotebook: () => Promise<string>;
    onImportNotebook: (code: string) => Promise<void>;
}

type MainTab = 'reading' | 'appearance' | 'audio' | 'data' | 'ai';

const SettingsView: React.FC<SettingsViewProps> = ({ 
    onExportNotebook, onImportNotebook
}) => {
    const [activeTab, setActiveTab] = useState<MainTab>('reading');
    const [scrollTargetSection, setScrollTargetSection] = useState<'tadabbur' | 'export_format' | 'storage' | undefined>(undefined);
    
    useEffect(() => {
        const hash = window.location.hash;
        const queryIndex = hash.indexOf('?');
        if (queryIndex !== -1) {
            const params = new URLSearchParams(hash.substring(queryIndex + 1));
            const tabParam = params.get('tab');
            if (tabParam === 'reading' || tabParam === 'appearance' || tabParam === 'audio' || tabParam === 'ai') {
                setActiveTab(tabParam);
                setScrollTargetSection(undefined);
            } else if (tabParam === 'tadabbur' || tabParam === 'export_format' || tabParam === 'storage') {
                setActiveTab('data');
                setScrollTargetSection(tabParam);
            }
        }
    }, [window.location.hash]);

    const TABS: { id: MainTab; label: string; icon: React.ReactNode }[] = [
        { id: 'reading', label: 'المصحف والقراءة', icon: <BookOpenIcon className="w-4 h-4 shrink-0" /> },
        { id: 'appearance', label: 'المظهر والتطبيق', icon: <SunIcon className="w-4 h-4 shrink-0" /> },
        { id: 'audio', label: 'الصوت والتخزين', icon: <SpeakerWaveIcon className="w-4 h-4 shrink-0" /> },
        { id: 'data', label: 'النسخ والبيانات', icon: <FolderIcon className="w-4 h-4 shrink-0" /> },
        { id: 'ai', label: 'البحث الذكي', icon: <SparklesIcon className="w-4 h-4 shrink-0" /> },
    ];
    
    return (
        <div className="animate-fade-in w-full max-w-5xl mx-auto px-3 sm:px-4 py-5 sm:py-6" dir="rtl">
            <div className="mb-4 sm:mb-5 text-right">
                <h1 className="text-2xl font-bold text-text-primary tracking-tight">الإعدادات</h1>
                <p className="text-xs sm:text-sm text-text-muted mt-1">
                    اختر القسم المناسب لضبط القراءة، المظهر، حفظ التلاوات، الذكاء الاصطناعي، والنسخ الاحتياطي.
                </p>
            </div>

            <main className="bg-surface p-4 sm:p-6 rounded-2xl shadow-xs border border-border-default transition-colors duration-300">
                {/* Clean Single-Row Scrollable Tab Bar */}
                <div
                    role="tablist"
                    aria-label="أقسام الإعدادات"
                    className="grid grid-cols-2 sm:flex sm:flex-wrap border-b border-border-default mb-6 gap-1.5 pb-3"
                >
                    {TABS.map((tab) => {
                        const isActive = activeTab === tab.id;
                        const isAiTab = tab.id === 'ai';
                        return (
                            <button
                                key={tab.id}
                                type="button"
                                role="tab"
                                aria-selected={isActive}
                                onClick={() => {
                                    setActiveTab(tab.id);
                                    setScrollTargetSection(undefined);
                                }}
                                className={`min-h-[44px] px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-bold transition-all rounded-xl flex items-center justify-center sm:justify-start gap-2 cursor-pointer ${
                                    isActive
                                        ? isAiTab
                                            ? 'bg-accent text-white shadow-xs'
                                            : 'bg-primary text-white shadow-xs'
                                        : isAiTab
                                        ? 'text-accent-text bg-accent/10 hover:bg-accent/15'
                                        : 'text-text-secondary bg-surface-subtle/60 sm:bg-transparent hover:text-text-primary hover:bg-surface-hover/70'
                                }`}
                            >
                                {tab.icon}
                                <span className="truncate">{tab.label}</span>
                            </button>
                        );
                    })}
                </div>

                {/* Tab Contents */}
                <div className="min-h-[360px]">
                    {activeTab === 'reading' && <ReadingSettings />}
                    {activeTab === 'appearance' && <AppearanceSettings />}
                    {activeTab === 'audio' && <AudioSettings />}
                    {activeTab === 'data' && (
                        <DataAndFilesSettings 
                            onExportNotebook={onExportNotebook}
                            onImportNotebook={onImportNotebook}
                            initialSection={scrollTargetSection}
                        />
                    )}
                    {activeTab === 'ai' && <AiSearchSettings />}
                </div>
            </main>
        </div>
    );
};

export default SettingsView;
