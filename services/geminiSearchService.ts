/**
 * Gemini BYOK (Bring Your Own Key) Search Planner Service.
 *
 * - Stores the user's Gemini API key & model strictly in browser localStorage.
 * - Calls Google Gemini REST API directly from the browser (native CORS support).
 * - Translates arbitrary Arabic/natural user queries into a strictly validated QuranQueryPlan
 *   executed deterministically against the real local Quran datasets.
 */

import { safeLocalStorage } from '../utils/storage';
import { validateAndSanitizeQueryPlan, type QuranQueryPlan } from '../utils/aiQueryEngine';

export const GEMINI_API_KEY_STORAGE_KEY = 'qran_gemini_api_key';
export const GEMINI_MODEL_STORAGE_KEY = 'qran_gemini_model';
export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';

export interface GeminiModelPreset {
    id: string;
    label: string;
    description: string;
}

export const GEMINI_MODEL_PRESETS: GeminiModelPreset[] = [
    {
        id: 'gemini-2.5-flash',
        label: 'Gemini 2.5 Flash (موصى به)',
        description: 'سريع، ذكي جداً في العربية، ويدعم الفئة المجانية',
    },
    {
        id: 'gemini-2.5-flash-lite',
        label: 'Gemini 2.5 Flash-Lite',
        description: 'الأخف والأسرع للاستعلامات اليومية وتوفير الحصة',
    },
    {
        id: 'gemini-2.5-pro',
        label: 'Gemini 2.5 Pro',
        description: 'أعمق للاستعلامات المركّبة والبحث الموضوعي الدلالي',
    },
];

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

export function getSavedGeminiApiKey(): string {
    return (safeLocalStorage.getItem(GEMINI_API_KEY_STORAGE_KEY) || '').trim();
}

export function saveGeminiApiKey(key: string): void {
    const clean = key.trim();
    if (!clean) {
        safeLocalStorage.removeItem(GEMINI_API_KEY_STORAGE_KEY);
    } else {
        safeLocalStorage.setItem(GEMINI_API_KEY_STORAGE_KEY, clean);
    }
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('gemini-settings-changed'));
    }
}

export function getSavedGeminiModel(): string {
    const stored = (safeLocalStorage.getItem(GEMINI_MODEL_STORAGE_KEY) || '').trim();
    return stored || DEFAULT_GEMINI_MODEL;
}

export function saveGeminiModel(model: string): void {
    const clean = model.trim() || DEFAULT_GEMINI_MODEL;
    safeLocalStorage.setItem(GEMINI_MODEL_STORAGE_KEY, clean);
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('gemini-settings-changed'));
    }
}

export function hasGeminiApiKey(): boolean {
    return getSavedGeminiApiKey().length >= 10;
}

export class GeminiSearchError extends Error {
    code: 'OFFLINE' | 'NO_KEY' | 'INVALID_KEY' | 'RATE_LIMIT' | 'MODEL_NOT_FOUND' | 'TIMEOUT' | 'PARSE_ERROR' | 'API_ERROR';

    constructor(
        code: GeminiSearchError['code'],
        message: string
    ) {
        super(message);
        this.name = 'GeminiSearchError';
        this.code = code;
    }
}

const SYSTEM_PROMPT = `أنت مُخطّط استعلامات خبير للقرآن الكريم داخل تطبيق «الباحث».
مهمتك الوحيدة: تحويل طلب المستخدم (بأي صياغة عربية فصحى أو عامية أو إنجليزية) إلى كائن JSON هيكلي دقيق بصيغة QuranQueryPlan لينفّذه محرك البحث المحلي على المصحف الموثّق بدقة 100%.

قواعد صارمة:
1. أعد JSON فقط بدون أي نص خارجي أو علامات Markdown.
2. لا تؤلف أبداً نصوص آيات. في البحث الدلالي/الموضوعي أعد فقط مراجع "surah:ayah" حقيقية وموثوقة 100% بالإضافة إلى جذور/كلمات مفتاحية.
3. اختر mode بدقة:
   - "filter": للطلبات التي تعتمد على شروط نصية/عددية/نطاقية/حروفية/موضعية قطعية (مثل: كلمات، جذور، استبعاد، بداية/نهاية آية، فاصلة، عدد كلمات/حروف، حرف معين أو غياب حرف، سور مكية/مدنية، أجزاء، أحزاب، مقطعات، سجدات، أطول/أقصر، ألف خنجرية، جُمّل).
   - "hybrid": للطلبات الموضوعية/الدلالية (مثل: "آيات عن بر الوالدين"، "أدعية الأنبياء"، "آيات الصبر على البلاء"، "آيات الرزق"، "صفات المؤمنين") — اجمع بين semantic.ayahRefs (أهم الآيات المشهورة بدقة، من 5 إلى 35 مرجعاً موثوقاً بصيغة "سورة:آية") مع text.anyOf أو text.roots لإثراء النتائج من المصحف المحلي (combineWithFilters: "union").
   - "semantic": إذا كان الموضوع معنوياً بحتاً لا يناسبه أي كلمة مفتاحية عامة (أعد مراجع "surah:ayah" موثوقة فقط).
   - "navigate": للانتقال المباشر لآية مشهورة أو سورة أو جزء أو حزب أو صفحة (مثل "آية الكرسي" -> 2:255، "آية الدين" -> 2:282، "آية النور" -> 24:35، "آية التطهير" -> 33:33، "سورة الكهف" -> surah 18، "الجزء 30" -> juz 30، "صفحة 50" -> page 50).
   - "unsupported": فقط إذا كان الطلب خارج القرآن تماماً (مثل سؤال برمجي أو طقس أو فتوى فقهية لا علاقة لها بالبحث في الآيات).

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
    "muqattaatFormulas": ["حم", "الم", "الر", ...],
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
- في الحقول النصية اكتب الكلمات بالعربية الصافية بدون تشكيل (مثلاً "يا ايها الذين امنوا" وليس بالتشكيل) إلا في daggerAlifPatterns حيث تستخدم ^ للألف الخنجرية و * لموضع الكلمة (*^ن للنهاية، ^ن* للبداية، *^ن* للوسط).
- السور المكية = "Meccan"، والمدنية = "Medinan". الحواميم = scope.muqattaatFormulas: ["حم", "حم عسق"] أو surahs: [40,41,42,43,44,45,46].
- إذا طلب المستخدم «الآيات التي تجمع كل حروف الهجاء» استخدم numeric.containsAllAlphabet: true.
- إذا طلب «أطول N آيات» استخدم sort: "longest_words" و limit: N. وإذا طلب «أقصر N آيات» استخدم sort: "shortest_words" و limit: N.
- إذا طلب «كم حرف X في ...» أو «الآيات التي فيها حرف X» استخدم numeric.letterOccurrences: [{ "letter": "X", "min": 1 }] و highlightLetter: "X".
- تأكد أن أرقام السور دقيقة: الفاتحة 1، البقرة 2، آل عمران 3، النساء 4، المائدة 5، الأنعام 6، الأعراف 7، يوسف 12، الإسراء 17، الكهف 18، مريم 19، طه 20، النور 24، لقمان 31، يس 36، الرحمن 55، الواقعة 56، الملك 67، الإخلاص 112، الناس 114.`;

async function fetchGeminiWithTimeout(url: string, init: RequestInit, timeoutMs = 20000): Promise<Response> {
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

function extractJsonObject(text: string): unknown {
    const trimmed = (text || '').trim();
    // Strip optional ```json ... ``` fences
    const fenced = trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    try {
        return JSON.parse(fenced);
    } catch {
        const start = fenced.indexOf('{');
        const end = fenced.lastIndexOf('}');
        if (start !== -1 && end > start) {
            return JSON.parse(fenced.slice(start, end + 1));
        }
        throw new Error('Could not parse JSON');
    }
}

async function callGeminiJson(apiKey: string, model: string, userPrompt: string): Promise<string> {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

    let res: Response;
    try {
        res = await fetchGeminiWithTimeout(
            endpoint,
            {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'x-goog-api-key': apiKey,
                },
                body: JSON.stringify({
                    system_instruction: {
                        parts: [{ text: SYSTEM_PROMPT }],
                    },
                    contents: [
                        {
                            role: 'user',
                            parts: [{ text: userPrompt }],
                        },
                    ],
                    generationConfig: {
                        responseMimeType: 'application/json',
                        temperature: 0.1,
                        maxOutputTokens: 2048,
                    },
                }),
            },
            22000
        );
    } catch (err: any) {
        if (err?.name === 'AbortError' || err?.name === 'TimeoutError') {
            throw new GeminiSearchError('TIMEOUT', 'استغرق الاتصال بـ Gemini وقتاً طويلاً — يرجى المحاولة مرة أخرى.');
        }
        throw new GeminiSearchError('API_ERROR', 'تعذر الاتصال بخادم Google Gemini — تحقق من اتصال الإنترنت.');
    }

    if (!res.ok) {
        let errMsg = '';
        try {
            const errJson = await res.json();
            errMsg = errJson?.error?.message || '';
        } catch {}

        if (res.status === 400 && /api key|invalid/i.test(errMsg)) {
            throw new GeminiSearchError('INVALID_KEY', 'مفتاح Gemini API غير صالح — يرجى التحقق منه وتعديله.');
        }
        if (res.status === 401 || res.status === 403) {
            throw new GeminiSearchError('INVALID_KEY', 'مفتاح Gemini API غير مصرح به أو منتهي — يرجى تحديث المفتاح.');
        }
        if (res.status === 429) {
            throw new GeminiSearchError(
                'RATE_LIMIT',
                'تم تجاوز الحد المجاني المؤقت لمفتاح Gemini — انتظر لحظات أو اختر موديل Flash-Lite من الإعدادات.'
            );
        }
        if (res.status === 404) {
            throw new GeminiSearchError(
                'MODEL_NOT_FOUND',
                `الموديل «${model}» غير متاح حالياً — اختر موديلاً آخر من إعدادات الذكاء الاصطناعي.`
            );
        }
        throw new GeminiSearchError(
            'API_ERROR',
            errMsg ? `خطأ من Gemini: ${errMsg}` : `حدث خطأ في الاتصال بـ Gemini (HTTP ${res.status}).`
        );
    }

    const data = await res.json();
    const parts = data?.candidates?.[0]?.content?.parts;
    const rawText = Array.isArray(parts)
        ? parts.map((p: any) => (typeof p?.text === 'string' ? p.text : '')).join('\n').trim()
        : '';

    if (!rawText) {
        throw new GeminiSearchError('PARSE_ERROR', 'لم يُعد Gemini استجابة مفهومة لهذا الطلب — جرّب صياغة أخرى.');
    }
    return rawText;
}

/**
 * Translates a natural Arabic/English user query into a strictly validated QuranQueryPlan using Gemini.
 */
export async function translateQueryWithGemini(
    userQuery: string,
    overrideKey?: string,
    overrideModel?: string
): Promise<QuranQueryPlan> {
    const cleanQuery = (userQuery || '').trim();
    if (!cleanQuery) {
        throw new GeminiSearchError('PARSE_ERROR', 'يرجى كتابة طلبك في خانة البحث أولاً.');
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        throw new GeminiSearchError(
            'OFFLINE',
            'البحث بالذكاء الاصطناعي يتطلب اتصالاً بالإنترنت — يمكنك استخدام زر البحث العادي للعمل بدون إنترنت.'
        );
    }

    const apiKey = (overrideKey ?? getSavedGeminiApiKey()).trim();
    if (!apiKey) {
        throw new GeminiSearchError('NO_KEY', 'يرجى إدخال مفتاح Gemini API أولاً لتفعيل البحث الذكي.');
    }

    const model = (overrideModel ?? getSavedGeminiModel()).trim() || DEFAULT_GEMINI_MODEL;
    const rawText = await callGeminiJson(apiKey, model, `طلب المستخدم: ${cleanQuery}`);

    try {
        const parsed = extractJsonObject(rawText);
        return validateAndSanitizeQueryPlan(parsed);
    } catch {
        throw new GeminiSearchError('PARSE_ERROR', 'تعذر تحليل استجابة Gemini — جرّب إعادة المحاولة أو تبسيط العبارة.');
    }
}

/**
 * Lightweight connectivity & key validity test used in the API Key modal & Settings tab.
 */
export async function testGeminiApiKey(apiKey: string, model: string = DEFAULT_GEMINI_MODEL): Promise<{ ok: boolean; message: string }> {
    const cleanKey = apiKey.trim();
    if (cleanKey.length < 10) {
        return { ok: false, message: 'المفتاح قصير جداً — تأكد من نسخ مفتاح Gemini كاملاً.' };
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return { ok: false, message: 'لا يوجد اتصال بالإنترنت لاختبار المفتاح حالياً.' };
    }

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model || DEFAULT_GEMINI_MODEL)}:generateContent`;
    try {
        const res = await fetchGeminiWithTimeout(
            endpoint,
            {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'x-goog-api-key': cleanKey,
                },
                body: JSON.stringify({
                    contents: [{ role: 'user', parts: [{ text: 'أجب بكلمة: نعم' }] }],
                    generationConfig: { maxOutputTokens: 8, temperature: 0 },
                }),
            },
            12000
        );

        if (res.ok) {
            return { ok: true, message: 'تم التحقق من المفتاح بنجاح — Gemini جاهز للاستخدام!' };
        }

        let errMsg = '';
        try {
            const errJson = await res.json();
            errMsg = errJson?.error?.message || '';
        } catch {}

        if (res.status === 400 || res.status === 401 || res.status === 403) {
            return { ok: false, message: 'المفتاح غير صالح أو غير مفعّل — تأكد منه من Google AI Studio.' };
        }
        if (res.status === 429) {
            return { ok: true, message: 'المفتاح صحيح ومقبول (توجد حصة مؤقتة مشغولة حالياً).' };
        }
        if (res.status === 404) {
            return { ok: false, message: `الموديل «${model}» غير متاح — جرّب gemini-2.5-flash.` };
        }
        return { ok: false, message: errMsg || `خطأ من الخادم (HTTP ${res.status}).` };
    } catch {
        return { ok: false, message: 'تعذر الوصول إلى خادم Google Gemini — تحقق من الشبكة.' };
    }
}
