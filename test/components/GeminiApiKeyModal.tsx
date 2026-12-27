import React, { useState, useEffect } from 'react';
import { SparklesIcon, CheckIcon, SpinnerIcon, ShieldCheckIcon } from './icons';
import {
    DEFAULT_GEMINI_MODEL,
    GEMINI_MODEL_PRESETS,
    getSavedGeminiApiKey,
    getSavedGeminiModel,
    saveGeminiApiKey,
    saveGeminiModel,
    testGeminiApiKey,
} from '../services/geminiSearchService';
import { openExternalLink } from '../utils/navigation';

interface GeminiApiKeyModalProps {
    isOpen: boolean;
    pendingQuery?: string;
    onClose: () => void;
    onSaved: (apiKey: string, model: string) => void;
}

const GeminiApiKeyModal: React.FC<GeminiApiKeyModalProps> = ({
    isOpen,
    pendingQuery,
    onClose,
    onSaved,
}) => {
    const [apiKey, setApiKey] = useState('');
    const [model, setModel] = useState(DEFAULT_GEMINI_MODEL);
    const [showKey, setShowKey] = useState(false);
    const [isTesting, setIsTesting] = useState(false);
    const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

    useEffect(() => {
        if (!isOpen) return;
        setApiKey(getSavedGeminiApiKey());
        setModel(getSavedGeminiModel());
        setFeedback(null);
        setShowKey(false);
    }, [isOpen]);

    useEffect(() => {
        if (!isOpen) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [isOpen, onClose]);

    if (!isOpen) return null;

    const handleTest = async () => {
        setFeedback(null);
        setIsTesting(true);
        const res = await testGeminiApiKey(apiKey, model);
        setIsTesting(false);
        setFeedback({ type: res.ok ? 'ok' : 'err', text: res.message });
    };

    const handleSave = (e: React.FormEvent) => {
        e.preventDefault();
        const clean = apiKey.trim();
        if (clean.length < 10) {
            setFeedback({ type: 'err', text: 'يرجى إدخال مفتاح Gemini API صحيح أولاً.' });
            return;
        }
        saveGeminiApiKey(clean);
        saveGeminiModel(model);
        onSaved(clean, model);
    };

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs animate-fade-in"
            role="dialog"
            aria-modal="true"
            aria-label="تفعيل البحث الذكي باستخدام Gemini"
            onClick={(e) => {
                if (e.target === e.currentTarget) onClose();
            }}
        >
            <div
                dir="rtl"
                className="w-full max-w-md bg-surface rounded-2xl border border-accent/35 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
            >
                {/* Header */}
                <div className="px-5 py-4 bg-accent/10 border-b border-accent/20 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-10 h-10 rounded-xl bg-accent text-white flex items-center justify-center shadow-xs shrink-0">
                            <SparklesIcon className="w-5 h-5" />
                        </span>
                        <div className="min-w-0">
                            <h2 className="text-base font-bold text-text-primary leading-tight">
                                البحث الذكي عبر Gemini
                            </h2>
                            <p className="text-xs text-text-secondary mt-0.5">
                                أدخل مفتاح Gemini API الخاص بك لمرة واحدة
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="w-8 h-8 rounded-full flex items-center justify-center text-text-muted hover:text-text-primary hover:bg-surface-hover transition-colors cursor-pointer shrink-0"
                        aria-label="إغلاق"
                    >
                        ✕
                    </button>
                </div>

                {/* Body */}
                <form onSubmit={handleSave} className="p-5 space-y-4 overflow-y-auto overscroll-contain">
                    <div className="p-3 rounded-xl bg-surface-subtle border border-border-subtle text-xs text-text-secondary leading-relaxed space-y-1.5">
                        <p>
                            يحوّل <strong>Gemini</strong> طلبك العربي الحر (مركّب أو دلالي أو رقمي) إلى استعلام دقيق ينفّذه البرنامج محلياً على المصحف الموثّق بدون أي تحريف للآيات.
                        </p>
                        <div className="flex items-center gap-1.5 text-[11px] text-primary-text font-semibold pt-0.5">
                            <ShieldCheckIcon className="w-4 h-4 shrink-0" />
                            <span>يُحفظ المفتاح على جهازك فقط ويمكنك تغييره أو حذفه من الإعدادات في أي وقت.</span>
                        </div>
                    </div>

                    {pendingQuery && pendingQuery.trim().length > 0 && (
                        <div className="px-3 py-2 rounded-xl bg-accent/8 border border-accent/25 text-xs text-text-primary">
                            <span className="text-text-muted">طلبك الجاهز للتنفيذ: </span>
                            <strong className="text-accent-text">«{pendingQuery.trim()}»</strong>
                        </div>
                    )}

                    {/* API Key Input */}
                    <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                            <label htmlFor="gemini-modal-key" className="text-xs font-bold text-text-primary">
                                مفتاح Google Gemini API
                            </label>
                            <a
                                href="https://aistudio.google.com/apikey"
                                onClick={(e) => openExternalLink(e, 'https://aistudio.google.com/apikey')}
                                className="text-[11px] font-bold text-primary hover:underline"
                            >
                                احصل على مفتاح مجاني ↗
                            </a>
                        </div>
                        <div className="relative">
                            <input
                                id="gemini-modal-key"
                                type={showKey ? 'text' : 'password'}
                                dir="ltr"
                                autoComplete="off"
                                spellCheck={false}
                                value={apiKey}
                                onChange={(e) => {
                                    setApiKey(e.target.value);
                                    if (feedback) setFeedback(null);
                                }}
                                placeholder="AIzaSy..."
                                className="w-full h-11 pl-16 pr-3.5 text-sm font-mono bg-surface-subtle border border-border-default rounded-xl text-text-primary focus:outline-none focus:ring-2 focus:ring-accent focus:border-transparent"
                                autoFocus
                            />
                            <button
                                type="button"
                                onClick={() => setShowKey((prev) => !prev)}
                                className="absolute left-2 top-1/2 -translate-y-1/2 px-2 py-1 text-[11px] font-semibold text-text-muted hover:text-text-primary rounded-lg hover:bg-surface-hover cursor-pointer"
                            >
                                {showKey ? 'إخفاء' : 'إظهار'}
                            </button>
                        </div>
                    </div>

                    {/* Model Selector */}
                    <div className="space-y-1.5">
                        <label htmlFor="gemini-modal-model" className="text-xs font-bold text-text-primary">
                            موديل Gemini
                        </label>
                        <select
                            id="gemini-modal-model"
                            value={GEMINI_MODEL_PRESETS.some((m) => m.id === model) ? model : DEFAULT_GEMINI_MODEL}
                            onChange={(e) => setModel(e.target.value)}
                            className="w-full h-10 px-3 text-xs sm:text-sm bg-surface-subtle border border-border-default rounded-xl text-text-primary focus:outline-none focus:ring-2 focus:ring-accent"
                        >
                            {GEMINI_MODEL_PRESETS.map((preset) => (
                                <option key={preset.id} value={preset.id}>
                                    {preset.label}
                                </option>
                            ))}
                        </select>
                    </div>

                    {feedback && (
                        <div
                            className={`px-3 py-2.5 rounded-xl text-xs font-medium border ${
                                feedback.type === 'ok'
                                    ? 'bg-primary/10 border-primary/30 text-primary-text-strong'
                                    : 'bg-danger/10 border-danger/30 text-danger-text'
                            }`}
                        >
                            {feedback.text}
                        </div>
                    )}

                    {/* Actions */}
                    <div className="flex items-center gap-2 pt-1">
                        <button
                            type="submit"
                            className="flex-1 min-h-[42px] px-4 py-2 rounded-xl bg-accent hover:bg-accent-hover text-white font-bold text-sm shadow-xs transition-colors flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98]"
                        >
                            <CheckIcon className="w-4 h-4" />
                            <span>{pendingQuery?.trim() ? 'حفظ وتشغيل البحث' : 'حفظ المفتاح'}</span>
                        </button>
                        <button
                            type="button"
                            onClick={handleTest}
                            disabled={isTesting || apiKey.trim().length < 10}
                            className="min-h-[42px] px-3.5 py-2 rounded-xl bg-surface-subtle hover:bg-surface-hover border border-border-default text-text-primary font-semibold text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                            {isTesting ? <SpinnerIcon className="w-4 h-4 animate-spin" /> : null}
                            <span>اختبار</span>
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

export default GeminiApiKeyModal;
