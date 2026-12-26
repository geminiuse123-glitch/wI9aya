import type { Language } from './api';
import { drawerTriggerHtml } from './drawer';
import { localizePath } from './i18n';

export type StaticPageId = 'about' | 'privacy' | 'terms' | 'faq';

interface PageSection {
  heading: string;
  paragraphs?: string[];
  bullets?: string[];
}

interface PageContent {
  kicker: string;
  title: string;
  updated?: string;
  intro: string;
  sections: PageSection[];
  ctaLabel?: string;
  faq?: { q: string; a: string }[];
}

const content: Record<Language, Record<StaticPageId, PageContent>> = {
  ar: {
    about: {
      kicker: 'ABOUT / WI9AYAH PRO',
      title: 'من نحن',
      intro:
        'وقاية (WI9AYAH PRO) مبادرة وفريق أكاديمي مقره مصر، يجمع نخبة من الأساتذة والباحثين المتخصصين المهتمين بالبحث العلمي ومساعدة الطلبة والباحثين على إخراج أعمالهم الأكاديمية بصورة منهجية واحترافية.',
      sections: [
        {
          heading: 'رسالتنا',
          paragraphs: [
            'نؤمن أن جودة المحتوى العلمي تستحق عرضاً بصرياً وتنظيمياً يليق بها. نساعد طلبة الجامعات وطلبة الدراسات العليا في تجاوز عقبات التنسيق والترتيب الفني، ليتفرغوا لما هو أهم: جودة البحث والفكرة.'
          ]
        },
        {
          heading: 'قيمنا في العمل',
          bullets: [
            'الاهتمام الحقيقي بالبحث العلمي والأمانة الأكاديمية.',
            'مساندة الطلبة عبر خدمة تنسيق مجانية سريعة وواضحة المدة (حتى 24 ساعة مستهدفة).',
            'حماية خصوصية الطالب ومستنداته باستخدام تخزين خاص مشفّر وحفظ آمن للملفات داخل الحساب لمدة سنة كاملة.',
            'سهولة الاستخدام والتواصل المباشر مع فريق الدعم داخل حساب كل طالب.'
          ]
        },
        {
          heading: 'خدماتنا الحالية والمستقبلية',
          bullets: [
            'التنسيق المجاني للطلبة (متاح الآن): تنسيق النصوص وملفات PDF وDOC وDOCX والصور المرجعية (PNG/JPG/WebP) مع تفضيلات التنسيق واستلام العمل والتقييم وطلب تعديل بسيط واحد.',
            'الأدوات الأكاديمية المجانية (/tools): حاسبة الكلمات والصفحات ومولّد المراجع العلمية APA 7 وMLA 9 وChicago مجاناً دون تسجيل.',
            'تجهيز المذكرات والرسائل (مدفوعة — متاحة للطلب): ليسانس، ماستر، ودكتوراه عبر نموذج الطلب السريع والتواصل المباشر على واتساب.'
          ]
        },
        {
          heading: 'التواصل معنا',
          paragraphs: [
            'يمكنك مراسلة فريق الدعم مباشرة من داخل حسابك في المنصة، أو عبر البريد الرسمي: support@wi9ayah.pro.'
          ]
        }
      ],
      ctaLabel: 'افتح حسابك وابدأ طلبك'
    },
    privacy: {
      kicker: 'PRIVACY / WI9AYAH PRO',
      title: 'سياسة الخصوصية',
      updated: 'آخر تحديث: 22 ديسمبر 2026',
      intro:
        'تحترم وقاية (WI9AYAH PRO) خصوصيتك وخصوصية أبحاثك ومستنداتك. توضّح هذه السياسة بدقة البيانات التي نجمعها، وكيف نستخدمها، ومدة الاحتفاظ بها.',
      sections: [
        {
          heading: '1. البيانات التي نجمعها',
          bullets: [
            'بيانات الحساب: الاسم، اللقب، البريد الإلكتروني، وكلمة مرور مشفّرة (عبر Supabase Auth).',
            'الصورة الشخصية (مطلوبة عند إنشاء الحساب — يظهر فيها الوجه): PNG أو JPG أو WebP بحجم أقصى 2 ميجابايت، محفوظة في مخزن خاص.',
            'محتوى الطلبات والإضافات: النصوص الملصقة وملفات PDF وDOC وDOCX والصور المرجعية (PNG/JPG/WebP) وتفضيلات التنسيق التي تختار إرسالها.',
            'طلبات تجهيز المذكرات (اختياري): الاسم واللقب ورقم واتساب والدرجة العلمية وموضوع البحث للمساعدة في التواصل معك.',
            'اشتراكات إشعارات المتصفح/التطبيق (اختياري): تُخزّن مفاتيح Web Push لإرسال إشعار التسليم أو رد الدعم فقط عند تفعيلها من حسابك.',
            'رسائل الدعم المباشر: الرسائل المتبادلة بينك وبين فريق الدعم داخل حسابك.',
            'بيانات تقنية للحماية من السبام: بصمة مشفّرة (SHA-256 مملّحة) لتحديد معدل الطلبات، دون تخزين عنوان IP الخام في قاعدة البيانات.'
          ]
        },
        {
          heading: '2. كيف نحمي ملفاتك وبياناتك',
          bullets: [
            'تُحفظ الملفات المرسلة والمستلمة والصور الشخصية داخل مخازن خاصة (Private Buckets) لا يمكن لأي زائر عام الوصول إليها.',
            'يقتصر الوصول إلى ملفات كل طلب على صاحب الحساب نفسه والفريق المخوّل عبر روابط موقّعة مؤقتة (مدتها 60 ثانية للتنزيل).',
            'نستخدم التحقق من نوع الملف الفعلي (Magic Bytes) لمنع الملفات المزيّفة أو الضارة.',
            'لا نبيع بيانات الطلاب أو ملفاتهم ولا نشاركها مع أي جهة إعلانية أو طرف ثالث.'
          ]
        },
        {
          heading: '3. سياسة التخزين والحفظ (سنة كاملة)',
          paragraphs: [
            'تُحفظ ملفات الطلبات والإضافات والنصوص والملفات المسلّمة داخل حسابك الخاص لمدة سنة كاملة (365 يوماً) من تاريخ الإرسال أو التسليم لتتمكن من الرجوع إليها وتنزيلها في أي وقت طوال العام الدراسي.',
            'بعد مرور سنة كاملة، تُحذف الملفات المنتهية من مخزن Supabase Storage أولاً ثم من قاعدة البيانات.'
          ],
          bullets: [
            'حسابك الشخصي (الاسم والبريد والصورة الشخصية) ومحادثات الدعم تبقى محفوظة لتتمكن من العودة وتقديم طلبات جديدة.',
            'في حال تفعيل إشعارات البريد الإلكتروني، تخضع النسخ المستلمة في صندوق البريد أو لدى مزود الإرسال (Resend) لسياسات الاحتفاظ الخاصة بمزود البريد.',
            'تخضع النسخ الاحتياطية الدورية لقاعدة البيانات والسجلات التقنية لدى مزودي الاستضافة (Supabase وVercel) لمدد التدوير المعتمدة لديهم.'
          ]
        },
        {
          heading: '4. حقوقك وطلب الحذف اليدوي',
          paragraphs: [
            'يمكنك تحديث اسمك وصورتك الشخصية أو كلمة مرورك في أي وقت من داخل حسابك. لطلب حذف حسابك بالكامل أو حذف أي رسالة أو ملف قبل انتهاء مدة السنة، راسلنا عبر support@wi9ayah.pro أو من داخل تبويب الدعم المباشر.'
          ]
        }
      ]
    },
    terms: {
      kicker: 'TERMS / WI9AYAH PRO',
      title: 'الشروط والأحكام',
      updated: 'آخر تحديث: 22 ديسمبر 2026',
      intro:
        'باستخدامك منصة وقاية (WI9AYAH PRO) وإنشاء حسابك فيها، فإنك توافق على الشروط المبسّطة التالية لضمان خدمة آمنة وعادلة لجميع الطلبة.',
      sections: [
        {
          heading: '1. نطاق الخدمة الحالية',
          bullets: [
            'المتاح حالياً هو خدمة «التنسيق المجاني للطلبة» فقط.',
            'الخدمات المتقدمة المدفوعة قيد الإعداد وستُتاح قريباً بتفاصيل ومواعيد محددة مسبقاً.',
            'المدة المستهدفة لإنجاز التنسيق المجاني تصل إلى 24 ساعة، وقد يصل العمل قبل ذلك.'
          ]
        },
        {
          heading: '2. الحساب والمسؤولية',
          bullets: [
            'يلزم تسجيل الدخول أو إنشاء حساب (بدون تفعيل البريد الإلكتروني) لتقديم الطلبات أو إضافة ملفات أو استلام العمل المنجز.',
            'أنت مسؤول عن الحفاظ على سرية كلمة المرور الخاصة بك وعدم مشاركتها مع غيرك.',
            'يجب أن تكون المعلومات والملفات المرفوعة مملوكة لك أو مصرحاً لك بمشاركتها لغرض التنسيق.'
          ]
        },
        {
          heading: '3. حدود الملفات والإضافات',
          bullets: [
            'الصيغ المقبولة للمستندات: PDF وDOC وDOCX فقط، بحد أقصى 10 ملفات للطلب أو الإضافة، 10 ميجابايت للملف الواحد، و18 ميجابايت إجمالي.',
            'الصيغ المقبولة للصور الشخصية: PNG وJPG وWebP بحد أقصى 2 ميجابايت.',
            'عند إضافة ملفات أو نصوص جديدة لطلب قائم، تتحول حالة الطلب إلى «في انتظار الدمج» وتبدأ للإضافة مدة انتظار تصل إلى 24 ساعة.'
          ]
        },
        {
          heading: '4. الأمانة الأكاديمية والاستخدام المقبول',
          paragraphs: [
            'تهدف المنصة إلى دعم تنسيق وتنظيم المستندات والبحث العلمي. يبقى الطالب مسؤولاً بالكامل عن أصالة المحتوى العلمي ومطابقته للوائح جامعته أو مؤسسته الأكاديمية.',
            'يُمنع رفع أي ملفات ضارة أو تنفيذية أو محتوى مخالف للقانون أو استخدام المنصة بشكل آلي مسيء.'
          ]
        },
        {
          heading: '5. مدة التخزين والنسخ الاحتياطية',
          paragraphs: [
            'تُحفظ ملفات الطلبات والإضافات والملفات المسلّمة داخل حسابك لمدة سنة كاملة (365 يوماً)، ونوصي دائماً بالاحتفاظ بنسخة شخصية من ملفاتك الأصلية والمستلمة.'
          ]
        }
      ]
    },
    faq: {
      kicker: 'FAQ / WI9AYAH PRO',
      title: 'الأسئلة الشائعة',
      intro: 'إجابات سريعة وواضحة عن أكثر الأسئلة تكراراً حول الحسابات والطلبات والتسليم والخصوصية.',
      sections: [],
      faq: [
        {
          q: 'هل الخدمة مجانية حقاً؟',
          a: 'نعم، خدمة التنسيق المجاني للطلبة متاحة حالياً مجاناً بالكامل. أما الخدمات المتقدمة المدفوعة فهي قريباً وستُعلن تفاصيلها قبل إطلاقها.'
        },
        {
          q: 'هل أحتاج إلى تفعيل البريد الإلكتروني بعد إنشاء الحساب؟',
          a: 'لا. بعد إدخال اسمك ولقبك وبريدك وكلمة المرور والموافقة على الشروط، يُفعَّل حسابك وتدخل إليه فوراً.'
        },
        {
          q: 'كيف أستلم الملف بعد الانتهاء من تنسيقه؟',
          a: 'بعد إنجاز طلبك يظهر الملف المنسّق مع ملاحظة الفريق مباشرة داخل بطاقة الطلب في حسابك (/account) تحت قسم «الملفات المستلمة»، مع أزرار عرض وتنزيل.'
        },
        {
          q: 'أريد إضافة ملف أو فقرة جديدة بعد إرسال الطلب، كيف؟',
          a: 'ادخل إلى حسابك واختر «إضافة ملفات أو نص للدمج» داخل الطلب نفسه. تتحول حالة الطلب إلى «في انتظار الدمج» وتبدأ فترة انتظار تصل إلى 24 ساعة.'
        },
        {
          q: 'كم مدة حفظ ملفاتي؟ وهل يُحذف حسابي أيضاً؟',
          a: 'تُحفظ ملفات الطلبات والإضافات والملفات المسلّمة داخل حسابك لمدة سنة كاملة (365 يوماً)، وحسابك الشخصي ومحادثات الدعم تبقى محفوظة دائماً.'
        },
        {
          q: 'كيف أتواصل مباشرة مع فريق الدعم؟',
          a: 'من داخل حسابك افتح تبويب «الدعم المباشر» واكتب رسالتك، وسيصلك رد الفريق في نفس المحادثة مع تنبيه بالرسائل غير المقروءة. كما يمكنك مراسلتنا عبر support@wi9ayah.pro.'
        },
        {
          q: 'ما صيغ وأحجام الملفات المسموحة؟',
          a: 'للمستندات: PDF وDOC وDOCX بحد أقصى 10 ملفات (10 ميجابايت للملف، 18 ميجابايت إجمالي). للصور الشخصية: PNG وJPG وWebP بحد أقصى 2 ميجابايت.'
        }
      ],
      ctaLabel: 'الانتقال إلى حسابي'
    }
  },
  en: {
    about: {
      kicker: 'ABOUT / WI9AYAH PRO',
      title: 'About Us',
      intro:
        'WI9AYAH PRO is an Egypt-based academic team bringing together specialist professors, researchers, and document formatting experts who care deeply about scientific research and helping students present their work professionally.',
      sections: [
        {
          heading: 'Our Mission',
          paragraphs: [
            'We believe quality research deserves clean, methodical presentation. We help university students and postgraduate researchers overcome formatting hurdles so they can stay focused on research quality and ideas.'
          ]
        },
        {
          heading: 'What We Stand For',
          bullets: [
            'Genuine dedication to scientific research and academic integrity.',
            'Supporting students through a fast, clear free formatting service (up to 24h target turnaround).',
            'Protecting student privacy with private encrypted storage and 1 full year of safe file access.',
            'Simple accounts with direct support messaging inside your workspace.'
          ]
        },
        {
          heading: 'Current & Upcoming Services',
          bullets: [
            'Free student formatting (available now): format pasted text, PDF, DOC, and DOCX files and receive completed work right inside your account.',
            'Paid advanced services (coming soon): master’s thesis preparation and advanced research assistance with agreed schedules before work begins.'
          ]
        },
        {
          heading: 'Contact Us',
          paragraphs: [
            'Message our team directly from inside your account dashboard, or email support@wi9ayah.pro.'
          ]
        }
      ],
      ctaLabel: 'Open your account'
    },
    privacy: {
      kicker: 'PRIVACY / WI9AYAH PRO',
      title: 'Privacy Policy',
      updated: 'Last updated: December 22, 2026',
      intro:
        'WI9AYAH PRO respects your privacy and the confidentiality of your academic work. This policy explains what data we collect, how it is protected, and how long it is kept.',
      sections: [
        {
          heading: '1. Data We Collect',
          bullets: [
            'Account details: first name, last name, email address, and encrypted password (via Supabase Auth).',
            'Profile picture (required at signup — face visible): PNG, JPG, or WebP (max 2 MB) stored in a private bucket.',
            'Submissions & additions: pasted text and PDF, DOC, or DOCX files you upload.',
            'Support messages: direct conversation messages between you and our support team.',
            'Abuse-prevention data: salted SHA-256 hashes used for rate limiting — raw IP addresses are not stored in our database.'
          ]
        },
        {
          heading: '2. Security & Access Control',
          bullets: [
            'All documents and avatars are kept in private Storage buckets with zero public access.',
            'Only the file owner and authorized staff can access files through short-lived signed URLs (60s for downloads).',
            'Uploaded files undergo server-side format signature (magic-byte) validation.',
            'We never sell or share student data or documents with advertisers or third parties.'
          ]
        },
        {
          heading: '3. 1-Year File Storage & Retention',
          paragraphs: [
            'Submitted files, additions, pasted text, and delivered files are stored privately inside your account for 1 full year (365 days) so you can view and download them throughout the academic year.',
            'After 1 year, expired binaries are removed from Supabase Storage first, followed by database records.'
          ],
          bullets: [
            'Your registered account (name, email, profile picture) and support history remain active so you can sign back in anytime.',
            'If email notifications are enabled, copies delivered to an inbox or email provider (Resend) follow that provider’s retention policy.',
            'Hosting backups and technical logs (Supabase / Vercel) rotate according to provider retention schedules.'
          ]
        },
        {
          heading: '4. Your Rights & Manual Deletion',
          paragraphs: [
            'Update your name, avatar, or password anytime inside your account. To request full account deletion or early removal of any file or message, message us via Direct Support or email support@wi9ayah.pro.'
          ]
        }
      ]
    },
    terms: {
      kicker: 'TERMS / WI9AYAH PRO',
      title: 'Terms of Service',
      updated: 'Last updated: December 22, 2026',
      intro:
        'By creating an account or using WI9AYAH PRO, you agree to these straightforward terms designed to keep the platform safe and fair for all students.',
      sections: [
        {
          heading: '1. Current Service Scope',
          bullets: [
            'Only Free Student Formatting is currently active.',
            'Paid advanced services are coming soon with full terms announced prior to launch.',
            'Free formatting has a target turnaround of up to 24 hours.'
          ]
        },
        {
          heading: '2. Accounts & Responsibility',
          bullets: [
            'You must sign in or create an account (no email confirmation needed) to submit requests, add files, or download completed work.',
            'Keep your password confidential and do not share account access.',
            'Only upload files and text you own or have permission to share for formatting.'
          ]
        },
        {
          heading: '3. File Limits & Additions',
          bullets: [
            'Documents: PDF, DOC, and DOCX only · max 10 files per submission, 10 MB per file, 18 MB total.',
            'Avatars: PNG, JPG, and WebP only · max 2 MB.',
            'Adding new files or text to an existing request moves its status to Waiting to Merge for up to 24 hours.'
          ]
        },
        {
          heading: '4. Academic Integrity & Acceptable Use',
          paragraphs: [
            'WI9AYAH PRO supports document formatting and presentation. Students remain fully responsible for the originality of their work and compliance with university rules.',
            'Uploading malicious files, executable content, illegal material, or abusing automated endpoints is prohibited.'
          ]
        },
        {
          heading: '5. Storage Duration',
          paragraphs: [
            'Request files, additions, and delivered work are stored securely inside your account for 1 full year (365 days). We still recommend keeping local backups of your important academic files.'
          ]
        }
      ]
    },
    faq: {
      kicker: 'FAQ / WI9AYAH PRO',
      title: 'Frequently Asked Questions',
      intro: 'Quick answers about student accounts, submissions, additions, delivery, and privacy.',
      sections: [],
      faq: [
        {
          q: 'Is the service really free?',
          a: 'Yes! Free student formatting is completely free right now. Paid advanced services are marked Coming Soon.'
        },
        {
          q: 'Do I have to verify my email after signing up?',
          a: 'No. Your account is activated immediately upon signup so you can start submitting right away.'
        },
        {
          q: 'How do I receive my formatted file?',
          a: 'Open your account (/account) and check your request card under "Received files (completed work)" to view or download it along with any team note.'
        },
        {
          q: 'Can I add more files after submitting?',
          a: 'Yes. Open your request inside /account and click "Add files or text to merge". The status updates to Waiting to Merge with a wait window of up to 24 hours.'
        },
        {
          q: 'How long are my files kept? Is my account deleted too?',
          a: 'Request and delivered files are stored safely for 1 full year (365 days). Your registered account and support messages stay active.'
        },
        {
          q: 'How do I reach support directly?',
          a: 'Use the Direct Support tab inside your account for real-time replies with unread badges, or email support@wi9ayah.pro.'
        },
        {
          q: 'Which file formats and sizes are accepted?',
          a: 'Documents: PDF, DOC, DOCX (max 10 files, 10 MB/file, 18 MB total). Profile pictures: PNG, JPG, WebP (max 2 MB).'
        }
      ],
      ctaLabel: 'Go to my account'
    }
  }
};

export function renderStaticPage(opts: {
  root: HTMLElement;
  page: StaticPageId;
  lang: Language;
  logo: string;
  isLoggedIn: boolean;
  onToggleLanguage: () => void;
  onNavigate: (path: string) => void;
}) {
  const { root, page, lang, logo, isLoggedIn, onToggleLanguage, onNavigate } = opts;
  const ar = lang === 'ar';
  const data = content[lang][page];

  const navLabels = ar
    ? { home: 'الرئيسية', tools: 'الأدوات', about: 'من نحن', faq: 'الأسئلة الشائعة', privacy: 'سياسة الخصوصية', terms: 'الشروط والأحكام', account: isLoggedIn ? 'حسابي' : 'تسجيل الدخول', back: 'العودة للرئيسية', footer: 'من تطوير وقاية' }
    : { home: 'Home', tools: 'Tools', about: 'About us', faq: 'FAQ', privacy: 'Privacy policy', terms: 'Terms', account: isLoggedIn ? 'My account' : 'Sign in', back: 'Back home', footer: 'Developed by WI9AYAH' };

  document.title = ar ? `${data.title} | وقاية برو` : `${data.title} | WI9AYAH PRO`;

  root.innerHTML = `<header class="header"><div class="header-inner wrap">
    <div class="header-start-group">
      ${drawerTriggerHtml(lang)}
      <a class="brand" href="${localizePath('/', lang)}" data-nav="/">${logo}<span><strong class="brand-name">${ar ? 'وقاية <b>برو</b>' : 'WI9AYAH <b>PRO</b>'}</strong><small class="brand-caption">${ar ? 'خدمات أكاديمية' : 'Academic Services'}</small></span></a>
    </div>
    <nav class="desktop-nav" aria-label="${navLabels.home}">
      <a href="${localizePath('/', lang)}" data-nav="/">${navLabels.home}</a>
      <a href="${localizePath('/tools', lang)}" data-nav="/tools">${navLabels.tools}</a>
      <a href="${localizePath('/about', lang)}" data-nav="/about"${page === 'about' ? ' class="nav-home"' : ''}>${navLabels.about}</a>
      <a href="${localizePath('/faq', lang)}" data-nav="/faq"${page === 'faq' ? ' class="nav-home"' : ''}>${navLabels.faq}</a>
      <a href="${localizePath('/privacy', lang)}" data-nav="/privacy"${page === 'privacy' ? ' class="nav-home"' : ''}>${navLabels.privacy}</a>
      <a href="${localizePath('/terms', lang)}" data-nav="/terms"${page === 'terms' ? ' class="nav-home"' : ''}>${navLabels.terms}</a>
    </nav>
    <div class="header-actions">
      <button class="language" id="sp-lang" type="button"><span class="lang-desktop">${ar ? 'English' : 'العربية'}</span><span class="lang-mobile">${ar ? 'EN' : 'AR'}</span></button>
      <button class="primary header-account" id="sp-account" type="button">${navLabels.account}</button>
    </div>
  </div></header>
  <main class="wrap static-main" id="sp-body"></main>
  <footer class="site-footer-dark"><div class="footer-dark-bottom"><div class="wrap footer-bottom-inner">
    <span>${navLabels.footer}</span>
    <div class="footer-links">
      <a href="${localizePath('/tools', lang)}" data-nav="/tools">${navLabels.tools}</a>
      <a href="${localizePath('/about', lang)}" data-nav="/about">${navLabels.about}</a>
      <a href="${localizePath('/faq', lang)}" data-nav="/faq">${navLabels.faq}</a>
      <a href="${localizePath('/privacy', lang)}" data-nav="/privacy">${navLabels.privacy}</a>
      <a href="${localizePath('/terms', lang)}" data-nav="/terms">${navLabels.terms}</a>
    </div>
    <a class="footer-mail-dark" href="mailto:support@wi9ayah.pro" dir="ltr">support@wi9ayah.pro</a>
  </div></div></footer>`;

  const body = root.querySelector<HTMLElement>('#sp-body')!;
  const article = document.createElement('article');
  article.className = 'static-card';

  const kicker = document.createElement('span');
  kicker.className = 'kicker';
  kicker.textContent = data.kicker;

  const h1 = document.createElement('h1');
  h1.textContent = data.title;

  article.append(kicker, h1);

  if (data.updated) {
    const upd = document.createElement('p');
    upd.className = 'static-updated';
    upd.textContent = data.updated;
    article.append(upd);
  }

  const intro = document.createElement('p');
  intro.className = 'static-intro';
  intro.textContent = data.intro;
  article.append(intro);

  for (const s of data.sections) {
    const sec = document.createElement('section');
    sec.className = 'static-section';
    const h2 = document.createElement('h2');
    h2.textContent = s.heading;
    sec.append(h2);
    for (const p of s.paragraphs || []) {
      const pe = document.createElement('p');
      pe.textContent = p;
      sec.append(pe);
    }
    if (s.bullets?.length) {
      const ul = document.createElement('ul');
      for (const b of s.bullets) {
        const li = document.createElement('li');
        li.textContent = b;
        ul.append(li);
      }
      sec.append(ul);
    }
    article.append(sec);
  }

  if (data.faq?.length) {
    const faqList = document.createElement('div');
    faqList.className = 'faq-list';
    data.faq.forEach((item, idx) => {
      const det = document.createElement('details');
      det.className = 'faq-item';
      if (idx === 0) det.open = true;
      const sum = document.createElement('summary');
      sum.textContent = item.q;
      const ans = document.createElement('p');
      ans.textContent = item.a;
      det.append(sum, ans);
      faqList.append(det);
    });
    article.append(faqList);
  }

  const actions = document.createElement('div');
  actions.className = 'static-actions';
  if (data.ctaLabel) {
    const cta = document.createElement('button');
    cta.type = 'button';
    cta.className = 'primary';
    cta.textContent = data.ctaLabel;
    cta.addEventListener('click', () => onNavigate('/account'));
    actions.append(cta);
  }
  const backBtn = document.createElement('button');
  backBtn.type = 'button';
  backBtn.className = 'secondary';
  backBtn.textContent = navLabels.back;
  backBtn.addEventListener('click', () => onNavigate('/'));
  actions.append(backBtn);
  article.append(actions);

  body.append(article);

  root.querySelector('#sp-lang')!.addEventListener('click', onToggleLanguage);
  root.querySelector('#sp-account')!.addEventListener('click', () => onNavigate('/account'));
  root.querySelectorAll<HTMLAnchorElement>('[data-nav]').forEach(a => {
    a.addEventListener('click', e => {
      e.preventDefault();
      onNavigate(a.dataset.nav || '/');
    });
  });
}
