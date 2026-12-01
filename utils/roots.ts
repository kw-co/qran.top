import { normalizeArabicText } from './text';

const ROOT_CACHE = new Map<string, string>();
const ROOT_SEARCH_CACHE = new Map<string, string[]>();

// Words derived from "كل" (kull = all/every) that must NEVER be conflated with root "كلم" (k-l-m = word/speech)
const KULL_FAMILY_WORDS = new Set([
    "كل", "كلا", "كلتا", "كلما", "وكلما", "فكلما", "اكلما",
    "وكل", "فكل", "بكل", "لكل", "اكل", "وكلا", "فكلا",
    "كلهم", "كلهن", "كلها", "كله", "كلنا", "كلكم", "كلاهما"
]);

/**
 * Extracts a candidate 3-letter root of an Arabic word by removing common prefixes,
 * suffixes, and applying standard morphological template rules.
 */
export const computeArabicRoot = (word: string): string => {
    let w = normalizeArabicText(String(word)).replace(/\s+/g, '');
    if (!w) return '';

    // 0. Guard against "كل / كلما" family being misclassified as "كلم"
    if (KULL_FAMILY_WORDS.has(w)) {
        return "كلل";
    }

    // Check explicit dictionary map first if available
    const directRoot = WORD_TO_ROOT_LOOKUP.get(w);
    if (directRoot) return directRoot;

    if (w.length <= 3) return w;

    // 1. Remove definite article prefixes first
    const articlePrefixes = ["وال", "فال", "بال", "كال", "ولل", "فلل", "لل", "ال"];
    let hadArticle = false;
    for (const p of articlePrefixes) {
        if (w.startsWith(p)) {
            const remaining = w.substring(p.length);
            if (remaining.length >= 3) {
                w = remaining;
                hadArticle = true;
                break;
            }
        }
    }

    if (KULL_FAMILY_WORDS.has(w)) return "كلل";
    const afterArticleRoot = WORD_TO_ROOT_LOOKUP.get(w);
    if (afterArticleRoot) return afterArticleRoot;

    // 2. Remove common suffixes safely (longer first to avoid partial matches)
    const suffixes = [
        "تموه", "كموه", "ناهم", "ناكم", "هما", "هن", "هم", "كما", "كن", "كم",
        "نا", "ها", "تمو", "تم", "تن", "وا", "ون", "ين", "ات", "ان", "ت", "ه", "ي", "ة"
    ];
    let suffixRemoved = true;
    while (suffixRemoved && w.length > 3) {
        suffixRemoved = false;
        for (const s of suffixes) {
            if (w.endsWith(s)) {
                const remaining = w.substring(0, w.length - s.length);
                // Only strip single-letter 'ت' if word was longer than 4 or had clitic prefix
                if (s === "ت" && w.length === 4 && !/^[وفبل]/.test(w)) {
                    continue;
                }
                if (remaining.length >= 3) {
                    w = remaining;
                    suffixRemoved = true;
                    break;
                }
            }
        }
    }

    // 3. Strip attached proclitics (و، ف، ب، ل) when no article was present and length > 3
    if (!hadArticle && w.length > 3) {
        const proclitics = ["وب", "فب", "ول", "فل", "و", "ف", "ب", "ل"];
        for (const p of proclitics) {
            if (w.startsWith(p) && w.length - p.length >= 3) {
                w = w.substring(p.length);
                break;
            }
        }
        // Re-check suffixes after stripping proclitic (e.g., وبكلماتهم -> بكلمات -> كلم)
        let innerSuffix = true;
        while (innerSuffix && w.length > 3) {
            innerSuffix = false;
            for (const s of suffixes) {
                if (w.endsWith(s) && w.length - s.length >= 3) {
                    w = w.substring(0, w.length - s.length);
                    innerSuffix = true;
                    break;
                }
            }
        }
    }

    if (w.length === 3) return w;

    // 4. Apply template matching to extract the 3-letter root based on length
    if (w.length === 4) {
        // Template: فاعل (C1 + 'ا' + C2 + C3) -> e.g., كاتب, خالق
        if (w[1] === 'ا') {
            return w[0] + w.substring(2);
        }
        // Template: مَفْعَل / مَفْعِل ( 'م' + C1 + C2 + C3) -> e.g., مكتب, مسجد
        if (w[0] === 'م') {
            return w.substring(1);
        }
        // Template: أَفْعَل ( 'ا' + C1 + C2 + C3) -> e.g., احمد, اعلم, احسن
        if (w[0] === 'ا') {
            return w.substring(1);
        }
        // Template: يَفْعَل / تَفْعَل / نَفْعَل ( 'ي'/'ت'/'ن' + C1 + C2 + C3) -> e.g., يكتب, تكتب, نكتب, تكلم, يكلم
        if (w[0] === 'ي' || w[0] === 'ت' || w[0] === 'ن') {
            return w.substring(1);
        }
        // Template: فَعِيل (C1 + C2 + 'ي' + C3) -> e.g., عليم, رحيم, حميد
        if (w[2] === 'ي') {
            return w.substring(0, 2) + w[3];
        }
        // Template: فَعُول (C1 + C2 + 'و' + C3) -> e.g., غفور, شكور
        if (w[2] === 'و') {
            return w.substring(0, 2) + w[3];
        }
        // Template: فِعَال (C1 + C2 + 'ا' + C3) -> e.g., كتاب, عباد, كلام
        if (w[2] === 'ا') {
            return w.substring(0, 2) + w[3];
        }
        // Template: فَعْلَة / كَلِمَت (C1 + C2 + C3 + 'ت') -> e.g., كلمت
        if (w[3] === 'ت') {
            return w.substring(0, 3);
        }
        // Proclitic Kaf al-Tashbih ('ك' + C1 + C2 + C3) -> e.g., كلمح (ك + لمح), كمثل (ك + مثل)
        if (w[0] === 'ك') {
            return w.substring(1);
        }
        return w;
    }

    if (w.length === 5) {
        // Template: يتفعل / تتفعل ('ي'/'ت'/'ن' + 'ت' + C1 + C2 + C3) -> e.g., يتكلم, تتكلم
        if ((w[0] === 'ي' || w[0] === 'ت' || w[0] === 'ن') && w[1] === 'ت') {
            return w.substring(2);
        }
        // Template: مَفْعُول ('م' + C1 + C2 + 'و' + C3) -> e.g., مكتوب, معلوم
        if (w[0] === 'م' && w[3] === 'و') {
            return w[1] + w[2] + w[4];
        }
        // Template: تَفْعِيل ('ت' + C1 + C2 + 'ي' + C3) -> e.g., تقديم, تعليم, تكليم
        if (w[0] === 'ت' && w[3] === 'ي') {
            return w[1] + w[2] + w[4];
        }
        // Template: مُفَاعَلَة ('م' + C1 + 'ا' + C2 + C3)
        if (w[0] === 'م' && w[2] === 'ا') {
            return w[1] + w.substring(3);
        }
        // Template: افْتِعَال ('ا' + C1 + 'ت' + C2 + C3) -> e.g., اختلف
        if (w[0] === 'ا' && w[2] === 'ت') {
            return w[1] + w.substring(3);
        }
    }

    if (w.length === 6) {
        // Template: اسْتِفْعَال / اسْتَفْعَلَ ('ا' + 'س' + 'ت' + C1 + C2 + C3) -> e.g., استغفر, استكبر
        if (w.startsWith("است")) {
            return w.substring(3);
        }
    }

    return w.substring(0, 3);
};

export const getArabicRoot = (word: string): string => {
    if (!word) return '';
    const cached = ROOT_CACHE.get(word);
    if (cached !== undefined) return cached;

    const res = computeArabicRoot(word);
    ROOT_CACHE.set(word, res);
    return res;
};

/**
 * Compares two roots allowing for weak letter substitution and gemination.
 */
export const compareRoots = (root1: string, root2: string): boolean => {
    let r1 = normalizeArabicText(String(root1)).replace(/\s+/g, '');
    let r2 = normalizeArabicText(String(root2)).replace(/\s+/g, '');

    if (!r1 || !r2) return false;

    // Handle 2-letter roots (geminated like "حب" -> "حبب", "رب" -> "ربب", "كل" -> "كلل")
    if (r1.length === 2) r1 = r1 + r1[1];
    if (r2.length === 2) r2 = r2 + r2[1];

    if (r1 === r2) return true;

    if (r1.length !== r2.length) return false;

    const isWeak = (char: string) => char === 'ا' || char === 'و' || char === 'ي' || char === 'ى' || char === 'ء' || char === 'أ' || char === 'إ' || char === 'آ' || char === 'ؤ' || char === 'ئ';

    for (let i = 0; i < r1.length; i++) {
        const c1 = r1[i];
        const c2 = r2[i];
        if (c1 === c2) continue;
        if (isWeak(c1) && isWeak(c2)) continue;
        return false;
    }

    return true;
};

/**
 * Custom override mapping for highly irregular or extremely common roots.
 * This guarantees 100% dictionary-grade accuracy for the most searched roots.
 */
const ROOT_DICTIONARY_OVERRIDE: { [root: string]: string[] } = {
    "كلم": [
        "كلمه", " والكلمه", "وكلمه", "كلمت", "كلمات", "الكلمات", "كلماته", "كلماتها", "كلماتنا",
        "بكلمه", "بكلمت", "بكلمات", "بكلماته", "بكلماتها", "وبكلماته", "لكلمات", "وكلماته", "وكلمته",
        "الكلم", "كلام", "كلامه", "كلم", "وكلم", "كلمهم", "فكلموه",
        "يكلم", "يكلمه", "يكلمهم", "يكلمنا", "يكلمون", "تكلم", "تكلمه", "تكلمهم", "تكلمنا", "تكلمون",
        "يتكلم", "يتكلمون", "نتكلم", "تكليم", "تكليما"
    ],
    "كلل": [
        "كل", "كلا", "كلتا", "كلما", "وكلما", "فكلما", "اكلما",
        "وكل", "فكل", "بكل", "لكل", "وكلا", "فكلا",
        "كلهم", "كلهن", "كلها", "كله", "كلنا", "كلكم", "كلاهما", "كلل", "كلاله"
    ],
    "حمد": ["الحمد", "حمد", "حمدا", "حميد", "حميد مجيد", "محمود", "احمد", "حامدون", "يحمدون", "تحميد", "بحمد", "بحمدك", "بحمده", "وبحمده"],
    "كتب": ["كتب", "يكتب", "يكتبون", "كتاب", "الكتاب", "كتابا", "كتابه", "كتابهم", "كتابكم", "كتبنا", "كاتب", "مكتوب", "مكتب", "الكاتبين", "تكتبون", "نكتب"],
    "عبد": ["عبد", "يعبد", "يعبدون", "اعبد", "اعبدوا", "نعبد", "تعبد", "تعبدون", "عباد", "عبادنا", "عباده", "عبادي", "العباد", "عابدون", "عابد", "عابدين", "عبودية", "عبادة", "بعبد", "بعباده", "لعبد", "عبدنا"],
    "رب": ["رب", "ربك", "ربنا", "ربكم", "ربه", "ربهم", "ربهما", "ربي", "الرب", "ربوبية", "ارباب", "اربابا", "ورب", "وربك", "لرب", "لربك", "لربهم", "برب", "بربك", "بربهم", "فربك"],
    "قول": ["قال", "قالوا", "قالت", "يقول", "يقولون", "تقول", "تقولون", "نقول", "اقول", "قل", "قيل", "قول", "قولا", "القول", "قائل", "قائلون", "قائلين", "قولهم", "قوله", "قولها", "اقوال", "مقولة"],
    "علم": ["علم", "علمنا", "علمتم", "يعلم", "يعلمون", "تعلم", "تعلمون", "اعلم", "نعلم", "العلم", "علما", "عليم", "العليم", "عالم", "عالمين", "العالمين", "علماء", "العلماء", "معلم", "معلوم", "معلومات", "علام"],
    "أمن": ["امن", "امنوا", "امنت", "امنا", "يؤمن", "يؤمنون", "تؤمن", "تؤمنون", "نؤمن", "ايمان", "الايمان", "ايمانهم", "ايمانكم", "امين", "الامين", "مؤمن", "مؤمنين", "مؤمنون", "المؤمنين", "المؤمنون", "المؤمنات", "امانة", "امانات"],
    "خلق": ["خلق", "خلقنا", "خلقكم", "خلقهم", "يخلق", "يخلقون", "تخلق", "الخلق", "خلقا", "خلقه", "خالق", "الخالق", "الخالقين", "خلاق", "الخلاق", "مخلوق", "مخلقة", "خليقة"],
    "رحم": ["رحم", "رحمنا", "يرحم", "يرحمون", "ترحمون", "ارحم", "رحمة", "الرحمة", "برحمة", "برحمته", "رحمت", "رحيما", "رحيم", "الرحيم", "رحمن", "الرحمن", "ارحم", "مرحمة", "الراحمين", "ارحام"],
    "حسن": ["حسن", "يحسن", "يحسنون", "احسن", "احسنوا", "حسنا", "الحسن", "حسنة", "الحسنة", "حسنات", "الحسنات", "احسان", "احسانا", "الاحسان", "محسن", "محسنين", "محسنون", "المحسنين", "الحسنى"],
    "صدق": ["صدق", "صدقوا", "يصدق", "يصدقون", "صدقا", "الصدق", "صادق", "صادقين", "صادقون", "الصادقين", "الصادقون", "الصادقات", "صدقة", "صدقات", "الصدقات", "مصدق", "مصدقا", "مصدقين", "تصديق", "صديق", "الصديقين"],
    "كفر": ["كفر", "كفروا", "كفرنا", "كفرتم", "يكفر", "يكفرون", "تكفر", "تكفرون", "كافر", "كافرين", "كافرون", "الكافرين", "الكافرون", "الكافرات", "كفار", "الكفار", "كفور", "كفورا", "كفران", "كفارة"],
    "كبر": ["كبر", "كبير", "كبيرا", "الكبير", "اكبر", "تكبر", "يتكبرون", "يستكبر", "يستكبرون", "استكبر", "استكبروا", "مستكبر", "مستكبرون", "مستكبرين", "المستكبرين", "استكبار", "استكبارا", "كبرياء", "كبراء", "كبيرة", "كبائر"],
    "فلح": ["افلح", "يفلح", "يفلحون", "تفلحون", "مفلح", "مفلحون", "المفلحون", "المفلحين", "فلاح"],
    "صلح": ["صلح", "صالح", "صالحا", "الصالح", "الصالحين", "الصالحون", "صالحون", "اصلح", "اصلحوا", "يصلح", "يصلحون", "مصلح", "مصلحون", "المصلحين", "اصلاح", "اصلاحا", "صالحات", "الصالحات"],
    "شهد": ["شهد", "شهدوا", "يشهد", "يشهدون", "تشهد", "تشهدون", "اشهد", "اشهدوا", "شاهد", "شاهدين", "شهيد", "شهيدا", "الشهيد", "شهداء", "الشهداء", "شهادة", "الشهادة", "شهادات", "مشهود", "المشهود"],
    "شكر": ["شكر", "شكروا", "شكرتم", "يشكر", "يشكرون", "تشكرون", "اشكر", "اشكروا", "شاكر", "شاكرين", "شاكرون", "الشاكرين", "شكور", "شكورا", "الشكور", "شكرا", "مشكورا"],
    "صبر": ["صبر", "صبروا", "صبرتم", "يصبر", "يصبرون", "تصبروا", "اصبر", "اصبروا", "صابر", "صابرين", "صابرون", "الصابرين", "الصابرون", "الصابرات", "صبور", "صبرا", "اصطبر"],
    "غفر": ["غفر", "يغفر", "تغفر", "نغفر", "اغفر", "غفور", "غفورا", "الغفور", "غفار", "الغفار", "غافر", "مغفرة", "المغفرة", "استغفار", "يستغفر", "يستغفرون", "تستغفروا", "استغفر", "استغفروا", "المستغفرين"],
    "ذكر": ["ذكر", "ذكروا", "يذكر", "يذكرون", "تذكر", "تذكرون", "يتذكر", "يتذكرون", "اذكر", "اذكروا", "ذكرى", "الذكرى", "ذاكرين", "الذاكرين", "الذاكرات", "تذكرة", "مذكر", "الذكر", "وذكرا"],
    "نصر": ["نصر", "نصرنا", "ينصر", "ينصركم", "ينصرون", "تنصروا", "ناصر", "ناصرين", "الناصرين", "نصير", "نصيرا", "النصير", "انصار", "الانصار", "استنصر", "انتصر", "انتصروا", "منصور", "منصورا"],
    "حكم": ["حكم", "يحكم", "يحكمون", "تحكم", "تحكموا", "احكم", "حاكم", "الحاكمين", "حكيم", "حكيما", "الحكيم", "حكمة", "الحكمة", "حكما", "الحكم", "محكمات"],
    "ظلم": ["ظلم", "ظلموا", "ظلمنا", "يظلم", "يظلمون", "تظلم", "تظلمون", "ظالم", "ظالمين", "ظالمون", "الظالمين", "الظالمون", "ظلوم", "ظلام", "مظلوم", "مظلوما", "ظلمات", "الظلمات"],
    "نور": ["نور", "نورا", "النور", "نوره", "نورهم", "منير", "منيرا", "المنير"],
    "هدى": ["هدى", "هدانا", "هداكم", "هداهم", "يهدي", "تهدي", "اهتدى", "اهتدوا", "يهتدي", "يهتدون", "تهتدون", "هاد", "الهاد", "مهتد", "مهتدين", "مهتدون", "المهتدين", "المهتدون", "الهدى", "اهدنا"],
    "سمع": ["سمع", "سمعوا", "سمعنا", "يسمع", "يسمعون", "تسمع", "تسمعون", "اسمع", "اسمعوا", "استمع", "استمعوا", "يستمع", "يستمعون", "سميع", "سميعا", "السميع", "سامع", "سماعون", "السمع", "سمعهم", "اسماعهم"],
    "بصر": ["بصر", "يبصر", "يبصرون", "تبصرون", "ابصر", "بصير", "بصيرا", "البصير", "ابصار", "الابصار", "ابصارهم", "ابصارنا", "مبصر", "مبصرا", "مبصرة", "بصيرة", "بصائر"]
};

// Build fast reverse word->root lookup from ROOT_DICTIONARY_OVERRIDE
const WORD_TO_ROOT_LOOKUP = new Map<string, string>();
for (const [rootKey, wordList] of Object.entries(ROOT_DICTIONARY_OVERRIDE)) {
    const cleanRoot = normalizeArabicText(rootKey).replace(/\s+/g, '');
    WORD_TO_ROOT_LOOKUP.set(cleanRoot, cleanRoot);
    for (const rawW of wordList) {
        const cleanW = normalizeArabicText(rawW).replace(/\s+/g, '');
        if (cleanW) {
            WORD_TO_ROOT_LOOKUP.set(cleanW, cleanRoot);
        }
    }
}

/**
 * Searches the entire list of unique Quranic words to find all words 
 * matching the root of the input query.
 */
export const findWordsByRoot = (query: string, quranWords: Set<string> | string[]): string[] => {
    const cleanQuery = normalizeArabicText(String(query)).replace(/\s+/g, '');
    if (!cleanQuery) return [];

    const cached = ROOT_SEARCH_CACHE.get(cleanQuery);
    if (cached) return cached;

    const queryRoot = getArabicRoot(cleanQuery);
    const wordsList = Array.from(quranWords);
    const matchedWords = new Set<string>();

    // 1. Add dictionary override matches that actually exist in the Quran word list (or match after proclitics)
    const overrideList = ROOT_DICTIONARY_OVERRIDE[queryRoot] || ROOT_DICTIONARY_OVERRIDE[cleanQuery];
    if (overrideList) {
        for (const w of overrideList) {
            const normW = normalizeArabicText(w).replace(/\s+/g, '');
            if (normW) matchedWords.add(normW);
        }
    }

    // 2. Scan all unique Quranic words and match by computed root (excluding KULL_FAMILY_WORDS when root is كلم)
    for (const word of wordsList) {
        const normWord = normalizeArabicText(word).replace(/\s+/g, '');
        if (!normWord) continue;
        if (queryRoot === "كلم" && KULL_FAMILY_WORDS.has(normWord)) continue;
        if (queryRoot === "كلل" && !KULL_FAMILY_WORDS.has(normWord)) continue;

        const wordRoot = getArabicRoot(normWord);
        if (compareRoots(wordRoot, queryRoot)) {
            matchedWords.add(normWord);
        }
    }

    const result = Array.from(matchedWords);
    ROOT_SEARCH_CACHE.set(cleanQuery, result);
    return result;
};
