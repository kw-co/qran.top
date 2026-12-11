import React from 'react';
import {
  ArrowLeftIcon,
  BookmarkIcon,
  ChartBarIcon,
  CogIcon,
  LightBulbIcon,
  SearchIcon,
  SparklesIcon,
  SpeakerWaveIcon,
  UsersIcon,
  BookOpenIcon,
} from './icons';
import {
  UnifiedAyahBadge,
  UnifiedHizbBadge,
  UnifiedJuzBadge,
  UnifiedPageBadge,
  UnifiedSurahBadge,
} from './QuranUnifiedBadges';

const ManualView: React.FC = () => {
  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const navigateHash = (e: React.MouseEvent<HTMLAnchorElement>, hash: string) => {
    e.preventDefault();
    window.location.hash = hash;
  };

  const sections = [
    { id: 'unified-icons', label: 'دليل الأيقونات الموحدة' },
    { id: 'reading-secrets', label: 'أسرار القراءة والتفاعل' },
    { id: 'search-commands', label: 'حيل وأوامر البحث' },
    { id: 'notebook-export', label: 'الدفتر والطباعة وWord' },
    { id: 'structure-labs', label: 'مختبرات بنية المصحف' },
    { id: 'audio-khatmah-shortcuts', label: 'التلاوة والختمة والاختصارات' },
  ];

  return (
    <div className="animate-fade-in w-full max-w-4xl mx-auto px-4 py-8 text-text-primary" dir="rtl">
      {/* Header */}
      <header className="text-center mb-8 space-y-3">
        <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-primary/10 border border-primary/20 text-primary shadow-xs">
          <BookOpenIcon className="w-8 h-8" />
        </div>
        <h1 className="text-2xl sm:text-4xl font-extrabold text-text-primary">
          دليل استخدام البرنامج والمزايا الخفية
        </h1>
        <p className="text-sm sm:text-base text-text-secondary max-w-2xl mx-auto leading-relaxed">
          مرجع عملي مختصر يشرح كيف تستخدم أدوات «الباحث» كافةً، ويكشف لك الاختصارات والمزايا المتقدمة داخل الآيات ومحرك البحث والدفتر.
        </p>

        {/* Quick Section Jump Bar */}
        <nav
          aria-label="فهرس الدليل"
          className="pt-3 flex flex-wrap items-center justify-center gap-2"
        >
          {sections.map((sec) => (
            <button
              key={sec.id}
              type="button"
              onClick={() => scrollToSection(sec.id)}
              className="px-3 py-1.5 rounded-xl text-xs sm:text-sm font-bold bg-surface border border-border-default text-text-secondary hover:text-primary hover:border-primary/40 hover:bg-surface-hover transition-colors cursor-pointer"
            >
              {sec.label}
            </button>
          ))}
        </nav>
      </header>

      <main className="space-y-8">
        {/* 1. Unified Icons Guide */}
        <section
          id="unified-icons"
          className="bg-surface rounded-2xl border border-border-default p-5 sm:p-6 shadow-xs space-y-4 scroll-mt-20"
        >
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-text-primary">
              1. دليل الأيقونات الموحدة في كل شاشات البرنامج
            </h2>
            <p className="text-sm text-text-secondary mt-1 leading-relaxed">
              تعتمد واجهة التطبيق 5 رموز ثابتة وموحدة في الفهرس، ورأس السورة، ونتائج البحث، والدفتر، والسجل؛ بحيث تعرف معنى أي رقم بمجرد النظر، ويمكنك النقر على أي رمز لتنفيذ إجراء مباشر:
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex items-start gap-3.5 p-3.5 rounded-xl bg-surface-subtle border border-border-default">
              <UnifiedPageBadge pageNumber={604} size="lg" asSpan />
              <div className="space-y-1">
                <h3 className="font-bold text-sm sm:text-base text-text-primary">رمز الصفحة (ورقة مطوية)</h3>
                <p className="text-xs sm:text-sm text-text-secondary leading-relaxed">
                  يدل دائماً على رقم الصفحة في مصحف المدينة (1–604). النقر عليه من أسفل السورة يتيح <strong>نسخ نص الصفحة كاملةً</strong> أو الانتقال إليها.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5 p-3.5 rounded-xl bg-surface-subtle border border-border-default">
              <UnifiedJuzBadge juzNumber={30} size="lg" asSpan />
              <div className="space-y-1">
                <h3 className="font-bold text-sm sm:text-base text-text-primary">رمز الجزء (مصحف مفتوح)</h3>
                <p className="text-xs sm:text-sm text-text-secondary leading-relaxed">
                  يدل على رقم الجزء القرآني (1–30). النقر عليه يفتح نافذة تفصيلية تضم موضوعات الجزء وصفحاته والسور التي يضمها.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5 p-3.5 rounded-xl bg-surface-subtle border border-border-default">
              <UnifiedHizbBadge hizbNumber={60} size="lg" asSpan />
              <div className="space-y-1">
                <h3 className="font-bold text-sm sm:text-base text-text-primary">رمز الحزب والربع (النجمة الثمانية)</h3>
                <p className="text-xs sm:text-sm text-text-secondary leading-relaxed">
                  يدل على رقم الحزب (1–60) أو الربع (1–240). النقر عليه يعرض أرباع الحزب الأربعة ونقاط بدايتها مع الانتقال المباشر.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5 p-3.5 rounded-xl bg-surface-subtle border border-border-default">
              <UnifiedAyahBadge ayahNumber={255} size="lg" asSpan />
              <div className="space-y-1">
                <h3 className="font-bold text-sm sm:text-base text-text-primary">رمز الآية (الطوق المتوّج)</h3>
                <p className="text-xs sm:text-sm text-text-secondary leading-relaxed">
                  يدل على رقم الآية أو إجمالي <strong>عدد آيات السورة</strong>. النقر على الطوق بجانب أي آية يفتح قائمة الإجراءات الكاملة والتحديد المتعدد.
                </p>
              </div>
            </div>

            <div className="sm:col-span-2 flex items-start gap-3.5 p-3.5 rounded-xl bg-surface-subtle border border-border-default">
              <UnifiedSurahBadge surahNumber={114} size="lg" asSpan />
              <div className="space-y-1">
                <h3 className="font-bold text-sm sm:text-base text-text-primary">رمز ترتيب السورة (الوسام السداسي)</h3>
                <p className="text-xs sm:text-sm text-text-secondary leading-relaxed">
                  يظهر بفراغ واضح بجانب اسم كل سورة (في الفهرس، ورأس صفحة القراءة، وبداية السور المتداخلة) لتمييز رقم ترتيب السورة في المصحف (1–114) عن عدد آياتها.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 2. Reading & Hidden In-Ayah Interactions */}
        <section
          id="reading-secrets"
          className="bg-surface rounded-2xl border border-border-default p-5 sm:p-6 shadow-xs space-y-4 scroll-mt-20"
        >
          <div className="flex items-center gap-2.5">
            <SparklesIcon className="w-6 h-6 text-primary shrink-0" />
            <h2 className="text-xl sm:text-2xl font-bold text-text-primary">
              2. أسرار القراءة والتفاعل المخفية داخل الآيات
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div className="p-4 rounded-xl bg-surface-subtle border border-border-default space-y-1.5">
              <h3 className="font-bold text-base text-text-primary">التبديل بين «عثماني» و«مصحف 604»</h3>
              <p className="text-xs sm:text-sm text-text-secondary leading-relaxed">
                من أعلى صفحة السورة يمكنك التبديل بين القراءة التسلسلية بالرسم العثماني (عثماني)، أو العرض البصري المطابق تماماً لصفحات مصحف المدينة الـ 604 سطراً بسطر (مصحف)، مع تشغيل التمرير السلس دون اتصال إنترنت.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-surface-subtle border border-border-default space-y-1.5">
              <h3 className="font-bold text-base text-text-primary">النقر على أي كلمة داخل الآية</h3>
              <p className="text-xs sm:text-sm text-text-secondary leading-relaxed">
                لمس أي كلمة يفتح نافذة فورية تتيح: البحث عن الكلمة في كامل المصحف، عرض <strong>الإعراب والصرف والجذر</strong>، أو الاستماع لنطق الكلمة منفردة، كما يعرض شرح علامتي ۞ أو ۩ عند لمسهما.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-surface-subtle border border-border-default space-y-1.5">
              <h3 className="font-bold text-base text-text-primary">التحديد المتعدد وحساب الكلمات والحروف</h3>
              <p className="text-xs sm:text-sm text-text-secondary leading-relaxed">
                اضغط على رقم الآية ← <strong>تحديد</strong> (أو اضغط <code className="px-1.5 py-0.5 rounded bg-surface border border-border-default font-mono text-xs">Ctrl / Cmd</code> + النقر على أرقام الآيات). يظهر شريط في الأسفل يحسب تلقائياً <strong>عدد الكلمات والحروف بالرسم العثماني</strong> للنص المحدد، مع إمكانية البحث بذلك العدد أو نسخ المجموعة أو حفظها دفعة واحدة.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-surface-subtle border border-border-default space-y-1.5">
              <h3 className="font-bold text-base text-text-primary">المخطوطات التاريخية والتنويهات البحثية</h3>
              <p className="text-xs sm:text-sm text-text-secondary leading-relaxed">
                داخل قائمة رقم الآية تجد أيقونة المخطوط للانتقال مباشرة إلى صور المخطوطات التاريخية للآية في مشروع <strong>Corpus Coranicum</strong>، كما يظهر زر <strong>«تنويه»</strong> تلقائياً في الآيات التي تحوي أبحاثاً مسجلة.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-surface-subtle border border-border-default space-y-1.5">
              <h3 className="font-bold text-base text-text-primary">شريط الجُمَّل المباشر أثناء القراءة</h3>
              <p className="text-xs sm:text-sm text-text-secondary leading-relaxed">
                عند تفعيل حساب الجُمَّل من <a href="#/settings" onClick={(e) => navigateHash(e, '#/settings')} className="text-primary font-bold hover:underline">الإعدادات</a>، يظهر شريط في صفحة القراءة والبحث للتبديل الفوري بين القيم العددية: <strong>شرقي</strong>، <strong>غربي</strong>، و<strong>زيتونة</strong> والنقر على أي كلمة لمعرفة تفصيل حروفها والبحث عن القيمة المماثلة.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-surface-subtle border border-border-default space-y-1.5">
              <h3 className="font-bold text-base text-text-primary">نسخ صفحة كاملة وسجل الوقوف التلقائي</h3>
              <p className="text-xs sm:text-sm text-text-secondary leading-relaxed">
                النقر على رمز الصفحة أزرق اللون في شريط التذييل أو الترويسة ينسخ آيات الصفحة كاملةً مع مرجعها، بينما يسجل التطبيق آخر موضع قرأت منه تلقائياً داخل <a href="#/history" onClick={(e) => navigateHash(e, '#/history')} className="text-primary font-bold hover:underline">سجل القراءة</a>.
              </p>
            </div>
          </div>
        </section>

        {/* 3. Search Engine Secrets & Quick Commands */}
        <section
          id="search-commands"
          className="bg-surface rounded-2xl border border-border-default p-5 sm:p-6 shadow-xs space-y-4 scroll-mt-20"
        >
          <div className="flex items-center gap-2.5">
            <SearchIcon className="w-6 h-6 text-primary shrink-0" />
            <h2 className="text-xl sm:text-2xl font-bold text-text-primary">
              3. أسرار محرك البحث والأوامر السريعة
            </h2>
          </div>

          <div className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div className="p-4 rounded-xl bg-surface-subtle border border-border-default space-y-1.5">
                <h3 className="font-bold text-base text-text-primary">تصفية حية وتظليل فوري أثناء الكتابة</h3>
                <p className="text-xs sm:text-sm text-text-secondary leading-relaxed">
                  لا تحتاج دائماً لضغط Enter: في الصفحة الرئيسية يصفّي شريط البحث أسماء السور لحظياً، وداخل أي سورة يقوم بتظليل الكلمات المطابقة فوراً أثناء الكتابة.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-surface-subtle border border-border-default space-y-1.5">
                <h3 className="font-bold text-base text-text-primary">الانتقال المباشر والبحث داخل سورة</h3>
                <p className="text-xs sm:text-sm text-text-secondary leading-relaxed">
                  اكتب مثلاً <code className="px-1.5 py-0.5 rounded bg-surface border border-border-default font-mono text-xs">2:255</code> أو <code className="px-1.5 py-0.5 rounded bg-surface border border-border-default font-mono text-xs">البقرة 255</code> للقفز المباشر للآية، أو استخدم زر <strong>البحث الصوتي</strong> (الميكروفون) لنطق العبارة.
                </p>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-surface-subtle border border-border-default space-y-2.5">
              <h3 className="font-bold text-base text-text-primary">أوضاع البحث الرقمي والإحصائي المتقدم</h3>
              <p className="text-xs sm:text-sm text-text-secondary leading-relaxed">
                عند كتابة رقم أو صيغة عددية، يتيح لك شريط النتائج الأعلى التبديل فوراً بين 5 أوضاع للتحليل الرقمي بالرسم العثماني:
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs sm:text-sm">
                <div className="p-2.5 rounded-lg bg-surface border border-border-default">
                  <strong className="text-text-primary">رقم الآية:</strong>{' '}
                  <span className="text-text-secondary">مثل كتابة <code className="font-mono">19</code> لجلب كل الآيات رقم 19 في جميع السور.</span>
                </div>
                <div className="p-2.5 rounded-lg bg-surface border border-border-default">
                  <strong className="text-text-primary">الجُمَّل العثماني:</strong>{' '}
                  <span className="text-text-secondary">مطابقة قيمة الكلمة أو الآية في شرقي / غربي / زيتونة.</span>
                </div>
                <div className="p-2.5 rounded-lg bg-surface border border-border-default">
                  <strong className="text-text-primary">عدد الكلمات:</strong>{' '}
                  <span className="text-text-secondary">اكتب <code className="font-mono">7 كلمات</code> أو مدى مثل <code className="font-mono">5-7 كلمات</code>.</span>
                </div>
                <div className="p-2.5 rounded-lg bg-surface border border-border-default">
                  <strong className="text-text-primary">عدد الأحرف / مجموع الخانات:</strong>{' '}
                  <span className="text-text-secondary">اكتب <code className="font-mono">5 حروف</code> أو <code className="font-mono">12 حرف آية</code> أو بدّل إلى <strong>مجموع الأرقام</strong>.</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div className="p-4 rounded-xl bg-surface-subtle border border-border-default space-y-1.5">
                <h3 className="font-bold text-base text-text-primary">الجذر والمطابقة التامة وخريطة الفواتح الـ 29</h3>
                <p className="text-xs sm:text-sm text-text-secondary leading-relaxed">
                  في نتائج البحث يمكنك تشغيل <strong>بحث بالجذر</strong> أو <strong>مطابقة تامة</strong> لحروف الكلمة دون لواحق، أو فتح درج <strong>السور الـ 29 ذات الفواتح المقطعة</strong> لتصفية النتائج فيها ومقارنة التوزيع.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-surface-subtle border border-border-default space-y-1.5">
                <h3 className="font-bold text-base text-text-primary">نطاق بحث الحواميم المخصص</h3>
                <p className="text-xs sm:text-sm text-text-secondary leading-relaxed">
                  يتوفر مسار مخصص للبحث النصي والرقمي والجذري محصوراً داخل سور «حم» السبع عبر <a href="#/hm" onClick={(e) => navigateHash(e, '#/hm')} className="text-primary font-bold hover:underline">بحث الحواميم</a>.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 4. Smart Notebook, Export & Ink-Saving Print */}
        <section
          id="notebook-export"
          className="bg-surface rounded-2xl border border-border-default p-5 sm:p-6 shadow-xs space-y-4 scroll-mt-20"
        >
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2.5">
              <BookmarkIcon className="w-6 h-6 text-primary shrink-0" />
              <h2 className="text-xl sm:text-2xl font-bold text-text-primary">
                4. الدفتر الذكي، التصدير لـ Word، والطباعة الموفرة
              </h2>
            </div>
            <a
              href="#/saved"
              onClick={(e) => navigateHash(e, '#/saved')}
              className="text-xs font-bold text-primary hover:underline"
            >
              فتح الدفتر الآن ←
            </a>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div className="p-4 rounded-xl bg-surface-subtle border border-border-default space-y-1.5">
              <h3 className="font-bold text-base text-text-primary">الاقتطاع والتسطير واستعادة النص</h3>
              <p className="text-xs sm:text-sm text-text-secondary leading-relaxed">
                داخل أي بطاقة آية محفوظة في الدفتر يمكنك تحرير النص واقتطاع موضع الشاهد فقط أو وضع خط أسفل كلمات معينة، مع بقاء خيار <strong>«استعادة الآية كاملة»</strong> متاحاً في أي وقت.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-surface-subtle border border-border-default space-y-1.5">
              <h3 className="font-bold text-base text-text-primary">الملاحظات والترتيب السريع</h3>
              <p className="text-xs sm:text-sm text-text-secondary leading-relaxed">
                أعد ترتيب الآيات لأعلى أو لأسفل لتجهيز بحث أو خطبة، واستخدم اختصار <code className="px-1.5 py-0.5 rounded bg-surface border border-border-default font-mono text-xs">Ctrl + Enter</code> لحفظ الملاحظات فوراً دون لمس الفأرة.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-surface-subtle border border-border-default space-y-1.5">
              <h3 className="font-bold text-base text-text-primary">تصدير مباشر لملف Word (.doc)</h3>
              <p className="text-xs sm:text-sm text-text-secondary leading-relaxed">
                بضغطة زر يُنشئ التطبيق مستند وورد منسقاً للغة العربية (RTL) يضم الآيات المختارة والتفاسير وملاحظاتك بخطوط واضحة جاهزة للتحرير.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-surface-subtle border border-border-default space-y-1.5">
              <h3 className="font-bold text-base text-text-primary">الطباعة A4 والنسخ الاحتياطي (JSON)</h3>
              <p className="text-xs sm:text-sm text-text-secondary leading-relaxed">
                تدعم صفحة الطباعة النمط الأحادي (<strong>Monochrome</strong>) الموفر للحبر وجداول مرتبة بمقاس A4. كما يمكنك تصدير نسخة JSON واستعادتها على أي جهاز آخر دون الحاجة لإنشاء حساب.
              </p>
            </div>
          </div>
        </section>

        {/* 5. Quran Structure & Research Labs */}
        <section
          id="structure-labs"
          className="bg-surface rounded-2xl border border-border-default p-5 sm:p-6 shadow-xs space-y-4 scroll-mt-20"
        >
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2.5">
              <LightBulbIcon className="w-6 h-6 text-primary shrink-0" />
              <h2 className="text-xl sm:text-2xl font-bold text-text-primary">
                5. مختبرات بنية المصحف والتحليل الرقمي
              </h2>
            </div>
            <a
              href="#/structure"
              onClick={(e) => navigateHash(e, '#/structure')}
              className="text-xs font-bold text-primary hover:underline"
            >
              دخول فهرس البنية (أيقونة 💡) ←
            </a>
          </div>

          <p className="text-xs sm:text-sm text-text-secondary leading-relaxed">
            في أسفل القائمة الجانبية توجد أيقونة المصباح (<LightBulbIcon className="w-4 h-4 inline text-primary mx-0.5" />) التي تفتح بوابة مختبرات التحليل القرآني داخل التطبيق:
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs sm:text-sm">
            <a href="#/hijazi" onClick={(e) => navigateHash(e, '#/hijazi')} className="p-3.5 rounded-xl bg-surface-subtle border border-border-default hover:border-primary/40 transition-colors block space-y-1">
              <h3 className="font-bold text-text-primary">محاكي الخط الحجازي والمخطوطات</h3>
              <p className="text-xs text-text-secondary">استعراض الآيات بالخط الحجازي المبكر والمجرد من النقط والتشكيل.</p>
            </a>
            <a href="#/letter-matrix" onClick={(e) => navigateHash(e, '#/letter-matrix')} className="p-3.5 rounded-xl bg-surface-subtle border border-border-default hover:border-primary/40 transition-colors block space-y-1">
              <h3 className="font-bold text-text-primary">المصفوفة الأبجدية الشاملة</h3>
              <p className="text-xs text-text-secondary">تتبع حضور الحروف الـ 28 وتوزعها عبر سور وآيات المصحف.</p>
            </a>
            <a href="#/alm" onClick={(e) => navigateHash(e, '#/alm')} className="p-3.5 rounded-xl bg-surface-subtle border border-border-default hover:border-primary/40 transition-colors block space-y-1">
              <h3 className="font-bold text-text-primary">الفواتح المقطعة وأزواج السور</h3>
              <p className="text-xs text-text-secondary">تقاطع الحروف النورانية ومعجمها ودراسة اقتران السور وتماثلها.</p>
            </a>
            <a href="#/word-geometry" onClick={(e) => navigateHash(e, '#/word-geometry')} className="p-3.5 rounded-xl bg-surface-subtle border border-border-default hover:border-primary/40 transition-colors block space-y-1">
              <h3 className="font-bold text-text-primary">مركز ثقل المفردة وهندسة السور</h3>
              <p className="text-xs text-text-secondary">قياس التموضع الهندسي ومراكز الثقل الرقمي للكلمات والسور.</p>
            </a>
            <a href="#/cipher-lab" onClick={(e) => navigateHash(e, '#/cipher-lab')} className="p-3.5 rounded-xl bg-surface-subtle border border-border-default hover:border-primary/40 transition-colors block space-y-1">
              <h3 className="font-bold text-text-primary">مختبر التشفير النوراني وميزان الواو</h3>
              <p className="text-xs text-text-secondary">فحص الشيفرات النورانية العكسية وميزان حرف الواو في الجذور الثلاثية.</p>
            </a>
            <a href="#/fingerprint" onClick={(e) => navigateHash(e, '#/fingerprint')} className="p-3.5 rounded-xl bg-surface-subtle border border-border-default hover:border-primary/40 transition-colors block space-y-1">
              <h3 className="font-bold text-text-primary">البصمة الثنائية 01 وتحليل المفردة</h3>
              <p className="text-xs text-text-secondary">تحويل حضور الحروف لبصمة 01 رقمية واستخراج بطاقات إحصاء المفردة.</p>
            </a>
          </div>
        </section>

        {/* 6. Audio, Group Khatmah & Power Shortcuts */}
        <section
          id="audio-khatmah-shortcuts"
          className="bg-surface rounded-2xl border border-border-default p-5 sm:p-6 shadow-xs space-y-4 scroll-mt-20"
        >
          <div className="flex items-center gap-2.5">
            <CogIcon className="w-6 h-6 text-primary shrink-0" />
            <h2 className="text-xl sm:text-2xl font-bold text-text-primary">
              6. التلاوة الصوتية، الختمات الجماعية، واختصارات خفية مهمة
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div className="p-4 rounded-xl bg-surface-subtle border border-border-default space-y-1.5">
              <div className="flex items-center gap-2">
                <SpeakerWaveIcon className="w-5 h-5 text-primary shrink-0" />
                <h3 className="font-bold text-base text-text-primary">المشغل الصوتي وتقليب الصفحات الآلي</h3>
              </div>
              <p className="text-xs sm:text-sm text-text-secondary leading-relaxed">
                عند الاستماع يقلب البرنامج الصفحات تلقائياً مع القارئ، ويتيح تحديد نطاق القراءة (ختمة كاملة، جزء واحد، أجزاء مختارة، أو سور محددة) مع ضبط التكرار وسرعة القراءة ومدة السكتة.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-surface-subtle border border-border-default space-y-1.5">
              <div className="flex items-center gap-2">
                <UsersIcon className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <h3 className="font-bold text-base text-text-primary">الختمات الجماعية التفاعلية</h3>
              </div>
              <p className="text-xs sm:text-sm text-text-secondary leading-relaxed">
                من <a href="#/khatmah" onClick={(e) => navigateHash(e, '#/khatmah')} className="text-primary font-bold hover:underline">الختمة الجماعية</a> يمكنك إنشاء ختمة، تحديد موعدها، مشاركة رابطها على واتساب وتيليجرام، وحجز الأجزاء 1–30 ومتابعة نسبة الإنجاز حتى دعاء الختم.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-primary/5 border border-primary/25 space-y-1.5">
              <h3 className="font-bold text-base text-primary-text-strong">
                اختصار التحديث الفوري السريع (مرتان على الشعار)
              </h3>
              <p className="text-xs sm:text-sm text-text-secondary leading-relaxed">
                النقر السريع <strong>مرتين متتاليتين</strong> على شعار «الباحث» في الشريط العلوي يمسح الكاش القديم ويجلب أحدث نسخة من التطبيق فوراً <strong>دون أن يفقد دفترك أو إعداداتك المحفوظة</strong> (يتوفر الزر أيضاً أسفل القائمة الجانبية).
              </p>
            </div>

            <div className="p-4 rounded-xl bg-surface-subtle border border-border-default space-y-1.5">
              <div className="flex items-center gap-2">
                <ChartBarIcon className="w-5 h-5 text-primary shrink-0" />
                <h3 className="font-bold text-base text-text-primary">توفير المساحة، 4 ثيمات، وتثبيت PWA</h3>
              </div>
              <p className="text-xs sm:text-sm text-text-secondary leading-relaxed">
                يختفي شريط البحث وشريط الأدوات السفلي تلقائياً عند التمرير للأسفل لإعطائك أكبر مساحة للقراءة، وتستطيع التبديل بين 4 مظاهر لونية من <a href="#/settings" onClick={(e) => navigateHash(e, '#/settings')} className="text-primary font-bold hover:underline">الإعدادات</a> أو تثبيت البرنامج على هاتفك للعمل دون إنترنت.
              </p>
            </div>
          </div>
        </section>

        {/* Quick pointer for Mushaf script signs (kept outside app manual) */}
        <aside className="p-4 rounded-2xl bg-surface-subtle border border-border-default flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <h3 className="font-bold text-sm sm:text-base text-text-primary">
              تبحث عن علامات الوقف ومواضع السجدات في المصحف؟
            </h3>
            <p className="text-xs sm:text-sm text-text-secondary">
              علامات الوقف وضبط المصحف والسجدات الـ 15 مفصولة عن دليل البرنامج وتجدها مع الأمثلة القرآنية داخل الفهرس الرئيسي في تبويب «الرموز والسجدات».
            </p>
          </div>
          <a
            href="#/?tab=symbols"
            onClick={(e) => navigateHash(e, '#/?tab=symbols')}
            className="shrink-0 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-white text-xs sm:text-sm font-bold hover:bg-primary-hover transition-colors"
          >
            <span>فتح الرموز والسجدات</span>
            <ArrowLeftIcon className="w-4 h-4" />
          </a>
        </aside>
      </main>

      <footer className="mt-10 pt-6 border-t border-border-default flex flex-wrap items-center justify-center gap-4 text-sm font-bold">
        <a
          href="#/"
          onClick={(e) => navigateHash(e, '#/')}
          className="inline-flex items-center gap-2 text-primary hover:text-primary-hover transition-colors"
        >
          <ArrowLeftIcon className="w-4 h-4" />
          <span>العودة إلى الفهرس الرئيسي</span>
        </a>
        <span className="text-border-default">•</span>
        <a
          href="#/about"
          onClick={(e) => navigateHash(e, '#/about')}
          className="text-text-secondary hover:text-primary transition-colors"
        >
          عن التطبيق والمصادر
        </a>
      </footer>
    </div>
  );
};

export default ManualView;
