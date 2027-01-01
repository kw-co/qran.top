import React, { useState, useEffect } from 'react';
import { SparklesIcon, ClearIcon, CheckIcon, SpinnerIcon, ShieldCheckIcon } from './icons';
import {
    getSavedAiProviders,
    resetAiProvidersToDefaults,
    saveAiProviders,
    testAiProvider,
} from '../services/aiSearchService';
import { openExternalLink } from '../utils/navigation';

interface AiProvidersModalProps {
    isOpen: boolean;
    pendingQuery?: string;
    onClose: () => void;
    onReady: () => void;
}

const QUICK_KEY_PROVIDERS = [
    {
        id: 'groq-gpt-oss',
        label: 'GroqCloud (موصى به — 1,000 طلب/يوم)',
        signupUrl: 'https://console.groq.com/keys',
        placeholder: 'gsk_...',
        hint: 'مجاني بدون بطاقة، أسرع خادم مفتوح المصدر (GPT-OSS 20B).',
    },
    {
        id: 'openrouter-free',
        label: 'OpenRouter (openrouter/free — دائم التحديث)',
        signupUrl: 'https://openrouter.ai/keys',
        placeholder: 'sk-or-v1-...',
        hint: 'مجاني بدون بطاقة، يختار أحدث موديل مفتوح المصدر تلقائياً.',
    },
    {
        id: 'gemini-flash',
        label: 'Google Gemini (احتياطي)',
        signupUrl: 'https://aistudio.google.com/apikey',
        placeholder: 'AIzaSy...',
        hint: 'مفتاح مجاني من Google AI Studio.',
    },
] as const;

const AiProvidersModal: React.FC<AiProvidersModalProps> = ({
    isOpen,
    pendingQuery,
    onClose,
    onReady,
}) => {
    const [selectedId, setSelectedId] = useState<string>('groq-gpt-oss');
    const [apiKey, setApiKey] = useState<string>('');
    const [showKey, setShowKey] = useState<boolean>(false);
    const [isTesting, setIsTesting] = useState<boolean>(false);
    const [statusMessage, setStatusMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

    useEffect(() => {
        if (!isOpen) return;
        const providers = getSavedAiProviders();
        const found = providers.find((p) => p.id === selectedId);
        setApiKey(found?.apiKey || '');
        setStatusMessage(null);
    }, [isOpen, selectedId]);

    useEffect(() => {
        if (!isOpen) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [isOpen, onClose]);

    if (!isOpen) return null;

    const currentPreset = QUICK_KEY_PROVIDERS.find((p) => p.id === selectedId) || QUICK_KEY_PROVIDERS[0];

    const handleEnableFreeDefaults = () => {
        resetAiProvidersToDefaults(true);
        onReady();
    };

    const handleSaveQuickKey = async (e: React.FormEvent) => {
        e.preventDefault();
        const trimmed = apiKey.trim();
        if (trimmed.length < 8) {
            setStatusMessage({ type: 'err', text: 'يرجى إدخال مفتاح API صالح.' });
            return;
        }
        const providers = getSavedAiProviders();
        const idx = providers.findIndex((p) => p.id === selectedId);
        if (idx !== -1) {
            providers[idx] = { ...providers[idx], apiKey: trimmed, enabled: true };
            // Promote to top priority
            const [entry] = providers.splice(idx, 1);
            providers.unshift(entry);
            saveAiProviders(providers);
        }
        onReady();
    };

    const handleTestQuickKey = async () => {
        const trimmed = apiKey.trim();
        if (trimmed.length < 8) {
            setStatusMessage({ type: 'err', text: 'أدخل المفتاح أولاً لاختباره.' });
            return;
        }
        const providers = getSavedAiProviders();
        const base = providers.find((p) => p.id === selectedId);
        if (!base) return;
        setIsTesting(true);
        setStatusMessage(null);
        const res = await testAiProvider({ ...base, apiKey: trimmed, enabled: true });
        setIsTesting(false);
        setStatusMessage({ type: res.ok ? 'ok' : 'err', text: res.message });
    };

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs animate-fade-in"
            dir="rtl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ai-providers-modal-title"
            onClick={onClose}
        >
            <div
                className="w-full max-w-lg bg-surface border border-border-default rounded-2xl shadow-2xl overflow-hidden"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-border-subtle bg-accent/8">
                    <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-9 h-9 rounded-xl bg-accent text-white flex items-center justify-center shrink-0 shadow-xs">
                            <SparklesIcon className="w-5 h-5" />
                        </span>
                        <div className="min-w-0">
                            <h2 id="ai-providers-modal-title" className="text-base font-bold text-text-primary truncate">
                                إعداد سريع لخوادم البحث الذكي
                            </h2>
                            <p className="text-xs text-text-secondary truncate">
                                يُرسل نص سؤالك إلى هذه الخوادم الخارجية، فلا تكتب فيه معلومات شخصية
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="p-2 rounded-xl text-text-muted hover:text-text-primary hover:bg-surface-hover transition-colors cursor-pointer"
                        aria-label="إغلاق"
                    >
                        <ClearIcon className="w-5 h-5" />
                    </button>
                </div>

                <div className="p-5 space-y-4">
                    {pendingQuery && (
                        <div className="rounded-xl bg-surface-subtle border border-border-subtle px-3.5 py-2.5 text-xs">
                            <span className="text-text-muted font-bold">طلبك الجاهز للتنفيذ: </span>
                            <span className="text-text-primary font-semibold">«{pendingQuery}»</span>
                        </div>
                    )}

                    {/* Option 1: Instant Free Keyless Open-Source Servers */}
                    <div className="rounded-xl bg-primary/8 border border-primary/25 p-3.5 space-y-2.5">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="text-xs font-bold text-primary-text-strong">
                                خيار ١: تشغيل فوري بدون مفتاح (خوادم مفتوحة المصدر مجانية)
                            </span>
                        </div>
                        <p className="text-[11px] text-text-secondary leading-relaxed">
                            يفعّل تلقائياً سلسلة OVHcloud AI + Pollinations + Kilo Gateway + LLM7 مع التبديل التلقائي عند الانشغال.
                        </p>
                        <button
                            type="button"
                            onClick={handleEnableFreeDefaults}
                            className="w-full px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-white text-xs font-bold transition-colors cursor-pointer"
                        >
                            تفعيل الخوادم المجانية والبحث فوراً
                        </button>
                    </div>

                    {/* Option 2: Optional Free Personal API Key for High Quota */}
                    <form onSubmit={handleSaveQuickKey} className="space-y-3 pt-1 border-t border-border-subtle">
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-text-primary">
                                خيار ٢: إضافة مفتاح مجاني (لسرعة أعلى وحصة يومية كبيرة)
                            </span>
                            <button
                                type="button"
                                onClick={() => openExternalLink(null, currentPreset.signupUrl)}
                                className="text-[11px] font-bold text-accent-text hover:underline cursor-pointer"
                            >
                                احصل على مفتاح مجاني ←
                            </button>
                        </div>

                        <select
                            value={selectedId}
                            onChange={(e) => setSelectedId(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-border-default text-xs font-bold text-text-primary focus:outline-none focus:ring-2 focus:ring-accent"
                        >
                            {QUICK_KEY_PROVIDERS.map((p) => (
                                <option key={p.id} value={p.id}>
                                    {p.label}
                                </option>
                            ))}
                        </select>

                        <p className="text-[11px] text-text-muted">{currentPreset.hint}</p>

                        <div className="relative flex items-center">
                            <input
                                type={showKey ? 'text' : 'password'}
                                dir="ltr"
                                value={apiKey}
                                onChange={(e) => {
                                    setApiKey(e.target.value);
                                    setStatusMessage(null);
                                }}
                                placeholder={currentPreset.placeholder}
                                autoComplete="off"
                                spellCheck={false}
                                className="w-full pl-16 pr-3.5 py-2.5 rounded-xl bg-surface-subtle border border-border-default text-xs font-mono text-text-primary focus:outline-none focus:ring-2 focus:ring-accent"
                            />
                            <button
                                type="button"
                                onClick={() => setShowKey((s) => !s)}
                                className="absolute left-2 px-2 py-1 rounded-lg text-[11px] font-bold text-text-muted hover:text-text-primary hover:bg-surface-hover cursor-pointer"
                            >
                                {showKey ? 'إخفاء' : 'إظهار'}
                            </button>
                        </div>

                        {statusMessage && (
                            <div
                                className={`rounded-xl px-3 py-2 text-xs font-bold border ${
                                    statusMessage.type === 'ok'
                                        ? 'bg-primary/10 text-primary-text-strong border-primary/25'
                                        : 'bg-danger/10 text-danger-text border-danger/25'
                                }`}
                            >
                                {statusMessage.text}
                            </div>
                        )}

                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={handleTestQuickKey}
                                disabled={isTesting || apiKey.trim().length < 8}
                                className="px-3.5 py-2 rounded-xl bg-surface-subtle hover:bg-surface-hover border border-border-default text-xs font-bold text-text-primary cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
                            >
                                {isTesting ? <SpinnerIcon className="w-3.5 h-3.5 animate-spin" /> : <CheckIcon className="w-3.5 h-3.5 text-primary" />}
                                <span>اختبار</span>
                            </button>
                            <button
                                type="submit"
                                className="flex-1 px-4 py-2 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-bold cursor-pointer"
                            >
                                {pendingQuery ? 'حفظ وتشغيل البحث الآن' : 'حفظ المفتاح'}
                            </button>
                        </div>
                    </form>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-border-subtle text-[11px] text-text-muted">
                        <span className="inline-flex items-center gap-1.5">
                            <ShieldCheckIcon className="w-3.5 h-3.5 text-primary" />
                            <span>يُحفظ محلياً في متصفحك فقط</span>
                        </span>
                        <a
                            href="#/settings?tab=ai"
                            onClick={onClose}
                            className="font-bold text-accent-text hover:underline"
                        >
                            إدارة كاملة لقائمة الخوادم ←
                        </a>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default AiProvidersModal;
