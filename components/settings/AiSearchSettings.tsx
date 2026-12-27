import React, { useState, useEffect } from 'react';
import { SparklesIcon, CheckIcon, TrashIcon, SpinnerIcon, ShieldCheckIcon, SearchIcon } from '../icons';
import {
    AI_SEARCH_EXAMPLE_QUERIES,
    DEFAULT_GEMINI_MODEL,
    GEMINI_MODEL_PRESETS,
    getSavedGeminiApiKey,
    getSavedGeminiModel,
    saveGeminiApiKey,
    saveGeminiModel,
    testGeminiApiKey,
} from '../../services/geminiSearchService';
import { openExternalLink } from '../../utils/navigation';

const AiSearchSettings: React.FC = () => {
    const [apiKey, setApiKey] = useState<string>(() => getSavedGeminiApiKey());
    const [savedExists, setSavedExists] = useState<boolean>(() => getSavedGeminiApiKey().length >= 10);
    const [model, setModel] = useState<string>(() => getSavedGeminiModel());
    const [customModel, setCustomModel] = useState<string>(() => {
        const cur = getSavedGeminiModel();
        return GEMINI_MODEL_PRESETS.some((p) => p.id === cur) ? '' : cur;
    });
    const [showKey, setShowKey] = useState(false);
    const [isTesting, setIsTesting] = useState(false);
    const [status, setStatus] = useState<{ type: 'ok' | 'err' | 'info'; text: string } | null>(null);

    useEffect(() => {
        const sync = () => {
            const k = getSavedGeminiApiKey();
            const m = getSavedGeminiModel();
            setApiKey(k);
            setSavedExists(k.length >= 10);
            setModel(m);
            setCustomModel(GEMINI_MODEL_PRESETS.some((p) => p.id === m) ? '' : m);
        };
        window.addEventListener('gemini-settings-changed', sync);
        return () => window.removeEventListener('gemini-settings-changed', sync);
    }, []);

    const effectiveModel = customModel.trim() || model || DEFAULT_GEMINI_MODEL;

    const handleSave = (e: React.FormEvent) => {
        e.preventDefault();
        const clean = apiKey.trim();
        if (clean.length < 10) {
            setStatus({ type: 'err', text: 'يرجى إدخال مفتاح Gemini API صحيح (لا يقل عن 10 أحرف).' });
            return;
        }
        saveGeminiApiKey(clean);
        saveGeminiModel(effectiveModel);
        setSavedExists(true);
        setStatus({ type: 'ok', text: `تم حفظ مفتاح Gemini والموديل (${effectiveModel}) على جهازك بنجاح.` });
    };

    const handleTest = async () => {
        setStatus(null);
        setIsTesting(true);
        const res = await testGeminiApiKey(apiKey, effectiveModel);
        setIsTesting(false);
        setStatus({ type: res.ok ? 'ok' : 'err', text: res.message });
    };

    const handleDelete = () => {
        saveGeminiApiKey('');
        setApiKey('');
        setSavedExists(false);
        setStatus({ type: 'info', text: 'تم حذف مفتاح Gemini API من جهازك.' });
    };

    const handleRunExample = (exampleQuery: string) => {
        window.dispatchEvent(new CustomEvent('trigger-ai-search', { detail: { query: exampleQuery } }));
    };

    return (
        <div className="space-y-6 text-right" dir="rtl">
            {/* Status Banner */}
            <div className="p-4 sm:p-5 rounded-2xl bg-accent/8 border border-accent/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                    <span className="w-10 h-10 rounded-xl bg-accent text-white flex items-center justify-center shrink-0 shadow-xs">
                        <SparklesIcon className="w-5 h-5" />
                    </span>
                    <div>
                        <div className="flex items-center gap-2 flex-wrap">
                            <h2 className="text-base font-bold text-text-primary">البحث الذكي عبر Google Gemini</h2>
                            <span
                                className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                                    savedExists
                                        ? 'bg-primary/12 text-primary-text-strong border-primary/30'
                                        : 'bg-surface-subtle text-text-muted border-border-default'
                                }`}
                            >
                                {savedExists ? 'مُفعّل ✓' : 'غير مُفعّل'}
                            </span>
                        </div>
                        <p className="text-xs text-text-secondary mt-1 leading-relaxed">
                            يترجم طلباتك العربية الحرة والمركّبة والدلالية إلى استعلامات محمية تُنفّذ محلياً بدقة 100% على المصحف الشريف، بينما يبقى البحث العادي يعمل أوفلاين بالكامل.
                        </p>
                    </div>
                </div>
            </div>

            {/* Key & Model Form */}
            <form onSubmit={handleSave} className="p-4 sm:p-5 rounded-2xl bg-surface-subtle/50 border border-border-default space-y-4">
                <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                        <label htmlFor="settings-gemini-key" className="text-sm font-bold text-text-primary">
                            مفتاح Gemini API
                        </label>
                        <a
                            href="https://aistudio.google.com/apikey"
                            onClick={(e) => openExternalLink(e, 'https://aistudio.google.com/apikey')}
                            className="text-xs font-bold text-primary hover:underline"
                        >
                            إنشاء مفتاح مجاني من Google AI Studio ↗
                        </a>
                    </div>

                    <div className="relative">
                        <input
                            id="settings-gemini-key"
                            type={showKey ? 'text' : 'password'}
                            dir="ltr"
                            autoComplete="off"
                            spellCheck={false}
                            value={apiKey}
                            onChange={(e) => {
                                setApiKey(e.target.value);
                                if (status) setStatus(null);
                            }}
                            placeholder="AIzaSy..."
                            className="w-full h-11 pl-16 pr-3.5 text-sm font-mono bg-surface border border-border-default rounded-xl text-text-primary focus:outline-none focus:ring-2 focus:ring-accent focus:border-transparent"
                        />
                        <button
                            type="button"
                            onClick={() => setShowKey((prev) => !prev)}
                            className="absolute left-2 top-1/2 -translate-y-1/2 px-2.5 py-1 text-xs font-semibold text-text-muted hover:text-text-primary rounded-lg hover:bg-surface-hover cursor-pointer"
                        >
                            {showKey ? 'إخفاء' : 'إظهار'}
                        </button>
                    </div>

                    <p className="text-[11px] text-text-muted flex items-center gap-1.5">
                        <ShieldCheckIcon className="w-3.5 h-3.5 text-primary shrink-0" />
                        <span>يُخزّن المفتاح محلياً في متصفحك فقط ولا يمر عبر أي خادم وسيط.</span>
                    </p>
                </div>

                {/* Model Selection */}
                <div className="space-y-2 pt-2 border-t border-border-subtle">
                    <label className="text-sm font-bold text-text-primary block">موديل Gemini</label>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {GEMINI_MODEL_PRESETS.map((preset) => {
                            const selected = !customModel.trim() && model === preset.id;
                            return (
                                <button
                                    key={preset.id}
                                    type="button"
                                    onClick={() => {
                                        setModel(preset.id);
                                        setCustomModel('');
                                    }}
                                    className={`p-3 rounded-xl border text-right transition-all cursor-pointer ${
                                        selected
                                            ? 'bg-accent/12 border-accent text-text-primary ring-1 ring-accent/40'
                                            : 'bg-surface border-border-default text-text-secondary hover:bg-surface-hover'
                                    }`}
                                >
                                    <div className="text-xs font-bold text-text-primary">{preset.label}</div>
                                    <div className="text-[11px] text-text-muted mt-0.5 leading-snug">{preset.description}</div>
                                </button>
                            );
                        })}
                    </div>

                    <div className="pt-1">
                        <label htmlFor="settings-gemini-custom-model" className="text-[11px] font-semibold text-text-muted block mb-1">
                            أو أدخل اسم موديل مخصص (اختياري للمستقبل):
                        </label>
                        <input
                            id="settings-gemini-custom-model"
                            type="text"
                            dir="ltr"
                            value={customModel}
                            onChange={(e) => setCustomModel(e.target.value)}
                            placeholder="مثال: gemini-2.5-flash"
                            className="w-full sm:max-w-xs h-9 px-3 text-xs font-mono bg-surface border border-border-default rounded-lg text-text-primary focus:outline-none focus:ring-2 focus:ring-accent"
                        />
                    </div>
                </div>

                {status && (
                    <div
                        className={`p-3 rounded-xl text-xs font-medium border ${
                            status.type === 'ok'
                                ? 'bg-primary/10 border-primary/30 text-primary-text-strong'
                                : status.type === 'err'
                                ? 'bg-danger/10 border-danger/30 text-danger-text'
                                : 'bg-surface border-border-default text-text-secondary'
                        }`}
                    >
                        {status.text}
                    </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                        type="submit"
                        className="min-h-[42px] px-5 py-2 rounded-xl bg-accent hover:bg-accent-hover text-white font-bold text-sm shadow-xs transition-colors flex items-center gap-2 cursor-pointer"
                    >
                        <CheckIcon className="w-4 h-4" />
                        <span>حفظ الإعدادات</span>
                    </button>
                    <button
                        type="button"
                        onClick={handleTest}
                        disabled={isTesting || apiKey.trim().length < 10}
                        className="min-h-[42px] px-4 py-2 rounded-xl bg-surface hover:bg-surface-hover border border-border-default text-text-primary font-semibold text-xs transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                        {isTesting ? <SpinnerIcon className="w-4 h-4 animate-spin" /> : null}
                        <span>اختبار الاتصال</span>
                    </button>
                    {savedExists && (
                        <button
                            type="button"
                            onClick={handleDelete}
                            className="min-h-[42px] px-3.5 py-2 rounded-xl bg-danger/10 hover:bg-danger/15 border border-danger/25 text-danger-text font-semibold text-xs transition-colors flex items-center gap-1.5 cursor-pointer mr-auto"
                        >
                            <TrashIcon className="w-4 h-4" />
                            <span>حذف المفتاح</span>
                        </button>
                    )}
                </div>
            </form>

            {/* Interactive Examples */}
            <div className="space-y-2.5">
                <h3 className="text-sm font-bold text-text-primary">جرّب أمثلة على قدرات البحث الذكي الموسّع:</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {AI_SEARCH_EXAMPLE_QUERIES.map((ex) => (
                        <button
                            key={ex.query}
                            type="button"
                            onClick={() => handleRunExample(ex.query)}
                            className="p-3 rounded-xl bg-surface border border-border-default hover:border-accent/50 hover:bg-accent/5 transition-all text-right flex items-center justify-between gap-2 cursor-pointer group"
                        >
                            <div className="min-w-0">
                                <div className="text-xs font-bold text-text-primary group-hover:text-accent-text transition-colors">
                                    {ex.query}
                                </div>
                                <div className="text-[11px] text-text-muted mt-0.5">{ex.label}</div>
                            </div>
                            <SearchIcon className="w-4 h-4 text-accent-text shrink-0 opacity-70 group-hover:opacity-100" />
                        </button>
                    ))}
                </div>
            </div>
        </div>
    );
};

export default AiSearchSettings;
