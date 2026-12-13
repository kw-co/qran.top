import React, { useEffect } from 'react';
import TadabburGateway from './TadabburGateway';
import ExportFormatSettings from './ExportFormatSettings';
import DataAndStorageSettings from './DataAndStorageSettings';

interface DataAndFilesSettingsProps {
    onExportNotebook: () => Promise<string>;
    onImportNotebook: (code: string) => Promise<void>;
    initialSection?: 'tadabbur' | 'export_format' | 'storage';
}

const DataAndFilesSettings: React.FC<DataAndFilesSettingsProps> = ({
    onExportNotebook,
    onImportNotebook,
    initialSection
}) => {
    useEffect(() => {
        if (!initialSection) return;
        const idMap = {
            storage: 'settings-section-storage',
            tadabbur: 'settings-section-tadabbur',
            export_format: 'settings-section-export',
        };
        const el = document.getElementById(idMap[initialSection]);
        if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    }, [initialSection]);

    return (
        <div className="animate-fade-in space-y-8">
            <section id="settings-section-storage">
                <DataAndStorageSettings />
            </section>

            <section id="settings-section-tadabbur" className="pt-6 border-t border-border-default">
                <div className="mb-4">
                    <h2 className="text-lg font-bold text-text-primary">٢. الدفتر والنسخ الاحتياطي</h2>
                    <p className="text-xs text-text-muted mt-0.5">احفظ ملاحظاتك ومختاراتك كملف على جهازك أو استعدها متى شئت.</p>
                </div>
                <TadabburGateway
                    onExportNotebook={onExportNotebook}
                    onImportNotebook={onImportNotebook}
                />
            </section>

            <section id="settings-section-export" className="pt-6 border-t border-border-default">
                <ExportFormatSettings />
            </section>
        </div>
    );
};

export default DataAndFilesSettings;
