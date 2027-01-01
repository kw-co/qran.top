// Runs after `vite build`: writes one readable page per surah into dist/surah/, an index page, and their sitemap entries.
// Search engines cannot see the app's #/surah/N routes. The app itself never loads these files.
import fs from 'node:fs';

const SITE = 'https://qran.top/';
const load = (edition) => JSON.parse(fs.readFileSync(`public/data/editions/${edition}.json`, 'utf8')).data.surahs;
const uthmani = load('quran-uthmani-quran-academy');
const simple = load('quran-simple');
const ar = (n) => Number(n).toLocaleString('ar-EG', { useGrouping: false });

const surahName = (s) => s.name.replace(/ا\u0653/g, 'آ').replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
  .replace(/ٱ/g, 'ا').replace(/^سورة\s*/, '').trim();

// Both editions prefix ayah 1 with the basmala (4 words) everywhere except Al-Fatiha, where it is the ayah, and At-Tawba
const ayahText = (s, a) => {
  const text = a.text.replace(/\uFEFF/g, '').trim();
  return a.numberInSurah === 1 && s.number !== 1 && s.number !== 9 ? text.split(' ').slice(4).join(' ') : text;
};
// Some Uthmani words (قُرْءَٰنًا) hold a hair space, where a browser would otherwise split the word over two lines
const keepWhole = (text) => text.replace(/[^ \n]*\u200A[^ \n]*/g, '<span>$&</span>');
const body = (s) => s.ayahs.map((a) => `${keepWhole(ayahText(s, a))} <b id="${s === uthmani[s.number - 1] ? 'a' : 's'}${a.numberInSurah}">﴿${ar(a.numberInSurah)}﴾</b>`).join('\n');

const page = ({ file, title, description, content }) => `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${title}</title>
<meta name="description" content="${description}">
<link rel="canonical" href="${SITE}${file}">
<link rel="icon" type="image/svg+xml" href="/icon.svg">
<style>
@font-face { font-family: 'Tajawal'; font-weight: 400; font-display: swap; src: url('/fonts/tajawal-400-arabic.woff2') format('woff2'); unicode-range: U+0600-06FF; }
@font-face { font-family: 'Tajawal'; font-weight: 700; font-display: swap; src: url('/fonts/tajawal-700-arabic.woff2') format('woff2'); unicode-range: U+0600-06FF; }
@font-face { font-family: 'Amiri Quran'; font-display: swap; src: url('/fonts/amiri-quran-arabic.woff2') format('woff2'); }
:root { color-scheme: light dark; --bg: #F5EFE3; --text: #231E18; --green: #176342; --line: #d9cdb5; }
@media (prefers-color-scheme: dark) { :root { --bg: #0F1624; --text: #EFECE4; --green: #4FC3A8; --line: #2b3a55; } }
body { margin: 0; padding: 1rem; background: var(--bg); color: var(--text); font-family: 'Tajawal', system-ui, sans-serif; line-height: 1.8; }
main { max-width: 820px; margin: auto; }
h1, h2, a, b { color: var(--green); }
.quran { font-family: 'Amiri Quran', serif; font-size: 1.75rem; line-height: 2.8; text-align: justify; }
.quran span { white-space: nowrap; }
.quran b { font-weight: 400; font-size: 1.2rem; white-space: nowrap; }
.basmala { text-align: center; }
.open { display: inline-block; padding: .6rem 1.2rem; border-radius: .75rem; background: #176342; color: #fff; text-decoration: none; font-weight: 700; }
nav, details { border-top: 1px solid var(--line); margin-top: 2rem; padding-top: 1rem; }
nav { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 1rem; }
ol { columns: 9rem; padding-right: 2.5rem; }
li { padding: .25rem 0; }
</style>
</head>
<body>
<main>
${content}
</main>
</body>
</html>
`;

// The edition writes سبإ and النبإ; people search for سبأ and النبأ
const names = uthmani.map((s) => surahName(s).replace(/بإ$/, 'بأ'));
const files = [];
const write = (file, rest) => { files.push(file); fs.writeFileSync(`dist/${file}`, page({ file, ...rest })); };

if (uthmani.length !== 114 || simple.length !== 114) throw new Error('Expected 114 surahs');
fs.mkdirSync('dist/surah', { recursive: true });

write('surahs.html', {
  title: 'سور القرآن الكريم مكتوبة كاملة | قرآن توب QRAN.TOP',
  description: 'فهرس سور القرآن الكريم الـ114 مكتوبة كاملة بالرسم العثماني وبالإملاء العادي مع التشكيل، على قرآن توب QRAN.TOP.',
  content: `<p><a href="/">قرآن توب QRAN.TOP</a></p>
<h1>سور القرآن الكريم مكتوبة كاملة</h1>
<ol>
${names.map((name, i) => `<li><a href="/surah/${i + 1}.html">سورة ${name}</a></li>`).join('\n')}
</ol>`,
});

uthmani.forEach((s, i) => {
  const n = s.number, name = names[i], first = s.ayahs[0], last = s.ayahs.at(-1);
  if (n !== i + 1 || simple[i].ayahs.length !== s.ayahs.length) throw new Error(`Surah ${i + 1}: the two editions do not match`);
  const kind = s.revelationType === 'Meccan' ? 'مكية' : 'مدنية';
  const pages = first.page === last.page ? `الصفحة ${ar(first.page)}` : `الصفحات ${ar(first.page)}–${ar(last.page)}`;
  const basmala = n === 1 || n === 9 ? '' : `<p class="quran basmala">${uthmani[0].ayahs[0].text.trim()}</p>\n`;
  const link = (k, label) => names[k] ? `<a href="/surah/${k + 1}.html">${label}: سورة ${names[k]}</a>` : '<span></span>';
  write(`surah/${n}.html`, {
    title: `سورة ${name} مكتوبة كاملة | قرآن توب QRAN.TOP`,
    description: `سورة ${name} مكتوبة كاملة بالرسم العثماني وبالإملاء العادي مع التشكيل. سورة ${kind}، عدد آياتها ${s.ayahs.length}، وترتيبها في المصحف ${n}.`,
    content: `<p><a href="/">قرآن توب QRAN.TOP</a> · <a href="/surahs.html">كل السور</a></p>
<h1>سورة ${name}</h1>
<p>سورة ${kind} · عدد آياتها ${ar(s.ayahs.length)} · ترتيبها في المصحف ${ar(n)} · ${pages} من مصحف المدينة</p>
<p><a class="open" href="/#/surah/${n}">استماع وبحث وتفسير في التطبيق</a></p>
${basmala}<p class="quran" id="uthmani">
${body(s)}
</p>
<details>
<summary><strong>سورة ${name} بالإملاء العادي (للنسخ والقراءة السهلة)</strong></summary>
<p class="quran" id="simple">
${body(simple[i])}
</p>
</details>
<nav aria-label="التنقل بين السور">${link(i - 1, 'السابقة')}${link(i + 1, 'التالية')}</nav>
<p>قرآن توب، الباحث في المصحف الشريف: بحث بالكلمة والجذر، يعمل بدون إنترنت، مجاني بالكامل وبدون إعلانات.</p>
<p><small>مصدر النص: alquran.cloud. <a href="/disclaimer.html">المصادر وإخلاء المسؤولية</a> · <a href="/Privacy-Policy.html">الخصوصية</a></small></p>`,
  });
});

const sitemap = fs.readFileSync('dist/sitemap.xml', 'utf8');
fs.writeFileSync('dist/sitemap.xml', sitemap.replace('</urlset>', files.map((f) => `  <url><loc>${SITE}${f}</loc></url>\n`).join('') + '</urlset>'));
console.log(`[surah-pages] ${files.length} pages written`);
