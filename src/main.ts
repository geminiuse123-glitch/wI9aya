import './style.css';
import { clearAccountPolling, renderAccount } from './account';
import { clearAdminPolling, renderAdmin } from './admin';
import { mountBottomNav, unmountBottomNav } from './nav';
import { renderStaticPage, type StaticPageId } from './pages';
import {
  ApiError,
  formatBytes,
  getApiErrorMessage,
  lookupRequest,
  submitAdditionFlow,
  submitRequestFlow,
  validateSelectedFiles,
  type Language,
  type SubmitResult
} from './api';
import { supabase } from './supabase';

let language: Language = 'ar';
let step = 0;
let mode: 'request' | 'addition' = 'request';
let activeTrackingCode = '';
let draft = { text: '', website: '', files: [] as File[] };
let submitting = false;
let currentAccessToken = '';
let pendingAuthNotice = '';
let pendingAccountTab: 'requests' | 'support' | 'profile' = 'requests';

const copy = {
  ar: {
    brand: 'وقاية للخدمات الأكاديمية',
    home: 'الرئيسية',
    services: 'الخدمات',
    process: 'كيف نعمل',
    track: 'تتبع ملفاتي',
    signIn: 'تسجيل الدخول',
    myAccount: 'حسابي',
    start: 'ابدأ طلبك مجاناً',
    startShort: 'ابدأ طلبك',
    eyebrow: 'متاح الآن · تنسيق مجاني للطلبة',
    title1: 'عملك الأكاديمي،',
    title2: 'بصورة أكثر احترافية.',
    intro: 'نساعدك في تنسيق مستنداتك وإعداد أعمالك الأكاديمية بإشراف نخبة من الأساتذة والباحثين المتخصصين في مصر — بواجهة بسيطة واستلام مباشر داخل حسابك.',
    trust1: 'مجاني بالكامل للطلبة',
    trust2: 'دخول فوري بلا تفعيل بريد',
    trust3: 'حذف تلقائي للملفات بعد 48 ساعة',
    chip1Title: 'صيغ مدعومة',
    chip1Sub: 'PDF · DOC · DOCX',
    chip2Title: 'تسليم سريع',
    chip2Sub: 'حتى 24 ساعة',
    chip3Title: 'دعم مباشر',
    chip3Sub: 'داخل حسابك',
    qaNew: 'طلب جديد',
    qaTrack: 'تتبع ملف',
    qaSupport: 'الدعم',
    qaFaq: 'الأسئلة',
    free: 'التنسيق المجاني للطلبة',
    freeDesc: 'أرسل نصك أو ملفاتك لننسّقها لك بدقة وتستلم العمل المنجز داخل حسابك مباشرة.',
    freePoints: [
      'دعم PDF وDOC وDOCX أو النص الملصق',
      'استلام العمل المنسّق مع ملاحظة الفريق',
      'إضافة ملفات جديدة للدمج (انتظار حتى 24 ساعة)',
      'محادثة دعم مباشر داخل حسابك'
    ],
    paid: 'الخدمات المتقدمة المدفوعة',
    paidDesc: 'تجهيز مذكرات الماجستير والخدمات البحثية المتقدمة بمواعيد وتفاصيل واضحة.',
    paidPoints: [
      'تجهيز وتنسيق رسائل الماجستير والدكتوراه',
      'مراجعة منهجية وفنية مخصصة للباحثين',
      'جدول تسليم وتواصل مخصّص لكل مشروع'
    ],
    comingSoon: 'قريباً',
    time: 'خلال 24 ساعة',
    timeDesc: 'المدة المستهدفة للتسليم وقد يصلك قبلها',
    location: 'مصر · فريق أكاديمي',
    locationDesc: 'أساتذة وباحثون متخصصون لمساندتك',
    privacyFact: 'خصوصية وحذف 48 ساعة',
    privacyFactDesc: 'تخزين خاص مشفّر وحذف تلقائي للملفات',
    servicesTitle: 'خدمات تناسب احتياجك',
    servicesIntro: 'المتاح حالياً هو التنسيق المجاني للطلبة. الخدمات المتقدمة ستتوفر قريباً.',
    requestFree: 'اطلب التنسيق المجاني الآن',
    freeTag: 'متاح الآن',
    paidTag: 'قريباً',
    processTitle: 'كيف نعمل',
    processIntro: 'ثلاث خطوات واضحة من إنشاء الحساب حتى استلام ملفك المنسّق.',
    p1: 'أنشئ حسابك فوراً',
    p1d: 'ارفع صورة شخصية يظهر فيها الوجه ثم أدخل اسمك وبريدك وكلمة المرور دون تفعيل بريد.',
    p2: 'ارفع ملفاتك أو نصك',
    p2d: 'أرفق PDF أو DOC أو DOCX أو الصق النص، ويمكنك إضافة ملفات جديدة للدمج لاحقاً.',
    p3: 'استلم وتواصل مباشرة',
    p3d: 'استلم ملفك الجاهز داخل حسابك وتواصل مع فريق الدعم في أي وقت.',
    trackTitle: 'تتبع ملفاتي',
    trackDesc: 'أدخل رقم التتبع لعرض الحالة السريعة فوراً، أو افتح حسابك لإضافة ملفات واستلام العمل.',
    trackPlaceholder: 'WIQ-XXXXXX',
    lookup: 'عرض الحالة',
    lookingUp: 'جارٍ البحث...',
    openAccount: 'فتح حسابي لإدارة الطلب',
    ctaBandKicker: 'ابدأ في أقل من دقيقة',
    ctaBandTitle: 'حسابك يجمع طلباتك وملفاتك ودعمك في مكان واحد',
    ctaBandDesc: 'استلام العمل المنجز، إضافة ملفات جديدة للدمج، ومحادثة مباشرة مع الفريق — كل ذلك من الهاتف أو الحاسوب.',
    ctaBandBtn: 'أنشئ حسابك الآن',
    ctaBandBtnLogged: 'افتح حسابي',
    footerTagline: 'منصة وقاية للخدمات الأكاديمية وتنسيق المستندات للطلبة والباحثين في مصر.',
    footerNavTitle: 'روابط مهمة',
    footerContactTitle: 'التواصل الرسمي',
    footer: 'من تطوير وقاية | Developed by WI9AYAH',
    retentionNote: 'تُحذف ملفات الطلبات والملفات المسلّمة تلقائياً بعد 48 ساعة. حسابك يبقى محفوظاً.',
    step: 'الخطوة',
    of: 'من',
    upload: 'اختر ملفاً أو عدة ملفات',
    formats: 'PDF أو DOC أو DOCX · حتى 10 ميجابايت للملف (18 ميجابايت إجمالي)',
    paste: 'أو الصق النص هنا',
    service: 'الخدمة المختارة',
    freeOption: 'تنسيق مجاني للطلبة (الخدمة المتاحة حالياً)',
    paidSoonNote: 'الخدمات المتقدمة المدفوعة: قريباً.',
    consent: 'أفهم وأوافق على أن ملفات الطلبات والملفات المسلّمة تُحذف خلال 48 ساعة.',
    next: 'التالي',
    back: 'السابق',
    send: 'تأكيد وإرسال الطلب',
    close: 'إغلاق',
    success: 'تم استلام طلبك بنجاح',
    code: 'رقم التتبع',
    copy: 'نسخ الرقم',
    copied: 'تم النسخ',
    deliveryFree: 'يمكنك متابعة حالة طلبك واستلام الملف المنجز والتواصل مع الدعم مباشرة من حسابك.',
    goToAccount: 'الانتقال إلى طلباتي',
    done: 'تم',
    needContent: 'أرفق ملفاً أو ألصق نصاً للمتابعة.',
    notFound: 'لم نعثر على طلب نشط بهذا الرقم. تأكد من الرقم أو أن مدة الاحتفاظ (48 ساعة) لم تنتهِ.',
    inProgress: 'قيد التنفيذ',
    waitingMerge: 'في انتظار الدمج (حتى 24 ساعة)',
    completed: 'جاهز للتسليم',
    cancelled: 'ملغى',
    addTitle: 'إضافة ملفات أو نص للدمج',
    addNotice: 'تدخل الإضافة الجديدة فترة انتظار دمج تصل إلى 24 ساعة.',
    addSend: 'إرسال الإضافة',
    added: 'تم إرسال الإضافة بنجاح',
    trackCode: 'رقم التتبع',
    artLabel: 'مساحة عمل وقاية',
    artCaption: 'استلام • تسليم • دعم مباشر',
    remove: 'إزالة',
    processing: 'جارٍ إرسال طلبك',
    phases: ['تجهيز الطلب', 'رفع المرفقات بأمان', 'تأكيد الاستلام'],
    copyFail: 'تعذر النسخ. يمكنك تحديد الرقم ونسخه يدوياً.',
    additionsCount: 'الإضافات',
    deliverablesCount: 'الملفات الجاهزة',
    waitUntilLabel: 'فترة انتظار الدمج حتى',
    expiresLabel: 'الحذف التلقائي في',
    filesCount: 'الملفات المرسلة',
    about: 'من نحن',
    faq: 'الأسئلة الشائعة',
    privacy: 'سياسة الخصوصية',
    terms: 'الشروط والأحكام',
    authGateNotice: 'لإرسال طلب تنسيق مجاني أو إضافة ملفات، يرجى تسجيل الدخول أو إنشاء حسابك فوراً (بدون تفعيل البريد).'
  },
  en: {
    brand: 'WI9AYAH Academic Services',
    home: 'Home',
    services: 'Services',
    process: 'How it works',
    track: 'Track my files',
    signIn: 'Sign in',
    myAccount: 'My account',
    start: 'Start free request',
    startShort: 'Start request',
    eyebrow: 'Available now · Free student formatting',
    title1: 'Your academic work,',
    title2: 'professionally presented.',
    intro: 'We format documents and prepare academic work with a dedicated team of specialist professors and researchers in Egypt — simple, app-like, and delivered straight to your account.',
    trust1: 'Free for students',
    trust2: 'Instant signup · no email verify',
    trust3: 'Auto-deleted after 48h',
    chip1Title: 'Formats',
    chip1Sub: 'PDF · DOC · DOCX',
    chip2Title: 'Turnaround',
    chip2Sub: 'Up to 24h',
    chip3Title: 'Support',
    chip3Sub: 'Live in account',
    qaNew: 'New request',
    qaTrack: 'Track file',
    qaSupport: 'Support',
    qaFaq: 'FAQ',
    free: 'Free student formatting',
    freeDesc: 'Send your text or documents and receive clean, formatted work directly inside your account.',
    freePoints: [
      'PDF, DOC, DOCX upload or pasted text',
      'Receive finished files with team notes',
      'Add files later to merge (up to 24h wait)',
      'Direct support chat inside your account'
    ],
    paid: 'Paid advanced services',
    paidDesc: 'Master’s thesis preparation and advanced research services with agreed schedules.',
    paidPoints: [
      'Master’s & postgraduate thesis preparation',
      'Dedicated academic formatting & review',
      'Clear timelines agreed before work begins'
    ],
    comingSoon: 'Coming soon',
    time: 'Within 24 hours',
    timeDesc: 'Target turnaround — often delivered sooner',
    location: 'Egypt · Academic team',
    locationDesc: 'Specialist professors and researchers',
    privacyFact: '48h privacy protection',
    privacyFactDesc: 'Private storage and automatic file deletion',
    servicesTitle: 'Services for your needs',
    servicesIntro: 'Free student formatting is live today. Advanced paid services are coming soon.',
    requestFree: 'Request free formatting',
    freeTag: 'Live now',
    paidTag: 'Coming soon',
    processTitle: 'How it works',
    processIntro: 'Three clear steps from account creation to receiving your formatted work.',
    p1: 'Create your account',
    p1d: 'Upload a face-visible photo, then enter your name, email, and password — instant access.',
    p2: 'Upload files or text',
    p2d: 'Attach PDF, DOC, or DOCX or paste text, and add extra files to merge anytime.',
    p3: 'Receive & chat directly',
    p3d: 'Download finished work in your account and message our support team directly.',
    trackTitle: 'Track my files',
    trackDesc: 'Enter your tracking number for an instant status check, or open your account to manage files.',
    trackPlaceholder: 'WIQ-XXXXXX',
    lookup: 'Check status',
    lookingUp: 'Checking...',
    openAccount: 'Open my account',
    ctaBandKicker: 'Ready in under a minute',
    ctaBandTitle: 'All your requests, files, and support in one place',
    ctaBandDesc: 'Receive finished work, merge additions, and chat directly with our team — built for mobile and desktop.',
    ctaBandBtn: 'Create account now',
    ctaBandBtnLogged: 'Open my account',
    footerTagline: 'Academic document formatting and services for students and researchers in Egypt.',
    footerNavTitle: 'Quick links',
    footerContactTitle: 'Official contact',
    footer: 'من تطوير وقاية | Developed by WI9AYAH',
    retentionNote: 'Request and delivered files are auto-deleted after 48 hours. Your account stays active.',
    step: 'Step',
    of: 'of',
    upload: 'Choose a file or files',
    formats: 'PDF, DOC or DOCX · Up to 10 MB per file (18 MB total)',
    paste: 'Or paste your text here',
    service: 'Selected service',
    freeOption: 'Free student formatting (currently available)',
    paidSoonNote: 'Paid advanced services: Coming soon.',
    consent: 'I understand and agree that request and delivered files are deleted within 48 hours.',
    next: 'Next',
    back: 'Previous',
    send: 'Confirm & submit',
    close: 'Close',
    success: 'Your request has been received',
    code: 'Tracking number',
    copy: 'Copy number',
    copied: 'Copied',
    deliveryFree: 'Track your request, download completed work, and message support directly from your account.',
    goToAccount: 'Go to my requests',
    done: 'Done',
    needContent: 'Attach a file or paste text to continue.',
    notFound: 'No active request was found with that number. Check the code or note that 48-hour retention may have expired.',
    inProgress: 'In progress',
    waitingMerge: 'Waiting to merge (up to 24h)',
    completed: 'Ready / Delivered',
    cancelled: 'Cancelled',
    addTitle: 'Add files or text to merge',
    addNotice: 'A new addition enters a merge waiting period of up to 24 hours.',
    addSend: 'Submit addition',
    added: 'Addition submitted successfully',
    trackCode: 'Tracking number',
    artLabel: 'WI9AYAH Workspace',
    artCaption: 'Receive · Deliver · Support',
    remove: 'Remove',
    processing: 'Submitting your request',
    phases: ['Preparing request', 'Uploading files securely', 'Confirming receipt'],
    copyFail: 'Copy unavailable. Select and copy the number manually.',
    additionsCount: 'Additions',
    deliverablesCount: 'Ready files',
    waitUntilLabel: 'Merge wait until',
    expiresLabel: 'Auto-deletion target',
    filesCount: 'Submitted files',
    about: 'About us',
    faq: 'FAQ',
    privacy: 'Privacy policy',
    terms: 'Terms',
    authGateNotice: 'Please sign in or create an account (no email confirmation needed) before submitting a request.'
  }
};

const iconPaths: Record<string, string> = {
  arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
  file: '<path d="M6 3h8l5 5v13H6z"/><path d="M14 3v6h5M9 13h7M9 17h7"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  pin: '<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0z"/><circle cx="12" cy="10" r="2"/>',
  search: '<circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  shield: '<path d="M12 3 4.5 6.5v5.3c0 5 3.2 8.7 7.5 10.2 4.3-1.5 7.5-5.2 7.5-10.2V6.5z"/><path d="m9 12 2.2 2.2L15.5 10"/>',
  chat: '<path d="M21 12a8 8 0 0 1-8 8H7l-4 3 1.2-5.1A8 8 0 1 1 21 12z"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.7 2.2c-.8.4-1.2 1-1.2 1.8"/><circle cx="12" cy="17" r=".6" fill="currentColor"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 20c1.5-4 5-6 8-6s6.5 2 8 6"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c5 5 5 13 0 18-5-5-5-13 0-18z"/>'
};

function icon(name: string) {
  return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${iconPaths[name]}</svg>`;
}

const logo = `<img class="logo-mark" src="${import.meta.env.BASE_URL}wi9ayah-mark.svg" alt="" width="44" height="44"/>`;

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

function getRoute(): 'home' | 'account' | 'admin' | StaticPageId {
  const path = location.pathname.replace(/\/+$/, '');
  if (path === '/admin' || location.hash === '#admin') return 'admin';
  if (path === '/account' || location.hash === '#account') return 'account';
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
  if (location.pathname !== normalized || location.hash) {
    history.pushState(null, '', normalized);
  }
  render();
  window.scrollTo(0, 0);
}

function navigate(route: 'home' | 'account' | 'admin') {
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

function setRobotsMeta(noindex: boolean) {
  let meta = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
  if (noindex) {
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'robots';
      document.head.append(meta);
    }
    meta.content = 'noindex, nofollow';
  } else if (meta) {
    meta.remove();
  }
}

function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString(language === 'ar' ? 'ar-EG' : 'en-GB', {
      dateStyle: 'medium',
      timeStyle: 'short'
    });
  } catch {
    return iso;
  }
}

async function syncSessionToken() {
  if (!supabase) {
    currentAccessToken = '';
    return;
  }
  const { data } = await supabase.auth.getSession();
  currentAccessToken = data?.session?.access_token || '';
}

function ensureDialogMounted(): HTMLDialogElement {
  let dialog = document.querySelector<HTMLDialogElement>('#wizard');
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id = 'wizard';
    dialog.setAttribute('aria-label', copy[language].start);
    document.body.append(dialog);
  }
  return dialog;
}

async function beginRequestFlow() {
  await syncSessionToken();
  if (!currentAccessToken) {
    pendingAuthNotice = copy[language].authGateNotice;
    pendingAccountTab = 'requests';
    navigate('account');
    return;
  }
  mode = 'request';
  step = 0;
  draft = { text: '', website: '', files: [] };
  openWizard();
}

async function beginAdditionFlow(code: string) {
  await syncSessionToken();
  if (!currentAccessToken) {
    pendingAuthNotice = copy[language].authGateNotice;
    navigate('account');
    return;
  }
  activeTrackingCode = code;
  mode = 'addition';
  step = 0;
  draft = { text: '', website: '', files: [] };
  openWizard();
}

function mountAppBottomNav(active: 'home' | 'services' | 'track' | 'account' | 'none') {
  mountBottomNav({
    lang: language,
    active,
    isLoggedIn: Boolean(currentAccessToken),
    onHome: () => navigate('home'),
    onServices: () => scrollToSection('services'),
    onNewRequest: () => void beginRequestFlow(),
    onTrack: () => scrollToSection('track'),
    onAccount: () => navigate('account')
  });
}

function render() {
  const t = copy[language];
  const route = getRoute();
  document.documentElement.lang = language;
  document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
  document.title = `WI9AYAH PRO | ${t.brand}`;

  if (route === 'admin') {
    clearAccountPolling();
    unmountBottomNav();
    setRobotsMeta(true);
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

  if (route === 'account') {
    clearAdminPolling();
    setRobotsMeta(true);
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
      onOpenNewRequest: () => void beginRequestFlow(),
      onOpenAddition: (code) => void beginAdditionFlow(code),
      onAuthChanged: () => void syncSessionToken()
    });
    return;
  }

  if (route === 'about' || route === 'privacy' || route === 'terms' || route === 'faq') {
    clearAccountPolling();
    clearAdminPolling();
    setRobotsMeta(false);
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
  setRobotsMeta(false);
  mountAppBottomNav('home');

  // Public interface contains ZERO links to /admin.
  const isLoggedIn = Boolean(currentAccessToken);
  const langToggleLabel = language === 'ar' ? 'EN' : 'AR';
  const langToggleDesktop = language === 'ar' ? 'English' : 'العربية';

  document.querySelector('#app')!.innerHTML = `
    <header class="header"><div class="header-inner wrap">
      <a class="brand" href="#home" aria-label="WI9AYAH PRO">${logo}<span><strong class="brand-name">${language === 'ar' ? 'وقاية <b>برو</b>' : 'WI9AYAH <b>PRO</b>'}</strong><small class="brand-caption">${language === 'ar' ? 'WI9AYAH PRO' : 'Academic Services'}</small></span></a>
      <nav class="desktop-nav" aria-label="${t.home}">
        <a class="nav-home" href="#home">${t.home}</a>
        <a href="#services">${t.services}</a>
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
      <div class="hero-backdrop">
        <section class="hero wrap">
          <div class="hero-copy">
            <div class="eyebrow"><span class="live-dot"></span>${t.eyebrow}</div>
            <h1>${t.title1}<br/><em>${t.title2}</em></h1>
            <p class="intro">${t.intro}</p>
            <div class="hero-actions">
              <button class="primary large" type="button" data-start="free">${t.start} ${icon('arrow')}</button>
              <button class="secondary large" id="hero-account" type="button">${icon('user')} ${isLoggedIn ? t.myAccount : t.signIn}</button>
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

      <section class="quick-actions wrap" aria-label="${t.home}">
        <button class="qa-tile qa-primary" type="button" data-start="free">
          <span class="qa-icon">${icon('plus')}</span>
          <span>${t.qaNew}</span>
        </button>
        <button class="qa-tile" type="button" id="qa-track">
          <span class="qa-icon">${icon('search')}</span>
          <span>${t.qaTrack}</span>
        </button>
        <button class="qa-tile" type="button" id="qa-support">
          <span class="qa-icon">${icon('chat')}</span>
          <span>${t.qaSupport}</span>
        </button>
        <button class="qa-tile" type="button" id="qa-faq">
          <span class="qa-icon">${icon('help')}</span>
          <span>${t.qaFaq}</span>
        </button>
      </section>

      <section class="wrap facts-wrap" aria-label="${t.services}">
        <div class="facts">
          <div class="fact"><span class="fact-icon">${icon('clock')}</span><span><strong>${t.time}</strong><small>${t.timeDesc}</small></span></div>
          <div class="fact"><span class="fact-icon">${icon('pin')}</span><span><strong>${t.location}</strong><small>${t.locationDesc}</small></span></div>
          <div class="fact"><span class="fact-icon">${icon('shield')}</span><span><strong>${t.privacyFact}</strong><small>${t.privacyFactDesc}</small></span></div>
        </div>
      </section>

      <section id="services" class="section wrap">
        <div class="section-head">
          <span class="kicker">01 / WI9AYAH</span>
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
          <article class="service-card service-card-soon">
            <div class="card-top"><span class="card-icon warm">${icon('layers')}</span><span class="tag warning">${t.paidTag}</span></div>
            <h3>${t.paid}</h3>
            <p>${t.paidDesc}</p>
            <ul class="feature-list muted-list">
              ${t.paidPoints.map(pt => `<li>${icon('clock')}<span>${pt}</span></li>`).join('')}
            </ul>
            <button class="secondary full-btn" type="button" disabled>${t.comingSoon}</button>
          </article>
        </div>
      </section>

      <section id="process" class="process-section">
        <div class="wrap section">
          <div class="section-head">
            <span class="kicker">02 / WI9AYAH</span>
            <h2>${t.processTitle}</h2>
            <p>${t.processIntro}</p>
          </div>
          <div class="process-grid">
            ${[
              [t.p1, t.p1d, 'user'],
              [t.p2, t.p2d, 'file'],
              [t.p3, t.p3d, 'chat']
            ]
              .map(
                ([a, b, ic], i) => `
              <article class="step-card">
                <div class="step-head">
                  <span class="step-num">0${i + 1}</span>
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
            <span class="kicker kicker-light">03 / WI9AYAH</span>
            <h2>${t.trackTitle}</h2>
            <p>${t.trackDesc}</p>
          </div>
          <form id="track-form" class="track-form-box">
            <div class="track-input">
              <input id="track-id" placeholder="${t.trackPlaceholder}" aria-label="${t.trackCode}" dir="ltr" maxlength="12" autocapitalize="characters" autocomplete="off" required/>
              <button class="primary track-btn" id="track-submit" type="submit">${icon('search')} ${t.lookup}</button>
            </div>
            <div id="track-result" aria-live="polite"></div>
          </form>
        </div>
      </section>

      <section class="wrap cta-band-wrap">
        <div class="cta-band">
          <div>
            <span class="kicker">${t.ctaBandKicker}</span>
            <h2>${t.ctaBandTitle}</h2>
            <p>${t.ctaBandDesc}</p>
          </div>
          <button class="primary large" id="cta-band-btn" type="button">${icon('user')} ${isLoggedIn ? t.ctaBandBtnLogged : t.ctaBandBtn}</button>
        </div>
      </section>
    </main>

    <footer class="site-footer">
      <div class="wrap footer-grid">
        <div class="footer-brand">
          <div class="brand">${logo}<span><strong class="brand-name">${language === 'ar' ? 'وقاية <b>برو</b>' : 'WI9AYAH <b>PRO</b>'}</strong><small class="brand-caption">${t.location}</small></span></div>
          <p>${t.footerTagline}</p>
        </div>
        <div class="footer-col">
          <strong>${t.footerNavTitle}</strong>
          <div class="footer-links">
            <a href="/about" data-nav="/about">${t.about}</a>
            <a href="/faq" data-nav="/faq">${t.faq}</a>
            <a href="/privacy" data-nav="/privacy">${t.privacy}</a>
            <a href="/terms" data-nav="/terms">${t.terms}</a>
          </div>
        </div>
        <div class="footer-col">
          <strong>${t.footerContactTitle}</strong>
          <a class="footer-mail" href="mailto:support@wi9ayah.pro" dir="ltr">support@wi9ayah.pro</a>
          <small class="footer-credit">${t.footer}</small>
        </div>
      </div>
    </footer>`;

  document.querySelector('#art-label')!.textContent = `${t.artLabel} · ${t.artCaption}`;
  document.querySelectorAll<HTMLAnchorElement>('[data-nav]').forEach(a =>
    a.addEventListener('click', e => {
      e.preventDefault();
      navigatePath(a.dataset.nav || '/');
    })
  );
  document.querySelector('#language')!.addEventListener('click', () => {
    language = language === 'ar' ? 'en' : 'ar';
    render();
  });
  document.querySelector('#header-account')!.addEventListener('click', () => navigate('account'));
  document.querySelector('#hero-account')!.addEventListener('click', () => navigate('account'));
  document.querySelector('#cta-band-btn')!.addEventListener('click', () => navigate('account'));
  document.querySelector('#qa-track')!.addEventListener('click', () => scrollToSection('track'));
  document.querySelector('#qa-support')!.addEventListener('click', () => {
    pendingAccountTab = 'support';
    navigate('account');
  });
  document.querySelector('#qa-faq')!.addEventListener('click', () => navigatePath('/faq'));
  document.querySelectorAll<HTMLButtonElement>('[data-start]').forEach(b =>
    b.addEventListener('click', () => void beginRequestFlow())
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
      codeSpan.className = 'req-code-sm';
      codeSpan.textContent = res.code;
      top.append(statusBadge, codeSpan);

      const meta = document.createElement('div');
      meta.className = 'result-meta';
      const counts = document.createElement('small');
      counts.textContent = `${t.filesCount}: ${res.filesCount ?? 0} · ${t.additionsCount}: ${res.additionsCount ?? 0} · ${t.deliverablesCount}: ${res.deliverablesCount ?? 0}`;
      meta.append(counts);
      if (res.activeWaitUntil) {
        const waitEl = document.createElement('small');
        waitEl.textContent = `${t.waitUntilLabel}: ${formatDateTime(res.activeWaitUntil)}`;
        meta.append(waitEl);
      }
      if (res.expiresAt) {
        const expEl = document.createElement('small');
        expEl.textContent = `${t.expiresLabel}: ${formatDateTime(res.expiresAt)}`;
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

function openWizard() {
  const dialog = ensureDialogMounted();
  drawWizard();
  if (!dialog.open) dialog.showModal();
}

function drawWizard(initialError = '') {
  const t = copy[language];
  const dialog = ensureDialogMounted();
  const total = mode === 'addition' ? 1 : 2;
  let body = '';

  if (mode === 'addition' || step === 0) {
    body = `<label class="upload">${icon('file')} <strong>${t.upload}</strong><small>${t.formats}</small><input id="files" type="file" multiple accept=".pdf,.doc,.docx"/></label>
      <div id="file-list" class="file-list"></div><label>${t.paste}<textarea id="text" rows="5" maxlength="50000"></textarea></label>`;
  } else {
    body = `<div class="service-fixed-note"><strong>${t.freeOption}</strong><small>${t.paidSoonNote}</small></div>
      <label class="check"><input id="consent" type="checkbox" required/><span>${t.consent}</span></label>
      <input class="hp-field" id="website" name="website" type="text" tabindex="-1" autocomplete="off" aria-hidden="true" />`;
  }

  dialog.innerHTML = `<div class="sheet-handle" aria-hidden="true"></div><div class="dialog-inner"><div class="dialog-top"><span class="kicker">WI9AYAH PRO</span><button class="icon-button" id="close" type="button" aria-label="${t.close}">${icon('close')}</button></div>
    <h2>${mode === 'addition' ? t.addTitle : t.start}</h2>
    ${mode === 'request'
      ? `<div class="progress-label">${t.step} ${step + 1} ${t.of} ${total}</div><div class="progress">${Array.from({ length: total }, (_, i) => `<span class="${i <= step ? 'filled' : ''}"></span>`).join('')}</div>`
      : `<p class="dialog-subtitle">${t.addNotice}</p>`}
    <form id="wizard-form" novalidate>${body}<p id="error" class="error" role="alert"></p><div class="dialog-actions">
    ${step > 0 && mode === 'request' ? `<button type="button" class="secondary" id="back">${t.back}</button>` : ''}
    <button class="primary" type="submit">${mode === 'addition' ? t.addSend : step === 1 ? t.send : t.next} ${icon('arrow')}</button></div></form>
    <p class="demo-note">${t.retentionNote}</p></div>`;

  const errorEl = dialog.querySelector<HTMLElement>('#error')!;
  if (initialError) errorEl.textContent = initialError;

  for (const field of ['text', 'website'] as const) {
    const input = dialog.querySelector<HTMLInputElement | HTMLTextAreaElement>(`#${field}`);
    if (input) {
      input.value = draft[field];
      input.addEventListener('input', () => {
        draft[field] = input.value;
      });
    }
  }

  const filesInput = dialog.querySelector<HTMLInputElement>('#files');
  function showFiles() {
    const list = dialog.querySelector<HTMLElement>('#file-list');
    if (!list) return;
    list.replaceChildren();
    draft.files.forEach((file, idx) => {
      const chip = document.createElement('div');
      chip.className = 'file-chip';
      const label = document.createElement('span');
      label.textContent = `${file.name} (${formatBytes(file.size)})`;
      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'chip-remove';
      removeBtn.setAttribute('aria-label', `${t.remove} ${file.name}`);
      removeBtn.textContent = '×';
      removeBtn.addEventListener('click', () => {
        draft.files.splice(idx, 1);
        errorEl.textContent = '';
        showFiles();
      });
      chip.append(label, removeBtn);
      list.append(chip);
    });
  }

  if (filesInput) {
    showFiles();
    filesInput.addEventListener('change', () => {
      const picked = Array.from(filesInput.files || []);
      const combined = [...draft.files, ...picked];
      const fileError = validateSelectedFiles(combined, language);
      if (fileError) errorEl.textContent = fileError;
      else {
        errorEl.textContent = '';
        draft.files = combined;
      }
      filesInput.value = '';
      showFiles();
    });
  }

  dialog.querySelector('#close')!.addEventListener('click', () => {
    if (!submitting) dialog.close();
  });
  dialog.querySelector('#back')?.addEventListener('click', () => {
    if (!submitting) {
      step--;
      drawWizard();
    }
  });

  dialog.querySelector('#wizard-form')!.addEventListener('submit', async e => {
    e.preventDefault();
    if (submitting) return;
    errorEl.textContent = '';

    if (mode === 'addition' || step === 0) {
      if (!draft.files.length && !draft.text.trim()) {
        errorEl.textContent = t.needContent;
        return;
      }
      const fileError = validateSelectedFiles(draft.files, language);
      if (fileError) {
        errorEl.textContent = fileError;
        return;
      }
      if (mode === 'request') {
        step++;
        drawWizard();
        return;
      }
    }

    if (mode === 'request' && step === 1) {
      const consentEl = dialog.querySelector<HTMLInputElement>('#consent');
      if (!consentEl?.checked) {
        errorEl.textContent = getApiErrorMessage('consent_required', language);
        return;
      }
    }

    await syncSessionToken();
    if (!currentAccessToken) {
      dialog.close();
      pendingAuthNotice = t.authGateNotice;
      navigate('account');
      return;
    }

    submitting = true;
    const setPhase = renderProcessing();

    try {
      if (mode === 'addition') {
        const res = await submitAdditionFlow(
          currentAccessToken,
          { code: activeTrackingCode, text: draft.text.trim(), website: draft.website, files: draft.files },
          setPhase
        );
        showAdditionSuccess(res);
      } else {
        const res = await submitRequestFlow(
          currentAccessToken,
          { text: draft.text.trim(), consent: true, lang: language, website: draft.website, files: draft.files },
          setPhase
        );
        showSuccess(res);
      }
    } catch (err) {
      const code = err instanceof ApiError ? err.code : 'service_error';
      const file = err instanceof ApiError ? err.file : undefined;
      drawWizard(getApiErrorMessage(code, language, file));
    } finally {
      submitting = false;
    }
  });
}

function renderProcessing(): (phaseIndex: 0 | 1 | 2) => void {
  const t = copy[language];
  const dialog = ensureDialogMounted();
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  dialog.innerHTML = `<div class="sheet-handle" aria-hidden="true"></div><div class="dialog-inner processing${reduced ? ' reduced' : ''}">
    <div class="processing-art" aria-hidden="true"><span class="processing-orbit"></span>
      <span class="processing-paper">${icon('file')}</span><span class="processing-spark">✦</span></div>
    <div role="status" aria-live="polite"><h2>${t.processing}</h2><p id="processing-phase">${t.phases[0]}</p></div>
    <div class="processing-track" aria-hidden="true"><span id="processing-bar"></span></div>
    <div class="processing-dots" aria-hidden="true"><i class="current"></i><i></i><i></i></div>
  </div>`;

  return (phaseIndex: 0 | 1 | 2) => {
    const label = dialog.querySelector('#processing-phase');
    if (label) label.textContent = t.phases[phaseIndex];
    dialog.querySelectorAll('.processing-dots i').forEach((dot, i) => dot.classList.toggle('current', i <= phaseIndex));
    const bar = dialog.querySelector<HTMLElement>('#processing-bar');
    if (bar) bar.style.width = `${phaseIndex === 0 ? 30 : phaseIndex === 1 ? 68 : 96}%`;
  };
}

function showSuccess(res: SubmitResult) {
  const t = copy[language];
  const dialog = ensureDialogMounted();
  dialog.innerHTML = `<div class="sheet-handle" aria-hidden="true"></div><div class="dialog-inner">
    <span class="success-icon">${icon('check')}</span>
    <h2>${t.success}</h2>
    <p>${t.code}</p>
    <div class="code-box"><strong id="success-code" dir="ltr"></strong><button class="secondary" id="copy" type="button">${t.copy}</button></div>
    <p>${t.deliveryFree}</p>
    <p class="demo-note">${t.expiresLabel}: <span id="success-expiry"></span></p>
    <p id="copy-status" aria-live="polite"></p>
    <div class="dialog-actions">
      <button class="secondary" id="done" type="button">${t.done}</button>
      <button class="primary" id="go-account" type="button">${t.goToAccount}</button>
    </div>
  </div>`;
  dialog.querySelector('#success-code')!.textContent = res.code;
  dialog.querySelector('#success-expiry')!.textContent = formatDateTime(res.expiresAt);
  dialog.querySelector('#done')!.addEventListener('click', () => {
    dialog.close();
    if (getRoute() === 'account') render();
  });
  dialog.querySelector('#go-account')!.addEventListener('click', () => {
    dialog.close();
    pendingAccountTab = 'requests';
    navigate('account');
  });
  dialog.querySelector('#copy')!.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(res.code);
      dialog.querySelector('#copy-status')!.textContent = t.copied;
    } catch {
      dialog.querySelector('#copy-status')!.textContent = t.copyFail;
    }
  });
}

function showAdditionSuccess(res: SubmitResult) {
  const t = copy[language];
  const dialog = ensureDialogMounted();
  dialog.innerHTML = `<div class="sheet-handle" aria-hidden="true"></div><div class="dialog-inner">
    <span class="success-icon">${icon('check')}</span>
    <h2>${t.added}</h2>
    <p>${t.addNotice}</p>
    <p class="demo-note" id="add-wait"></p>
    <button class="primary" id="done" type="button">${t.done}</button>
  </div>`;
  if (res.waitUntil) {
    dialog.querySelector('#add-wait')!.textContent = `${t.waitUntilLabel}: ${formatDateTime(res.waitUntil)}`;
  }
  dialog.querySelector('#done')!.addEventListener('click', () => {
    dialog.close();
    if (getRoute() === 'account') render();
  });
}

window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });
window.addEventListener('popstate', () => { render(); window.scrollTo(0, 0); });

// Initialize session first so header accurately displays Sign in vs My account
void syncSessionToken().finally(() => render());
