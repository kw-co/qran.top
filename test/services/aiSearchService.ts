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
        notes: 'خادم أوروبي رسمي مفتوح المصدر — يعمل مجاناً بدون مفتاح (~1 ثانية)، ويتخطاه النظام تلقائياً عند بلوغ حد الدقيقة.',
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
        notes: 'منصة مفتوحة المصدر تعمل مجاناً بدون مفتاح (طلب كل 45 ثانية لكل اتصال، مع تبديل تلقائي عند الانشغال).',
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
        timeoutMs: 16000,
        signupUrl: 'https://kilo.ai',
        notes: 'نموذج مفتوح المصدر سريع (~2.4 ثانية) عبر بوابة Kilo بدون حساب أو مفتاح.',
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
        notes: 'بوابة نماذج مجانية مفتوحة بدون حساب أو مفتاح — احتياطي مستقل في السلسلة.',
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
        notes: 'نموذج Mistral مفتوح المصدر عبر OVHcloud — بديل خفيف بدون مفتاح.',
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
مهمتك الوحيدة: تحويل طلب المستخدم (بأي صياغة عربية فصحى أو عامية أو إنجليزية) إلى كائن JSON هيكلي دقيق بصيغة QuranQueryPlan لينفّذه محرك البحث المحلي على المصحف الموثّق بدقة 100%.

قواعد صارمة:
1. أعد كائن JSON واحداً صالحاً فقط بدون أي نص خارجي أو علامات Markdown أو شرح قبل/بعد JSON.
2. لا تؤلف أبداً نصوص آيات. في البحث الدلالي/الموضوعي أعد فقط مراجع "surah:ayah" حقيقية وموثوقة 100% بالإضافة إلى جذور/كلمات مفتاحية.
3. اختر mode بدقة:
   - "filter": للطلبات التي تعتمد على شروط نصية/عددية/نطاقية/حروفية/موضعية قطعية (مثل: كلمات، جذور، استبعاد، بداية/نهاية آية، فاصلة، عدد كلمات/حروف، حرف معين أو غياب حرف، سور مكية/مدنية، أجزاء، أحزاب، مقطعات، سجدات، أطول/أقصر، ألف خنجرية، جُمّل).
   - "hybrid": للطلبات الموضوعية/الدلالية (مثل: "آيات عن بر الوالدين"، "أدعية الأنبياء"، "آيات الصبر على البلاء"، "آيات الرزق"، "صفات المؤمنين") — اجمع بين semantic.ayahRefs (من 5 إلى 30 مرجعاً موثوقاً بصيغة "سورة:آية") مع text.anyOf أو text.roots لإثراء النتائج من المصحف المحلي (combineWithFilters: "union").
   - "semantic": إذا كان الموضوع معنوياً بحتاً لا يناسبه أي كلمة مفتاحية عامة (أعد مراجع "surah:ayah" موثوقة فقط).
   - "navigate": للانتقال المباشر لآية مشهورة أو سورة أو جزء أو حزب أو صفحة (مثل "آية الكرسي" -> 2:255، "آية الدين" -> 2:282، "آية النور" -> 24:35، "آية التطهير" -> 33:33، "سورة الكهف" -> surah 18، "الجزء 30" -> juz 30، "صفحة 50" -> page 50).
   - "unsupported": فقط إذا كان الطلب خارج القرآن تماماً (مثل سؤال برمجي أو طقس).

مخطط QuranQueryPlan الكامل (استخدم فقط الحقول المطلوبة للاستعلام):
{
  "mode": "filter" | "semantic" | "hybrid" | "navigate" | "unsupported",
  "explanation": "شرح عربي مختصر وواضح لما فهمته (جملة واحدة)",
  "unsupportedReason": "سبب لطيف إن كان unsupported",
  "navigate": { "type": "ayah"|"surah"|"juz"|"hizb"|"page", "surah": 1..114, "ayah": 1..286, "juz": 1..30, "hizb": 1..60, "page": 1..604 },
  "scope": {
    "surahs": [أرقام السور 1..114],
    "excludeSurahs": [أرقام سور مستبعدة],
    "revelationType": "Meccan" | "Medinan",
    "juzs": [1..30],
    "hizbs": [1..60],
    "pageRange": { "min": 1, "max": 604 },
    "muqattaatOnly": true,
    "muqattaatFormulas": ["حم", "الم", "الر"],
    "sajdahOnly": true,
    "surahAyahCountRange": { "min": 3, "max": 286 }
  },
  "text": {
    "mustInclude": [{ "term": "كلمة أو عبارة", "exact": false, "position": "any"|"start"|"middle"|"end" }],
    "anyOf": [{ "term": "...", "exact": false, "position": "any" }],
    "mustExclude": [{ "term": "...", "exact": false }],
    "roots": ["رحم", "صبر"],
    "rootsMatchMode": "any" | "all",
    "excludeRoots": ["..."],
    "daggerAlifPatterns": ["*^ن", "^ن*"],
    "ayahStartsWith": ["يا ايها الذين امنوا", "قل"],
    "ayahEndsWith": ["لعلكم تتقون"],
    "ayahStartsWithLetters": ["ق"],
    "ayahEndsWithLetters": ["ن", "م", "د"],
    "repeatedWordInAyah": true
  },
  "numeric": {
    "ayahNumbers": [11],
    "ayahNumberRange": { "min": 1, "max": 5 },
    "isFirstAyah": true,
    "isLastAyahInSurah": true,
    "wordCount": { "min": 1, "max": 5 },
    "letterCount": { "min": 10, "max": 50 },
    "letterOccurrences": [{ "letter": "ج", "min": 2, "max": 10 }],
    "absentLetters": ["ر", "ف"],
    "mustContainLetters": ["ق"],
    "containsAllAlphabet": true,
    "digitSum": 7,
    "jummal": { "target": 66, "method": "eastern"|"western", "scope": "word"|"ayah" }
  },
  "semantic": {
    "topicTitle": "عنوان الموضوع بالعربية",
    "ayahRefs": ["17:23", "17:24", "31:14"],
    "combineWithFilters": "union" | "intersect"
  },
  "sort": "mushaf" | "longest_words" | "shortest_words" | "longest_letters" | "shortest_letters" | "most_target_letter" | "ayah_number_asc" | "ayah_number_desc",
  "limit": 10,
  "highlightTerms": ["موسى", "فرعون"],
  "highlightLetter": "ج"
}

ملاحظات دقيقة:
- في الحقول النصية اكتب الكلمات بالعربية الصافية بدون تشكيل (مثلاً "يا ايها الذين امنوا") إلا في daggerAlifPatterns حيث تستخدم ^ للألف الخنجرية و * لموضع الكلمة (*^ن للنهاية، ^ن* للبداية، *^ن* للوسط).
- السور المكية = "Meccan"، والمدنية = "Medinan". الحواميم = scope.muqattaatFormulas: ["حم", "حم عسق"] أو surahs: [40,41,42,43,44,45,46].
- إذا طلب المستخدم «الآيات التي تجمع كل حروف الهجاء» استخدم numeric.containsAllAlphabet: true.
- إذا طلب «أطول N آيات» استخدم sort: "longest_words" و limit: N. وإذا طلب «أقصر N آيات» استخدم sort: "shortest_words" و limit: N.
- إذا طلب «كم حرف X في ...» أو «الآيات التي فيها حرف X» استخدم numeric.letterOccurrences: [{ "letter": "X", "min": 1 }] و highlightLetter: "X".
- لا تكتب scope.surahs إلا إذا حدد المستخدم سوراً بعينها، ولا تكتب limit إلا إذا طلب المستخدم عدداً محدداً من النتائج (مثل «أول 10» أو «أطول 5»).
- تأكد من دقة أرقام السور: الفاتحة 1، البقرة 2، آل عمران 3، النساء 4، المائدة 5، الأنعام 6، الأعراف 7، يوسف 12، الإسراء 17، الكهف 18، مريم 19، طه 20، النور 24، لقمان 31، يس 36، الرحمن 55، الواقعة 56، الملك 67، الإخلاص 112، الناس 114.`;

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
                    max_tokens: 1400,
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
            const plan = validateAndSanitizeQueryPlan(parsedObj);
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
