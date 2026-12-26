import './style.css';
import { clearAccountPolling, renderAccount } from './account';
import { clearAdminPolling, renderAdmin } from './admin';
import { renderRequestPage, renderThesisPage } from './forms';
import { drawerTriggerHtml, closeDrawer, configureDrawer } from './drawer';
import {
  applyDocumentLanguage,
  extractLangFromPath,
  localizePath,
  persistLanguage,
  resolveInitialLanguage,
  switchLanguageUrl
} from './i18n';
import { unmountBottomNav } from './nav';
import { renderStaticPage, type StaticPageId } from './pages';
import { renderToolsPage } from './tools';
import {
  ApiError,
  fetchPublicReviews,
  formatDateTimeLatn,
  getApiErrorMessage,
  getDocTypeLabel,
  lookupRequest,
  type Language,
  type PublicReviewDTO
} from './api';
import { supabase } from './supabase';

const initialLangState = resolveInitialLanguage(location.pathname);
let language: Language = initialLangState.lang;
applyDocumentLanguage(language);
if (initialLangState.needsCanonicalReplace) {
  history.replaceState(
    null,
    '',
    localizePath(`${location.pathname}${location.search}${location.hash}`, language)
  );
}

let currentAccessToken = '';
let pendingAuthNotice = '';
let pendingReturnPath = '';
let pendingAccountTab: 'requests' | 'support' | 'profile' = 'requests';
let heroSlideTimer: number | undefined;

function clearHeroTimer() {
  if (heroSlideTimer !== undefined) {
    window.clearInterval(heroSlideTimer);
    heroSlideTimer = undefined;
  }
}

function setLanguage(next: Language) {
  language = next;
  persistLanguage(next);
  const nextUrl = switchLanguageUrl(next);
  if (`${location.pathname}${location.search}${location.hash}` !== nextUrl) {
    history.pushState(null, '', nextUrl);
  }
  render();
}

const SLIDE_IMAGES = [
  '/slides/slide-1.webp',
  '/slides/slide-2.webp',
  '/slides/slide-3.webp',
  '/slides/slide-4.webp'
];

const copy = {
  ar: {
    brand: 'وقاية لتنسيق الأبحاث وتجهيز المذكرات',
    home: 'الرئيسية',
    services: 'الخدمات',
    tools: 'الأدوات',
    reviews: 'آراء الطلبة',
    process: 'كيف نعمل',
    track: 'تتبع ملفاتي',
    signIn: 'تسجيل الدخول',
    myAccount: 'حسابي',
    start: 'ابدأ طلبك مجاناً',
    startShort: 'ابدأ الآن',
    eyebrow: 'متاح الآن · تنسيق مجاني + تجهيز المذكرات',
    slides: [
      {
        title1: 'عملك الأكاديمي،',
        title2: 'بصورة أكثر احترافية.',
        intro: 'ننسّق أبحاثك ومستنداتك الجامعية مجاناً خلال 24 ساعة مع حفظ آمن داخل حسابك لمدة سنة كاملة، وقارئ ملفات PDF وصور مدمج.',
        caption: 'المكتبة البحثية · تنسيق منهجي دقيق'
      },
      {
        title1: 'تجهيز المذكرات،',
        title2: 'من الخطة حتى التسليم.',
        intro: 'خدمة متخصصة لطلبة الليسانس والماستر والدكتوراه بإشراف أكاديمي ومتابعة سريعة ومباشرة عبر واتساب.',
        caption: 'ليسانس · ماستر · دكتوراه'
      },
      {
        title1: 'أدوات بحث مجانية،',
        title2: 'وتوثيق دقيق في ثوانٍ.',
        intro: 'احسب كلمات وصفحات بحثك وأنشئ مراجع APA 7 وMLA 9 وChicago مجاناً دون الحاجة لتسجيل الدخول.',
        caption: 'APA 7 · MLA 9 · Chicago'
      },
      {
        title1: 'ملفاتك محفوظة،',
        title2: 'لمدة سنة كاملة.',
        intro: 'مساحة طالب منظمة ونظيفة تجمع طلباتك وملفاتك المنجزة والدعم المباشر مع إمكانية المعاينة الداخلية الفورية.',
        caption: 'تخزين خاص آمن · 365 يوماً'
      }
    ],
    slidePrev: 'الشريحة السابقة',
    slideNext: 'الشريحة التالية',
    heroThesisBtn: 'تجهيز مذكرة (مدفوع)',
    trust1: 'تنسيق مجاني للطلبة',
    trust2: 'قارئ PDF وصور داخلي',
    trust3: 'حفظ الملفات لمدة سنة كاملة',
    qaNew: 'تنسيق مجاني',
    qaThesis: 'تجهيز مذكرة',
    qaTools: 'أدوات مجانية',
    qaTrack: 'تتبع طلب',
    qaSupport: 'الدعم',
    free: 'التنسيق المجاني للطلبة',
    freeDesc: 'أرسل ملفاتك أو نصك واختر تفضيلات التنسيق والتوثيق لتستلم العمل المنجز داخل حسابك مع معاينة PDF داخلية وتقييم.',
    freePoints: [
      'دعم PDF وDOC وDOCX وصور مرجعية PNG وJPG وWebP',
      'اختيار نوع المستند ونظام التوثيق والخط والتباعد',
      'قارئ ملفات داخلي وحفظ آمن داخل حسابك لمدة سنة',
      'تقييم بعد التسليم وإمكانية طلب تعديل بسيط واحد'
    ],
    paid: 'تجهيز المذكرات والرسائل',
    paidDesc: 'خدمة متقدمة مدفوعة لطلبة الليسانس والماستر والدكتوراه — أرسل موضوعك ورقم واتساب وسيتواصل معك فريقنا قريباً بالخطة والموعد.',
    paidPoints: [
      'ليسانس / بكالوريوس، ماستر / ماجستير، ودكتوراه',
      'مرافقة منهجية وفنية وإعداد خطة وفصول البحث',
      'تواصل سريع ومباشر عبر واتساب لتأكيد التفاصيل'
    ],
    paidCta: 'اطلب تجهيز مذكرتك الآن',
    paidTag: 'متاح للطلب',
    freeTag: 'مجاني بالكامل',
    time: 'خلال 24 ساعة',
    timeDesc: 'المدة المستهدفة للتسليم المجاني',
    privacyFact: 'تخزين سنة كاملة',
    privacyFactDesc: 'ملفاتك محفوظة 365 يوماً داخل حسابك',
    supportFact: 'دعم مباشر وسريع',
    supportFactDesc: 'محادثة داخل حسابك + قارئ ملفات داخلي',
    toolsFact: 'أدوات أكاديمية مجانية',
    toolsFactDesc: 'حاسبة كلمات ومولّد مراجع APA/MLA/Chicago',
    servicesKicker: '01 / خدمات وقاية برو',
    servicesTitle: 'خدمات تناسب مرحلتك الدراسية',
    servicesIntro: 'ابدأ بالتنسيق المجاني فوراً عبر صفحة طلب واضحة، أو احجز تجهيز مذكرتك الجامعية مع فريقنا المتخصص.',
    requestFree: 'اطلب التنسيق المجاني الآن',
    baKicker: 'قبل وبعد',
    baTitle: 'كيف نحول مسودتك إلى مستند جامعي منسّق؟',
    baIntro: 'توحيد الخطوط والهوامش والعناوين والتوثيق العلمي يرفع وضوح بحثك ويترك انطباعاً أكاديمياً ممتازاً.',
    baBeforeLabel: 'قبل التنسيق',
    baAfterLabel: 'بعد تنسيق وقاية برو',
    baBeforeLines: [
      'عنوان البحث بخط غير موحد...',
      'فقرة متداخلة دون تباعد أسطر واضح أو هوامش منتظمة، ومصادر غير مرتبة في نهاية الصفحة.',
      'صورة تعليمات الأستاذ مرفقة يدوياً'
    ],
    baAfterTitle: 'الفصل الأول: الإطار المنهجي للدراسة',
    baAfterBody: 'فقرات متزنة بخط أكاديمي موحد وتباعد 1.5، مع ترقيم واضح للعناوين وتوثيق منظم للمراجع.',
    baAfterRef: '(الخطيب، 2025، ص. 14)',
    baAfterFooter: 'صفحة 1 · APA 7',
    reviewsKicker: 'آراء الطلبة',
    reviewsTitle: 'آراء الطلبة والباحثين',
    reviewsIntro: 'انطباعات من تجارب تنسيق الأبحاث والمذكرات على منصة وقاية برو.',
    reviewsVerified: 'تقييم موثّق',
    reviewsSampleTag: 'نموذج تجربة',
    fallbackReviews: [
      {
        name: 'أحمد م.',
        rating: 5,
        comment: 'التنسيق كان منظماً جداً، توحيد العناوين وتوثيق APA وفّر علي ساعات طويلة قبل موعد التسليم.',
        docType: 'university_research',
        ratedAt: null
      },
      {
        name: 'سارة ع.',
        rating: 5,
        comment: 'سهولة رفع صور تعليمات الأستاذ مع ملف Word وقراءة الملف المنجز مباشرة داخل الحساب كانت ممتازة.',
        docType: 'report',
        ratedAt: null
      },
      {
        name: 'يوسف ح.',
        rating: 5,
        comment: 'فريق متعاون وردّ سريع عبر الدعم المباشر، وحفظ الملفات داخل الحساب لمدة سنة مريح جداً.',
        docType: 'thesis_plan',
        ratedAt: null
      }
    ] as PublicReviewDTO[],
    processKicker: '03 / خطوات العمل',
    processTitle: 'كيف نعمل في 3 خطوات',
    processIntro: 'من رفع ملفاتك وصور التعليمات حتى استلام المستند المنجز وتقييمه.',
    p1: 'أنشئ حسابك فوراً',
    p1d: 'ارفع صورة شخصية يظهر فيها الوجه ثم أدخل بياناتك للدخول الفوري بلا تفعيل بريد.',
    p2: 'ارفع الملفات وحدد التفضيلات',
    p2d: 'أرفق مستنداتك وصورك المرجعية واختر نوع المستند والتوثيق والخط والتباعد.',
    p3: 'تابع واستلم واقرأ داخلياً',
    p3d: 'راقب الخط الزمني، استعرض ملفك في قارئ PDF الداخلي، واحتفظ به في حسابك لمدة سنة كاملة.',
    trackKicker: '04 / تتبع الطلبات',
    trackTitle: 'تتبع ملفاتي',
    trackDesc: 'أدخل رقم التتبع لعرض الحالة السريعة فوراً، أو افتح حسابك لإضافة ملفات واستلام العمل.',
    trackPlaceholder: 'WIQ-XXXXXX',
    lookup: 'عرض الحالة',
    lookingUp: 'جارٍ البحث...',
    openAccount: 'فتح حسابي لإدارة الطلب',
    toolsBandKicker: 'أدوات مجانية',
    toolsBandTitle: 'احسب صفحات بحثك وأنشئ مراجعك في ثوانٍ',
    toolsBandDesc: 'استخدم حاسبة الكلمات والصفحات ومولّد المراجع العلمية (APA 7 · MLA 9 · Chicago) مجاناً بدون تسجيل.',
    toolsBandBtn: 'افتح الأدوات المجانية',
    faqKicker: '05 / الأسئلة الشائعة',
    faqTitle: 'أسئلة شائعة سريعة',
    faqMore: 'عرض كل الأسئلة الشائعة',
    miniFaq: [
      {
        q: 'هل التنسيق المجاني يشمل الصور المرجعية؟',
        a: 'نعم، يمكنك إرفاق صور تعليمات الأستاذ أو الصفحات المرجعية بصيغ PNG وJPG وWebP بجانب PDF وDOC وDOCX.'
      },
      {
        q: 'كم تبقى ملفاتي محفوظة في حسابي؟',
        a: 'تُحفظ ملفات طلباتك والأعمال المسلّمة بأمان داخل حسابك لمدة سنة كاملة (365 يوماً) مع إمكانية المعاينة والتنزيل في أي وقت.'
      },
      {
        q: 'كيف أطلب خدمة تجهيز المذكرات المدفوعة؟',
        a: 'افتح صفحة «تجهيز المذكرات»، أدخل الاسم واللقب ورقم واتساب والدرجة العلمية (ليسانس/ماستر/دكتوراه) وموضوع البحث، وسيتواصل معك فريقنا قريباً.'
      }
    ],
    ctaBandKicker: 'ابدأ في أقل من دقيقة',
    ctaBandTitle: 'كل طلباتك وملفاتك وأدواتك الأكاديمية في منصة واحدة',
    ctaBandDesc: 'تنسيق مجاني منظم، تجهيز مذكرات باحتراف، وحفظ آمن لمدة سنة كاملة.',
    ctaBandBtn: 'أنشئ حسابك المجاني',
    ctaBandBtnLogged: 'افتح حسابي',
    footerTagline: 'منصة وقاية برو للخدمات الأكاديمية وتنسيق الأبحاث وتجهيز المذكرات للطلبة والباحثين.',
    footerServicesTitle: 'خدماتنا',
    footerLinksTitle: 'روابط مهمة',
    footerContactTitle: 'التواصل الرسمي',
    footerCopyEmail: 'نسخ البريد',
    footerEmailCopied: 'تم نسخ البريد!',
    footerTrust1: 'حفظ آمن لمدة سنة كاملة',
    footerTrust2: 'تخزين خاص مشفّر',
    footerTrust3: 'قارئ PDF ودعم مباشر',
    footerCredit: 'من تطوير وقاية',
    footerCopyright: '© 2026 وقاية برو · جميع الحقوق محفوظة',
    location: 'مصر · فريق أكاديمي',
    notFound: 'لم نعثر على طلب نشط بهذا الرقم. تأكد من الرقم أو أن مدة الحفظ (سنة كاملة) لم تنتهِ.',
    inProgress: 'قيد التنفيذ',
    waitingMerge: 'في انتظار الدمج (حتى 24 ساعة)',
    completed: 'جاهز للتسليم',
    cancelled: 'ملغى',
    trackCode: 'رقم التتبع',
    additionsCount: 'الإضافات',
    deliverablesCount: 'الملفات الجاهزة',
    waitUntilLabel: 'فترة انتظار الدمج حتى',
    expiresLabel: 'محفوظ حتى',
    filesCount: 'الملفات المرسلة',
    about: 'من نحن',
    faq: 'الأسئلة الشائعة',
    privacy: 'سياسة الخصوصية',
    terms: 'الشروط والأحكام',
    authGateNotice: 'لإرسال طلب تنسيق مجاني أو إضافة ملفات، سجّل دخولك أو أنشئ حسابك فوراً (بدون تفعيل البريد) وسيتم نقلك تلقائياً لصفحة الطلب.'
  },
  en: {
    brand: 'Academic Formatting & Thesis Services',
    home: 'Home',
    services: 'Services',
    tools: 'Tools',
    reviews: 'Reviews',
    process: 'How it works',
    track: 'Track my files',
    signIn: 'Sign in',
    myAccount: 'My account',
    start: 'Start free request',
    startShort: 'Start now',
    eyebrow: 'Live now · Free formatting + Thesis prep',
    slides: [
      {
        title1: 'Your academic work,',
        title2: 'professionally presented.',
        intro: 'We format research papers for free within 24 hours with 1 full year of private storage and a built-in PDF & image reader.',
        caption: 'Academic Library · Methodical Formatting'
      },
      {
        title1: 'Thesis preparation,',
        title2: 'from outline to defense.',
        intro: 'Dedicated paid support for Bachelor, Master, and PhD students with direct WhatsApp coordination.',
        caption: 'Bachelor · Master · PhD'
      },
      {
        title1: 'Free research tools,',
        title2: 'clean citations in seconds.',
        intro: 'Count words and pages or generate APA 7, MLA 9, and Chicago references instantly without logging in.',
        caption: 'APA 7 · MLA 9 · Chicago'
      },
      {
        title1: 'Your files stored safely,',
        title2: 'for one full year.',
        intro: 'A calm, organized student portal keeping your drafts, finished work, and direct support together.',
        caption: 'Private Cloud Storage · 365 Days'
      }
    ],
    slidePrev: 'Previous slide',
    slideNext: 'Next slide',
    heroThesisBtn: 'Thesis prep (paid)',
    trust1: 'Free formatting for students',
    trust2: 'Built-in PDF & image reader',
    trust3: '1-year safe file storage',
    qaNew: 'Free format',
    qaThesis: 'Thesis prep',
    qaTools: 'Free tools',
    qaTrack: 'Track',
    qaSupport: 'Support',
    free: 'Free student formatting',
    freeDesc: 'Upload files or text, choose formatting preferences, view finished PDFs inside your account, and rate or request one minor revision.',
    freePoints: [
      'PDF, DOC, DOCX plus reference images (PNG, JPG, WebP)',
      'Choose document type, citation style, font & spacing',
      'Built-in PDF reader & 1-year private cloud storage',
      'Post-delivery star rating & 1 minor revision request'
    ],
    paid: 'Thesis & dissertation prep',
    paidDesc: 'Paid advanced service for Bachelor, Master, and PhD students — share your topic and WhatsApp number and our team will contact you soon.',
    paidPoints: [
      'Bachelor, Master, and PhD research support',
      'Structured outline, formatting & academic guidance',
      'Fast WhatsApp coordination to confirm scope & schedule'
    ],
    paidCta: 'Request thesis preparation',
    paidTag: 'Open for inquiry',
    freeTag: '100% Free',
    time: 'Within 24 hours',
    timeDesc: 'Target turnaround for free requests',
    privacyFact: '1-year storage',
    privacyFactDesc: 'Files kept 365 days inside your account',
    supportFact: 'Live support & reader',
    supportFactDesc: 'Direct chat + built-in file viewer',
    toolsFact: 'Free research tools',
    toolsFactDesc: 'Word counter & APA/MLA/Chicago generator',
    servicesKicker: '01 / WI9AYAH SERVICES',
    servicesTitle: 'Services for every academic stage',
    servicesIntro: 'Start with free formatting on a dedicated request page, or open a thesis preparation inquiry.',
    requestFree: 'Request free formatting',
    baKicker: 'BEFORE & AFTER',
    baTitle: 'From rough draft to submission-ready document',
    baIntro: 'Unified typography, spacing, headings, and citations make your research effortless to read and evaluate.',
    baBeforeLabel: 'Before formatting',
    baAfterLabel: 'After WI9AYAH PRO',
    baBeforeLines: [
      'Inconsistent heading fonts...',
      'Crowded paragraph without clear line spacing, misaligned margins, and unformatted references at the bottom.',
      'Professor instructions photo attached manually'
    ],
    baAfterTitle: 'Chapter 1: Research Methodology',
    baAfterBody: 'Balanced paragraphs with unified academic font, 1.5 line spacing, crisp hierarchy, and properly styled citations.',
    baAfterRef: '(Al-Khatib, 2025, p. 14)',
    baAfterFooter: 'Page 1 · APA 7',
    reviewsKicker: 'REVIEWS',
    reviewsTitle: 'What students & researchers say',
    reviewsIntro: 'Experiences from formatting research papers and planning theses with WI9AYAH PRO.',
    reviewsVerified: 'Verified rating',
    reviewsSampleTag: 'Sample review',
    fallbackReviews: [
      {
        name: 'Ahmed M.',
        rating: 5,
        comment: 'The formatting was super clean and consistent. APA citations saved me hours before my deadline.',
        docType: 'university_research',
        ratedAt: null
      },
      {
        name: 'Sara A.',
        rating: 5,
        comment: 'Attaching photos of my professor’s instructions alongside Word files and previewing the finished PDF in-app worked effortlessly.',
        docType: 'report',
        ratedAt: null
      },
      {
        name: 'Youssef H.',
        rating: 5,
        comment: 'Responsive support chat and having my formatted files stored safely for a full year is genuinely reassuring.',
        docType: 'thesis_plan',
        ratedAt: null
      }
    ] as PublicReviewDTO[],
    processKicker: '03 / PROCESS',
    processTitle: 'How it works in 3 steps',
    processIntro: 'From uploading drafts and instruction photos to reading and downloading your finished work.',
    p1: 'Create your account',
    p1d: 'Upload a face-visible photo and enter your details for instant signup without email confirmation.',
    p2: 'Upload files & preferences',
    p2d: 'Attach documents and reference images, then choose doc type, citation style, font, and spacing.',
    p3: 'Track, preview & keep 1 year',
    p3d: 'Follow the visual timeline, preview PDFs inside the app, and access your work for 365 days.',
    trackKicker: '04 / TRACKING',
    trackTitle: 'Track my files',
    trackDesc: 'Enter your tracking number for an instant status check, or open your account to manage files.',
    trackPlaceholder: 'WIQ-XXXXXX',
    lookup: 'Check status',
    lookingUp: 'Checking...',
    openAccount: 'Open my account',
    toolsBandKicker: 'FREE TOOLS',
    toolsBandTitle: 'Count pages & generate citations in seconds',
    toolsBandDesc: 'Use our word/page counter and APA 7 / MLA 9 / Chicago citation generator for free — zero login needed.',
    toolsBandBtn: 'Open free tools',
    faqKicker: '05 / FAQ',
    faqTitle: 'Quick answers',
    faqMore: 'View all FAQ',
    miniFaq: [
      {
        q: 'Can I attach reference photos?',
        a: 'Yes. Upload PNG, JPG, or WebP photos of professor guidelines alongside PDF, DOC, and DOCX files.'
      },
      {
        q: 'How long are my files stored?',
        a: 'All request and delivered files stay safely inside your account for 1 full year (365 days).'
      },
      {
        q: 'How do I request paid thesis preparation?',
        a: 'Open the Thesis Prep page, fill in your name, WhatsApp number, degree (Bachelor/Master/PhD), and topic — our team will contact you soon.'
      }
    ],
    ctaBandKicker: 'Ready in under a minute',
    ctaBandTitle: 'Requests, thesis inquiries, and free tools in one place',
    ctaBandDesc: 'Free organized formatting, paid thesis support, and 1-year private storage.',
    ctaBandBtn: 'Create free account',
    ctaBandBtnLogged: 'Open my account',
    footerTagline: 'Academic formatting, research tools, and thesis preparation services for students and researchers.',
    footerServicesTitle: 'Services',
    footerLinksTitle: 'Quick links',
    footerContactTitle: 'Official contact',
    footerCopyEmail: 'Copy email',
    footerEmailCopied: 'Email copied!',
    footerTrust1: '1-year safe file storage',
    footerTrust2: 'Private encrypted storage',
    footerTrust3: 'In-app PDF reader & chat',
    footerCredit: 'Developed by WI9AYAH',
    footerCopyright: '© 2026 WI9AYAH PRO · All rights reserved',
    location: 'Egypt · Academic team',
    notFound: 'No active request was found with that number. Check the code or note that 1-year storage may have ended.',
    inProgress: 'In progress',
    waitingMerge: 'Waiting to merge (up to 24h)',
    completed: 'Ready / Delivered',
    cancelled: 'Cancelled',
    trackCode: 'Tracking number',
    additionsCount: 'Additions',
    deliverablesCount: 'Ready files',
    waitUntilLabel: 'Merge wait until',
    expiresLabel: 'Stored until',
    filesCount: 'Submitted files',
    about: 'About us',
    faq: 'FAQ',
    privacy: 'Privacy policy',
    terms: 'Terms',
    authGateNotice: 'Please sign in or create an account (no email confirmation needed) — you will be taken straight to the request page.'
  }
};

const iconPaths: Record<string, string> = {
  arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
  chevL: '<path d="m15 18-6-6 6-6"/>',
  chevR: '<path d="m9 18 6-6-6-6"/>',
  file: '<path d="M6 3h8l5 5v13H6z"/><path d="M14 3v6h5M9 13h7M9 17h7"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  pin: '<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0z"/><circle cx="12" cy="10" r="2"/>',
  search: '<circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  shield: '<path d="M12 3 4.5 6.5v5.3c0 5 3.2 8.7 7.5 10.2 4.3-1.5 7.5-5.2 7.5-10.2V6.5z"/><path d="m9 12 2.2 2.2L15.5 10"/>',
  chat: '<path d="M21 12a8 8 0 0 1-8 8H7l-4 3 1.2-5.1A8 8 0 1 1 21 12z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 20c1.5-4 5-6 8-6s6.5 2 8 6"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c5 5 5 13 0 18-5-5-5-13 0-18z"/>',
  cap: '<path d="m2 10 10-5 10 5-10 5z"/><path d="M6 12v5c0 1.5 2.7 3 6 3s6-1.5 6-3v-5"/>',
  tools: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17l3 3 5.3-5.3a4 4 0 0 0 5.4-5.4l-2.3 2.3-2-2z"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  spark: '<path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
  quote: '<path d="M9 11H5a2 2 0 0 1 2-4h1V5H7a4 4 0 0 0-4 4v6h6v-4zm10 0h-4a2 2 0 0 1 2-4h1V5h-1a4 4 0 0 0-4 4v6h6v-4z"/>'
};

function icon(name: string) {
  return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${iconPaths[name]}</svg>`;
}

const logo = `<img class="logo-mark" src="${import.meta.env.BASE_URL}wi9ayah-mark.svg" alt="" width="44" height="44"/>`;

function buildFooterHtml(t: typeof copy.ar): string {
  const ar = language === 'ar';
  return `<footer class="site-footer-dark">
    <div class="wrap footer-dark-grid">
      <div class="footer-brand-col">
        <a class="brand footer-brand-link" href="${localizePath('/', language)}" data-nav="/">${logo}<span><strong class="brand-name">${ar ? 'وقاية <b>برو</b>' : 'WI9AYAH <b>PRO</b>'}</strong><small class="brand-caption">${ar ? 'خدمات أكاديمية' : 'Academic Services'}</small></span></a>
        <p class="footer-tagline-dark">${t.footerTagline}</p>
        <div class="footer-badges-row">
          <span class="footer-pill">${icon('pin')} ${t.location}</span>
        </div>
      </div>

      <div class="footer-dark-col">
        <h3>${t.footerServicesTitle}</h3>
        <div class="footer-dark-links">
          <a href="${localizePath('/request', language)}" data-nav="/request">${t.free}</a>
          <a href="${localizePath('/thesis', language)}" data-nav="/thesis">${t.paid}</a>
          <a href="${localizePath('/tools', language)}" data-nav="/tools">${t.toolsBandBtn}</a>
          <a href="${localizePath('/account', language)}" data-nav="/account">${t.myAccount}</a>
        </div>
      </div>

      <div class="footer-dark-col">
        <h3>${t.footerLinksTitle}</h3>
        <div class="footer-dark-links">
          <a href="${localizePath('/about', language)}" data-nav="/about">${t.about}</a>
          <a href="${localizePath('/faq', language)}" data-nav="/faq">${t.faq}</a>
          <a href="${localizePath('/privacy', language)}" data-nav="/privacy">${t.privacy}</a>
          <a href="${localizePath('/terms', language)}" data-nav="/terms">${t.terms}</a>
        </div>
      </div>

      <div class="footer-dark-col">
        <h3>${t.footerContactTitle}</h3>
        <div class="footer-contact-box">
          <a class="footer-mail-dark" href="mailto:support@wi9ayah.pro" dir="ltr">support@wi9ayah.pro</a>
          <button type="button" class="footer-copy-mail" id="footer-copy-mail">${icon('copy')} <span>${t.footerCopyEmail}</span></button>
        </div>
        <ul class="footer-trust-list">
          <li>${icon('shield')} <span>${t.footerTrust1}</span></li>
          <li>${icon('check')} <span>${t.footerTrust2}</span></li>
          <li>${icon('chat')} <span>${t.footerTrust3}</span></li>
        </ul>
      </div>
    </div>
    <div class="footer-dark-bottom">
      <div class="wrap footer-bottom-inner">
        <span class="num-latn">${t.footerCopyright}</span>
        <span class="footer-credit-dark">${t.footerCredit}</span>
        <button type="button" class="footer-lang-pill" id="footer-lang">${icon('globe')} ${language === 'ar' ? 'English' : 'العربية'}</button>
      </div>
    </div>
  </footer>`;
}

function bindFooterEvents(scope: ParentNode) {
  const t = copy[language];
  scope.querySelectorAll<HTMLAnchorElement>('[data-nav]').forEach(a => {
    if ((a as HTMLElement).dataset.boundNav) return;
    (a as HTMLElement).dataset.boundNav = '1';
    a.addEventListener('click', e => {
      e.preventDefault();
      navigatePath(a.dataset.nav || '/');
    });
  });
  scope.querySelector('#footer-lang')?.addEventListener('click', () => {
    setLanguage(language === 'ar' ? 'en' : 'ar');
  });
  const copyMailBtn = scope.querySelector<HTMLButtonElement>('#footer-copy-mail');
  copyMailBtn?.addEventListener('click', async () => {
    const labelSpan = copyMailBtn.querySelector('span');
    try {
      await navigator.clipboard.writeText('support@wi9ayah.pro');
      if (labelSpan) labelSpan.textContent = t.footerEmailCopied;
    } catch {
      if (labelSpan) labelSpan.textContent = 'support@wi9ayah.pro';
    }
    window.setTimeout(() => {
      if (labelSpan) labelSpan.textContent = t.footerCopyEmail;
    }, 2000);
  });
}

type AppRoute = 'home' | 'account' | 'admin' | 'tools' | 'request' | 'thesis' | StaticPageId;

function getRoute(): AppRoute {
  const { subPath } = extractLangFromPath(location.pathname);
  const path = subPath.replace(/\/+$/, '');
  if (path === '/admin' || location.hash === '#admin') return 'admin';
  if (path === '/account' || location.hash === '#account') return 'account';
  if (path === '/request' || location.hash === '#request') return 'request';
  if (path === '/thesis' || location.hash === '#thesis') return 'thesis';
  if (path === '/tools' || location.hash === '#tools') return 'tools';
  if (path === '/about' || location.hash === '#about') return 'about';
  if (path === '/privacy' || location.hash === '#privacy') return 'privacy';
  if (path === '/terms' || location.hash === '#terms') return 'terms';
  if (path === '/faq' || location.hash === '#faq') return 'faq';
  return 'home';
}

function navigatePath(target: string) {
  clearAccountPolling();
  clearAdminPolling();
  clearHeroTimer();
  const localized = localizePath(target, language);
  const current = location.pathname + location.search + location.hash;
  if (current !== localized) {
    history.pushState(null, '', localized);
  }
  render();
  window.scrollTo(0, 0);
}

function navigate(route: 'home' | 'account' | 'admin' | 'tools' | 'request' | 'thesis') {
  navigatePath(route === 'home' ? '/' : `/${route}`);
}

function scrollToSection(sectionId: string) {
  if (getRoute() !== 'home') {
    history.pushState(null, '', localizePath('/', language));
    render();
  }
  window.requestAnimationFrame(() => {
    const el = document.getElementById(sectionId);
    if (el) el.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
}

function setOrCreateMeta(attr: 'name' | 'property', key: string, content: string) {
  let tag = document.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute(attr, key);
    document.head.append(tag);
  }
  tag.content = content;
}

function setOrCreateAlternate(hreflang: string, href: string | null) {
  let link = document.querySelector<HTMLLinkElement>(`link[rel="alternate"][hreflang="${hreflang}"]`);
  if (!href) {
    link?.remove();
    return;
  }
  if (!link) {
    link = document.createElement('link');
    link.rel = 'alternate';
    link.hreflang = hreflang;
    document.head.append(link);
  }
  link.href = href;
}

function updateSeoMeta(route: AppRoute) {
  const ar = language === 'ar';
  const isPrivate = route === 'admin' || route === 'account';
  let robots = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
  if (isPrivate) {
    if (!robots) {
      robots = document.createElement('meta');
      robots.name = 'robots';
      document.head.append(robots);
    }
    robots.content = 'noindex, nofollow';
  } else if (robots) {
    robots.remove();
  }

  const routeMeta: Record<AppRoute, { title: string; desc: string; path: string }> = {
    home: {
      title: ar ? 'WI9AYAH PRO | وقاية برو لتنسيق الأبحاث وتجهيز المذكرات' : 'WI9AYAH PRO | Academic Formatting & Thesis Prep',
      desc: ar
        ? 'خدمة تنسيق مجاني للأبحاث والملفات الأكاديمية مع حفظ آمن لمدة سنة كاملة، أدوات توثيق مجانية APA/MLA/Chicago، وتجهيز مذكرات الليسانس والماستر والدكتوراه.'
        : 'Free student document formatting with 1-year private storage, free APA/MLA/Chicago citation tools, and Bachelor/Master/PhD thesis preparation.',
      path: '/'
    },
    request: {
      title: ar ? 'طلب تنسيق مجاني | WI9AYAH PRO' : 'Free Formatting Request | WI9AYAH PRO',
      desc: ar ? 'أرسل ملفاتك أو نصك واختر تفضيلات التنسيق والتوثيق لتستلم عملك المنسق خلال 24 ساعة.' : 'Upload files or pasted text and select formatting preferences for free formatting within 24 hours.',
      path: '/request'
    },
    thesis: {
      title: ar ? 'طلب تجهيز مذكرة أو رسالة | WI9AYAH PRO' : 'Thesis Preparation Request | WI9AYAH PRO',
      desc: ar ? 'اطلب خدمة تجهيز مذكرات الليسانس أو الماستر أو الدكتوراه عبر فريق أكاديمي متخصص.' : 'Request Bachelor, Master, or PhD thesis preparation with our specialist academic team.',
      path: '/thesis'
    },
    tools: {
      title: ar ? 'الأدوات الأكاديمية المجانية | WI9AYAH PRO' : 'Free Academic Tools | WI9AYAH PRO',
      desc: ar
        ? 'حاسبة الكلمات والصفحات ومولّد المراجع العلمية APA 7 وMLA 9 وChicago مجاناً للطلبة والباحثين.'
        : 'Free word and page counter plus APA 7, MLA 9, and Chicago citation generator for students and researchers.',
      path: '/tools'
    },
    about: {
      title: ar ? 'من نحن | WI9AYAH PRO' : 'About Us | WI9AYAH PRO',
      desc: ar ? 'تعرّف على فريق وقاية برو الأكاديمي في مصر ورسالتنا في دعم الطلبة والبحث العلمي.' : 'Meet the WI9AYAH PRO academic team supporting students and scientific research.',
      path: '/about'
    },
    faq: {
      title: ar ? 'الأسئلة الشائعة | WI9AYAH PRO' : 'FAQ | WI9AYAH PRO',
      desc: ar ? 'إجابات سريعة عن التنسيق المجاني، الصور المرجعية، تجهيز المذكرات، والحفظ لمدة سنة كاملة.' : 'Quick answers on free formatting, reference images, thesis preparation, and 1-year storage.',
      path: '/faq'
    },
    privacy: {
      title: ar ? 'سياسة الخصوصية | WI9AYAH PRO' : 'Privacy Policy | WI9AYAH PRO',
      desc: ar ? 'كيف نحمي بيانات الطلبة والملفات وسياسة الحفظ الآمن لمدة سنة كاملة.' : 'How student files and data are protected under our 1-year storage policy.',
      path: '/privacy'
    },
    terms: {
      title: ar ? 'الشروط والأحكام | WI9AYAH PRO' : 'Terms of Service | WI9AYAH PRO',
      desc: ar ? 'شروط استخدام منصة وقاية برو للخدمات الأكاديمية.' : 'Terms for using WI9AYAH PRO academic services.',
      path: '/terms'
    },
    account: {
      title: ar ? 'حسابي وطلباتي | WI9AYAH PRO' : 'My Account | WI9AYAH PRO',
      desc: ar ? 'إدارة طلبات التنسيق واستلام الملفات والتواصل المباشر مع الدعم.' : 'Manage formatting requests, deliverables, and support chat.',
      path: '/account'
    },
    admin: {
      title: ar ? 'WI9AYAH PRO | إدارة طلبات الطلاب' : 'WI9AYAH PRO | Admin Dashboard',
      desc: '',
      path: '/admin'
    }
  };

  const info = routeMeta[route];
  const canonicalUrl = `https://www.wi9ayah.pro${localizePath(info.path, language)}`;
  document.title = info.title;
  if (info.desc) setOrCreateMeta('name', 'description', info.desc);
  const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (canonical) canonical.href = canonicalUrl;
  setOrCreateMeta('property', 'og:locale', ar ? 'ar_AR' : 'en_US');
  setOrCreateMeta('property', 'og:locale:alternate', ar ? 'en_US' : 'ar_AR');
  setOrCreateMeta('property', 'og:url', canonicalUrl);
  setOrCreateMeta('property', 'og:title', info.title);
  if (info.desc) {
    setOrCreateMeta('property', 'og:description', info.desc);
    setOrCreateMeta('name', 'twitter:description', info.desc);
  }
  setOrCreateMeta('name', 'twitter:title', info.title);

  if (isPrivate) {
    setOrCreateAlternate('ar', null);
    setOrCreateAlternate('en', null);
    setOrCreateAlternate('x-default', null);
  } else {
    setOrCreateAlternate('ar', `https://www.wi9ayah.pro${localizePath(info.path, 'ar')}`);
    setOrCreateAlternate('en', `https://www.wi9ayah.pro${localizePath(info.path, 'en')}`);
    setOrCreateAlternate('x-default', `https://www.wi9ayah.pro${localizePath(info.path, 'ar')}`);
  }
}

async function syncSessionToken(): Promise<string> {
  if (!supabase) {
    currentAccessToken = '';
    return '';
  }
  const { data } = await supabase.auth.getSession();
  currentAccessToken = data?.session?.access_token || '';
  return currentAccessToken;
}

async function goToFreeRequestPage(addCode = '') {
  await syncSessionToken();
  const target = addCode ? `/request?add=${encodeURIComponent(addCode)}` : '/request';
  if (!currentAccessToken) {
    pendingAuthNotice = copy[language].authGateNotice;
    pendingReturnPath = target;
    pendingAccountTab = 'requests';
    navigate('account');
    return;
  }
  navigatePath(target);
}

function mountDrawer(active: AppRoute) {
  unmountBottomNav();
  if (active === 'admin') return;
  configureDrawer({
    lang: language,
    active,
    isLoggedIn: Boolean(currentAccessToken),
    logo,
    onNavigate: (p) => navigatePath(p),
    onScrollSection: (id) => scrollToSection(id),
    onToggleLanguage: () => setLanguage(language === 'ar' ? 'en' : 'ar'),
    onStartFree: () => void goToFreeRequestPage()
  });
}

function renderReviewsCards(grid: HTMLElement, items: PublicReviewDTO[], isReal: boolean, t: typeof copy.ar) {
  grid.replaceChildren();
  for (const rev of items.slice(0, 6)) {
    const card = document.createElement('article');
    card.className = 'review-card';

    const top = document.createElement('div');
    top.className = 'review-card-top';
    const stars = document.createElement('span');
    stars.className = 'review-stars';
    const r = Math.min(5, Math.max(1, Math.round(rev.rating || 5)));
    stars.textContent = '★'.repeat(r) + '☆'.repeat(5 - r);
    stars.setAttribute('aria-label', `${r}/5`);

    const badge = document.createElement('span');
    badge.className = `review-badge${isReal ? ' is-verified' : ''}`;
    badge.textContent = isReal ? t.reviewsVerified : t.reviewsSampleTag;
    top.append(stars, badge);

    const quote = document.createElement('p');
    quote.className = 'review-comment';
    quote.textContent = `“${rev.comment}”`;

    const author = document.createElement('div');
    author.className = 'review-author';
    const init = document.createElement('span');
    init.className = 'review-avatar';
    init.textContent = (rev.name || 'W').trim().charAt(0).toUpperCase();
    const meta = document.createElement('div');
    const nm = document.createElement('strong');
    nm.textContent = rev.name;
    const dt = document.createElement('small');
    dt.textContent = getDocTypeLabel(rev.docType, language);
    meta.append(nm, dt);
    author.append(init, meta);

    card.append(top, quote, author);
    grid.append(card);
  }
}

function initHeroSlideshow(t: typeof copy.ar) {
  clearHeroTimer();
  const rootEl = document.querySelector<HTMLElement>('#hero-slideshow');
  if (!rootEl) return;

  const imgs = rootEl.querySelectorAll<HTMLElement>('.hs-slide');
  const dots = rootEl.querySelectorAll<HTMLButtonElement>('.hs-dot');
  const titleEl = rootEl.querySelector<HTMLElement>('#hs-title');
  const introEl = rootEl.querySelector<HTMLElement>('#hs-intro');
  const captionEl = rootEl.querySelector<HTMLElement>('#hs-caption');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let active = 0;

  const showSlide = (idx: number) => {
    active = (idx + imgs.length) % imgs.length;
    imgs.forEach((el, i) => el.classList.toggle('is-active', i === active));
    dots.forEach((d, i) => {
      const on = i === active;
      d.classList.toggle('is-active', on);
      d.setAttribute('aria-current', on ? 'true' : 'false');
    });
    const slideData = t.slides[active];
    if (titleEl && slideData) {
      titleEl.innerHTML = `${slideData.title1}<br/><em>${slideData.title2}</em>`;
    }
    if (introEl && slideData) introEl.textContent = slideData.intro;
    if (captionEl && slideData) captionEl.textContent = slideData.caption;
  };

  const restartAuto = () => {
    clearHeroTimer();
    if (!reduced) {
      heroSlideTimer = window.setInterval(() => showSlide(active + 1), 5800);
    }
  };

  rootEl.querySelector('#hs-prev')?.addEventListener('click', () => {
    showSlide(active - 1);
    restartAuto();
  });
  rootEl.querySelector('#hs-next')?.addEventListener('click', () => {
    showSlide(active + 1);
    restartAuto();
  });
  dots.forEach((d, i) => {
    d.addEventListener('click', () => {
      showSlide(i);
      restartAuto();
    });
  });

  // Pause autoplay on hover/focus
  rootEl.addEventListener('mouseenter', clearHeroTimer);
  rootEl.addEventListener('mouseleave', restartAuto);

  // Basic touch swipe support
  let touchStartX = 0;
  rootEl.addEventListener('touchstart', e => {
    touchStartX = e.changedTouches[0]?.clientX || 0;
  }, { passive: true });
  rootEl.addEventListener('touchend', e => {
    const dx = (e.changedTouches[0]?.clientX || 0) - touchStartX;
    if (Math.abs(dx) > 48) {
      const isRtl = language === 'ar';
      const goNext = isRtl ? dx > 0 : dx < 0;
      showSlide(active + (goNext ? 1 : -1));
      restartAuto();
    }
  }, { passive: true });

  showSlide(0);
  restartAuto();
}

function render() {
  clearHeroTimer();
  const t = copy[language];
  const route = getRoute();
  applyDocumentLanguage(language);
  updateSeoMeta(route);

  if (route === 'admin') {
    clearAccountPolling();
    closeDrawer();
    unmountBottomNav();
    void renderAdmin(
      document.querySelector<HTMLElement>('#app')!,
      language,
      logo,
      () => setLanguage(language === 'ar' ? 'en' : 'ar'),
      () => navigate('home')
    );
    return;
  }

  if (route === 'request') {
    clearAccountPolling();
    clearAdminPolling();
    const params = new URLSearchParams(location.search);
    const addCode = (params.get('add') || '').trim().toUpperCase();
    const validAddCode = /^WIQ-[A-Z0-9]{6}$/.test(addCode) ? addCode : '';

    if (!currentAccessToken) {
      pendingAuthNotice = t.authGateNotice;
      pendingReturnPath = validAddCode ? `/request?add=${encodeURIComponent(validAddCode)}` : '/request';
      history.replaceState(null, '', localizePath('/account', language));
      render();
      return;
    }

    renderRequestPage({
      root: document.querySelector<HTMLElement>('#app')!,
      lang: language,
      logo,
      footerHtml: buildFooterHtml(t),
      accessToken: currentAccessToken,
      additionCode: validAddCode || undefined,
      onToggleLanguage: () => setLanguage(language === 'ar' ? 'en' : 'ar'),
      onNavigate: (p) => navigatePath(p),
      onBindFooter: (scope) => bindFooterEvents(scope),
      onRefreshToken: syncSessionToken,
      onRequireAuth: (ret) => {
        pendingAuthNotice = t.authGateNotice;
        pendingReturnPath = ret;
        navigate('account');
      }
    });
    mountDrawer('request');
    return;
  }

  if (route === 'thesis') {
    clearAccountPolling();
    clearAdminPolling();
    renderThesisPage({
      root: document.querySelector<HTMLElement>('#app')!,
      lang: language,
      logo,
      footerHtml: buildFooterHtml(t),
      accessToken: currentAccessToken || undefined,
      onToggleLanguage: () => setLanguage(language === 'ar' ? 'en' : 'ar'),
      onNavigate: (p) => navigatePath(p),
      onBindFooter: (scope) => bindFooterEvents(scope)
    });
    mountDrawer('thesis');
    return;
  }

  if (route === 'account') {
    clearAdminPolling();
    const notice = pendingAuthNotice;
    pendingAuthNotice = '';
    const tab = pendingAccountTab;
    pendingAccountTab = 'requests';
    void renderAccount({
      root: document.querySelector<HTMLElement>('#app')!,
      lang: language,
      logo,
      authNotice: notice,
      initialTab: tab,
      onToggleLanguage: () => setLanguage(language === 'ar' ? 'en' : 'ar'),
      onGoHome: () => navigate('home'),
      onOpenNewRequest: () => void goToFreeRequestPage(),
      onOpenAddition: (code) => void goToFreeRequestPage(code),
      onOpenThesis: () => navigate('thesis'),
      onAuthChanged: async () => {
        await syncSessionToken();
        if (currentAccessToken && pendingReturnPath) {
          const dest = pendingReturnPath;
          pendingReturnPath = '';
          navigatePath(dest);
        }
      }
    });
    mountDrawer('account');
    return;
  }

  if (route === 'tools') {
    clearAccountPolling();
    clearAdminPolling();
    renderToolsPage({
      root: document.querySelector<HTMLElement>('#app')!,
      lang: language,
      logo,
      footerHtml: buildFooterHtml(t),
      isLoggedIn: Boolean(currentAccessToken),
      onToggleLanguage: () => setLanguage(language === 'ar' ? 'en' : 'ar'),
      onNavigate: (p) => navigatePath(p),
      onStartFree: () => void goToFreeRequestPage(),
      onOpenThesis: () => navigate('thesis'),
      onBindFooter: (scope) => bindFooterEvents(scope)
    });
    mountDrawer('tools');
    return;
  }

  if (route === 'about' || route === 'privacy' || route === 'terms' || route === 'faq') {
    clearAccountPolling();
    clearAdminPolling();
    renderStaticPage({
      root: document.querySelector<HTMLElement>('#app')!,
      page: route,
      lang: language,
      logo,
      isLoggedIn: Boolean(currentAccessToken),
      onToggleLanguage: () => setLanguage(language === 'ar' ? 'en' : 'ar'),
      onNavigate: (p) => navigatePath(p)
    });
    mountDrawer(route);
    return;
  }

  clearAccountPolling();
  clearAdminPolling();

  // Public interface contains ZERO links to /admin.
  const isLoggedIn = Boolean(currentAccessToken);
  const langToggleLabel = language === 'ar' ? 'EN' : 'AR';
  const langToggleDesktop = language === 'ar' ? 'English' : 'العربية';

  document.querySelector('#app')!.innerHTML = `
    <header class="header"><div class="header-inner wrap">
      <div class="header-start-group">
        ${drawerTriggerHtml(language)}
        <a class="brand" href="#home" aria-label="${language === 'ar' ? 'وقاية برو' : 'WI9AYAH PRO'}">${logo}<span><strong class="brand-name">${language === 'ar' ? 'وقاية <b>برو</b>' : 'WI9AYAH <b>PRO</b>'}</strong><small class="brand-caption">${language === 'ar' ? 'خدمات أكاديمية' : 'Academic Services'}</small></span></a>
      </div>
      <nav class="desktop-nav" aria-label="${t.home}">
        <a class="nav-home" href="#home">${t.home}</a>
        <a href="#services">${t.services}</a>
        <a href="${localizePath('/tools', language)}" data-nav="/tools">${t.tools}</a>
        <a href="#reviews">${t.reviews}</a>
        <a href="#track">${t.track}</a>
        <a href="${localizePath('/about', language)}" data-nav="/about">${t.about}</a>
      </nav>
      <div class="header-actions">
        <button class="language" id="language" type="button" aria-label="${langToggleDesktop}">${icon('globe')} <span class="lang-desktop">${langToggleDesktop}</span><span class="lang-mobile">${langToggleLabel}</span></button>
        <button class="secondary header-account" id="header-account" type="button">${icon('user')} ${isLoggedIn ? t.myAccount : t.signIn}</button>
        <button class="primary header-start" type="button" data-start="free">${t.startShort}</button>
      </div>
    </div></header>

    <main id="home" class="landing-main">
      <section class="hero-slideshow" id="hero-slideshow" aria-roledescription="carousel" aria-label="${language === 'ar' ? 'وقاية برو' : 'WI9AYAH PRO'}">
        <div class="hs-media" aria-hidden="true">
          ${SLIDE_IMAGES.map(
            (src, i) => `<img src="${src}" alt="" class="hs-slide${i === 0 ? ' is-active' : ''}" ${i === 0 ? 'loading="eager" fetchpriority="high"' : 'loading="lazy" decoding="async"'} />`
          ).join('')}
          <div class="hs-scrim"></div>
        </div>
        <div class="wrap hs-content">
          <div class="hs-copy">
            <div class="eyebrow hs-eyebrow"><span class="live-dot"></span>${t.eyebrow}</div>
            <h1 id="hs-title">${t.slides[0].title1}<br/><em>${t.slides[0].title2}</em></h1>
            <p class="intro hs-intro" id="hs-intro">${t.slides[0].intro}</p>
            <div class="hero-actions hs-actions">
              <button class="primary large" type="button" data-start="free">${t.start} ${icon('arrow')}</button>
              <button class="secondary large hs-thesis-btn" type="button" id="hero-thesis-btn">${icon('cap')} ${t.heroThesisBtn}</button>
            </div>
            <ul class="trust-strip hs-trust">
              <li>${icon('check')}<span>${t.trust1}</span></li>
              <li>${icon('check')}<span>${t.trust2}</span></li>
              <li>${icon('shield')}<span>${t.trust3}</span></li>
            </ul>
          </div>
          <div class="hs-bottom-bar">
            <span class="hs-caption-chip" id="hs-caption">${t.slides[0].caption}</span>
            <div class="hs-controls">
              <button type="button" class="hs-arrow" id="hs-prev" aria-label="${t.slidePrev}">${icon(language === 'ar' ? 'chevR' : 'chevL')}</button>
              <div class="hs-dots" role="tablist">
                ${SLIDE_IMAGES.map(
                  (_, i) => `<button type="button" class="hs-dot${i === 0 ? ' is-active' : ''}" aria-label="${i + 1} / ${SLIDE_IMAGES.length}" aria-current="${i === 0 ? 'true' : 'false'}"></button>`
                ).join('')}
              </div>
              <button type="button" class="hs-arrow" id="hs-next" aria-label="${t.slideNext}">${icon(language === 'ar' ? 'chevL' : 'chevR')}</button>
            </div>
          </div>
        </div>
      </section>

      <section class="quick-actions wrap quick-actions-5" aria-label="${t.home}">
        <button class="qa-tile qa-primary" type="button" data-start="free">
          <span class="qa-icon">${icon('plus')}</span>
          <span>${t.qaNew}</span>
        </button>
        <button class="qa-tile qa-warm" type="button" id="qa-thesis">
          <span class="qa-icon">${icon('cap')}</span>
          <span>${t.qaThesis}</span>
        </button>
        <button class="qa-tile" type="button" id="qa-tools">
          <span class="qa-icon">${icon('tools')}</span>
          <span>${t.qaTools}</span>
        </button>
        <button class="qa-tile" type="button" id="qa-track">
          <span class="qa-icon">${icon('search')}</span>
          <span>${t.qaTrack}</span>
        </button>
        <button class="qa-tile" type="button" id="qa-support">
          <span class="qa-icon">${icon('chat')}</span>
          <span>${t.qaSupport}</span>
        </button>
      </section>

      <section class="wrap facts-wrap" aria-label="${t.services}">
        <div class="facts facts-4">
          <div class="fact"><span class="fact-icon">${icon('clock')}</span><span><strong>${t.time}</strong><small>${t.timeDesc}</small></span></div>
          <div class="fact"><span class="fact-icon">${icon('shield')}</span><span><strong>${t.privacyFact}</strong><small>${t.privacyFactDesc}</small></span></div>
          <div class="fact"><span class="fact-icon">${icon('chat')}</span><span><strong>${t.supportFact}</strong><small>${t.supportFactDesc}</small></span></div>
          <div class="fact"><span class="fact-icon">${icon('tools')}</span><span><strong>${t.toolsFact}</strong><small>${t.toolsFactDesc}</small></span></div>
        </div>
      </section>

      <section id="services" class="section wrap">
        <div class="section-head">
          <span class="kicker">${t.servicesKicker}</span>
          <h2>${t.servicesTitle}</h2>
          <p>${t.servicesIntro}</p>
        </div>
        <div class="service-grid">
          <article class="service-card service-card-featured">
            <div class="card-top"><span class="card-icon">${icon('file')}</span><span class="tag success">${t.freeTag}</span></div>
            <h3>${t.free}</h3>
            <p>${t.freeDesc}</p>
            <ul class="feature-list">
              ${t.freePoints.map(pt => `<li>${icon('check')}<span>${pt}</span></li>`).join('')}
            </ul>
            <button class="primary full-btn" type="button" data-start="free">${t.requestFree} ${icon('arrow')}</button>
          </article>
          <article class="service-card service-card-thesis">
            <div class="card-top"><span class="card-icon warm">${icon('cap')}</span><span class="tag warning">${t.paidTag}</span></div>
            <h3>${t.paid}</h3>
            <p>${t.paidDesc}</p>
            <ul class="feature-list">
              ${t.paidPoints.map(pt => `<li>${icon('spark')}<span>${pt}</span></li>`).join('')}
            </ul>
            <button class="thesis-cta-btn full-btn" type="button" id="card-thesis-btn">${icon('cap')} ${t.paidCta} ${icon('arrow')}</button>
          </article>
        </div>
      </section>

      <section class="section wrap ba-section">
        <div class="section-head">
          <span class="kicker">${t.baKicker}</span>
          <h2>${t.baTitle}</h2>
          <p>${t.baIntro}</p>
        </div>
        <div class="ba-grid">
          <article class="ba-card ba-before">
            <span class="ba-badge muted">${t.baBeforeLabel}</span>
            <div class="ba-sheet-messy" aria-hidden="true">
              <p class="messy-h">${t.baBeforeLines[0]}</p>
              <p class="messy-p">${t.baBeforeLines[1]}</p>
              <span class="messy-tag">⚠ ${t.baBeforeLines[2]}</span>
            </div>
          </article>
          <div class="ba-arrow-sep" aria-hidden="true">${icon('arrow')}</div>
          <article class="ba-card ba-after">
            <span class="ba-badge good">${icon('check')} ${t.baAfterLabel}</span>
            <div class="ba-sheet-clean">
              <div class="clean-rule"></div>
              <h4>${t.baAfterTitle}</h4>
              <p>${t.baAfterBody} <em>${t.baAfterRef}</em></p>
              <div class="clean-foot"><span class="num-latn">${t.baAfterFooter}</span><span class="clean-check">${icon('check')}</span></div>
            </div>
          </article>
        </div>
      </section>

      <section id="reviews" class="reviews-section">
        <div class="wrap section">
          <div class="section-head center-head">
            <span class="kicker">02 / ${t.reviewsKicker}</span>
            <h2>${t.reviewsTitle}</h2>
            <p>${t.reviewsIntro}</p>
          </div>
          <div class="reviews-grid" id="reviews-grid"></div>
        </div>
      </section>

      <section id="process" class="process-section">
        <div class="wrap section">
          <div class="section-head">
            <span class="kicker">${t.processKicker}</span>
            <h2>${t.processTitle}</h2>
            <p>${t.processIntro}</p>
          </div>
          <div class="process-grid">
            ${[
              [t.p1, t.p1d, 'user'],
              [t.p2, t.p2d, 'file'],
              [t.p3, t.p3d, 'check']
            ]
              .map(
                ([a, b, ic], i) => `
              <article class="step-card">
                <div class="step-head">
                  <span class="step-num num-latn">0${i + 1}</span>
                  <span class="step-ico">${icon(ic)}</span>
                </div>
                <h3>${a}</h3>
                <p>${b}</p>
              </article>`
              )
              .join('')}
          </div>
        </div>
      </section>

      <section id="track" class="section wrap">
        <div class="track-panel">
          <div class="track-copy">
            <span class="kicker kicker-light">${t.trackKicker}</span>
            <h2>${t.trackTitle}</h2>
            <p>${t.trackDesc}</p>
          </div>
          <form id="track-form" class="track-form-box">
            <div class="track-input">
              <input id="track-id" class="num-latn" placeholder="${t.trackPlaceholder}" aria-label="${t.trackCode}" dir="ltr" maxlength="12" autocapitalize="characters" autocomplete="off" required/>
              <button class="primary track-btn" id="track-submit" type="submit">${icon('search')} ${t.lookup}</button>
            </div>
            <div id="track-result" aria-live="polite"></div>
          </form>
        </div>
      </section>

      <section class="wrap tools-highlight-wrap">
        <div class="tools-highlight-band">
          <div>
            <span class="kicker">${t.toolsBandKicker}</span>
            <h2>${t.toolsBandTitle}</h2>
            <p>${t.toolsBandDesc}</p>
          </div>
          <button type="button" class="primary large" id="home-tools-btn">${icon('tools')} ${t.toolsBandBtn} ${icon('arrow')}</button>
        </div>
      </section>

      <section class="section wrap mini-faq-section">
        <div class="section-head">
          <span class="kicker">${t.faqKicker}</span>
          <h2>${t.faqTitle}</h2>
        </div>
        <div class="faq-list mini-faq-list">
          ${t.miniFaq
            .map(
              (item, idx) => `<details class="faq-item"${idx === 0 ? ' open' : ''}>
                <summary>${item.q}</summary>
                <p>${item.a}</p>
              </details>`
            )
            .join('')}
        </div>
        <div class="mini-faq-more">
          <a href="${localizePath('/faq', language)}" data-nav="/faq" class="secondary">${t.faqMore} ${icon('arrow')}</a>
        </div>
      </section>

      <section class="wrap cta-band-wrap">
        <div class="cta-band">
          <div>
            <span class="kicker">${t.ctaBandKicker}</span>
            <h2>${t.ctaBandTitle}</h2>
            <p>${t.ctaBandDesc}</p>
          </div>
          <div class="cta-band-btns">
            <button class="primary large" id="cta-band-btn" type="button">${icon('user')} ${isLoggedIn ? t.ctaBandBtnLogged : t.ctaBandBtn}</button>
            <button class="secondary large" id="cta-thesis-btn" type="button">${icon('cap')} ${t.heroThesisBtn}</button>
          </div>
        </div>
      </section>
    </main>

    ${buildFooterHtml(t)}`;

  initHeroSlideshow(t);
  bindFooterEvents(document);
  mountDrawer('home');

  // Render reviews immediately with clean fallback, then replace with real verified DB reviews if available
  const reviewsGrid = document.querySelector<HTMLElement>('#reviews-grid')!;
  renderReviewsCards(reviewsGrid, t.fallbackReviews, false, t);
  void fetchPublicReviews().then(live => {
    if (live.length >= 1 && document.body.contains(reviewsGrid)) {
      renderReviewsCards(reviewsGrid, live, true, t);
    }
  });

  document.querySelector('#language')!.addEventListener('click', () => setLanguage(language === 'ar' ? 'en' : 'ar'));
  document.querySelector('#header-account')!.addEventListener('click', () => navigate('account'));
  document.querySelector('#hero-thesis-btn')!.addEventListener('click', () => navigate('thesis'));
  document.querySelector('#card-thesis-btn')!.addEventListener('click', () => navigate('thesis'));
  document.querySelector('#cta-thesis-btn')!.addEventListener('click', () => navigate('thesis'));
  document.querySelector('#cta-band-btn')!.addEventListener('click', () => navigate('account'));
  document.querySelector('#home-tools-btn')!.addEventListener('click', () => navigate('tools'));
  document.querySelector('#qa-thesis')!.addEventListener('click', () => navigate('thesis'));
  document.querySelector('#qa-tools')!.addEventListener('click', () => navigate('tools'));
  document.querySelector('#qa-track')!.addEventListener('click', () => scrollToSection('track'));
  document.querySelector('#qa-support')!.addEventListener('click', () => {
    pendingAccountTab = 'support';
    navigate('account');
  });
  document.querySelectorAll<HTMLButtonElement>('[data-start]').forEach(b =>
    b.addEventListener('click', () => void goToFreeRequestPage())
  );

  const trackForm = document.querySelector<HTMLFormElement>('#track-form')!;
  const trackBtn = document.querySelector<HTMLButtonElement>('#track-submit')!;
  const trackResult = document.querySelector<HTMLElement>('#track-result')!;

  trackForm.addEventListener('submit', async e => {
    e.preventDefault();
    const rawCode = document.querySelector<HTMLInputElement>('#track-id')!.value.trim().toUpperCase();
    trackResult.replaceChildren();
    if (!/^WIQ-[A-Z0-9]{6}$/.test(rawCode)) {
      const p = document.createElement('p');
      p.className = 'notice track-notice';
      p.textContent = getApiErrorMessage('invalid_tracking_code', language);
      trackResult.append(p);
      return;
    }

    trackBtn.disabled = true;
    trackBtn.textContent = t.lookingUp;
    try {
      const res = await lookupRequest(rawCode);
      if (!res.found || !res.code) {
        const p = document.createElement('p');
        p.className = 'notice track-notice';
        p.textContent = t.notFound;
        trackResult.append(p);
        return;
      }

      const box = document.createElement('div');
      box.className = 'result-box';

      const top = document.createElement('div');
      top.className = 'result-head';
      const statusBadge = document.createElement('strong');
      statusBadge.className =
        res.status === 'completed' ? 'tag success' : res.status === 'waiting_merge' ? 'tag warning' : res.status === 'cancelled' ? 'tag danger' : 'tag info';
      statusBadge.textContent =
        res.status === 'completed'
          ? t.completed
          : res.status === 'waiting_merge'
            ? t.waitingMerge
            : res.status === 'cancelled'
              ? t.cancelled
              : t.inProgress;
      const codeSpan = document.createElement('span');
      codeSpan.dir = 'ltr';
      codeSpan.className = 'req-code-sm num-latn';
      codeSpan.textContent = res.code;
      top.append(statusBadge, codeSpan);

      const meta = document.createElement('div');
      meta.className = 'result-meta num-latn';
      const counts = document.createElement('small');
      counts.textContent = `${t.filesCount}: ${res.filesCount ?? 0} · ${t.additionsCount}: ${res.additionsCount ?? 0} · ${t.deliverablesCount}: ${res.deliverablesCount ?? 0}`;
      meta.append(counts);
      if (res.activeWaitUntil) {
        const waitEl = document.createElement('small');
        waitEl.textContent = `${t.waitUntilLabel}: ${formatDateTimeLatn(res.activeWaitUntil, language)}`;
        meta.append(waitEl);
      }
      if (res.expiresAt) {
        const expEl = document.createElement('small');
        expEl.textContent = `${t.expiresLabel}: ${formatDateTimeLatn(res.expiresAt, language)}`;
        meta.append(expEl);
      }

      const openBtn = document.createElement('button');
      openBtn.className = 'secondary';
      openBtn.type = 'button';
      openBtn.textContent = t.openAccount;
      openBtn.addEventListener('click', () => navigate('account'));

      box.append(top, meta, openBtn);
      trackResult.append(box);
    } catch (err) {
      const p = document.createElement('p');
      p.className = 'error track-notice';
      const code = err instanceof ApiError ? err.code : 'service_error';
      p.textContent = getApiErrorMessage(code, language);
      trackResult.append(p);
    } finally {
      trackBtn.disabled = false;
      trackBtn.innerHTML = `${icon('search')} ${t.lookup}`;
    }
  });
}

// Register Service Worker for offline static shell & push readiness
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
  });
}

function syncLangFromUrlOnHistory() {
  const { urlLang } = extractLangFromPath(location.pathname);
  if (urlLang && urlLang !== language) {
    language = urlLang;
    persistLanguage(urlLang);
  }
}

window.addEventListener('hashchange', () => {
  syncLangFromUrlOnHistory();
  render();
  window.scrollTo(0, 0);
});
window.addEventListener('popstate', () => {
  syncLangFromUrlOnHistory();
  render();
  window.scrollTo(0, 0);
});

void syncSessionToken().finally(() => render());
