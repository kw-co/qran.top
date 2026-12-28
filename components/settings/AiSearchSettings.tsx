import React, { useState, useEffect, useCallback } from 'react';
import {
    SparklesIcon,
    CheckIcon,
    TrashIcon,
    SpinnerIcon,
    ShieldCheckIcon,
    SearchIcon,
    PlusIcon,
    PencilIcon,
    RefreshIcon,
    RotateCcwIcon,
    CopyIcon,
    EyeIcon,
    EyeSlashIcon,
    InformationCircleIcon,
} from '../icons';
import {
    AI_SEARCH_EXAMPLE_QUERIES,
    clearAiProviderCooldowns,
    exportAiProvidersJson,
    fetchAvailableModelsForProvider,
    getReadyAiProviders,
    getSavedAiProviders,
    importAiProvidersJson,
    isProviderReady,
    resetAiProvidersToDefaults,
    saveAiProviders,
    testAiProvider,
    type AiProviderConfig,
    type AiProviderProtocol,
    type AiProviderTestResult,
} from '../../services/aiSearchService';
import { openExternalLink } from '../../utils/navigation';
import { copyToClipboard } from '../../utils/text';

interface CustomTemplate {
    label: string;
    name: string;
    protocol: AiProviderProtocol;
    endpoint: string;
    modelsUrl: string;
    model: string;
    requiresKey: boolean;
    signupUrl: string;
    notes: string;
}

const CUSTOM_PROVIDER_TEMPLATES: CustomTemplate[] = [
    {
        label: 'Mistral AI',
        name: 'Mistral AI — Small Latest',
        protocol: 'openai',
        endpoint: 'https://api.mistral.ai/v1/chat/completions',
        modelsUrl: 'https://api.mistral.ai/v1/models',
        model: 'mistral-small-latest',
        requiresKey: true,
        signupUrl: 'https://console.mistral.ai/api-keys',
        notes: 'واجهة Mistral المفتوحة المتوافقة مع OpenAI.',
    },
    {
        label: 'DeepSeek',
        name: 'DeepSeek API — Chat',
        protocol: 'openai',
        endpoint: 'https://api.deepseek.com/v1/chat/completions',
        modelsUrl: 'https://api.deepseek.com/v1/models',
        model: 'deepseek-chat',
        requiresKey: true,
        signupUrl: 'https://platform.deepseek.com/api_keys',
        notes: 'نماذج DeepSeek المفتوحة.',
    },
    {
        label: 'LM Studio محلي',
        name: 'LM Studio محلي',
        protocol: 'openai',
        endpoint: 'http://localhost:1234/v1/chat/completions',
        modelsUrl: 'http://localhost:1234/v1/models',
        model: 'local-model',
        requiresKey: false,
        signupUrl: 'https://lmstudio.ai',
        notes: 'يعمل محلياً على جهازك بدون إنترنت (فعّل CORS في LM Studio).',
    },
    {
        label: 'خادم OpenAI مخصص',
        name: 'خادم مخصص',
        protocol: 'openai',
        endpoint: 'https://example.com/v1/chat/completions',
        modelsUrl: '',
        model: '',
        requiresKey: false,
        signupUrl: '',
        notes: 'أي خادم متوافق مع معيار OpenAI Chat Completions.',
    },
];

const AiSearchSettings: React.FC = () => {
    const [providers, setProviders] = useState<AiProviderConfig[]>(() => getSavedAiProviders());
    const [editingId, setEditingId] = useState<string | null>(null);
    const [revealedKeys, setRevealedKeys] = useState<Record<string, boolean>>({});
    const [testResults, setTestResults] = useState<Record<string, AiProviderTestResult>>({});
    const [testingIds, setTestingIds] = useState<Record<string, boolean>>({});
    const [isTestingAll, setIsTestingAll] = useState(false);

    // Live model fetcher state per provider
    const [fetchedModels, setFetchedModels] = useState<Record<string, string[]>>({});
    const [fetchingModelsId, setFetchingModelsId] = useState<string | null>(null);
    const [modelsFetchError, setModelsFetchError] = useState<Record<string, string>>({});

    // Add custom provider form
    const [showAddForm, setShowAddForm] = useState(false);
    const [newDraft, setNewDraft] = useState<Omit<AiProviderConfig, 'id'>>({
        name: '',
        protocol: 'openai',
        endpoint: '',
        modelsUrl: '',
        model: '',
        apiKey: '',
        requiresKey: false,
        enabled: true,
        timeoutMs: 14000,
        signupUrl: '',
        notes: '',
        isBuiltIn: false,
    });

    // Import / Export JSON drawer
    const [showJsonPanel, setShowJsonPanel] = useState(false);
    const [jsonText, setJsonText] = useState('');
    const [includeKeysInExport, setIncludeKeysInExport] = useState(false);
    const [showGuide, setShowGuide] = useState(false);
    const [providerFilter, setProviderFilter] = useState<'all' | 'keyless' | 'china' | 'keyed'>('all');
    const [banner, setBanner] = useState<{ type: 'ok' | 'err' | 'info'; text: string } | null>(null);

    useEffect(() => {
        const sync = () => setProviders(getSavedAiProviders());
        window.addEventListener('ai-providers-changed', sync);
        return () => window.removeEventListener('ai-providers-changed', sync);
    }, []);

    const commitProviders = useCallback((next: AiProviderConfig[], toastText?: string) => {
        setProviders(next);
        saveAiProviders(next);
        if (toastText) {
            setBanner({ type: 'ok', text: toastText });
        }
    }, []);

    const readyCount = getReadyAiProviders(providers).length;
    const keylessReadyCount = providers.filter((p) => isProviderReady(p) && !p.requiresKey).length;
    const keyedReadyCount = providers.filter((p) => isProviderReady(p) && p.requiresKey).length;
    const chinaCount = providers.filter((p) => p.region === 'china').length;
    const keylessTotalCount = providers.filter((p) => !p.requiresKey).length;
    const keyedTotalCount = providers.filter((p) => p.requiresKey).length;

    const visibleProvidersWithIdx = providers
        .map((provider, idx) => ({ provider, idx }))
        .filter(({ provider }) => {
            if (providerFilter === 'keyless') return !provider.requiresKey;
            if (providerFilter === 'china') return provider.region === 'china';
            if (providerFilter === 'keyed') return provider.requiresKey;
            return true;
        });

    const handleToggleEnabled = (id: string) => {
        const next = providers.map((p) => (p.id === id ? { ...p, enabled: !p.enabled } : p));
        commitProviders(next);
    };

    const handleMove = (index: number, delta: -1 | 1) => {
        const target = index + delta;
        if (target < 0 || target >= providers.length) return;
        const next = [...providers];
        const [item] = next.splice(index, 1);
        next.splice(target, 0, item);
        commitProviders(next);
    };

    const handleUpdateField = <K extends keyof AiProviderConfig>(id: string, field: K, value: AiProviderConfig[K]) => {
        const next = providers.map((p) => (p.id === id ? { ...p, [field]: value } : p));
        setProviders(next);
        saveAiProviders(next);
    };

    const handleDeleteProvider = (id: string) => {
        const target = providers.find((p) => p.id === id);
        if (!target) return;
        if (!window.confirm(`هل تريد حذف الخادم «${target.name}» من القائمة؟`)) return;
        const next = providers.filter((p) => p.id !== id);
        commitProviders(next, `تم حذف «${target.name}» من القائمة.`);
        if (editingId === id) setEditingId(null);
    };

    const handleTestSingle = async (provider: AiProviderConfig) => {
        setTestingIds((prev) => ({ ...prev, [provider.id]: true }));
        setBanner(null);
        const res = await testAiProvider(provider);
        setTestResults((prev) => ({ ...prev, [provider.id]: res }));
        setTestingIds((prev) => ({ ...prev, [provider.id]: false }));
    };

    const handleTestAllReady = async () => {
        const ready = getReadyAiProviders(providers);
        if (ready.length === 0) {
            setBanner({ type: 'err', text: 'لا يوجد خادم مفعّل وجاهز للاختبار حالياً.' });
            return;
        }
        clearAiProviderCooldowns();
        setIsTestingAll(true);
        setBanner({ type: 'info', text: `جاري اختبار ${ready.length} خوادم جاهزة بالتتابع...` });
        let okCount = 0;
        for (const p of ready) {
            setTestingIds((prev) => ({ ...prev, [p.id]: true }));
            const res = await testAiProvider(p);
            if (res.ok) okCount++;
            setTestResults((prev) => ({ ...prev, [p.id]: res }));
            setTestingIds((prev) => ({ ...prev, [p.id]: false }));
        }
        setIsTestingAll(false);
        setBanner({
            type: okCount > 0 ? 'ok' : 'err',
            text:
                okCount > 0
                    ? `اكتمل الاختبار: ${okCount} من أصل ${ready.length} خوادم تستجيب بنجاح الآن.`
                    : 'لم يستجب أي خادم في هذه اللحظة — قد تكون الخوادم المجانية مشغولة مؤقتاً، جرّب بعد ثوانٍ أو أضف مفتاحاً مجانياً.',
        });
    };

    const handleFetchModels = async (provider: AiProviderConfig) => {
        setFetchingModelsId(provider.id);
        setModelsFetchError((prev) => ({ ...prev, [provider.id]: '' }));
        try {
            const list = await fetchAvailableModelsForProvider(provider);
            setFetchedModels((prev) => ({ ...prev, [provider.id]: list }));
            if (list.length === 0) {
                setModelsFetchError((prev) => ({ ...prev, [provider.id]: 'لم يتم العثور على قائمة موديلات من هذا الرابط.' }));
            }
        } catch (err: any) {
            setModelsFetchError((prev) => ({
                ...prev,
                [provider.id]: err?.message || 'تعذر جلب الموديلات من الخادم.',
            }));
        } finally {
            setFetchingModelsId(null);
        }
    };

    const handleAddCustomProvider = (e: React.FormEvent) => {
        e.preventDefault();
        if (!newDraft.endpoint.trim() || !newDraft.model.trim()) {
            setBanner({ type: 'err', text: 'يرجى إدخال رابط الخادم (Endpoint) واسم الموديل.' });
            return;
        }
        const entry: AiProviderConfig = {
            ...newDraft,
            id: `custom-${Date.now()}`,
            name: newDraft.name.trim() || newDraft.model.trim(),
            endpoint: newDraft.endpoint.trim(),
            modelsUrl: newDraft.modelsUrl?.trim() || undefined,
            model: newDraft.model.trim(),
            apiKey: newDraft.apiKey.trim(),
            signupUrl: newDraft.signupUrl?.trim() || undefined,
            notes: newDraft.notes?.trim() || undefined,
            isBuiltIn: false,
        };
        commitProviders([entry, ...providers], `تمت إضافة «${entry.name}» في أعلى قائمة الأولوية.`);
        setShowAddForm(false);
        setNewDraft({
            name: '',
            protocol: 'openai',
            endpoint: '',
            modelsUrl: '',
            model: '',
            apiKey: '',
            requiresKey: false,
            enabled: true,
            timeoutMs: 14000,
            signupUrl: '',
            notes: '',
            isBuiltIn: false,
        });
    };

    const handleResetDefaults = () => {
        if (!window.confirm('هل تريد استعادة قائمة الخوادم الافتراضية المحدّثة لعام 2026؟ (سيتم الحفاظ على مفاتيح API التي أدخلتها)')) {
            return;
        }
        const restored = resetAiProvidersToDefaults(true);
        setProviders(restored);
        setTestResults({});
        setBanner({ type: 'ok', text: 'تمت استعادة القائمة الافتراضية المحدّثة لعام 2026 مع الحفاظ على مفاتيحك.' });
    };

    const handleOpenJsonExport = () => {
        const nextOpen = !showJsonPanel;
        setShowJsonPanel(nextOpen);
        if (nextOpen) {
            setJsonText(exportAiProvidersJson(providers, includeKeysInExport));
        }
    };

    const handleImportJson = () => {
        try {
            const imported = importAiProvidersJson(jsonText);
            setProviders(imported);
            setTestResults({});
            setShowJsonPanel(false);
            setBanner({ type: 'ok', text: `تم استيراد ${imported.length} خوادم بنجاح.` });
        } catch (err: any) {
            setBanner({ type: 'err', text: err?.message || 'صيغة JSON غير صالحة.' });
        }
    };

    const handleTryExample = (query: string) => {
        window.dispatchEvent(new CustomEvent('trigger-ai-search', { detail: { query } }));
    };

    return (
        <div className="space-y-6" dir="rtl">
            {/* 1. Overview & Status Card */}
            <div className="bg-surface border border-border-default rounded-2xl p-4 sm:p-5 space-y-4">
                <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-2xl bg-accent/15 text-accent-text flex items-center justify-center shrink-0">
                            <SparklesIcon className="w-5 h-5" />
                        </div>
                        <div>
                            <h2 className="text-base sm:text-lg font-bold text-text-primary">
                                مصادر البحث الذكي (خوادم مفتوحة المصدر بالتبديل التلقائي)
                            </h2>
                            <p className="text-xs text-text-secondary mt-0.5 leading-relaxed">
                                يتصل التطبيق بأول خادم جاهز؛ وإذا كان مشغولاً أو توقف موديله، ينتقل تلقائياً للخادم التالي في السلسلة. البحث العادي يبقى أوفلاين 100%.
                            </p>
                        </div>
                    </div>

                    <span
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border ${
                            readyCount > 0
                                ? 'bg-primary/12 text-primary-text-strong border-primary/30'
                                : 'bg-danger/10 text-danger-text border-danger/30'
                        }`}
                    >
                        <span className={`w-2 h-2 rounded-full ${readyCount > 0 ? 'bg-primary' : 'bg-danger'}`} />
                        {readyCount > 0
                            ? `${readyCount} خوادم جاهزة (${keylessReadyCount} بدون مفتاح${keyedReadyCount > 0 ? ` + ${keyedReadyCount} بمفتاح` : ''})`
                            : 'لا يوجد خادم جاهز'}
                    </span>
                </div>

                {/* Action Toolbar */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                        type="button"
                        onClick={handleTestAllReady}
                        disabled={isTestingAll}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-60"
                    >
                        {isTestingAll ? <SpinnerIcon className="w-3.5 h-3.5 animate-spin" /> : <RefreshIcon className="w-3.5 h-3.5" />}
                        <span>{isTestingAll ? 'جاري اختبار السلسلة...' : 'اختبار الخوادم الجاهزة'}</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => setShowAddForm((v) => !v)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-surface-subtle hover:bg-surface-hover border border-border-default text-text-primary text-xs font-bold transition-colors cursor-pointer"
                    >
                        <PlusIcon className="w-3.5 h-3.5" />
                        <span>إضافة خادم جديد</span>
                    </button>

                    <button
                        type="button"
                        onClick={handleOpenJsonExport}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-surface-subtle hover:bg-surface-hover border border-border-default text-text-secondary hover:text-text-primary text-xs font-bold transition-colors cursor-pointer"
                    >
                        <CopyIcon className="w-3.5 h-3.5" />
                        <span>تصدير / استيراد JSON</span>
                    </button>

                    <button
                        type="button"
                        onClick={handleResetDefaults}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-surface-subtle hover:bg-surface-hover border border-border-default text-text-secondary hover:text-text-primary text-xs font-bold transition-colors cursor-pointer"
                    >
                        <RotateCcwIcon className="w-3.5 h-3.5" />
                        <span>استعادة قائمة 2026</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => setShowGuide((v) => !v)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-primary/10 hover:bg-primary/15 border border-primary/25 text-primary-text-strong text-xs font-bold transition-colors cursor-pointer mr-auto"
                    >
                        <InformationCircleIcon className="w-3.5 h-3.5" />
                        <span>{showGuide ? 'إخفاء دليل التحديث' : 'دليل تحديث المصادر مستقبلاً'}</span>
                    </button>
                </div>

                {banner && (
                    <div
                        className={`rounded-xl px-3.5 py-2.5 text-xs font-bold border ${
                            banner.type === 'ok'
                                ? 'bg-primary/10 text-primary-text-strong border-primary/25'
                                : banner.type === 'err'
                                  ? 'bg-danger/10 text-danger-text border-danger/25'
                                  : 'bg-accent/10 text-accent-text border-accent/25'
                        }`}
                    >
                        {banner.text}
                    </div>
                )}

                {/* Privacy note */}
                <div className="flex items-start gap-2.5 rounded-xl bg-primary/6 border border-primary/15 p-3 text-xs text-text-secondary leading-relaxed">
                    <ShieldCheckIcon className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                    <p>
                        كل المفاتيح وقائمة الخوادم تُحفظ <strong className="text-text-primary">محلياً داخل متصفحك فقط</strong>. يُرسل نص سؤالك فقط للخادم ليحوّله إلى فلاتر بحث، بينما تُنفَّذ الفلترة واستخراج الآيات محلياً 100% من المصحف الموثّق (صفر هلوسة).
                    </p>
                </div>
            </div>

            {/* 2. Future-Proof Update Instructions Guide (Collapsible) */}
            {showGuide && (
                <div className="bg-surface border border-primary/30 rounded-2xl p-4 sm:p-5 space-y-3.5 animate-fade-in">
                    <h3 className="text-sm sm:text-base font-bold text-text-primary flex items-center gap-2">
                        <InformationCircleIcon className="w-4 h-4 text-primary" />
                        <span>دليل صيانة وتحديث المصادر للأيام القادمة</span>
                    </h3>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-text-secondary leading-relaxed">
                        <div className="p-3 rounded-xl bg-surface-subtle border border-border-subtle space-y-1.5">
                            <p className="font-bold text-text-primary">١. كيف يعمل التبديل التلقائي (Failover)؟</p>
                            <p>
                                يقرأ التطبيق القائمة بالترتيب من <strong>#1</strong> إلى الأسفل. الخوادم التي تحتاج مفتاحاً ولم تُدخل مفتاحها تُتخطّى فوراً (0 مللي ثانية). عند انشغال أي خادم (429) أو انتهاء مهلته أو حذف موديله (404)، ينتقل تلقائياً للخادم التالي ويضع المشغول في فترة راحة 50 ثانية.
                            </p>
                        </div>

                        <div className="p-3 rounded-xl bg-surface-subtle border border-border-subtle space-y-1.5">
                            <p className="font-bold text-text-primary">٢. ماذا تفعل إذا توقف موديل مستقبلاً (خطأ 404)؟</p>
                            <p>
                                اضغط <strong>«تعديل»</strong> بجانب الخادم ← اضغط زر <strong>«جلب الموديلات الحية»</strong> ليقرأ التطبيق قائمة الموديلات العاملة حالياً من الخادم مباشرة ← انقر على أي موديل جديد ليُعتمد فوراً بدون تعديل أي كود!
                            </p>
                        </div>

                        <div className="p-3 rounded-xl bg-surface-subtle border border-border-subtle space-y-1.5">
                            <p className="font-bold text-text-primary">٣. أفضل خيار طويل الأمد لا يحتاج تحديثاً</p>
                            <p>
                                أنشئ مفتاحاً مجانياً (بدون بطاقة) في <strong>OpenRouter</strong> وألصقه في خادم <code dir="ltr" className="px-1 py-0.5 rounded bg-surface">openrouter/free</code> — هذا العنوان يوجّه طلبك دائماً إلى أحدث نموذج مفتوح المصدر مجاني متاح تلقائياً. أو مفتاح <strong>GroqCloud</strong> المجاني (1,000 طلب/يوم بسرعة خارقة).
                            </p>
                        </div>

                        <div className="p-3 rounded-xl bg-surface-subtle border border-border-subtle space-y-1.5">
                            <p className="font-bold text-text-primary">٤. كيف تضيف أي خادم مفتوح جديد في 2027 وما بعدها؟</p>
                            <p>
                                أي مزود عالمي أو خادم ذاتي (vLLM / Ollama / LM Studio / Cloudflare / Mistral / SambaNova) يدعم معيار <strong>OpenAI Chat Completions</strong> يعمل مباشرة: اضغط «إضافة خادم جديد» وأدخل الرابط المنتهي بـ <code dir="ltr" className="px-1 py-0.5 rounded bg-surface">/v1/chat/completions</code> واسم الموديل، ثم استخدم «تصدير JSON» للاحتفاظ بنسختك أو مشاركتها.
                            </p>
                        </div>
                    </div>
                </div>
            )}

            {/* 3. Add Custom Server Form */}
            {showAddForm && (
                <form
                    onSubmit={handleAddCustomProvider}
                    className="bg-surface border border-accent/35 rounded-2xl p-4 sm:p-5 space-y-3.5 animate-fade-in"
                >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                        <h3 className="text-sm font-bold text-text-primary">إضافة خادم ذكاء صناعي جديد</h3>
                        <div className="flex flex-wrap gap-1.5">
                            {CUSTOM_PROVIDER_TEMPLATES.map((tpl) => (
                                <button
                                    key={tpl.label}
                                    type="button"
                                    onClick={() =>
                                        setNewDraft((prev) => ({
                                            ...prev,
                                            name: tpl.name,
                                            protocol: tpl.protocol,
                                            endpoint: tpl.endpoint,
                                            modelsUrl: tpl.modelsUrl,
                                            model: tpl.model,
                                            requiresKey: tpl.requiresKey,
                                            signupUrl: tpl.signupUrl,
                                            notes: tpl.notes,
                                        }))
                                    }
                                    className="px-2.5 py-1 rounded-lg bg-surface-subtle hover:bg-accent/10 border border-border-default text-[11px] font-bold text-text-secondary hover:text-accent-text cursor-pointer"
                                >
                                    قالب: {tpl.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                            <label className="block text-[11px] font-bold text-text-secondary mb-1">اسم الخادم</label>
                            <input
                                type="text"
                                value={newDraft.name}
                                onChange={(e) => setNewDraft((d) => ({ ...d, name: e.target.value }))}
                                placeholder="مثال: خادم Qwen السريع"
                                className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-border-default text-xs text-text-primary focus:outline-none focus:ring-2 focus:ring-accent"
                            />
                        </div>
                        <div>
                            <label className="block text-[11px] font-bold text-text-secondary mb-1">البروتوكول</label>
                            <select
                                value={newDraft.protocol}
                                onChange={(e) => setNewDraft((d) => ({ ...d, protocol: e.target.value as AiProviderProtocol }))}
                                className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-border-default text-xs text-text-primary focus:outline-none focus:ring-2 focus:ring-accent"
                            >
                                <option value="openai">OpenAI-Compatible (القياسي لأغلب الخوادم)</option>
                                <option value="gemini">Google Gemini REST</option>
                            </select>
                        </div>
                        <div className="sm:col-span-2">
                            <label className="block text-[11px] font-bold text-text-secondary mb-1">رابط الخادم (Endpoint URL)</label>
                            <input
                                type="url"
                                dir="ltr"
                                required
                                value={newDraft.endpoint}
                                onChange={(e) => setNewDraft((d) => ({ ...d, endpoint: e.target.value }))}
                                placeholder="https://api.provider.com/v1/chat/completions"
                                className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-border-default text-xs font-mono text-text-primary focus:outline-none focus:ring-2 focus:ring-accent"
                            />
                        </div>
                        <div>
                            <label className="block text-[11px] font-bold text-text-secondary mb-1">اسم الموديل (Model ID)</label>
                            <input
                                type="text"
                                dir="ltr"
                                required
                                value={newDraft.model}
                                onChange={(e) => setNewDraft((d) => ({ ...d, model: e.target.value }))}
                                placeholder="llama-3.3-70b-instruct"
                                className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-border-default text-xs font-mono text-text-primary focus:outline-none focus:ring-2 focus:ring-accent"
                            />
                        </div>
                        <div>
                            <label className="block text-[11px] font-bold text-text-secondary mb-1">مفتاح API (اختياري للخوادم المفتوحة)</label>
                            <input
                                type="password"
                                dir="ltr"
                                value={newDraft.apiKey}
                                onChange={(e) => setNewDraft((d) => ({ ...d, apiKey: e.target.value }))}
                                placeholder="اتركه فارغاً إن كان بدون مفتاح"
                                className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-border-default text-xs font-mono text-text-primary focus:outline-none focus:ring-2 focus:ring-accent"
                            />
                        </div>
                    </div>

                    <label className="inline-flex items-center gap-2 text-xs text-text-secondary cursor-pointer">
                        <input
                            type="checkbox"
                            checked={newDraft.requiresKey}
                            onChange={(e) => setNewDraft((d) => ({ ...d, requiresKey: e.target.checked }))}
                            className="rounded border-border-default accent-accent"
                        />
                        <span>هذا الخادم يتطلب مفتاح API (تخطَّه تلقائياً إن كان المفتاح فارغاً)</span>
                    </label>

                    <div className="flex items-center gap-2 pt-1">
                        <button
                            type="submit"
                            className="px-4 py-2 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-bold cursor-pointer"
                        >
                            حفظ وإضافة في أعلى الأولوية
                        </button>
                        <button
                            type="button"
                            onClick={() => setShowAddForm(false)}
                            className="px-3.5 py-2 rounded-xl bg-surface-subtle hover:bg-surface-hover border border-border-default text-xs font-bold text-text-secondary cursor-pointer"
                        >
                            إلغاء
                        </button>
                    </div>
                </form>
            )}

            {/* 4. JSON Export / Import Panel */}
            {showJsonPanel && (
                <div className="bg-surface border border-border-default rounded-2xl p-4 sm:p-5 space-y-3 animate-fade-in">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                        <h3 className="text-sm font-bold text-text-primary">تصدير أو استيراد قائمة الخوادم (JSON)</h3>
                        <label className="inline-flex items-center gap-2 text-xs text-text-secondary cursor-pointer">
                            <input
                                type="checkbox"
                                checked={includeKeysInExport}
                                onChange={(e) => {
                                    const checked = e.target.checked;
                                    setIncludeKeysInExport(checked);
                                    setJsonText(exportAiProvidersJson(providers, checked));
                                }}
                                className="rounded border-border-default accent-accent"
                            />
                            <span>تضمين مفاتيح API عند التصدير</span>
                        </label>
                    </div>
                    <textarea
                        dir="ltr"
                        rows={8}
                        value={jsonText}
                        onChange={(e) => setJsonText(e.target.value)}
                        className="w-full p-3 rounded-xl bg-surface-subtle border border-border-default text-[11px] font-mono text-text-primary focus:outline-none focus:ring-2 focus:ring-accent"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                        <button
                            type="button"
                            onClick={() => {
                                copyToClipboard(jsonText);
                                setBanner({ type: 'ok', text: 'تم نسخ قائمة الخوادم (JSON) إلى الحافظة.' });
                            }}
                            className="px-3.5 py-2 rounded-xl bg-surface-subtle hover:bg-surface-hover border border-border-default text-xs font-bold text-text-primary cursor-pointer"
                        >
                            نسخ JSON
                        </button>
                        <button
                            type="button"
                            onClick={handleImportJson}
                            className="px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-white text-xs font-bold cursor-pointer"
                        >
                            اعتماد واستيراد القائمة
                        </button>
                        <button
                            type="button"
                            onClick={() => setShowJsonPanel(false)}
                            className="px-3 py-2 rounded-xl bg-surface-subtle text-xs font-bold text-text-secondary cursor-pointer"
                        >
                            إغلاق
                        </button>
                    </div>
                </div>
            )}

            {/* 5. Ordered Failover Chain List */}
            <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap px-1">
                    <h3 className="text-sm font-bold text-text-primary">
                        سلسلة الخوادم حسب أولوية الاتصال ({providers.length})
                    </h3>
                    <span className="text-[11px] text-text-muted">
                        الأعلى يُجرَّب أولاً • عند الفشل يُحوَّل للتالي تلقائياً
                    </span>
                </div>

                {/* Category Filter Pills */}
                <div className="flex items-center gap-1.5 flex-wrap px-0.5">
                    {[
                        { id: 'all' as const, label: `الكل (${providers.length})` },
                        { id: 'keyless' as const, label: `بدون مفتاح — فوري (${keylessTotalCount})` },
                        { id: 'china' as const, label: `صينية مفتوحة المصدر (${chinaCount})` },
                        { id: 'keyed' as const, label: `بمفتاح مجاني (${keyedTotalCount})` },
                    ].map((tab) => (
                        <button
                            key={tab.id}
                            type="button"
                            onClick={() => setProviderFilter(tab.id)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                                providerFilter === tab.id
                                    ? 'bg-accent text-white border-accent shadow-2xs'
                                    : 'bg-surface-subtle hover:bg-surface-hover text-text-secondary border-border-default'
                            }`}
                        >
                            {tab.label}
                        </button>
                    ))}
                </div>

                {visibleProvidersWithIdx.map(({ provider, idx }) => {
                    const ready = isProviderReady(provider);
                    const isEditing = editingId === provider.id;
                    const isTesting = Boolean(testingIds[provider.id]);
                    const testRes = testResults[provider.id];
                    const liveModels = fetchedModels[provider.id];
                    const modelErr = modelsFetchError[provider.id];
                    const needsKeyWarning = provider.enabled && provider.requiresKey && !provider.apiKey.trim();

                    return (
                        <div
                            key={provider.id}
                            className={`rounded-2xl border transition-all ${
                                ready
                                    ? 'bg-surface border-border-default shadow-2xs'
                                    : 'bg-surface-subtle/60 border-border-subtle opacity-85'
                            }`}
                        >
                            <div className="p-3.5 sm:p-4 flex flex-col gap-2.5">
                                <div className="flex items-start justify-between gap-2.5 flex-wrap">
                                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                                        {/* Priority badge & Up/Down controls */}
                                        <div className="flex flex-col items-center gap-0.5 shrink-0">
                                            <button
                                                type="button"
                                                disabled={idx === 0}
                                                onClick={() => handleMove(idx, -1)}
                                                title="رفع الأولوية"
                                                className="w-6 h-5 rounded bg-surface-subtle hover:bg-surface-hover border border-border-subtle text-[10px] font-bold text-text-secondary disabled:opacity-30 cursor-pointer"
                                            >
                                                ▲
                                            </button>
                                            <span className="text-[10px] font-mono font-bold text-text-muted">#{idx + 1}</span>
                                            <button
                                                type="button"
                                                disabled={idx === providers.length - 1}
                                                onClick={() => handleMove(idx, 1)}
                                                title="خفض الأولوية"
                                                className="w-6 h-5 rounded bg-surface-subtle hover:bg-surface-hover border border-border-subtle text-[10px] font-bold text-text-secondary disabled:opacity-30 cursor-pointer"
                                            >
                                                ▼
                                            </button>
                                        </div>

                                        <div className="min-w-0 flex-1 space-y-1">
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <span className="text-xs sm:text-sm font-bold text-text-primary leading-snug">
                                                    {provider.name}
                                                </span>

                                                {provider.region === 'china' && (
                                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/12 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                                                        صيني مفتوح
                                                    </span>
                                                )}

                                                {provider.region === 'local' && (
                                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-surface-subtle text-text-secondary border border-border-default">
                                                        محلي
                                                    </span>
                                                )}

                                                {!provider.requiresKey ? (
                                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-primary/12 text-primary-text-strong border border-primary/25">
                                                        بدون مفتاح
                                                    </span>
                                                ) : provider.apiKey.trim() ? (
                                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-accent/15 text-accent-text border border-accent/30">
                                                        مفتاح محفوظ ✓
                                                    </span>
                                                ) : (
                                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-surface-subtle text-text-muted border border-border-default">
                                                        يحتاج مفتاح مجاني (يُتخطى تلقائياً)
                                                    </span>
                                                )}

                                                {testRes && (
                                                    <span
                                                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                                            testRes.ok
                                                                ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                                                                : 'bg-danger/10 text-danger-text border-danger/30'
                                                        }`}
                                                    >
                                                        {testRes.ok ? `✓ ${testRes.message}` : `✕ ${testRes.message}`}
                                                    </span>
                                                )}
                                            </div>

                                            <div className="flex items-center gap-2 flex-wrap text-[11px] font-mono text-text-muted" dir="ltr">
                                                <span className="px-1.5 py-0.5 rounded bg-surface-subtle border border-border-subtle text-text-secondary truncate max-w-[260px]">
                                                    {provider.model}
                                                </span>
                                                <span className="truncate max-w-[300px] opacity-80">{provider.endpoint}</span>
                                            </div>

                                            {provider.notes && (
                                                <p className="text-[11px] text-text-secondary leading-relaxed">{provider.notes}</p>
                                            )}
                                        </div>
                                    </div>

                                    {/* Row controls */}
                                    <div className="flex items-center gap-1.5 shrink-0">
                                        <button
                                            type="button"
                                            onClick={() => handleTestSingle(provider)}
                                            disabled={isTesting || needsKeyWarning}
                                            title={needsKeyWarning ? 'أدخل مفتاح API أولاً من زر تعديل' : 'اختبار الخادم الآن'}
                                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-surface-subtle hover:bg-surface-hover border border-border-default text-[11px] font-bold text-text-primary transition-colors cursor-pointer disabled:opacity-45"
                                        >
                                            {isTesting ? <SpinnerIcon className="w-3 h-3 animate-spin" /> : <CheckIcon className="w-3 h-3 text-primary" />}
                                            <span>اختبار</span>
                                        </button>

                                        <button
                                            type="button"
                                            onClick={() => setEditingId(isEditing ? null : provider.id)}
                                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${
                                                isEditing
                                                    ? 'bg-accent text-white border-accent'
                                                    : 'bg-surface-subtle hover:bg-surface-hover border-border-default text-text-secondary hover:text-text-primary'
                                            }`}
                                        >
                                            <PencilIcon className="w-3 h-3" />
                                            <span>{isEditing ? 'إغلاق' : needsKeyWarning ? 'إضافة مفتاح' : 'تعديل'}</span>
                                        </button>

                                        <label
                                            className="inline-flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-surface-subtle border border-border-default cursor-pointer select-none"
                                            title={provider.enabled ? 'مفعّل في السلسلة' : 'معطّل'}
                                        >
                                            <input
                                                type="checkbox"
                                                checked={provider.enabled}
                                                onChange={() => handleToggleEnabled(provider.id)}
                                                className="accent-primary cursor-pointer"
                                            />
                                            <span className="text-[11px] font-bold text-text-secondary">
                                                {provider.enabled ? 'مفعّل' : 'معطّل'}
                                            </span>
                                        </label>

                                        {!provider.isBuiltIn && (
                                            <button
                                                type="button"
                                                onClick={() => handleDeleteProvider(provider.id)}
                                                title="حذف الخادم"
                                                className="p-1.5 rounded-lg bg-danger/10 hover:bg-danger/15 text-danger-text cursor-pointer"
                                            >
                                                <TrashIcon className="w-3.5 h-3.5" />
                                            </button>
                                        )}
                                    </div>
                                </div>

                                {/* Inline Editor Drawer */}
                                {isEditing && (
                                    <div className="pt-3 mt-1 border-t border-border-subtle space-y-3 animate-fade-in">
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                            <div>
                                                <label className="block text-[11px] font-bold text-text-secondary mb-1">اسم العرض</label>
                                                <input
                                                    type="text"
                                                    value={provider.name}
                                                    onChange={(e) => handleUpdateField(provider.id, 'name', e.target.value)}
                                                    className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-border-default text-xs text-text-primary focus:outline-none focus:ring-2 focus:ring-accent"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-[11px] font-bold text-text-secondary mb-1">البروتوكول</label>
                                                <select
                                                    value={provider.protocol}
                                                    onChange={(e) =>
                                                        handleUpdateField(provider.id, 'protocol', e.target.value as AiProviderProtocol)
                                                    }
                                                    className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-border-default text-xs text-text-primary focus:outline-none focus:ring-2 focus:ring-accent"
                                                >
                                                    <option value="openai">OpenAI-Compatible</option>
                                                    <option value="gemini">Google Gemini REST</option>
                                                </select>
                                            </div>
                                            <div className="sm:col-span-2">
                                                <label className="block text-[11px] font-bold text-text-secondary mb-1">
                                                    رابط الخادم (Endpoint URL)
                                                </label>
                                                <input
                                                    type="url"
                                                    dir="ltr"
                                                    value={provider.endpoint}
                                                    onChange={(e) => handleUpdateField(provider.id, 'endpoint', e.target.value)}
                                                    className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-border-default text-xs font-mono text-text-primary focus:outline-none focus:ring-2 focus:ring-accent"
                                                />
                                            </div>
                                            <div>
                                                <div className="flex items-center justify-between gap-2 mb-1">
                                                    <label className="text-[11px] font-bold text-text-secondary">اسم الموديل (Model ID)</label>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleFetchModels(provider)}
                                                        disabled={fetchingModelsId === provider.id}
                                                        className="text-[11px] font-bold text-accent-text hover:underline inline-flex items-center gap-1 cursor-pointer"
                                                    >
                                                        {fetchingModelsId === provider.id ? (
                                                            <SpinnerIcon className="w-3 h-3 animate-spin" />
                                                        ) : (
                                                            <RefreshIcon className="w-3 h-3" />
                                                        )}
                                                        <span>جلب الموديلات الحية</span>
                                                    </button>
                                                </div>
                                                <input
                                                    type="text"
                                                    dir="ltr"
                                                    value={provider.model}
                                                    onChange={(e) => handleUpdateField(provider.id, 'model', e.target.value)}
                                                    className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-border-default text-xs font-mono text-text-primary focus:outline-none focus:ring-2 focus:ring-accent"
                                                />
                                            </div>

                                            <div>
                                                <div className="flex items-center justify-between gap-2 mb-1">
                                                    <label className="text-[11px] font-bold text-text-secondary">
                                                        مفتاح API {provider.requiresKey ? '(مطلوب لهذا الخادم)' : '(اختياري)'}
                                                    </label>
                                                    {provider.signupUrl && (
                                                        <button
                                                            type="button"
                                                            onClick={() => openExternalLink(null, provider.signupUrl!)}
                                                            className="text-[11px] font-bold text-primary hover:underline cursor-pointer"
                                                        >
                                                            احصل على مفتاح مجاني ←
                                                        </button>
                                                    )}
                                                </div>
                                                <div className="relative flex items-center">
                                                    <input
                                                        type={revealedKeys[provider.id] ? 'text' : 'password'}
                                                        dir="ltr"
                                                        value={provider.apiKey}
                                                        onChange={(e) => handleUpdateField(provider.id, 'apiKey', e.target.value)}
                                                        placeholder={provider.requiresKey ? 'ألصق المفتاح هنا...' : 'اختياري (يعمل بدونه)'}
                                                        className="w-full pl-9 pr-3 py-2 rounded-xl bg-surface-subtle border border-border-default text-xs font-mono text-text-primary focus:outline-none focus:ring-2 focus:ring-accent"
                                                    />
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            setRevealedKeys((prev) => ({ ...prev, [provider.id]: !prev[provider.id] }))
                                                        }
                                                        className="absolute left-2.5 text-text-muted hover:text-text-primary cursor-pointer"
                                                        aria-label="إظهار أو إخفاء المفتاح"
                                                    >
                                                        {revealedKeys[provider.id] ? (
                                                            <EyeSlashIcon className="w-4 h-4" />
                                                        ) : (
                                                            <EyeIcon className="w-4 h-4" />
                                                        )}
                                                    </button>
                                                </div>
                                            </div>
                                        </div>

                                        {modelErr && (
                                            <p className="text-[11px] font-bold text-danger-text">{modelErr}</p>
                                        )}

                                        {liveModels && liveModels.length > 0 && (
                                            <div className="space-y-1.5 bg-surface-subtle/80 border border-border-subtle rounded-xl p-2.5">
                                                <p className="text-[11px] font-bold text-text-secondary">
                                                    الموديلات الحية المتاحة الآن على هذا الخادم ({liveModels.length}) — انقر للاختيار:
                                                </p>
                                                <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto" dir="ltr">
                                                    {liveModels.map((m) => (
                                                        <button
                                                            key={m}
                                                            type="button"
                                                            onClick={() => {
                                                                handleUpdateField(provider.id, 'model', m);
                                                                setBanner({
                                                                    type: 'ok',
                                                                    text: `تم تحديث موديل «${provider.name}» إلى ${m}`,
                                                                });
                                                            }}
                                                            className={`px-2 py-1 rounded-lg text-[11px] font-mono border transition-colors cursor-pointer ${
                                                                provider.model === m
                                                                    ? 'bg-accent text-white border-accent font-bold'
                                                                    : 'bg-surface hover:bg-accent/10 text-text-secondary border-border-default'
                                                            }`}
                                                        >
                                                            {m}
                                                        </button>
                                                    ))}
                                                </div>
                                            </div>
                                        )}

                                        <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
                                            <label className="inline-flex items-center gap-2 text-[11px] text-text-secondary cursor-pointer">
                                                <input
                                                    type="checkbox"
                                                    checked={provider.requiresKey}
                                                    onChange={(e) => handleUpdateField(provider.id, 'requiresKey', e.target.checked)}
                                                    className="accent-accent"
                                                />
                                                <span>يتطلب مفتاح API</span>
                                            </label>

                                            <div className="flex items-center gap-2">
                                                {provider.apiKey.trim() && (
                                                    <button
                                                        type="button"
                                                        onClick={() => handleUpdateField(provider.id, 'apiKey', '')}
                                                        className="text-[11px] font-bold text-danger-text hover:underline cursor-pointer"
                                                    >
                                                        مسح المفتاح
                                                    </button>
                                                )}
                                                <button
                                                    type="button"
                                                    onClick={() => handleTestSingle(provider)}
                                                    disabled={isTesting}
                                                    className="px-3 py-1.5 rounded-lg bg-accent hover:bg-accent-hover text-white text-[11px] font-bold cursor-pointer disabled:opacity-60"
                                                >
                                                    {isTesting ? 'جاري الاختبار...' : 'اختبار الخادم الآن'}
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    );
                })}
            </div>

            {/* 6. Tryable AI Query Examples */}
            <div className="bg-surface border border-border-default rounded-2xl p-4 sm:p-5 space-y-3">
                <div>
                    <h3 className="text-sm sm:text-base font-bold text-text-primary">جرّب البحث الذكي الآن</h3>
                    <p className="text-xs text-text-secondary mt-0.5">
                        انقر على أي مثال لاختبار سلسلة الخوادم المفتوحة المصدر مباشرة على المصحف:
                    </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {AI_SEARCH_EXAMPLE_QUERIES.map((ex) => (
                        <button
                            key={ex.query}
                            type="button"
                            onClick={() => handleTryExample(ex.query)}
                            className="flex items-start gap-2.5 p-3 rounded-xl bg-surface-subtle hover:bg-accent/8 border border-border-subtle hover:border-accent/35 text-right transition-colors cursor-pointer group"
                        >
                            <SearchIcon className="w-4 h-4 text-accent-text shrink-0 mt-0.5" />
                            <div className="min-w-0">
                                <span className="block text-[10px] font-bold text-accent-text mb-0.5">{ex.label}</span>
                                <span className="block text-xs font-medium text-text-primary group-hover:text-accent-text transition-colors leading-snug">
                                    {ex.query}
                                </span>
                            </div>
                        </button>
                    ))}
                </div>
            </div>
        </div>
    );
};

export default AiSearchSettings;
