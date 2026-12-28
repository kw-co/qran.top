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
export const AI_PROVIDERS_CATALOG_VER_KEY = 'qran_ai_providers_catalog_ver';
export const CURRENT_AI_CATALOG_VERSION = '2026.12.v2';
// Legacy storage keys (preserved for seamless migration of any previously saved Gemini key)
export const LEGACY_GEMINI_API_KEY_STORAGE_KEY = 'qran_gemini_api_key';
export const LEGACY_GEMINI_MODEL_STORAGE_KEY = 'qran_gemini_model';

export type AiProviderProtocol = 'openai' | 'gemini';
export type AiProviderRegion = 'global' | 'china' | 'local';

export interface AiProviderConfig {
    id: string;
    name: string;
    protocol: AiProviderProtocol;
    region?: AiProviderRegion;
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
    { query: 'آيات فيها 11 كلمة وفيها حرف ج', label: 'عدد كلمات + حرف' },
    { query: 'آيات عن بر الوالدين', label: 'بحث دلالي وموضوعي' },
    { query: 'كل الآيات التي تبدأ بـ يا أيها الذين آمنوا في سورة البقرة', label: 'بداية الآية + نطاق' },
    { query: 'أطول 10 آيات في القرآن', label: 'ترتيب بالطول + حد' },
    { query: 'الآيات التي تجمع كل حروف الهجاء العربية', label: 'خصائص الحروف' },
    { query: 'آيات في جزء عم أقل من 5 كلمات وتنتهي بحرف الدال', label: 'عدد الكلمات + الفاصلة' },
    { query: 'ودّيني لآية الدين', label: 'انتقال ذكي مباشر' },
];

/**
 * Curated & live-verified 2026 catalog of 41 browser-CORS-compatible open-source LLM servers:
 * - 18 immediately ready KEYLESS open-source servers (zero API key required, tested live Dec 2026)
 *   interleaved across independent upstreams (Upstage, Kilo Auto, OVH Qwen, Reflection, Particle,
 *   NVIDIA Nemotron, OVH Llama, PrimeIntellect, OpenRouter-via-Kilo, OVH DeepSeek, Glyph, Liquid, Pollinations, LLM7)
 * - 14 Chinese open-source sources total (3 keyless via OVHcloud EU + 11 official Chinese CORS-verified endpoints)
 * - 12 Global permanent free-tier / local open-source providers (all CORS-verified from https://qran.top)
 */
export const DEFAULT_AI_PROVIDERS: AiProviderConfig[] = [
    // --- Top Priority Keyed Powerhouses (0ms auto-skip when empty; run FIRST if user pastes a free key) ---
    {
        id: 'groq-gpt-oss',
        name: 'GroqCloud — GPT-OSS 20B (فائق السرعة)',
        protocol: 'openai',
        region: 'global',
        endpoint: 'https://api.groq.com/openai/v1/chat/completions',
        modelsUrl: 'https://api.groq.com/openai/v1/models',
        model: 'openai/gpt-oss-20b',
        apiKey: '',
        requiresKey: true,
        enabled: true,
        timeoutMs: 11000,
        signupUrl: 'https://console.groq.com/keys',
        notes: 'أسرع خادم مفتوح المصدر (<0.5 ث) — حصة مجانية دائمة (1,000 طلب/يوم بدون بطاقة).',
        isBuiltIn: true,
    },
    {
        id: 'openrouter-free',
        name: 'OpenRouter — الموجّه المجاني التلقائي',
        protocol: 'openai',
        region: 'global',
        endpoint: 'https://openrouter.ai/api/v1/chat/completions',
        modelsUrl: 'https://openrouter.ai/api/v1/models',
        model: 'openrouter/free',
        apiKey: '',
        requiresKey: true,
        enabled: true,
        timeoutMs: 16000,
        signupUrl: 'https://openrouter.ai/keys',
        notes: 'الموديل openrouter/free يوجّه تلقائياً لأحدث نموذج مفتوح مجاني ولا يتوقف عند تقاعد الموديلات.',
        isBuiltIn: true,
    },

    // --- 18 LIVE-VERIFIED KEYLESS OPEN-SOURCE SERVERS (WORK IMMEDIATELY WITH ZERO API KEY, CORS: *) ---
    {
        id: 'kilo-solar-mini',
        name: 'Upstage Solar Mini 4.5 Free (Kilo)',
        protocol: 'openai',
        region: 'global',
        endpoint: 'https://api.kilo.ai/api/gateway/chat/completions',
        modelsUrl: 'https://api.kilo.ai/api/gateway/models',
        model: 'upstage/solar-mini-4-5-free',
        apiKey: '',
        requiresKey: false,
        enabled: true,
        timeoutMs: 12000,
        signupUrl: 'https://kilo.ai',
        notes: 'فائق السرعة (~0.8 ثانية) ومجاني بدون مفتاح أو حساب عبر بوابة Kilo (200 طلب/ساعة).',
        isBuiltIn: true,
    },
    {
        id: 'kilo-auto-free',
        name: 'Kilo Auto Free — الموجّه المجاني التلقائي',
        protocol: 'openai',
        region: 'global',
        endpoint: 'https://api.kilo.ai/api/gateway/chat/completions',
        modelsUrl: 'https://api.kilo.ai/api/gateway/models',
        model: 'kilo-auto/free',
        apiKey: '',
        requiresKey: false,
        enabled: true,
        timeoutMs: 15000,
        signupUrl: 'https://kilo.ai',
        notes: 'موجّه تلقائي مجاني بدون مفتاح يختار دائماً أسرع موديل مجاني متاح لحظياً.',
        isBuiltIn: true,
    },
    {
        id: 'ovh-qwen3.8-27b',
        name: 'Qwen 3.8 27B (علي بابا الصيني — عبر OVHcloud)',
        protocol: 'openai',
        region: 'china',
        endpoint: 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/chat/completions',
        modelsUrl: 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/models',
        model: 'Qwen3.8-27B',
        apiKey: '',
        requiresKey: false,
        enabled: true,
        timeoutMs: 13000,
        signupUrl: 'https://endpoints.ai.cloud.ovh.net',
        notes: 'نموذج Qwen الصيني مفتوح المصدر مستضاف أوروبياً — سريع (~1.8 ث) ومجاني بدون مفتاح.',
        isBuiltIn: true,
    },
    {
        id: 'kilo-beam',
        name: 'Reflection Beam 1.0 Free (Kilo)',
        protocol: 'openai',
        region: 'global',
        endpoint: 'https://api.kilo.ai/api/gateway/chat/completions',
        modelsUrl: 'https://api.kilo.ai/api/gateway/models',
        model: 'reflection/beam-contributor',
        apiKey: '',
        requiresKey: false,
        enabled: true,
        timeoutMs: 15000,
        signupUrl: 'https://kilo.ai',
        notes: 'نموذج مفتوح دقيق وسريع (~2.3 ث) بدون مفتاح أو حساب.',
        isBuiltIn: true,
    },
    {
        id: 'kilo-particle-free',
        name: 'Particle-1 Free (Kilo)',
        protocol: 'openai',
        region: 'global',
        endpoint: 'https://api.kilo.ai/api/gateway/chat/completions',
        modelsUrl: 'https://api.kilo.ai/api/gateway/models',
        model: 'particle-ai/particle-1:free',
        apiKey: '',
        requiresKey: false,
        enabled: true,
        timeoutMs: 15000,
        signupUrl: 'https://kilo.ai',
        notes: 'دقيق جداً في العربية وJSON (~1.5 ث) بدون مفتاح.',
        isBuiltIn: true,
    },
    {
        id: 'kilo-nemotron-nano',
        name: 'NVIDIA Nemotron 3 Nano 30B Free (Kilo)',
        protocol: 'openai',
        region: 'global',
        endpoint: 'https://api.kilo.ai/api/gateway/chat/completions',
        modelsUrl: 'https://api.kilo.ai/api/gateway/models',
        model: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
        apiKey: '',
        requiresKey: false,
        enabled: true,
        timeoutMs: 16000,
        signupUrl: 'https://kilo.ai',
        notes: 'نموذج NVIDIA Nemotron مفتوح المصدر مجاني بدون مفتاح (~3.6 ث).',
        isBuiltIn: true,
    },
    {
        id: 'ovh-llama-3.3-70b',
        name: 'Meta Llama 3.3 70B (OVHcloud)',
        protocol: 'openai',
        region: 'global',
        endpoint: 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/chat/completions',
        modelsUrl: 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/models',
        model: 'Meta-Llama-3_3-70B-Instruct',
        apiKey: '',
        requiresKey: false,
        enabled: true,
        timeoutMs: 13000,
        signupUrl: 'https://endpoints.ai.cloud.ovh.net',
        notes: 'خادم أوروبي رسمي بموديل Llama 3.3 70B — عالي الدقة وسريع (~1 ث) بدون مفتاح.',
        isBuiltIn: true,
    },
    {
        id: 'kilo-intellect-4-free',
        name: 'PrimeIntellect Intellect-4 Free (Kilo)',
        protocol: 'openai',
        region: 'global',
        endpoint: 'https://api.kilo.ai/api/gateway/chat/completions',
        modelsUrl: 'https://api.kilo.ai/api/gateway/models',
        model: 'prime-intellect/intellect-4:free',
        apiKey: '',
        requiresKey: false,
        enabled: true,
        timeoutMs: 17000,
        signupUrl: 'https://kilo.ai',
        notes: 'نموذج استدلال مفتوح المصدر (~2.3 ث) بدون مفتاح.',
        isBuiltIn: true,
    },
    {
        id: 'kilo-nemotron-super',
        name: 'NVIDIA Nemotron 3.5 Super VL Free (Kilo)',
        protocol: 'openai',
        region: 'global',
        endpoint: 'https://api.kilo.ai/api/gateway/chat/completions',
        modelsUrl: 'https://api.kilo.ai/api/gateway/models',
        model: 'nvidia/nemotron-3.5-super-vl:free',
        apiKey: '',
        requiresKey: false,
        enabled: true,
        timeoutMs: 17000,
        signupUrl: 'https://kilo.ai',
        notes: 'نموذج NVIDIA Nemotron 3.5 الكبير مفتوح المصدر مجاناً بدون مفتاح (~5 ث).',
        isBuiltIn: true,
    },
    {
        id: 'kilo-openrouter-free',
        name: 'OpenRouter Free Router (عبر Kilo بدون مفتاح)',
        protocol: 'openai',
        region: 'global',
        endpoint: 'https://api.kilo.ai/api/gateway/chat/completions',
        modelsUrl: 'https://api.kilo.ai/api/gateway/models',
        model: 'openrouter/free',
        apiKey: '',
        requiresKey: false,
        enabled: true,
        timeoutMs: 17000,
        signupUrl: 'https://kilo.ai',
        notes: 'موجّه OpenRouter المجاني التلقائي بدون الحاجة لأي مفتاح.',
        isBuiltIn: true,
    },
    {
        id: 'ovh-deepseek-v4.1-cn',
        name: 'DeepSeek V4.1 Flash (الصيني — عبر OVHcloud)',
        protocol: 'openai',
        region: 'china',
        endpoint: 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/chat/completions',
        modelsUrl: 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/models',
        model: 'DeepSeek-V4.1-Flash-1017',
        apiKey: '',
        requiresKey: false,
        enabled: true,
        timeoutMs: 14000,
        signupUrl: 'https://endpoints.ai.cloud.ovh.net',
        notes: 'نموذج DeepSeek الصيني مفتوح المصدر مستضاف أوروبياً ومجاني بدون مفتاح.',
        isBuiltIn: true,
    },
    {
        id: 'kilo-glyph',
        name: 'Stealth Glyph Cluster Free (Kilo)',
        protocol: 'openai',
        region: 'global',
        endpoint: 'https://api.kilo.ai/api/gateway/chat/completions',
        modelsUrl: 'https://api.kilo.ai/api/gateway/models',
        model: 'stealth/glyph-cluster',
        apiKey: '',
        requiresKey: false,
        enabled: true,
        timeoutMs: 17000,
        signupUrl: 'https://kilo.ai',
        notes: 'خادم مفتوح احتياطي سريع بدون مفتاح.',
        isBuiltIn: true,
    },
    {
        id: 'kilo-lfm3',
        name: 'LiquidAI LFM3 Free (Kilo)',
        protocol: 'openai',
        region: 'global',
        endpoint: 'https://api.kilo.ai/api/gateway/chat/completions',
        modelsUrl: 'https://api.kilo.ai/api/gateway/models',
        model: 'liquid/lfm-3-1.7b:free',
        apiKey: '',
        requiresKey: false,
        enabled: true,
        timeoutMs: 16000,
        signupUrl: 'https://kilo.ai',
        notes: 'نموذج خفيف مجاني بدون مفتاح من LiquidAI.',
        isBuiltIn: true,
    },
    {
        id: 'kilo-nemotron-light',
        name: 'NVIDIA Nemotron 3.5 Lightning Free (Kilo)',
        protocol: 'openai',
        region: 'global',
        endpoint: 'https://api.kilo.ai/api/gateway/chat/completions',
        modelsUrl: 'https://api.kilo.ai/api/gateway/models',
        model: 'nvidia/nemotron-3.5-lightning:free',
        apiKey: '',
        requiresKey: false,
        enabled: true,
        timeoutMs: 17000,
        signupUrl: 'https://kilo.ai',
        notes: 'احتياطي مجاني مستقل بدون مفتاح.',
        isBuiltIn: true,
    },
    {
        id: 'pollinations-fast',
        name: 'Pollinations.ai — OpenAI Fast',
        protocol: 'openai',
        region: 'global',
        endpoint: 'https://text.pollinations.ai/openai',
        modelsUrl: 'https://text.pollinations.ai/models',
        model: 'openai-fast',
        apiKey: '',
        requiresKey: false,
        enabled: true,
        timeoutMs: 16000,
        signupUrl: 'https://pollinations.ai',
        notes: 'منصة مفتوحة المصدر مستقلة مجانية بدون مفتاح (طلب كل 45 ثانية).',
        isBuiltIn: true,
    },
    {
        id: 'ovh-qwen3.5-397b-cn',
        name: 'Qwen 3.5 397B (علي بابا الصيني — عبر OVHcloud)',
        protocol: 'openai',
        region: 'china',
        endpoint: 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/chat/completions',
        modelsUrl: 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/models',
        model: 'Qwen3.5-397B-A17B',
        apiKey: '',
        requiresKey: false,
        enabled: true,
        timeoutMs: 15000,
        signupUrl: 'https://endpoints.ai.cloud.ovh.net',
        notes: 'نموذج Qwen العملاق مفتوح المصدر (397B MoE) بدون مفتاح.',
        isBuiltIn: true,
    },
    {
        id: 'ovh-mistral-small',
        name: 'Mistral Small 3.2 24B (OVHcloud)',
        protocol: 'openai',
        region: 'global',
        endpoint: 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/chat/completions',
        modelsUrl: 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/models',
        model: 'Mistral-Small-3.2-24B-Instruct-2506',
        apiKey: '',
        requiresKey: false,
        enabled: true,
        timeoutMs: 13000,
        signupUrl: 'https://endpoints.ai.cloud.ovh.net',
        notes: 'نموذج Mistral 24B مفتوح المصدر بدون مفتاح.',
        isBuiltIn: true,
    },
    {
        id: 'llm7-gpt-oss',
        name: 'LLM7.io — GPT-OSS 20B (مجتمعي)',
        protocol: 'openai',
        region: 'global',
        endpoint: 'https://api.llm7.io/v1/chat/completions',
        modelsUrl: 'https://api.llm7.io/v1/models',
        model: 'gpt-oss:20b',
        apiKey: '',
        requiresKey: false,
        enabled: true,
        timeoutMs: 13000,
        signupUrl: 'https://llm7.io',
        notes: 'خادم مجتمعي مفتوح مجاني بدون تسجيل (أو بمفتاح اختياري لرفع الحصة).',
        isBuiltIn: true,
    },

    // --- 11 OFFICIAL CHINESE OPEN-SOURCE SERVERS (ALL 11 VERIFIED BROWSER CORS_OK!) ---
    {
        id: 'cn-modelscope-global',
        name: 'Alibaba ModelScope Global — Qwen 3.8 Flash (صيني)',
        protocol: 'openai',
        region: 'china',
        endpoint: 'https://api-inference.modelscope.ai/v1/chat/completions',
        modelsUrl: 'https://api-inference.modelscope.ai/v1/models',
        model: 'Qwen/Qwen3.8-Flash-Next',
        apiKey: '',
        requiresKey: true,
        enabled: true,
        timeoutMs: 14000,
        signupUrl: 'https://modelscope.ai/my/myaccesstoken',
        notes: 'منصة علي بابا المفتوحة (النسخة العالمية) — 2,000 طلب/يوم مجاناً، داعم لـ CORS المتصفح.',
        isBuiltIn: true,
    },
    {
        id: 'cn-modelscope-cn',
        name: 'Alibaba ModelScope CN — DeepSeek V4.1 Flash (صيني)',
        protocol: 'openai',
        region: 'china',
        endpoint: 'https://api-inference.modelscope.cn/v1/chat/completions',
        modelsUrl: 'https://api-inference.modelscope.cn/v1/models',
        model: 'deepseek-ai/DeepSeek-V4.1-Flash',
        apiKey: '',
        requiresKey: true,
        enabled: true,
        timeoutMs: 14000,
        signupUrl: 'https://modelscope.cn/my/myaccesstoken',
        notes: 'منصة علي بابا الصينية (魔搭) — 2,000 طلب/يوم مجاناً لنماذج Qwen وDeepSeek المفتوحة.',
        isBuiltIn: true,
    },
    {
        id: 'cn-siliconflow-global',
        name: 'SiliconFlow Global — Qwen3 8B (صيني)',
        protocol: 'openai',
        region: 'china',
        endpoint: 'https://api.siliconflow.com/v1/chat/completions',
        modelsUrl: 'https://api.siliconflow.com/v1/models',
        model: 'Qwen/Qwen3-8B',
        apiKey: '',
        requiresKey: true,
        enabled: true,
        timeoutMs: 14000,
        signupUrl: 'https://cloud.siliconflow.com/account/ak',
        notes: 'منصة SiliconFlow (النسخة الدولية) — نماذج مفتوحة سريعة حتى 1,000 طلب/دقيقة.',
        isBuiltIn: true,
    },
    {
        id: 'cn-siliconflow-cn',
        name: 'SiliconFlow CN — GLM-4 9B / Qwen (صيني)',
        protocol: 'openai',
        region: 'china',
        endpoint: 'https://api.siliconflow.cn/v1/chat/completions',
        modelsUrl: 'https://api.siliconflow.cn/v1/models',
        model: 'THUDM/GLM-4-9B-0414',
        apiKey: '',
        requiresKey: true,
        enabled: true,
        timeoutMs: 14000,
        signupUrl: 'https://cloud.siliconflow.cn/account/ak',
        notes: 'منصة 硅基流动 الصينية — نماذج GLM وQwen وDeepSeek المفتوحة بفئة مجانية دائمة.',
        isBuiltIn: true,
    },
    {
        id: 'cn-dashscope-intl',
        name: 'Alibaba Cloud DashScope — Qwen Turbo (صيني)',
        protocol: 'openai',
        region: 'china',
        endpoint: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions',
        modelsUrl: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1/models',
        model: 'qwen-turbo',
        apiKey: '',
        requiresKey: true,
        enabled: true,
        timeoutMs: 14000,
        signupUrl: 'https://modelstudio.console.alibabacloud.com',
        notes: 'خادم علي بابا السحابي الدولي (Model Studio) — حصة مجانية سخية لنماذج Qwen.',
        isBuiltIn: true,
    },
    {
        id: 'cn-deepseek',
        name: 'DeepSeek Official — DeepSeek Chat (صيني)',
        protocol: 'openai',
        region: 'china',
        endpoint: 'https://api.deepseek.com/v1/chat/completions',
        modelsUrl: 'https://api.deepseek.com/v1/models',
        model: 'deepseek-chat',
        apiKey: '',
        requiresKey: true,
        enabled: true,
        timeoutMs: 15000,
        signupUrl: 'https://platform.deepseek.com/api_keys',
        notes: 'الخادم الرسمي لشركة DeepSeek الصينية مفتوحة الأوزان — دقة عالية جداً في العربية.',
        isBuiltIn: true,
    },
    {
        id: 'cn-baidu-qianfan',
        name: 'Baidu Qianfan — ERNIE Speed 128K (صيني)',
        protocol: 'openai',
        region: 'china',
        endpoint: 'https://qianfan.baidubce.com/v2/chat/completions',
        modelsUrl: 'https://qianfan.baidubce.com/v2/models',
        model: 'ernie-speed-128k',
        apiKey: '',
        requiresKey: true,
        enabled: true,
        timeoutMs: 15000,
        signupUrl: 'https://console.bce.baidu.com/qianfan/ais/console/apiKey',
        notes: 'منصة بايدو الصينية (千帆) — موديلات ERNIE Speed وLite مجانية وداعمة لـ CORS.',
        isBuiltIn: true,
    },
    {
        id: 'cn-moonshot-kimi',
        name: 'Moonshot AI — Kimi (صيني)',
        protocol: 'openai',
        region: 'china',
        endpoint: 'https://api.moonshot.ai/v1/chat/completions',
        modelsUrl: 'https://api.moonshot.ai/v1/models',
        model: 'moonshot-v1-8k',
        apiKey: '',
        requiresKey: true,
        enabled: true,
        timeoutMs: 15000,
        signupUrl: 'https://platform.moonshot.ai/console/api-keys',
        notes: 'منصة Kimi الصينية (月之暗面) المتوافقة مع OpenAI وداعمة لـ CORS المتصفح.',
        isBuiltIn: true,
    },
    {
        id: 'cn-gitee-ai',
        name: 'Gitee AI — Qwen2.5 72B (صيني)',
        protocol: 'openai',
        region: 'china',
        endpoint: 'https://ai.gitee.com/v1/chat/completions',
        modelsUrl: 'https://ai.gitee.com/v1/models',
        model: 'Qwen2.5-72B-Instruct',
        apiKey: '',
        requiresKey: true,
        enabled: true,
        timeoutMs: 15000,
        signupUrl: 'https://ai.gitee.com/dashboard/settings/tokens',
        notes: 'منصة Gitee AI الصينية (模力方舟) — حصة يومية مجانية للنماذج الصينية المفتوحة.',
        isBuiltIn: true,
    },
    {
        id: 'cn-stepfun',
        name: 'StepFun — Step-1 (صيني)',
        protocol: 'openai',
        region: 'china',
        endpoint: 'https://api.stepfun.com/v1/chat/completions',
        modelsUrl: 'https://api.stepfun.com/v1/models',
        model: 'step-1-8k',
        apiKey: '',
        requiresKey: true,
        enabled: true,
        timeoutMs: 15000,
        signupUrl: 'https://platform.stepfun.com/interface-key',
        notes: 'منصة StepFun الصينية (阶跃星辰) — متوافقة مع OpenAI وداعمة لـ CORS.',
        isBuiltIn: true,
    },
    {
        id: 'cn-minimax',
        name: 'MiniMax — M2.7 (صيني)',
        protocol: 'openai',
        region: 'china',
        endpoint: 'https://api.minimax.io/v1/chat/completions',
        modelsUrl: 'https://api.minimax.io/v1/models',
        model: 'MiniMax-M2.7',
        apiKey: '',
        requiresKey: true,
        enabled: true,
        timeoutMs: 15000,
        signupUrl: 'https://platform.minimax.io',
        notes: 'منصة MiniMax الصينية الدولية — نماذج سريعة وداعمة لـ CORS.',
        isBuiltIn: true,
    },

    // --- 10 GLOBAL PERMANENT FREE-TIER & LOCAL OPEN-SOURCE SERVERS (ALL VERIFIED BROWSER CORS_OK!) ---
    {
        id: 'gemini-flash',
        name: 'Google Gemini — 2.5 Flash',
        protocol: 'gemini',
        region: 'global',
        endpoint: 'https://generativelanguage.googleapis.com/v1beta',
        modelsUrl: 'https://generativelanguage.googleapis.com/v1beta/models',
        model: 'gemini-2.5-flash',
        apiKey: '',
        requiresKey: true,
        enabled: true,
        timeoutMs: 15000,
        signupUrl: 'https://aistudio.google.com/apikey',
        notes: 'فئة مجانية بدون بطاقة من Google AI Studio.',
        isBuiltIn: true,
    },
    {
        id: 'cohere-arabic',
        name: 'Cohere — Command R7B Arabic (متخصص بالعربية)',
        protocol: 'openai',
        region: 'global',
        endpoint: 'https://api.cohere.ai/compatibility/v1/chat/completions',
        modelsUrl: 'https://api.cohere.ai/compatibility/v1/models',
        model: 'command-r7b-arabic',
        apiKey: '',
        requiresKey: true,
        enabled: true,
        timeoutMs: 14000,
        signupUrl: 'https://dashboard.cohere.com/api-keys',
        notes: 'نموذج مفتوح مخصص للغة العربية — 1,000 طلب/شهر مجاناً بدون بطاقة.',
        isBuiltIn: true,
    },
    {
        id: 'cerebras-gpt-oss',
        name: 'Cerebras Inference — GPT-OSS 120B',
        protocol: 'openai',
        region: 'global',
        endpoint: 'https://api.cerebras.ai/v1/chat/completions',
        modelsUrl: 'https://api.cerebras.ai/v1/models',
        model: 'gpt-oss-120b',
        apiKey: '',
        requiresKey: true,
        enabled: true,
        timeoutMs: 12000,
        signupUrl: 'https://cloud.cerebras.ai',
        notes: 'استدلال فائق السرعة (~3,000 توكن/ثانية) لنماذج مفتوحة المصدر.',
        isBuiltIn: true,
    },
    {
        id: 'mistral-small',
        name: 'Mistral AI — Mistral Small Latest',
        protocol: 'openai',
        region: 'global',
        endpoint: 'https://api.mistral.ai/v1/chat/completions',
        modelsUrl: 'https://api.mistral.ai/v1/models',
        model: 'mistral-small-latest',
        apiKey: '',
        requiresKey: true,
        enabled: true,
        timeoutMs: 14000,
        signupUrl: 'https://console.mistral.ai/api-keys',
        notes: 'خادم Mistral الأوروبي الرسمي للنماذج المفتوحة.',
        isBuiltIn: true,
    },
    {
        id: 'chutes-deepseek',
        name: 'Chutes.ai — DeepSeek R1 (مجتمعي مفتوح)',
        protocol: 'openai',
        region: 'global',
        endpoint: 'https://llm.chutes.ai/v1/chat/completions',
        modelsUrl: 'https://llm.chutes.ai/v1/models',
        model: 'deepseek-ai/DeepSeek-R1',
        apiKey: '',
        requiresKey: true,
        enabled: true,
        timeoutMs: 16000,
        signupUrl: 'https://chutes.ai',
        notes: 'شبكة مفتوحة مجتمعية لتشغيل DeepSeek وLlama بدون بطاقة.',
        isBuiltIn: true,
    },
    {
        id: 'gonka-glm',
        name: 'Gonka Broker — GLM 5.3 Flash',
        protocol: 'openai',
        region: 'global',
        endpoint: 'https://proxy.gonkabroker.com/v1/chat/completions',
        modelsUrl: 'https://proxy.gonkabroker.com/v1/models',
        model: 'zai-org/GLM-5.3-Flash',
        apiKey: '',
        requiresKey: true,
        enabled: true,
        timeoutMs: 15000,
        signupUrl: 'https://gonkabroker.com',
        notes: 'حصة مجانية ~1 مليون توكن شهرياً لنماذج GLM وDeepSeek وMiniMax (بدون بطاقة).',
        isBuiltIn: true,
    },
    {
        id: 'agnes-flash',
        name: 'Agnes AI — Agnes 3.0 Flash',
        protocol: 'openai',
        region: 'global',
        endpoint: 'https://apihub.agnes-ai.com/v1/chat/completions',
        modelsUrl: 'https://apihub.agnes-ai.com/v1/models',
        model: 'agnes-3.0-flash',
        apiKey: '',
        requiresKey: true,
        enabled: true,
        timeoutMs: 15000,
        signupUrl: 'https://apihub.agnes-ai.com',
        notes: 'فئة مجانية (30 طلب/دقيقة بدون بطاقة) وداعمة لـ CORS.',
        isBuiltIn: true,
    },
    {
        id: 'requesty-free',
        name: 'Requesty Gateway — Free Tier',
        protocol: 'openai',
        region: 'global',
        endpoint: 'https://router.requesty.ai/v1/chat/completions',
        modelsUrl: 'https://router.requesty.ai/v1/models',
        model: 'openai/gpt-oss-20b',
        apiKey: '',
        requiresKey: true,
        enabled: true,
        timeoutMs: 15000,
        signupUrl: 'https://app.requesty.ai/api-keys',
        notes: 'بوابة موحّدة بحصة مجانية 200 طلب/يوم بدون بطاقة.',
        isBuiltIn: true,
    },
    {
        id: 'huggingface-router',
        name: 'Hugging Face Router — Qwen3 32B',
        protocol: 'openai',
        region: 'global',
        endpoint: 'https://router.huggingface.co/v1/chat/completions',
        modelsUrl: 'https://router.huggingface.co/v1/models',
        model: 'Qwen/Qwen3-32B',
        apiKey: '',
        requiresKey: true,
        enabled: true,
        timeoutMs: 16000,
        signupUrl: 'https://huggingface.co/settings/tokens',
        notes: 'موجّه Hugging Face الموحّد لمئات النماذج مفتوحة المصدر.',
        isBuiltIn: true,
    },
    {
        id: 'ollama-local',
        name: 'Ollama محلي (على جهازك بدون إنترنت)',
        protocol: 'openai',
        region: 'local',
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
// Shared anonymous host cooldown (e.g. OVHcloud shares 2 RPM across all anonymous models on the same IP)
const sharedHostCooldownUntil = new Map<string, number>();

function getSharedCooldownHost(provider: AiProviderConfig): string | null {
    if (provider.apiKey.trim()) return null;
    try {
        const host = new URL(provider.endpoint).hostname.toLowerCase();
        if (host === 'oai.endpoints.kepler.ai.cloud.ovh.net') return host;
    } catch {}
    return null;
}

export function clearAiProviderCooldowns(): void {
    providerCooldownUntil.clear();
    sharedHostCooldownUntil.clear();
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
    const region: AiProviderRegion =
        raw.region === 'china' || raw.region === 'local' ? raw.region : 'global';
    const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : `custom-${Date.now()}-${idx}`;
    const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : model;
    return {
        id,
        name,
        protocol,
        region,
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
        const savedCatalogVer = safeLocalStorage.getItem(AI_PROVIDERS_CATALOG_VER_KEY);
        if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed) && parsed.length > 0) {
                const sanitized = parsed
                    .map((item, idx) => sanitizeProvider(item, idx))
                    .filter((item): item is AiProviderConfig => item !== null);
                if (sanitized.length > 0) {
                    // Seamless upgrade from older smaller catalog -> merge all new 2026 servers while keeping user keys & custom entries
                    if (savedCatalogVer !== CURRENT_AI_CATALOG_VERSION) {
                        const existingById = new Map(sanitized.map((p) => [p.id, p]));
                        const customEntries = sanitized.filter((p) => !p.isBuiltIn);
                        const upgradedBuiltIns = cloneDefaultProviders().map((def) => {
                            const prev = existingById.get(def.id);
                            return prev && prev.apiKey.trim()
                                ? { ...def, apiKey: prev.apiKey.trim(), enabled: prev.enabled }
                                : def;
                        });
                        const merged = [...customEntries, ...upgradedBuiltIns];
                        safeLocalStorage.setItem(AI_PROVIDERS_STORAGE_KEY, JSON.stringify(merged));
                        safeLocalStorage.setItem(AI_PROVIDERS_CATALOG_VER_KEY, CURRENT_AI_CATALOG_VERSION);
                        return merged;
                    }
                    return sanitized;
                }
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
            const [geminiEntry] = defaults.splice(geminiIdx, 1);
            defaults.unshift(geminiEntry);
        }
    }
    safeLocalStorage.setItem(AI_PROVIDERS_CATALOG_VER_KEY, CURRENT_AI_CATALOG_VERSION);
    return defaults;
}

export function saveAiProviders(providers: AiProviderConfig[]): void {
    const clean = providers
        .map((p, idx) => sanitizeProvider(p, idx))
        .filter((p): p is AiProviderConfig => p !== null);
    safeLocalStorage.setItem(AI_PROVIDERS_STORAGE_KEY, JSON.stringify(clean));
    safeLocalStorage.setItem(AI_PROVIDERS_CATALOG_VER_KEY, CURRENT_AI_CATALOG_VERSION);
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
- الطلب: "الآية فيها الأحرف التالية ن ج م"
  الناتج: {"mode":"filter","explanation":"الآيات التي تحتوي على حروف النون والجيم والميم","numeric":{"mustContainLetters":["ن","ج","م"]}}
- الطلب: "الآية فيها الأحرف التالية ك ه ي ع ص و رتب النتائج من الأقصر للأطول"
  الناتج: {"mode":"filter","explanation":"الآيات التي تحتوي على حروف الكاف والهاء والياء والعين والصاد مرتبة من الأقصر للأطول","numeric":{"mustContainLetters":["ك","ه","ي","ع","ص"]},"sort":"shortest_letters"}
- الطلب: "آيات عن بر الوالدين"
  الناتج: {"mode":"hybrid","explanation":"آيات في بر الوالدين والإحسان إليهما","semantic":{"topicTitle":"بر الوالدين","ayahRefs":["17:23","17:24","31:14","46:15","2:83","4:36","6:151"],"combineWithFilters":"union"},"text":{"anyOf":[{"term":"الوالدين"},{"term":"بوالديه"}]}}

ملاحظات: اكتب الكلمات العربية بدون تشكيل، انتبه أن «و» قبل الأفعال مثل «و رتب / و بدون / و فيها» هي واو عطف وليست حرف الواو المطلوب، وانسخ جميع الحروف المذكورة بدقة دون حذف أي حرف. السور المكية="Meccan" والمدنية="Medinan"، وأرقام السور دقيقة (الفاتحة 1، البقرة 2، آل عمران 3، النساء 4، المائدة 5، الأنعام 6، الأعراف 7، يوسف 12، الإسراء 17، الكهف 18، مريم 19، طه 20، النور 24، لقمان 31، يس 36، الرحمن 55، الواقعة 56، الملك 67، الإخلاص 112، الناس 114).`;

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
        const sharedHost = getSharedCooldownHost(p);
        const hostUntil = sharedHost ? sharedHostCooldownUntil.get(sharedHost) || 0 : 0;
        if (until > now || hostUntil > now) {
            coolingQueue.push(p);
        } else {
            providerCooldownUntil.delete(p.id);
            if (sharedHost) sharedHostCooldownUntil.delete(sharedHost);
            freshQueue.push(p);
        }
    }
    const orderedQueue = [...freshQueue, ...coolingQueue];

    const attempts: AiAttemptLog[] = [];
    const userPrompt = `طلب المستخدم:\n"${rawQuery.trim()}"\n\nأعد كائن JSON فقط بصيغة QuranQueryPlan:`;

    for (let i = 0; i < orderedQueue.length; i++) {
        const provider = orderedQueue[i];
        // Skip duplicate calls on an anonymous shared host that JUST rate-limited earlier in this same search
        const sharedHost = getSharedCooldownHost(provider);
        if (sharedHost && (sharedHostCooldownUntil.get(sharedHost) || 0) > Date.now() && i < freshQueue.length) {
            continue;
        }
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
            if (sharedHost) sharedHostCooldownUntil.delete(sharedHost);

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
                const coolUntil = Date.now() + (err.cooldownMs || 50000);
                providerCooldownUntil.set(provider.id, coolUntil);
                if (sharedHost) sharedHostCooldownUntil.set(sharedHost, coolUntil);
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
