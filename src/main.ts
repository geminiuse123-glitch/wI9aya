import './style.css';
import { clearAccountPolling, renderAccount } from './account';
import { clearAdminPolling, renderAdmin } from './admin';
import { renderRequestPage, renderThesisPage } from './forms';
import { mountBottomNav, unmountBottomNav } from './nav';
import { renderStaticPage, type StaticPageId } from './pages';
import { renderToolsPage } from './tools';
import {
  ApiError,
  formatDateTimeLatn,
  getApiErrorMessage,
  lookupRequest,
  type Language
} from './api';
import { supabase } from './supabase';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const INSTALL_DISMISSED_KEY = 'wi9ayah_pwa_banner_dismissed';

let language: Language = 'ar';
let currentAccessToken = '';
let pendingAuthNotice = '';
let pendingReturnPath = '';
let pendingAccountTab: 'requests' | 'support' | 'profile' = 'requests';
let deferredInstallPrompt: BeforeInstallPromptEvent | null = null;
let installBannerDismissed = false;

try {
  installBannerDismissed = localStorage.getItem(INSTALL_DISMISSED_KEY) === '1';
} catch { /* ignore */ }

const copy = {
  ar: {
    brand: 'وقاية لتنسيق الأبحاث وتجهيز المذكرات',
    home: 'الرئيسية',
    services: 'الخدمات',
    tools: 'الأدوات',
    process: 'كيف نعمل',
    track: 'تتبع ملفاتي',
    signIn: 'تسجيل الدخول',
    myAccount: 'حسابي',
    start: 'ابدأ طلبك مجاناً',
    startShort: 'ابدأ الآن',
    eyebrow: 'متاح الآن · تنسيق مجاني + تجهيز المذكرات',
    title1: 'عملك الأكاديمي،',
    title2: 'بصورة أكثر احترافية.',
    intro: 'نساعد الطلبة والباحثين في تنسيق الأبحاث والمستندات مجاناً خلال 24 ساعة مع خط زمني وتتبع مباشر، كما نقدم خدمة تجهيز مذكرات الليسانس والماستر والدكتوراه عبر فريق أكاديمي متخصص.',
    heroThesisBtn: 'تجهيز مذكرة (مدفوع)',
    trust1: 'تنسيق مجاني للطلبة',
    trust2: 'دعم الصور المرجعية PNG/JPG',
    trust3: 'حذف تلقائي للملفات بعد 48 ساعة',
    chip1Title: 'صيغ مدعومة',
    chip1Sub: 'PDF · DOC · DOCX · IMG',
    chip2Title: 'تسليم سريع',
    chip2Sub: 'حتى 24 ساعة',
    qaNew: 'تنسيق مجاني',
    qaThesis: 'تجهيز مذكرة',
    qaTools: 'أدوات مجانية',
    qaTrack: 'تتبع طلب',
    qaSupport: 'الدعم',
    free: 'التنسيق المجاني للطلبة',
    freeDesc: 'أرسل ملفاتك أو نصك واختر تفضيلات التنسيق والتوثيق لتستلم العمل المنجز داخل حسابك مع إمكانية التقييم وطلب تعديل بسيط.',
    freePoints: [
      'دعم PDF وDOC وDOCX وصور مرجعية PNG وJPG وWebP',
      'اختيار نوع المستند ونظام التوثيق والخط والتباعد',
      'خط زمني مرئي وعدّاد تنازلي للحذف (48 ساعة)',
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
    privacyFact: 'حذف تلقائي 48 ساعة',
    privacyFactDesc: 'تخزين خاص مشفّر بعدّاد تنازلي مباشر',
    supportFact: 'دعم وإشعارات فورية',
    supportFactDesc: 'محادثة داخل حسابك + إشعارات التطبيق',
    toolsFact: 'أدوات أكاديمية مجانية',
    toolsFactDesc: 'حاسبة كلمات ومولّد مراجع APA/MLA/Chicago',
    servicesTitle: 'خدمات تناسب مرحلتك الدراسية',
    servicesIntro: 'ابدأ بالتنسيق المجاني فوراً عبر صفحة طلب واضحة، أو احجز تجهيز مذكرتك الجامعية مع فريقنا المتخصص.',
    requestFree: 'اطلب التنسيق المجاني الآن',
    baKicker: 'BEFORE & AFTER',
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
    processTitle: 'كيف نعمل في 3 خطوات',
    processIntro: 'من رفع ملفاتك وصور التعليمات حتى استلام المستند المنجز وتقييمه.',
    p1: 'أنشئ حسابك فوراً',
    p1d: 'ارفع صورة شخصية يظهر فيها الوجه ثم أدخل بياناتك للدخول الفوري بلا تفعيل بريد.',
    p2: 'ارفع الملفات وحدد التفضيلات',
    p2d: 'أرفق مستنداتك وصورك المرجعية واختر نوع المستند والتوثيق والخط والتباعد.',
    p3: 'تابع واستلم وقيّم',
    p3d: 'راقب الخط الزمني وعدّاد 48 ساعة، استلم ملفك، وقيّم الخدمة أو اطلب تعديلاً بسيطاً.',
    trackTitle: 'تتبع ملفاتي',
    trackDesc: 'أدخل رقم التتبع لعرض الحالة السريعة فوراً، أو افتح حسابك لإضافة ملفات واستلام العمل.',
    trackPlaceholder: 'WIQ-XXXXXX',
    lookup: 'عرض الحالة',
    lookingUp: 'جارٍ البحث...',
    openAccount: 'فتح حسابي لإدارة الطلب',
    toolsBandKicker: 'FREE TOOLS',
    toolsBandTitle: 'احسب صفحات بحثك وأنشئ مراجعك في ثوانٍ',
    toolsBandDesc: 'استخدم حاسبة الكلمات والصفحات ومولّد المراجع العلمية (APA 7 · MLA 9 · Chicago) مجاناً بدون تسجيل.',
    toolsBandBtn: 'افتح الأدوات المجانية',
    faqTitle: 'أسئلة شائعة سريعة',
    faqMore: 'عرض كل الأسئلة الشائعة',
    miniFaq: [
      {
        q: 'هل التنسيق المجاني يشمل الصور المرجعية؟',
        a: 'نعم، يمكنك إرفاق صور تعليمات الأستاذ أو الصفحات المرجعية بصيغ PNG وJPG وWebP بجانب PDF وDOC وDOCX.'
      },
      {
        q: 'كيف أطلب خدمة تجهيز المذكرات المدفوعة؟',
        a: 'افتح صفحة «تجهيز المذكرات»، أدخل الاسم واللقب ورقم واتساب والدرجة العلمية (ليسانس/ماستر/دكتوراه) وموضوع البحث، وسيتواصل معك فريقنا قريباً.'
      },
      {
        q: 'هل يمكنني طلب تعديل بعد استلام الملف؟',
        a: 'نعم، بعد التسليم يظهر لك خيار التقييم بالنجوم وطلب تعديل بسيط واحد مرتبط بنفس الطلب مباشرة داخل حسابك.'
      }
    ],
    pwaBannerTitle: 'ثبّت تطبيق وقاية برو على جهازك',
    pwaBannerDesc: 'وصول أسرع كالتطبيق مع إشعارات فورية عند تسليم ملفك أو رد الدعم.',
    pwaInstallBtn: 'تثبيت التطبيق',
    pwaDismissBtn: 'لاحقاً',
    pwaIosHint: 'على iPhone/Safari: اضغط زر المشاركة ثم «إضافة إلى الشاشة الرئيسية».',
    ctaBandKicker: 'ابدأ في أقل من دقيقة',
    ctaBandTitle: 'كل طلباتك وملفاتك وأدواتك الأكاديمية في منصة واحدة',
    ctaBandDesc: 'تنسيق مجاني منظم، تجهيز مذكرات باحتراف، ودعم مباشر من الهاتف أو الحاسوب.',
    ctaBandBtn: 'أنشئ حسابك المجاني',
    ctaBandBtnLogged: 'افتح حسابي',
    footerTagline: 'منصة وقاية برو للخدمات الأكاديمية وتنسيق الأبحاث وتجهيز المذكرات للطلبة والباحثين.',
    footerServicesTitle: 'خدماتنا',
    footerLinksTitle: 'روابط مهمة',
    footerContactTitle: 'التواصل الرسمي',
    footerCopyEmail: 'نسخ البريد',
    footerEmailCopied: 'تم نسخ البريد!',
    footerTrust1: 'حذف تلقائي بعد 48 ساعة',
    footerTrust2: 'تخزين خاص مشفّر',
    footerTrust3: 'دعم مباشر داخل الحساب',
    footerInstall: 'تثبيت كتطبيق (PWA)',
    footerCredit: 'من تطوير وقاية | Developed by WI9AYAH',
    footerCopyright: '© 2026 WI9AYAH PRO · جميع الحقوق محفوظة',
    location: 'مصر · فريق أكاديمي',
    notFound: 'لم نعثر على طلب نشط بهذا الرقم. تأكد من الرقم أو أن مدة الاحتفاظ (48 ساعة) لم تنتهِ.',
    inProgress: 'قيد التنفيذ',
    waitingMerge: 'في انتظار الدمج (حتى 24 ساعة)',
    completed: 'جاهز للتسليم',
    cancelled: 'ملغى',
    trackCode: 'رقم التتبع',
    artLabel: 'مساحة عمل وقاية برو',
    artCaption: 'تنسيق • تتبع • دعم مباشر',
    additionsCount: 'الإضافات',
    deliverablesCount: 'الملفات الجاهزة',
    waitUntilLabel: 'فترة انتظار الدمج حتى',
    expiresLabel: 'الحذف التلقائي في',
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
    process: 'How it works',
    track: 'Track my files',
    signIn: 'Sign in',
    myAccount: 'My account',
    start: 'Start free request',
    startShort: 'Start now',
    eyebrow: 'Live now · Free formatting + Thesis prep',
    title1: 'Your academic work,',
    title2: 'professionally presented.',
    intro: 'We format research papers and student documents for free within 24 hours with visual tracking, and offer dedicated thesis preparation for Bachelor, Master, and PhD students.',
    heroThesisBtn: 'Thesis prep (paid)',
    trust1: 'Free formatting for students',
    trust2: 'Reference images PNG/JPG',
    trust3: 'Auto-deleted after 48h',
    chip1Title: 'Formats',
    chip1Sub: 'PDF · DOC · DOCX · IMG',
    chip2Title: 'Turnaround',
    chip2Sub: 'Up to 24h',
    qaNew: 'Free format',
    qaThesis: 'Thesis prep',
    qaTools: 'Free tools',
    qaTrack: 'Track',
    qaSupport: 'Support',
    free: 'Free student formatting',
    freeDesc: 'Upload files or text, pick formatting and citation preferences, receive finished work in your account, and rate or request one minor revision.',
    freePoints: [
      'PDF, DOC, DOCX plus reference images (PNG, JPG, WebP)',
      'Choose document type, citation style, font & spacing',
      'Visual timeline & live 48-hour deletion countdown',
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
    privacyFact: '48h auto-deletion',
    privacyFactDesc: 'Private storage with live countdown timer',
    supportFact: 'Live support & push',
    supportFactDesc: 'Direct chat + installable app alerts',
    toolsFact: 'Free research tools',
    toolsFactDesc: 'Word counter & APA/MLA/Chicago generator',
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
    processTitle: 'How it works in 3 steps',
    processIntro: 'From uploading drafts and instruction photos to downloading and rating your finished work.',
    p1: 'Create your account',
    p1d: 'Upload a face-visible photo and enter your details for instant signup without email confirmation.',
    p2: 'Upload files & preferences',
    p2d: 'Attach documents and reference images, then choose doc type, citation style, font, and spacing.',
    p3: 'Track, receive & rate',
    p3d: 'Follow the visual timeline & 48h countdown, download work, and rate or request one minor edit.',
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
    faqTitle: 'Quick answers',
    faqMore: 'View all FAQ',
    miniFaq: [
      {
        q: 'Can I attach reference photos?',
        a: 'Yes. Upload PNG, JPG, or WebP photos of professor guidelines alongside PDF, DOC, and DOCX files.'
      },
      {
        q: 'How do I request paid thesis preparation?',
        a: 'Open the Thesis Prep page, fill in your name, WhatsApp number, degree (Bachelor/Master/PhD), and topic — our team will contact you soon.'
      },
      {
        q: 'Can I request a minor edit after delivery?',
        a: 'Yes. Delivered requests include a star rating and one minor revision request directly inside your account.'
      }
    ],
    pwaBannerTitle: 'Install WI9AYAH PRO as an app',
    pwaBannerDesc: 'Faster access on your phone plus push alerts when files arrive or support replies.',
    pwaInstallBtn: 'Install app',
    pwaDismissBtn: 'Later',
    pwaIosHint: 'On iPhone/Safari: tap Share, then "Add to Home Screen".',
    ctaBandKicker: 'Ready in under a minute',
    ctaBandTitle: 'Requests, thesis inquiries, and free tools in one place',
    ctaBandDesc: 'Free organized formatting, paid thesis support, and direct communication on phone or desktop.',
    ctaBandBtn: 'Create free account',
    ctaBandBtnLogged: 'Open my account',
    footerTagline: 'Academic formatting, research tools, and thesis preparation services for students and researchers.',
    footerServicesTitle: 'Services',
    footerLinksTitle: 'Quick links',
    footerContactTitle: 'Official contact',
    footerCopyEmail: 'Copy email',
    footerEmailCopied: 'Email copied!',
    footerTrust1: '48h auto-deletion',
    footerTrust2: 'Private encrypted storage',
    footerTrust3: 'Direct account support',
    footerInstall: 'Install app (PWA)',
    footerCredit: 'من تطوير وقاية | Developed by WI9AYAH',
    footerCopyright: '© 2026 WI9AYAH PRO · All rights reserved',
    location: 'Egypt · Academic team',
    notFound: 'No active request was found with that number. Check the code or note that 48-hour retention may have expired.',
    inProgress: 'In progress',
    waitingMerge: 'Waiting to merge (up to 24h)',
    completed: 'Ready / Delivered',
    cancelled: 'Cancelled',
    trackCode: 'Tracking number',
    artLabel: 'WI9AYAH PRO Workspace',
    artCaption: 'Format · Track · Support',
    additionsCount: 'Additions',
    deliverablesCount: 'Ready files',
    waitUntilLabel: 'Merge wait until',
    expiresLabel: 'Auto-deletion target',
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
  file: '<path d="M6 3h8l5 5v13H6z"/><path d="M14 3v6h5M9 13h7M9 17h7"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5"/>',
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
  download: '<path d="M12 3v12m-5-5 5 5 5-5"/><path d="M5 19h14"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  spark: '<path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>'
};

function icon(name: string) {
  return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${iconPaths[name]}</svg>`;
}

const logo = `<img class="logo-mark" src="${import.meta.env.BASE_URL}wi9ayah-mark.svg" alt="" width="44" height="44"/>`;

function isStandalone(): boolean {
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
}

function isIos(): boolean {
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

function buildFooterHtml(t: typeof copy.ar): string {
  const showInstall = !isStandalone();
  return `<footer class="site-footer-dark">
    <div class="wrap footer-dark-grid">
      <div class="footer-brand-col">
        <a class="brand footer-brand-link" href="/" data-nav="/">${logo}<span><strong class="brand-name">${language === 'ar' ? 'وقاية <b>برو</b>' : 'WI9AYAH <b>PRO</b>'}</strong><small class="brand-caption">WI9AYAH PRO</small></span></a>
        <p class="footer-tagline-dark">${t.footerTagline}</p>
        <div class="footer-badges-row">
          <span class="footer-pill">${icon('pin')} ${t.location}</span>
          ${showInstall ? `<button type="button" class="footer-install-btn" id="footer-install">${icon('download')} ${t.footerInstall}</button>` : ''}
        </div>
        <p class="footer-ios-note hidden" id="footer-ios-note">${t.pwaIosHint}</p>
      </div>

      <div class="footer-dark-col">
        <h3>${t.footerServicesTitle}</h3>
        <div class="footer-dark-links">
          <a href="/request" data-nav="/request">${t.free}</a>
          <a href="/thesis" data-nav="/thesis">${t.paid}</a>
          <a href="/tools" data-nav="/tools">${t.toolsBandBtn}</a>
          <a href="/account" data-nav="/account">${t.myAccount}</a>
        </div>
      </div>

      <div class="footer-dark-col">
        <h3>${t.footerLinksTitle}</h3>
        <div class="footer-dark-links">
          <a href="/about" data-nav="/about">${t.about}</a>
          <a href="/faq" data-nav="/faq">${t.faq}</a>
          <a href="/privacy" data-nav="/privacy">${t.privacy}</a>
          <a href="/terms" data-nav="/terms">${t.terms}</a>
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
    language = language === 'ar' ? 'en' : 'ar';
    render();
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
  const installBtn = scope.querySelector<HTMLButtonElement>('#footer-install');
  const iosNote = scope.querySelector<HTMLElement>('#footer-ios-note');
  installBtn?.addEventListener('click', async () => {
    if (deferredInstallPrompt) {
      await deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice;
      if (choice.outcome === 'accepted') deferredInstallPrompt = null;
      render();
    } else if (iosNote) {
      iosNote.classList.remove('hidden');
    }
  });
}

function renderHeroArt(t: typeof copy.ar) {
  return `<div class="hero-visual" aria-hidden="true">
    <div class="art">
      <div class="art-grid"></div>
      <div class="art-ring ring-one"></div>
      <div class="art-ring ring-two"></div>
      <svg class="paper-art" viewBox="0 0 420 330" fill="none">
        <g transform="rotate(-11 205 165)"><rect x="91" y="47" width="211" height="251" rx="16" fill="#6aa395" opacity="0.72"/><rect x="102" y="38" width="211" height="251" rx="16" fill="#b8d5c2"/></g>
        <g transform="rotate(6 215 160)"><path d="M128 32h133l42 42v201a14 14 0 0 1-14 14H128a14 14 0 0 1-14-14V46a14 14 0 0 1 14-14z" fill="#fffdf5"/>
        <path d="M261 32v30a12 12 0 0 0 12 12h30" fill="#d0e2ce"/>
        <rect x="139" y="66" width="76" height="9" rx="4.5" fill="#17665c"/>
        <rect x="139" y="92" width="110" height="5" rx="2.5" fill="#8fb3a2"/>
        <path d="M141 120h137M141 135h137M141 150h112M141 178h137M141 193h137M141 208h91" stroke="#b5cabb" stroke-width="5.5" stroke-linecap="round"/>
        <rect x="139" y="232" width="72" height="26" rx="8" fill="#dbe9d5"/><path d="m153 245 5 5 11-12" stroke="#17665c" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></g>
        <circle cx="315" cy="246" r="29" fill="#e5b86d"/><path d="m303 246 8 8 15-17" stroke="#154e46" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M62 80v18M53 89h18M352 120v12M346 126h12" stroke="#d2e3c7" stroke-width="2" stroke-linecap="round"/>
      </svg>
      <div class="art-chip art-chip-top">
        <span class="art-chip-icon">${icon('file')}</span>
        <span><strong>${t.chip1Title}</strong><small dir="ltr">${t.chip1Sub}</small></span>
      </div>
      <div class="art-chip art-chip-side">
        <span class="art-chip-icon gold">${icon('clock')}</span>
        <span><strong>${t.chip2Title}</strong><small>${t.chip2Sub}</small></span>
      </div>
      <div class="art-label"><span class="art-dot"></span><span id="art-label"></span></div>
    </div>
  </div>`;
}

type AppRoute = 'home' | 'account' | 'admin' | 'tools' | 'request' | 'thesis' | StaticPageId;

function getRoute(): AppRoute {
  const path = location.pathname.replace(/\/+$/, '');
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
  const normalized = target.startsWith('/') ? target : `/${target}`;
  const current = location.pathname + location.search;
  if (current !== normalized || location.hash) {
    history.pushState(null, '', normalized);
  }
  render();
  window.scrollTo(0, 0);
}

function navigate(route: 'home' | 'account' | 'admin' | 'tools' | 'request' | 'thesis') {
  navigatePath(route === 'home' ? '/' : `/${route}`);
}

function scrollToSection(sectionId: string) {
  if (getRoute() !== 'home') {
    history.pushState(null, '', '/');
    render();
  }
  window.requestAnimationFrame(() => {
    const el = document.getElementById(sectionId);
    if (el) el.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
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
        ? 'خدمة تنسيق مجاني للأبحاث والملفات الأكاديمية مع صور مرجعية، أدوات توثيق مجانية APA/MLA/Chicago، وتجهيز مذكرات الليسانس والماستر والدكتوراه.'
        : 'Free student document formatting with reference images, free APA/MLA/Chicago citation tools, and Bachelor/Master/PhD thesis preparation.',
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
      desc: ar ? 'إجابات سريعة عن التنسيق المجاني، الصور المرجعية، تجهيز المذكرات، والحذف التلقائي بعد 48 ساعة.' : 'Quick answers on free formatting, reference images, thesis preparation, and 48-hour deletion.',
      path: '/faq'
    },
    privacy: {
      title: ar ? 'سياسة الخصوصية | WI9AYAH PRO' : 'Privacy Policy | WI9AYAH PRO',
      desc: ar ? 'كيف نحمي بيانات الطلبة والملفات وسياسة الحذف التلقائي خلال 48 ساعة.' : 'How student files and data are protected under our 48-hour retention policy.',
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
  document.title = info.title;
  const descEl = document.querySelector<HTMLMetaElement>('meta[name="description"]');
  if (descEl && info.desc) descEl.content = info.desc;
  const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (canonical) canonical.href = `https://www.wi9ayah.pro${info.path}`;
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

function mountAppBottomNav(active: 'home' | 'services' | 'track' | 'account' | 'none') {
  mountBottomNav({
    lang: language,
    active,
    isLoggedIn: Boolean(currentAccessToken),
    onHome: () => navigate('home'),
    onServices: () => scrollToSection('services'),
    onNewRequest: () => void goToFreeRequestPage(),
    onTrack: () => scrollToSection('track'),
    onAccount: () => navigate('account')
  });
}

function render() {
  const t = copy[language];
  const route = getRoute();
  document.documentElement.lang = language;
  document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
  updateSeoMeta(route);

  if (route === 'admin') {
    clearAccountPolling();
    unmountBottomNav();
    void renderAdmin(
      document.querySelector<HTMLElement>('#app')!,
      language,
      logo,
      () => {
        language = language === 'ar' ? 'en' : 'ar';
        render();
      },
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
      history.replaceState(null, '', '/account');
      render();
      return;
    }

    mountAppBottomNav('none');
    renderRequestPage({
      root: document.querySelector<HTMLElement>('#app')!,
      lang: language,
      logo,
      footerHtml: buildFooterHtml(t),
      accessToken: currentAccessToken,
      additionCode: validAddCode || undefined,
      onToggleLanguage: () => {
        language = language === 'ar' ? 'en' : 'ar';
        render();
      },
      onNavigate: (p) => navigatePath(p),
      onBindFooter: (scope) => bindFooterEvents(scope),
      onRefreshToken: syncSessionToken,
      onRequireAuth: (ret) => {
        pendingAuthNotice = t.authGateNotice;
        pendingReturnPath = ret;
        navigate('account');
      }
    });
    return;
  }

  if (route === 'thesis') {
    clearAccountPolling();
    clearAdminPolling();
    mountAppBottomNav('none');
    renderThesisPage({
      root: document.querySelector<HTMLElement>('#app')!,
      lang: language,
      logo,
      footerHtml: buildFooterHtml(t),
      accessToken: currentAccessToken || undefined,
      onToggleLanguage: () => {
        language = language === 'ar' ? 'en' : 'ar';
        render();
      },
      onNavigate: (p) => navigatePath(p),
      onBindFooter: (scope) => bindFooterEvents(scope)
    });
    return;
  }

  if (route === 'account') {
    clearAdminPolling();
    const notice = pendingAuthNotice;
    pendingAuthNotice = '';
    const tab = pendingAccountTab;
    pendingAccountTab = 'requests';
    mountAppBottomNav('account');
    void renderAccount({
      root: document.querySelector<HTMLElement>('#app')!,
      lang: language,
      logo,
      authNotice: notice,
      initialTab: tab,
      onToggleLanguage: () => {
        language = language === 'ar' ? 'en' : 'ar';
        render();
      },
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
    return;
  }

  if (route === 'tools') {
    clearAccountPolling();
    clearAdminPolling();
    mountAppBottomNav('none');
    renderToolsPage({
      root: document.querySelector<HTMLElement>('#app')!,
      lang: language,
      logo,
      footerHtml: buildFooterHtml(t),
      isLoggedIn: Boolean(currentAccessToken),
      onToggleLanguage: () => {
        language = language === 'ar' ? 'en' : 'ar';
        render();
      },
      onNavigate: (p) => navigatePath(p),
      onStartFree: () => void goToFreeRequestPage(),
      onOpenThesis: () => navigate('thesis'),
      onBindFooter: (scope) => bindFooterEvents(scope)
    });
    return;
  }

  if (route === 'about' || route === 'privacy' || route === 'terms' || route === 'faq') {
    clearAccountPolling();
    clearAdminPolling();
    mountAppBottomNav('none');
    renderStaticPage({
      root: document.querySelector<HTMLElement>('#app')!,
      page: route,
      lang: language,
      logo,
      isLoggedIn: Boolean(currentAccessToken),
      onToggleLanguage: () => {
        language = language === 'ar' ? 'en' : 'ar';
        render();
      },
      onNavigate: (p) => navigatePath(p)
    });
    return;
  }

  clearAccountPolling();
  clearAdminPolling();
  mountAppBottomNav('home');

  // Public interface contains ZERO links to /admin.
  const isLoggedIn = Boolean(currentAccessToken);
  const langToggleLabel = language === 'ar' ? 'EN' : 'AR';
  const langToggleDesktop = language === 'ar' ? 'English' : 'العربية';
  const showInstallBanner = !installBannerDismissed && !isStandalone() && (Boolean(deferredInstallPrompt) || isIos());

  document.querySelector('#app')!.innerHTML = `
    <header class="header"><div class="header-inner wrap">
      <a class="brand" href="#home" aria-label="WI9AYAH PRO">${logo}<span><strong class="brand-name">${language === 'ar' ? 'وقاية <b>برو</b>' : 'WI9AYAH <b>PRO</b>'}</strong><small class="brand-caption">${language === 'ar' ? 'WI9AYAH PRO' : 'Academic Services'}</small></span></a>
      <nav class="desktop-nav" aria-label="${t.home}">
        <a class="nav-home" href="#home">${t.home}</a>
        <a href="#services">${t.services}</a>
        <a href="/tools" data-nav="/tools">${t.tools}</a>
        <a href="#process">${t.process}</a>
        <a href="#track">${t.track}</a>
        <a href="/about" data-nav="/about">${t.about}</a>
      </nav>
      <div class="header-actions">
        <button class="language" id="language" type="button" aria-label="${langToggleDesktop}">${icon('globe')} <span class="lang-desktop">${langToggleDesktop}</span><span class="lang-mobile">${langToggleLabel}</span></button>
        <button class="secondary header-account" id="header-account" type="button">${icon('user')} ${isLoggedIn ? t.myAccount : t.signIn}</button>
        <button class="primary header-start" type="button" data-start="free">${t.startShort}</button>
      </div>
    </div></header>

    <main id="home" class="landing-main">
      ${showInstallBanner ? `<div class="wrap pwa-banner-wrap">
        <div class="pwa-install-banner" role="region" aria-label="${t.pwaBannerTitle}">
          <div class="pwa-banner-info">
            <span class="pwa-banner-icon">${icon('download')}</span>
            <div>
              <strong>${t.pwaBannerTitle}</strong>
              <p>${deferredInstallPrompt ? t.pwaBannerDesc : t.pwaIosHint}</p>
            </div>
          </div>
          <div class="pwa-banner-actions">
            ${deferredInstallPrompt ? `<button type="button" class="primary small" id="pwa-install-now">${t.pwaInstallBtn}</button>` : ''}
            <button type="button" class="secondary small" id="pwa-dismiss">${t.pwaDismissBtn}</button>
          </div>
        </div>
      </div>` : ''}

      <div class="hero-backdrop">
        <section class="hero wrap">
          <div class="hero-copy">
            <div class="eyebrow"><span class="live-dot"></span>${t.eyebrow}</div>
            <h1>${t.title1}<br/><em>${t.title2}</em></h1>
            <p class="intro">${t.intro}</p>
            <div class="hero-actions">
              <button class="primary large" type="button" data-start="free">${t.start} ${icon('arrow')}</button>
              <button class="secondary large hero-thesis-btn" type="button" id="hero-thesis-btn">${icon('cap')} ${t.heroThesisBtn}</button>
            </div>
            <ul class="trust-strip">
              <li>${icon('check')}<span>${t.trust1}</span></li>
              <li>${icon('check')}<span>${t.trust2}</span></li>
              <li>${icon('shield')}<span>${t.trust3}</span></li>
            </ul>
          </div>
          ${renderHeroArt(t)}
        </section>
      </div>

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
          <span class="kicker">01 / WI9AYAH SERVICES</span>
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

      <section id="process" class="process-section">
        <div class="wrap section">
          <div class="section-head">
            <span class="kicker">02 / PROCESS</span>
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
            <span class="kicker kicker-light">03 / TRACKING</span>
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
          <span class="kicker">04 / FAQ</span>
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
          <a href="/faq" data-nav="/faq" class="secondary">${t.faqMore} ${icon('arrow')}</a>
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

  document.querySelector('#art-label')!.textContent = `${t.artLabel} · ${t.artCaption}`;
  bindFooterEvents(document);
  document.querySelector('#language')!.addEventListener('click', () => {
    language = language === 'ar' ? 'en' : 'ar';
    render();
  });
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

  document.querySelector('#pwa-install-now')?.addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    await deferredInstallPrompt.prompt();
    const res = await deferredInstallPrompt.userChoice;
    if (res.outcome === 'accepted') deferredInstallPrompt = null;
    render();
  });
  document.querySelector('#pwa-dismiss')?.addEventListener('click', () => {
    installBannerDismissed = true;
    try { localStorage.setItem(INSTALL_DISMISSED_KEY, '1'); } catch { /* ignore */ }
    document.querySelector('.pwa-banner-wrap')?.remove();
  });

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

// Register Service Worker for full PWA & Web Push
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
  });
}

// Capture PWA install prompt
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  deferredInstallPrompt = event as BeforeInstallPromptEvent;
  if (getRoute() === 'home') render();
});

window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  if (getRoute() === 'home') render();
});

window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });
window.addEventListener('popstate', () => { render(); window.scrollTo(0, 0); });

// Initialize session first so header accurately displays Sign in vs My account
void syncSessionToken().finally(() => render());
