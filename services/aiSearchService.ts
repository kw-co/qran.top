/**
 * Multi-Provider Open-Source AI Search Planner Service (2026 Failover Architecture).
 *
 * - Runs an ordered failover chain of open-source LLM servers directly from the browser.
 * - Includes verified 2026 keyless open-source servers out-of-the-box (OVHcloud AI, Pollinations,
 *   Kilo Gateway, LLM7) PLUS optional free-tier BYOK open-source providers (Groq, OpenRouter Auto-Free,
 *   Gemini, SambaNova) and local Ollama.
 * - Automatically fails over to the next server on timeout, 429/402 rate limits, 404 deprecated models,
 *   5xx outages, CORS/network failures, or invalid JSON — with an in-memory cooldown tracker.
 * - Full user-editable server list persisted in localStorage, with live model discovery (/models),
 *   single/all server diagnostics, JSON import/export, and reset-to-defaults.
 */

import { safeLocalStorage } from '../utils/storage';
import { validateAndSanitizeQueryPlan, type QuranQueryPlan } from '../utils/aiQueryEngine';

export const AI_PROVIDERS_STORAGE_KEY = 'qran_ai_providers_v1';
// Legacy storage keys (preserved for seamless migration of any previously saved Gemini key)
export const LEGACY_GEMINI_API_KEY_STORAGE_KEY = 'qran_gemini_api_key';
export const LEGACY_GEMINI_MODEL_STORAGE_KEY = 'qran_gemini_model';

export type AiProviderProtocol = 'openai' | 'gemini';

export interface AiProviderConfig {
    id: string;
    name: string;
    protocol: AiProviderProtocol;
    endpoint: string;
    model: string;
    apiKey: string;
    requiresKey: boolean;
    enabled: boolean;
    timeoutMs?: number;
    modelsUrl?: string;
    signupUrl?: string;
    notes?: string;
    isBuiltIn?: boolean;
}

export interface AiAttemptLog {
    providerId: string;
    providerName: string;
    model: string;
    status: 'success' | 'failed' | 'skipped_cooldown';
    latencyMs: number;
    error?: string;
}

export interface AiTranslationResult {
    plan: QuranQueryPlan;
    providerId: string;
    providerName: string;
    model: string;
    latencyMs: number;
    attempts: AiAttemptLog[];
    fellBack: boolean;
}

export interface AiProviderTestResult {
    ok: boolean;
    latencyMs: number;
    message: string;
    httpStatus?: number;
    sampleExplanation?: string;
}

export const AI_SEARCH_EXAMPLE_QUERIES: Array<{ query: string; label: string }> = [
    { query: 'الآيات في السور المكية التي ورد فيها موسى وفرعون بدون هارون', label: 'بحث مركّب + استبعاد' },
    { query: 'آيات عن بر الوالدين', label: 'بحث دلالي وموضوعي' },
    { query: 'كل الآيات التي تبدأ بـ يا أيها الذين آمنوا في سورة البقرة', label: 'بداية الآية + نطاق' },
    { query: 'أطول 10 آيات في القرآن', label: 'ترتيب بالطول + حد' },
    { query: 'الآيات التي تجمع كل حروف الهجاء العربية', label: 'خصائص الحروف' },
    { query: 'آيات في جزء عم أقل من 5 كلمات وتنتهي بحرف الدال', label: 'عدد الكلمات + الفاصلة' },
    { query: 'الآيات التي لا تحتوي على حرف الراء في السور المقطعة', label: 'غياب حرف + المقطعات' },
    { query: 'ودّيني لآية الدين', label: 'انتقال ذكي مباشر' },
];

/**
 * Curated & live-verified 2026 open-source LLM provider list.
 *
 * Ordering strategy:
 * - Keyed free-tier powerhouses (GroqCloud & OpenRouter Auto-Free) sit at top:
 *   if no key is entered, they are skipped in 0ms automatically; as soon as a user
 *   adds a free key, they take priority automatically!
 * - Immediately below sit 5 verified keyless open-source servers (CORS: *)
 *   so the AI search works out-of-the-box with ZERO setup and automatic failover.
 */
export const DEFAULT_AI_PROVIDERS: AiProviderConfig[] = [
    {
        id: 'groq-gpt-oss',
        name: 'GroqCloud — GPT-OSS 20B (فائق السرعة)',
        protocol: 'openai',
        endpoint: 'https://api.groq.com/openai/v1/chat/completions',
        modelsUrl: 'https://api.groq.com/openai/v1/models',
        model: 'openai/gpt-oss-20b',
        apiKey: '',
        requiresKey: true,
        enabled: true,
        timeoutMs: 11000,
        signupUrl: 'https://console.groq.com/keys',
        notes: 'أسرع خادم مفتوح المصدر (أقل من 0.5 ثانية) — حصة مجانية دائمة (1,000 طلب/يوم بدون بطاقة بنكية).',
        isBuiltIn: true,
    },
    {
        id: 'openrouter-free',
        name: 'OpenRouter — الموجّه المجاني التلقائي',
        protocol: 'openai',
        endpoint: 'https://openrouter.ai/api/v1/chat/completions',
        modelsUrl: 'https://openrouter.ai/api/v1/models',
        model: 'openrouter/free',
        apiKey: '',
        requiresKey: true,
        enabled: true,
        timeoutMs: 16000,
        signupUrl: 'https://openrouter.ai/keys',
        notes: 'الموديل openrouter/free يختار تلقائياً أحدث نموذج مفتوح المصدر مجاني متاح ولا يتوقف عند حذف الموديلات القديمة (مفتاح مجاني بدون بطاقة).',
        isBuiltIn: true,
    },
    {
        id: 'ovh-llama-3.3-70b',
        name: 'OVHcloud AI — Llama 3.3 70B',
        protocol: 'openai',
        endpoint: 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/chat/completions',
        modelsUrl: 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/models',
        model: 'Meta-Llama-3_3-70B-Instruct',
        apiKey: '',
        requiresKey: false,
        enabled: true,
        timeoutMs: 13000,
        signupUrl: 'https://endpoints.ai.cloud.ovh.net',
        notes: 'خادم أوروبي رسمي مفتوح المصدر — عالي الدقة وسريع (~1 ثانية) مجاناً بدون مفتاح.',
        isBuiltIn: true,
    },
    {
        id: 'kilo-particle-free',
        name: 'Kilo Gateway — Particle-1 Free',
        protocol: 'openai',
        endpoint: 'https://api.kilo.ai/api/gateway/chat/completions',
        modelsUrl: 'https://api.kilo.ai/api/gateway/models',
        model: 'particle-ai/particle-1:free',
        apiKey: '',
        requiresKey: false,
        enabled: true,
        timeoutMs: 16000,
        signupUrl: 'https://kilo.ai',
        notes: 'بوابة نماذج مجانية مفتوحة بدون حساب أو مفتاح — عالية الدقة في JSON والعربية.',
        isBuiltIn: true,
    },
    {
        id: 'ovh-mistral-small',
        name: 'OVHcloud AI — Mistral Small 3.2 (24B)',
        protocol: 'openai',
        endpoint: 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/chat/completions',
        modelsUrl: 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/models',
        model: 'Mistral-Small-3.2-24B-Instruct-2506',
        apiKey: '',
        requiresKey: false,
        enabled: true,
        timeoutMs: 13000,
        signupUrl: 'https://endpoints.ai.cloud.ovh.net',
        notes: 'نموذج Mistral 24B مفتوح المصدر عبر OVHcloud — بديل دقيق وسريع بدون مفتاح.',
        isBuiltIn: true,
    },
    {
        id: 'kilo-intellect-4-free',
        name: 'Kilo Gateway — Intellect-4 Free (مفتوح المصدر)',
        protocol: 'openai',
        endpoint: 'https://api.kilo.ai/api/gateway/chat/completions',
        modelsUrl: 'https://api.kilo.ai/api/gateway/models',
        model: 'prime-intellect/intellect-4:free',
        apiKey: '',
        requiresKey: false,
        enabled: true,
        timeoutMs: 18000,
        signupUrl: 'https://kilo.ai',
        notes: 'نموذج استدلال مفتوح المصدر عبر بوابة Kilo بدون حساب أو مفتاح.',
        isBuiltIn: true,
    },
    {
        id: 'pollinations-fast',
        name: 'Pollinations.ai — OpenAI Fast',
        protocol: 'openai',
        endpoint: 'https://text.pollinations.ai/openai',
        modelsUrl: 'https://text.pollinations.ai/models',
        model: 'openai-fast',
        apiKey: '',
        requiresKey: false,
        enabled: true,
        timeoutMs: 16000,
        signupUrl: 'https://pollinations.ai',
        notes: 'منصة مفتوحة المصدر تعمل مجاناً بدون مفتاح (احتياطي تلقائي عند انشغال الخوادم السابقة).',
        isBuiltIn: true,
    },
    {
        id: 'llm7-default',
        name: 'LLM7.io — الخادم المجتمعي المجاني',
        protocol: 'openai',
        endpoint: 'https://api.llm7.io/v1/chat/completions',
        modelsUrl: 'https://api.llm7.io/v1/models',
        model: 'default',
        apiKey: '',
        requiresKey: false,
        enabled: true,
        timeoutMs: 13000,
        signupUrl: 'https://llm7.io',
        notes: 'خادم مجتمعي مفتوح بحصة مجانية بدون تسجيل (مع إمكانية إضافة مفتاح اختياري لرفع الحصة).',
        isBuiltIn: true,
    },
    {
        id: 'gemini-flash',
        name: 'Google Gemini — 2.5 Flash (احتياطي)',
        protocol: 'gemini',
        endpoint: 'https://generativelanguage.googleapis.com/v1beta',
        modelsUrl: 'https://generativelanguage.googleapis.com/v1beta/models',
        model: 'gemini-2.5-flash',
        apiKey: '',
        requiresKey: true,
        enabled: true,
        timeoutMs: 15000,
        signupUrl: 'https://aistudio.google.com/apikey',
        notes: 'خيار احتياطي إضافي لمن يملك مفتاح Google AI Studio مجاني.',
        isBuiltIn: true,
    },
    {
        id: 'sambanova-llama',
        name: 'SambaNova Cloud — Llama 3.3 70B',
        protocol: 'openai',
        endpoint: 'https://api.sambanova.ai/v1/chat/completions',
        modelsUrl: 'https://api.sambanova.ai/v1/models',
        model: 'Meta-Llama-3.3-70B-Instruct',
        apiKey: '',
        requiresKey: true,
        enabled: true,
        timeoutMs: 13000,
        signupUrl: 'https://cloud.sambanova.ai/apis',
        notes: 'خادم سريع لنماذج Llama وDeepSeek المفتوحة (مفتاح مجاني بدون بطاقة).',
        isBuiltIn: true,
    },
    {
        id: 'ollama-local',
        name: 'Ollama محلي (على جهازك بدون إنترنت)',
        protocol: 'openai',
        endpoint: 'http://localhost:11434/v1/chat/completions',
        modelsUrl: 'http://localhost:11434/v1/models',
        model: 'qwen2.5:7b',
        apiKey: '',
        requiresKey: false,
        enabled: false,
        timeoutMs: 22000,
        signupUrl: 'https://ollama.com',
        notes: 'فعّله فقط إذا كان Ollama يعمل محلياً على جهازك (مع ضبط OLLAMA_ORIGINS=*).',
        isBuiltIn: true,
    },
];

// In-memory rate-limit cooldown tracker (providerId -> epoch ms until retry)
const providerCooldownUntil = new Map<string, number>();

export function clearAiProviderCooldowns(): void {
    providerCooldownUntil.clear();
}

export function getProviderCooldownRemainingSec(providerId: string): number {
    const until = providerCooldownUntil.get(providerId);
    if (!until) return 0;
    const rem = Math.ceil((until - Date.now()) / 1000);
    if (rem <= 0) {
        providerCooldownUntil.delete(providerId);
        return 0;
    }
    return rem;
}

function cloneDefaultProviders(): AiProviderConfig[] {
    return DEFAULT_AI_PROVIDERS.map((p) => ({ ...p }));
}

function sanitizeProvider(raw: any, idx: number): AiProviderConfig | null {
    if (!raw || typeof raw !== 'object') return null;
    const endpoint = typeof raw.endpoint === 'string' ? raw.endpoint.trim() : '';
    const model = typeof raw.model === 'string' ? raw.model.trim() : '';
    if (!endpoint || !model) return null;
    const protocol: AiProviderProtocol = raw.protocol === 'gemini' ? 'gemini' : 'openai';
    const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : `custom-${Date.now()}-${idx}`;
    const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : model;
    return {
        id,
        name,
        protocol,
        endpoint,
        model,
        apiKey: typeof raw.apiKey === 'string' ? raw.apiKey.trim() : '',
        requiresKey: Boolean(raw.requiresKey),
        enabled: raw.enabled !== false,
        timeoutMs:
            typeof raw.timeoutMs === 'number' && Number.isFinite(raw.timeoutMs)
                ? Math.max(4000, Math.min(45000, Math.round(raw.timeoutMs)))
                : 15000,
        modelsUrl: typeof raw.modelsUrl === 'string' ? raw.modelsUrl.trim() : undefined,
        signupUrl: typeof raw.signupUrl === 'string' ? raw.signupUrl.trim() : undefined,
        notes: typeof raw.notes === 'string' ? raw.notes.trim() : undefined,
        isBuiltIn: Boolean(raw.isBuiltIn),
    };
}

export function getSavedAiProviders(): AiProviderConfig[] {
    try {
        const raw = safeLocalStorage.getItem(AI_PROVIDERS_STORAGE_KEY);
        if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed) && parsed.length > 0) {
                const sanitized = parsed
                    .map((item, idx) => sanitizeProvider(item, idx))
                    .filter((item): item is AiProviderConfig => item !== null);
                if (sanitized.length > 0) return sanitized;
            }
        }
    } catch {
        // Fallback to defaults below
    }

    // First-time load: return defaults and seamlessly migrate any legacy Gemini API key
    const defaults = cloneDefaultProviders();
    const legacyGeminiKey = (safeLocalStorage.getItem(LEGACY_GEMINI_API_KEY_STORAGE_KEY) || '').trim();
    const legacyGeminiModel = (safeLocalStorage.getItem(LEGACY_GEMINI_MODEL_STORAGE_KEY) || '').trim();
    if (legacyGeminiKey) {
        const geminiIdx = defaults.findIndex((p) => p.id === 'gemini-flash');
        if (geminiIdx !== -1) {
            defaults[geminiIdx].apiKey = legacyGeminiKey;
            if (legacyGeminiModel) defaults[geminiIdx].model = legacyGeminiModel;
            defaults[geminiIdx].enabled = true;
            // Move configured Gemini provider to top so user's saved key is used first
            const [geminiEntry] = defaults.splice(geminiIdx, 1);
            defaults.unshift(geminiEntry);
        }
    }
    return defaults;
}

export function saveAiProviders(providers: AiProviderConfig[]): void {
    const clean = providers
        .map((p, idx) => sanitizeProvider(p, idx))
        .filter((p): p is AiProviderConfig => p !== null);
    safeLocalStorage.setItem(AI_PROVIDERS_STORAGE_KEY, JSON.stringify(clean));
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('ai-providers-changed'));
    }
}

export function resetAiProvidersToDefaults(preserveUserKeys = true): AiProviderConfig[] {
    const current = preserveUserKeys ? getSavedAiProviders() : [];
    const keyById = new Map<string, string>();
    for (const p of current) {
        if (p.apiKey.trim()) keyById.set(p.id, p.apiKey.trim());
    }
    const fresh = cloneDefaultProviders().map((p) => ({
        ...p,
        apiKey: keyById.get(p.id) || p.apiKey,
    }));
    clearAiProviderCooldowns();
    saveAiProviders(fresh);
    return fresh;
}

export function isProviderReady(provider: AiProviderConfig): boolean {
    if (!provider.enabled) return false;
    if (provider.requiresKey && !provider.apiKey.trim()) return false;
    return Boolean(provider.endpoint.trim() && provider.model.trim());
}

export function getReadyAiProviders(providers?: AiProviderConfig[]): AiProviderConfig[] {
    const list = providers || getSavedAiProviders();
    return list.filter(isProviderReady);
}

export function hasAnyReadyAiProvider(): boolean {
    return getReadyAiProviders().length > 0;
}

export function exportAiProvidersJson(providers?: AiProviderConfig[], includeApiKeys = false): string {
    const list = (providers || getSavedAiProviders()).map((p) => ({
        ...p,
        apiKey: includeApiKeys ? p.apiKey : '',
    }));
    return JSON.stringify(list, null, 2);
}

export function importAiProvidersJson(jsonText: string): AiProviderConfig[] {
    const parsed = JSON.parse(jsonText);
    if (!Array.isArray(parsed)) {
        throw new Error('يجب أن يكون النص مصفوفة JSON تحتوي على قائمة الخوادم.');
    }
    const sanitized = parsed
        .map((item, idx) => sanitizeProvider(item, idx))
        .filter((item): item is AiProviderConfig => item !== null);
    if (sanitized.length === 0) {
        throw new Error('لم يتم العثور على أي خادم صالح (تأكد من وجود endpoint و model لكل خادم).');
    }
    saveAiProviders(sanitized);
    return sanitized;
}

export class AiSearchError extends Error {
    code: 'OFFLINE' | 'NO_PROVIDERS' | 'ALL_FAILED';
    attempts: AiAttemptLog[];

    constructor(code: AiSearchError['code'], message: string, attempts: AiAttemptLog[] = []) {
        super(message);
        this.name = 'AiSearchError';
        this.code = code;
        this.attempts = attempts;
    }
}

const SYSTEM_PROMPT = `أنت مُخطّط استعلامات خبير للقرآن الكريم داخل تطبيق «الباحث».
مهمتك الوحيدة: تحويل طلب المستخدم العربي أو الإنجليزي إلى كائن JSON مضغوط ودقيق بصيغة QuranQueryPlan لينفّذه محرك البحث المحلي على المصحف الموثّق بدقة 100%.

قواعد صارمة جداً:
1. أعد كائن JSON واحداً صالحاً فقط بدون أي نص خارجي أو علامات Markdown.
2. لا تُضِف أبداً حقلاً لم يطلبه المستخدم! (لا تكتب scope.surahs لكل السور، ولا ayahNumberRange من 1 إلى 286، ولا limit إلا إذا طلب المستخدم عدداً محدداً مثل «أطول 5» أو «أول 10»).
3. لا تؤلف أبداً نصوص آيات. في البحث الدلالي/الموضوعي أعد فقط مراجع "surah:ayah" حقيقية وموثوقة.
4. اختر mode بدقة:
   - "filter": للشروط القطعية (كلمات، جذور، استبعاد، بداية/نهاية آية، عدد كلمات، عدد حروف، وجود/غياب حرف، سور مكية/مدنية، أجزاء، أحزاب، مقطعات، سجدات، أطول/أقصر، ألف خنجرية، جُمّل).
   - "hybrid": للمواضيع الدلالية (مثل بر الوالدين، الصبر، الرزق) — اجمع بين semantic.ayahRefs (5-25 مرجعاً موثوقاً بصيغة "سورة:آية") مع text.anyOf أو text.roots مع combineWithFilters: "union".
   - "semantic": للمواضيع المعنوية البحتة بمراجع "surah:ayah" موثوقة فقط.
   - "navigate": للانتقال المباشر (آية الكرسي -> 2:255، آية الدين -> 2:282، سورة الكهف -> surah 18، الجزء 30 -> juz 30، صفحة 50 -> page 50).
   - "unsupported": فقط إذا كان الطلب خارج القرآن تماماً (مثل الطقس أو البرمجة).

الحقول المتاحة في QuranQueryPlan (اكتب فقط الحقول المطلوبة للطلب):
- mode: "filter" | "semantic" | "hybrid" | "navigate" | "unsupported"
- explanation: string (شرح عربي من جملة واحدة)
- navigate?: { type: "ayah"|"surah"|"juz"|"hizb"|"page", surah?: number, ayah?: number, juz?: number, hizb?: number, page?: number }
- scope?: { surahs?: number[], excludeSurahs?: number[], revelationType?: "Meccan"|"Medinan", juzs?: number[], hizbs?: number[], pageRange?: { min?: number, max?: number }, muqattaatOnly?: boolean, muqattaatFormulas?: string[], sajdahOnly?: boolean, surahAyahCountRange?: { min?: number, max?: number } }
- text?: { mustInclude?: [{ term: string, exact?: boolean, position?: "any"|"start"|"middle"|"end" }], anyOf?: [{ term: string }], mustExclude?: [{ term: string }], roots?: string[], rootsMatchMode?: "any"|"all", excludeRoots?: string[], daggerAlifPatterns?: string[], ayahStartsWith?: string[], ayahEndsWith?: string[], ayahStartsWithLetters?: string[], ayahEndsWithLetters?: string[], repeatedWordInAyah?: boolean }
- numeric?: { ayahNumbers?: number[], ayahNumberRange?: { min?: number, max?: number }, isFirstAyah?: boolean, isLastAyahInSurah?: boolean, wordCount?: { min?: number, max?: number }, letterCount?: { min?: number, max?: number }, letterOccurrences?: [{ letter: string, min?: number, max?: number }], absentLetters?: string[], mustContainLetters?: string[], containsAllAlphabet?: boolean, digitSum?: number, jummal?: { target: number, method: "eastern"|"western", scope: "word"|"ayah" } }
- semantic?: { topicTitle?: string, ayahRefs?: string[], combineWithFilters?: "union"|"intersect" }
- sort?: "mushaf" | "longest_words" | "shortest_words" | "longest_letters" | "shortest_letters" | "most_target_letter" | "ayah_number_asc" | "ayah_number_desc"
- limit?: number (فقط عند طلب عدد محدد)
- highlightTerms?: string[]
- highlightLetter?: string (حرف عربي واحد فقط)

أمثلة قياسية يجب اتباع دقتها وإيجازها:
- الطلب: "آيات فيها 11 كلمة وفيها حرف ج"
  الناتج: {"mode":"filter","explanation":"الآيات التي تتكون من 11 كلمة وتحتوي على حرف الجيم","numeric":{"wordCount":{"min":11,"max":11},"letterOccurrences":[{"letter":"ج","min":1}]},"highlightLetter":"ج"}
- الطلب: "آيات مكية فيها موسى وفرعون بدون هارون"
  الناتج: {"mode":"filter","explanation":"آيات مكية ورد فيها موسى وفرعون دون هارون","scope":{"revelationType":"Meccan"},"text":{"mustInclude":[{"term":"موسى"},{"term":"فرعون"}],"mustExclude":[{"term":"هارون"}]}}
- الطلب: "أطول 5 آيات في القرآن"
  الناتج: {"mode":"filter","explanation":"أطول 5 آيات في القرآن الكريم من حيث عدد الكلمات","sort":"longest_words","limit":5}
- الطلب: "آيات عن بر الوالدين"
  الناتج: {"mode":"hybrid","explanation":"آيات في بر الوالدين والإحسان إليهما","semantic":{"topicTitle":"بر الوالدين","ayahRefs":["17:23","17:24","31:14","46:15","2:83","4:36","6:151"],"combineWithFilters":"union"},"text":{"anyOf":[{"term":"الوالدين"},{"term":"بوالديه"}]}}

ملاحظات: اكتب الكلمات العربية بدون تشكيل، السور المكية="Meccan" والمدنية="Medinan"، وأرقام السور دقيقة (الفاتحة 1، البقرة 2، آل عمران 3، النساء 4، المائدة 5، الأنعام 6، الأعراف 7، يوسف 12، الإسراء 17، الكهف 18، مريم 19، طه 20، النور 24، لقمان 31، يس 36، الرحمن 55، الواقعة 56، الملك 67، الإخلاص 112، الناس 114).`;

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = 15000): Promise<Response> {
    if (
        typeof AbortSignal !== 'undefined' &&
        typeof (AbortSignal as typeof AbortSignal & { timeout?: (ms: number) => AbortSignal }).timeout === 'function'
    ) {
        return fetch(url, {
            ...init,
            signal: (AbortSignal as typeof AbortSignal & { timeout: (ms: number) => AbortSignal }).timeout(timeoutMs),
        });
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        return await fetch(url, { ...init, signal: controller.signal });
    } finally {
        clearTimeout(timer);
    }
}

/**
 * Extracts a top-level JSON object from any open-source LLM output,
 * gracefully stripping <think>...</think> blocks, markdown fences, and prose.
 */
export function extractJsonObjectFromLlmText(text: string): unknown {
    const cleaned = (text || '')
        .replace(/<think>[\s\S]*?<\/think>/gi, '')
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();

    if (!cleaned) throw new Error('استجابة فارغة من النموذج');

    try {
        return JSON.parse(cleaned);
    } catch {
        // Scan for balanced JSON object
        const start = cleaned.indexOf('{');
        const end = cleaned.lastIndexOf('}');
        if (start !== -1 && end > start) {
            return JSON.parse(cleaned.slice(start, end + 1));
        }
        throw new Error('النموذج لم يرجع JSON صالحاً');
    }
}

function parseRetryAfterMs(res: Response, fallbackMs = 50000): number {
    const header = res.headers.get('retry-after');
    if (header) {
        const secs = Number(header);
        if (Number.isFinite(secs) && secs > 0) {
            return Math.min(90000, Math.max(10000, Math.round(secs * 1000)));
        }
    }
    return fallbackMs;
}

class SingleProviderFailure extends Error {
    httpStatus?: number;
    rateLimited?: boolean;
    cooldownMs?: number;

    constructor(message: string, opts?: { httpStatus?: number; rateLimited?: boolean; cooldownMs?: number }) {
        super(message);
        this.httpStatus = opts?.httpStatus;
        this.rateLimited = opts?.rateLimited;
        this.cooldownMs = opts?.cooldownMs;
    }
}

function normalizeOpenAiEndpoint(rawEndpoint: string): string {
    const trimmed = rawEndpoint.trim().replace(/\/+$/, '');
    if (/\/chat\/completions$/i.test(trimmed) || /text\.pollinations\.ai\/openai$/i.test(trimmed)) {
        return trimmed;
    }
    if (/\/v1$/i.test(trimmed) || /\/openai$/i.test(trimmed)) {
        return `${trimmed}/chat/completions`;
    }
    return trimmed;
}

export function inferModelsUrl(provider: AiProviderConfig): string {
    if (provider.modelsUrl && provider.modelsUrl.trim()) return provider.modelsUrl.trim();
    const ep = provider.endpoint.trim().replace(/\/+$/, '');
    if (provider.protocol === 'gemini') {
        return `${ep}/models`;
    }
    if (/\/chat\/completions$/i.test(ep)) {
        return ep.replace(/\/chat\/completions$/i, '/models');
    }
    if (/text\.pollinations\.ai\/openai$/i.test(ep)) {
        return 'https://text.pollinations.ai/models';
    }
    return `${ep}/models`;
}

async function callSingleProviderRaw(provider: AiProviderConfig, userPrompt: string): Promise<string> {
    const timeoutMs = provider.timeoutMs || 15000;

    if (provider.protocol === 'gemini') {
        const base = provider.endpoint.trim().replace(/\/+$/, '');
        const url = `${base}/models/${encodeURIComponent(provider.model.trim())}:generateContent`;
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (provider.apiKey.trim()) {
            headers['x-goog-api-key'] = provider.apiKey.trim();
        }

        let res: Response;
        try {
            res = await fetchWithTimeout(
                url,
                {
                    method: 'POST',
                    headers,
                    body: JSON.stringify({
                        system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
                        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
                        generationConfig: {
                            responseMimeType: 'application/json',
                            temperature: 0.1,
                            maxOutputTokens: 1600,
                        },
                    }),
                },
                timeoutMs
            );
        } catch (err: any) {
            if (err?.name === 'AbortError' || err?.name === 'TimeoutError') {
                throw new SingleProviderFailure('انتهت مهلة الاتصال بالخادم');
            }
            throw new SingleProviderFailure('تعذر الاتصال بالخادم (شبكة أو CORS)');
        }

        if (!res.ok) {
            const isRate = res.status === 429 || res.status === 402;
            const label =
                res.status === 401 || res.status === 403
                    ? `مفتاح غير صالح (${res.status})`
                    : res.status === 404
                      ? `الموديل غير متاح (${res.status})`
                      : isRate
                        ? `الخادم مشغول مؤقتاً (${res.status})`
                        : `خطأ من الخادم (${res.status})`;
            throw new SingleProviderFailure(label, {
                httpStatus: res.status,
                rateLimited: isRate,
                cooldownMs: isRate ? parseRetryAfterMs(res) : undefined,
            });
        }

        const data = await res.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (typeof text !== 'string' || !text.trim()) {
            throw new SingleProviderFailure('استجابة فارغة من Gemini');
        }
        return text;
    }

    // Standard OpenAI-compatible protocol (works across OVH, Pollinations, Kilo, LLM7, Groq, OpenRouter, SambaNova, Ollama, etc.)
    const url = normalizeOpenAiEndpoint(provider.endpoint);
    const headers: Record<string, string> = {
        'Content-Type': 'application/json',
    };
    if (provider.apiKey.trim()) {
        headers['Authorization'] = `Bearer ${provider.apiKey.trim()}`;
    }

    let res: Response;
    try {
        res = await fetchWithTimeout(
            url,
            {
                method: 'POST',
                headers,
                body: JSON.stringify({
                    model: provider.model.trim(),
                    temperature: 0.1,
                    max_tokens: 2200,
                    messages: [
                        { role: 'system', content: SYSTEM_PROMPT },
                        { role: 'user', content: userPrompt },
                    ],
                }),
            },
            timeoutMs
        );
    } catch (err: any) {
        if (err?.name === 'AbortError' || err?.name === 'TimeoutError') {
            throw new SingleProviderFailure('انتهت مهلة الاتصال بالخادم');
        }
        throw new SingleProviderFailure('تعذر الاتصال بالخادم (شبكة أو CORS)');
    }

    if (!res.ok) {
        const isRate = res.status === 429 || res.status === 402;
        let serverHint = '';
        try {
            const errBody = await res.text();
            if (errBody && errBody.length < 240) {
                const parsed = JSON.parse(errBody);
                serverHint = parsed?.error?.message || parsed?.message || '';
            }
        } catch {}

        const label =
            res.status === 401 || res.status === 403
                ? `مفتاح مطلوب أو غير صالح (${res.status})`
                : res.status === 404
                  ? `الموديل لم يعد متاحاً (${res.status})`
                  : isRate
                    ? `الخادم مشغول مؤقتاً (${res.status})`
                    : `خطأ ${res.status}${serverHint ? `: ${serverHint.slice(0, 70)}` : ''}`;

        throw new SingleProviderFailure(label, {
            httpStatus: res.status,
            rateLimited: isRate,
            cooldownMs: isRate ? parseRetryAfterMs(res) : undefined,
        });
    }

    const data = await res.json();
    const choice = data?.choices?.[0];
    const content =
        (typeof choice?.message?.content === 'string' && choice.message.content.trim()) ||
        (typeof choice?.text === 'string' && choice.text.trim()) ||
        '';

    if (!content) {
        throw new SingleProviderFailure('استجابة فارغة من النموذج');
    }
    return content;
}

/**
 * Verifies that a returned plan actually captures explicit structural cues in the user's query.
 * If a weak LLM dropped a clear constraint (e.g., word count or letter filter), returns a failure reason
 * so the cascade automatically fails over to the next smarter open-source server.
 */
function verifyPlanMatchesQueryIntent(plan: QuranQueryPlan, rawQuery: string): string | null {
    const q = (rawQuery || '').replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).trim();

    if (
        plan.mode === 'unsupported' &&
        /(آية|ايه|آيات|ايات|سورة|سوره|سور|جزء|حزب|مكية|مكيه|مدنية|مدنيه|قرآن|قران|حرف|كلمة|كلمه|كلمات|جذر|سجدة|سجده|جمل|مقطعة|مقطعه|أطول|اطول|أقصر|اقصر)/.test(q)
    ) {
        return 'أرجع النموذج خطة فارغة لاستعلام قرآني واضح';
    }

    // Explicit word count constraint like "11 كلمة" or "أقل من 5 كلمات"
    if (/\d+\s*(?:كلمة|كلمه|كلمات)|(?:عدد\s+الكلمات)/.test(q)) {
        const hasWordConstraint = Boolean(
            plan.numeric?.wordCount ||
                plan.sort === 'longest_words' ||
                plan.sort === 'shortest_words'
        );
        if (!hasWordConstraint) {
            return 'تجاهل النموذج شرط عدد الكلمات';
        }
    }

    // Explicit letter constraint like "حرف ج" or "حرف الجيم" or "بدون حرف الراء"
    if (/(?:حرف|بحرف)\s+[\u0621-\u064A]+/.test(q) && !/حروف\s+الهجاء|كل\s+الحروف|الحروف\s+المقطعة|حروف\s+مقطعة/.test(q)) {
        const hasLetterConstraint = Boolean(
            plan.numeric?.letterOccurrences?.length ||
                plan.numeric?.mustContainLetters?.length ||
                plan.numeric?.absentLetters?.length ||
                plan.text?.ayahStartsWithLetters?.length ||
                plan.text?.ayahEndsWithLetters?.length ||
                plan.numeric?.containsAllAlphabet ||
                plan.highlightLetter
        );
        if (!hasLetterConstraint) {
            return 'تجاهل النموذج شرط الحرف المحدد';
        }
    }

    return null;
}

/**
 * Translates an arbitrary Arabic/natural user query into a strictly validated QuranQueryPlan
 * by cascading across all enabled ready providers until one succeeds.
 */
export async function translateQueryWithAiCascade(
    rawQuery: string,
    options?: {
        providers?: AiProviderConfig[];
        onAttempt?: (info: { provider: AiProviderConfig; index: number; total: number }) => void;
    }
): Promise<AiTranslationResult> {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        throw new AiSearchError(
            'OFFLINE',
            'البحث الذكي يحتاج اتصالاً بالإنترنت — يمكنك استخدام البحث العادي أوفلاين بدون إنترنت.'
        );
    }

    const readyProviders = getReadyAiProviders(options?.providers);
    if (readyProviders.length === 0) {
        throw new AiSearchError(
            'NO_PROVIDERS',
            'لا يوجد أي خادم ذكاء صناعي مفعّل وجاهز حالياً. فعّل أحد الخوادم المجانية أو أضف مفتاحاً من الإعدادات.'
        );
    }

    // Prioritize non-cooling providers first, keeping cooling ones as a final fallback
    const now = Date.now();
    const freshQueue: AiProviderConfig[] = [];
    const coolingQueue: AiProviderConfig[] = [];
    for (const p of readyProviders) {
        const until = providerCooldownUntil.get(p.id) || 0;
        if (until > now) {
            coolingQueue.push(p);
        } else {
            providerCooldownUntil.delete(p.id);
            freshQueue.push(p);
        }
    }
    const orderedQueue = [...freshQueue, ...coolingQueue];

    const attempts: AiAttemptLog[] = [];
    const userPrompt = `طلب المستخدم:\n"${rawQuery.trim()}"\n\nأعد كائن JSON فقط بصيغة QuranQueryPlan:`;

    for (let i = 0; i < orderedQueue.length; i++) {
        const provider = orderedQueue[i];
        options?.onAttempt?.({ provider, index: i, total: orderedQueue.length });

        const start = Date.now();
        try {
            const rawText = await callSingleProviderRaw(provider, userPrompt);
            const parsedObj = extractJsonObjectFromLlmText(rawText);
            const plan = validateAndSanitizeQueryPlan(parsedObj, rawQuery);
            const qualityProblem = verifyPlanMatchesQueryIntent(plan, rawQuery);
            if (qualityProblem) {
                throw new SingleProviderFailure(qualityProblem);
            }
            const latencyMs = Date.now() - start;

            // Clear any prior cooldown on success
            providerCooldownUntil.delete(provider.id);

            attempts.push({
                providerId: provider.id,
                providerName: provider.name,
                model: provider.model,
                status: 'success',
                latencyMs,
            });

            return {
                plan,
                providerId: provider.id,
                providerName: provider.name,
                model: provider.model,
                latencyMs,
                attempts,
                fellBack: attempts.length > 1,
            };
        } catch (err: any) {
            const latencyMs = Date.now() - start;
            if (err instanceof SingleProviderFailure && err.rateLimited) {
                providerCooldownUntil.set(provider.id, Date.now() + (err.cooldownMs || 50000));
            }
            attempts.push({
                providerId: provider.id,
                providerName: provider.name,
                model: provider.model,
                status: 'failed',
                latencyMs,
                error: err?.message || 'فشل غير معروف',
            });
        }
    }

    const summary = attempts
        .slice(0, 4)
        .map((a) => `${a.providerName}: ${a.error || 'فشل'}`)
        .join(' • ');

    throw new AiSearchError(
        'ALL_FAILED',
        `تعذر الاتصال بجميع الخوادم المفعّلة حالياً (${attempts.length} خوادم). قد تكون الخوادم المجانية مشغولة لحظياً — أعد المحاولة بعد ثوانٍ أو أضف مفتاحاً مجانياً (Groq / OpenRouter) من الإعدادات.\nالتفاصيل: ${summary}`,
        attempts
    );
}

/**
 * Tests a single provider with a real lightweight Arabic Quran query and validates JSON output.
 */
export async function testAiProvider(provider: AiProviderConfig): Promise<AiProviderTestResult> {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return { ok: false, latencyMs: 0, message: 'لا يوجد اتصال بالإنترنت حالياً.' };
    }
    if (provider.requiresKey && !provider.apiKey.trim()) {
        return { ok: false, latencyMs: 0, message: 'هذا الخادم يحتاج مفتاح API مجاني أولاً.' };
    }

    const start = Date.now();
    try {
        const rawText = await callSingleProviderRaw(
            provider,
            'طلب المستخدم:\n"آيات مكية فيها موسى"\n\nأعد كائن JSON فقط بصيغة QuranQueryPlan:'
        );
        const parsedObj = extractJsonObjectFromLlmText(rawText);
        const plan = validateAndSanitizeQueryPlan(parsedObj);
        const latencyMs = Date.now() - start;
        providerCooldownUntil.delete(provider.id);
        return {
            ok: true,
            latencyMs,
            httpStatus: 200,
            message: `يعمل بنجاح (${(latencyMs / 1000).toFixed(1)} ث)`,
            sampleExplanation: plan.explanation,
        };
    } catch (err: any) {
        const latencyMs = Date.now() - start;
        if (err instanceof SingleProviderFailure && err.rateLimited) {
            providerCooldownUntil.set(provider.id, Date.now() + (err.cooldownMs || 50000));
        }
        return {
            ok: false,
            latencyMs,
            httpStatus: err instanceof SingleProviderFailure ? err.httpStatus : undefined,
            message: err?.message || 'فشل الاتصال بالخادم',
        };
    }
}

/**
 * Fetches live available model IDs from a provider's /models endpoint so the user
 * can update deprecated models with 1 click in future years.
 */
export async function fetchAvailableModelsForProvider(provider: AiProviderConfig): Promise<string[]> {
    const modelsUrl = inferModelsUrl(provider);
    const headers: Record<string, string> = {};
    let finalUrl = modelsUrl;

    if (provider.protocol === 'gemini') {
        if (provider.apiKey.trim()) {
            headers['x-goog-api-key'] = provider.apiKey.trim();
        }
    } else if (provider.apiKey.trim()) {
        headers['Authorization'] = `Bearer ${provider.apiKey.trim()}`;
    }

    const res = await fetchWithTimeout(finalUrl, { method: 'GET', headers }, 10000);
    if (!res.ok) {
        throw new Error(`تعذر جلب قائمة الموديلات (HTTP ${res.status})`);
    }
    const data = await res.json();

    const ids: string[] = [];
    if (Array.isArray(data?.data)) {
        for (const item of data.data) {
            if (typeof item?.id === 'string' && item.id.trim()) ids.push(item.id.trim());
        }
    } else if (Array.isArray(data?.models)) {
        for (const item of data.models) {
            const rawName = typeof item?.name === 'string' ? item.name.replace(/^models\//, '') : '';
            if (rawName) ids.push(rawName);
        }
    } else if (Array.isArray(data)) {
        for (const item of data) {
            const id = typeof item === 'string' ? item : item?.id || item?.name;
            if (typeof id === 'string' && id.trim()) ids.push(id.trim());
        }
    }

    // Filter out obvious non-chat models (embeddings, tts, whisper, guard) when plenty exist
    const chatFriendly = ids.filter(
        (id) => !/(embed|bge-|whisper|tts|guard|flux|dall-e|image|audio|moderation)/i.test(id)
    );
    const unique = Array.from(new Set(chatFriendly.length > 0 ? chatFriendly : ids));
    unique.sort((a, b) => {
        const aFree = /:free$/i.test(a) || a === 'openrouter/free' ? 0 : 1;
        const bFree = /:free$/i.test(b) || b === 'openrouter/free' ? 0 : 1;
        return aFree - bFree;
    });
    return unique.slice(0, 60);
}
