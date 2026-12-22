import './style.css';
import { clearAccountPolling, renderAccount } from './account';
import { renderAdmin } from './admin';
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
    start: 'ابدأ طلبك',
    eyebrow: 'خدمات أكاديمية للطلبة والباحثين',
    title1: 'عملك الأكاديمي،',
    title2: 'بصورة أكثر احترافية.',
    intro: 'نساعدك في تنسيق مستنداتك وإعداد أعمالك الأكاديمية بمساندة نخبة من الأساتذة والباحثين المتخصصين في مصر.',
    free: 'التنسيق المجاني',
    freeDesc: 'أرسل نصك أو ملفك لننسّقه لك خلال 24 ساعة كحد أقصى.',
    paid: 'الخدمات المتقدمة المدفوعة',
    paidDesc: 'طلبات تجهيز مذكرات الماجستير والخدمات الأكاديمية المتقدمة.',
    comingSoon: 'قريباً',
    time: 'خلال 24 ساعة',
    timeDesc: 'قد يصلك الملف قبل الموعد',
    location: 'مصر',
    locationDesc: 'مقر وقاية وفريقها الأكاديمي',
    servicesTitle: 'خدمات تناسب احتياجك',
    servicesIntro: 'المتاح حالياً هو التنسيق المجاني للطلبة. الخدمات المتقدمة ستتوفر قريباً.',
    requestFree: 'اطلب التنسيق المجاني',
    freeTag: 'متاح الآن · للطلبة',
    paidTag: 'قريباً · للباحثين',
    processTitle: 'كيف نعمل',
    processIntro: 'أربع خطوات واضحة عبر حسابك الشخصي.',
    p1: 'أنشئ حسابك فوراً',
    p1d: 'اسمك ولقبك وبريدك وكلمة مرور — دون حاجة لتفعيل البريد.',
    p2: 'ارفع ملفاتك',
    p2d: 'أرفق PDF أو DOC أو DOCX أو الصق النص وأضف ملفات لاحقاً عند الحاجة.',
    p3: 'استلم وتواصل',
    p3d: 'استلم العمل المنجز داخل حسابك وتواصل مع الدعم مباشرة.',
    trackTitle: 'تتبع ملفاتي',
    trackDesc: 'أدخل رقم التتبع لعرض الحالة السريعة، أو افتح حسابك لإضافة ملفات واستلام العمل.',
    trackPlaceholder: 'WIQ-XXXXXX',
    lookup: 'عرض الحالة',
    lookingUp: 'جارٍ البحث...',
    openAccount: 'فتح حسابي لإدارة الطلب',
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
    artLabel: 'مساحة العمل الأكاديمية',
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
    start: 'Start a request',
    eyebrow: 'Academic services for students and researchers',
    title1: 'Your academic work,',
    title2: 'professionally presented.',
    intro: 'We help format documents and prepare academic work with a select team of specialist professors and researchers in Egypt.',
    free: 'Free formatting',
    freeDesc: 'Send your text or file for formatting within 24 hours.',
    paid: 'Paid advanced services',
    paidDesc: 'Master’s thesis preparation and advanced academic services.',
    comingSoon: 'Coming soon',
    time: 'Within 24 hours',
    timeDesc: 'Your file may arrive sooner',
    location: 'Egypt',
    locationDesc: 'Home of WI9AYAH and its academic team',
    servicesTitle: 'Services for your needs',
    servicesIntro: 'Free student formatting is available now. Advanced paid services are coming soon.',
    requestFree: 'Request free formatting',
    freeTag: 'Available · Students',
    paidTag: 'Coming soon · Researchers',
    processTitle: 'How it works',
    processIntro: 'Three simple steps through your personal account.',
    p1: 'Create your account',
    p1d: 'Name, email, and password — instant access, no email verification.',
    p2: 'Upload your files',
    p2d: 'Attach PDF, DOC, or DOCX or paste text, and add files later if needed.',
    p3: 'Receive & chat',
    p3d: 'Download finished files in your account and message support directly.',
    trackTitle: 'Track my files',
    trackDesc: 'Enter your tracking number for a quick status check, or open your account to add files and receive work.',
    trackPlaceholder: 'WIQ-XXXXXX',
    lookup: 'Check status',
    lookingUp: 'Checking...',
    openAccount: 'Open my account',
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
    artLabel: 'Academic workspace',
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
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 20c1.5-4 5-6 8-6s6.5 2 8 6"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c5 5 5 13 0 18-5-5-5-13 0-18z"/>'
};

function icon(name: string) {
  return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${iconPaths[name]}</svg>`;
}

const logo = `<img class="logo-mark" src="${import.meta.env.BASE_URL}wi9ayah-mark.svg" alt="" width="46" height="46"/>`;
const art = `<div class="art" aria-hidden="true">
  <div class="art-grid"></div><div class="art-ring ring-one"></div><div class="art-ring ring-two"></div>
  <svg class="paper-art" viewBox="0 0 420 330" fill="none">
    <g transform="rotate(-12 205 165)"><rect x="91" y="47" width="211" height="251" rx="12" fill="#72a99a"/><rect x="102" y="38" width="211" height="251" rx="12" fill="#b8d5c2"/></g>
    <g transform="rotate(7 215 160)"><path d="M128 32h133l42 42v201a12 12 0 0 1-12 12H128a12 12 0 0 1-12-12V44a12 12 0 0 1 12-12z" fill="#faf7e9"/>
    <path d="M261 32v32a10 10 0 0 0 10 10h32" fill="#d0e2ce"/>
    <rect x="139" y="66" width="68" height="8" rx="4" fill="#287568"/>
    <rect x="139" y="91" width="104" height="5" rx="2.5" fill="#9ab9a8"/>
    <path d="M141 118h137M141 132h137M141 146h112M141 174h137M141 188h137M141 202h91" stroke="#b5cabb" stroke-width="5" stroke-linecap="round"/>
    <rect x="139" y="229" width="61" height="25" rx="6" fill="#dbe9d5"/><path d="m151 241 5 5 10-11" stroke="#287568" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></g>
    <circle cx="313" cy="247" r="28" fill="#e5b86d"/><path d="m301 247 8 8 15-17" stroke="#154e46" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M65 82v18M56 91h18M350 123v12M344 129h12" stroke="#d2e3c7" stroke-width="2" stroke-linecap="round"/>
  </svg><div class="art-label"><span class="art-dot"></span><span id="art-label"></span></div></div>`;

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

function render() {
  const t = copy[language];
  const route = getRoute();
  document.documentElement.lang = language;
  document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
  document.title = `WI9AYAH PRO | ${t.brand}`;

  if (route === 'admin') {
    clearAccountPolling();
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
    setRobotsMeta(true);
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
    setRobotsMeta(false);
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
  setRobotsMeta(false);

  // Public interface contains ZERO links to /admin.
  const isLoggedIn = Boolean(currentAccessToken);
  document.querySelector('#app')!.innerHTML = `
    <header class="header"><div class="header-inner wrap">
      <a class="brand" href="#home" aria-label="WI9AYAH PRO">${logo}<span><strong class="brand-name">${language === 'ar' ? 'وقاية <b>برو</b>' : 'WI9AYAH <b>PRO</b>'}</strong><small class="brand-caption">${language === 'ar' ? 'WI9AYAH PRO' : 'Academic Services'}</small></span></a>
      <nav aria-label="${t.home}"><a class="nav-home" href="#home">${t.home}</a><a href="#services">${t.services}</a><a href="#process">${t.process}</a><a href="#track">${t.track}</a><a href="/about" data-nav="/about">${t.about}</a></nav>
      <div class="header-actions">
        <button class="language" id="language" type="button">${icon('globe')} ${language === 'ar' ? 'English' : 'العربية'}</button>
        <button class="secondary" id="header-account" type="button">${icon('user')} ${isLoggedIn ? t.myAccount : t.signIn}</button>
        <button class="primary header-start" type="button" data-start="free">${t.start}</button>
      </div>
    </div></header>
    <main id="home">
      <section class="hero wrap"><div class="hero-copy"><div class="eyebrow"><span></span>${t.eyebrow}</div>
        <h1>${t.title1}<br/><em>${t.title2}</em></h1><p class="intro">${t.intro}</p>
        <div class="hero-actions"><button class="primary large" type="button" data-start="free">${t.start} ${icon('arrow')}</button><button class="secondary large" id="hero-account" type="button">${icon('user')} ${isLoggedIn ? t.myAccount : t.signIn}</button></div>
      </div>${art}</section>
      <section class="facts wrap" aria-label="${t.services}">
        <div class="fact"><span class="fact-icon">${icon('clock')}</span><span><strong>${t.time}</strong><small>${t.timeDesc}</small></span></div>
        <div class="fact"><span class="fact-icon">${icon('pin')}</span><span><strong>${t.location}</strong><small>${t.locationDesc}</small></span></div>
        <div class="fact"><span class="fact-icon">${icon('layers')}</span><span><strong>WI9AYAH PRO</strong><small>${t.brand}</small></span></div>
      </section>
      <section id="services" class="section wrap"><div class="section-head"><span class="kicker">01 / WI9AYAH</span><h2>${t.servicesTitle}</h2><p>${t.servicesIntro}</p></div>
        <div class="service-grid">
          <article class="service-card"><div class="card-top"><span class="card-icon">${icon('file')}</span><span class="tag success">${t.freeTag}</span></div><h3>${t.free}</h3><p>${t.freeDesc}</p><button class="text-button" type="button" data-start="free">${t.requestFree} ${icon('arrow')}</button></article>
          <article class="service-card service-card-soon"><div class="card-top"><span class="card-icon warm">${icon('layers')}</span><span class="tag warning">${t.paidTag}</span></div><h3>${t.paid}</h3><p>${t.paidDesc}</p><button class="text-button" type="button" disabled>${t.comingSoon}</button></article>
        </div>
      </section>
      <section id="process" class="process-section"><div class="wrap section"><div class="section-head"><span class="kicker">02 / WI9AYAH</span><h2>${t.processTitle}</h2><p>${t.processIntro}</p></div>
        <div class="process-grid">${[[t.p1, t.p1d], [t.p2, t.p2d], [t.p3, t.p3d]].map(([a, b], i) => `<article><span class="number">0${i + 1}</span><h3>${a}</h3><p>${b}</p></article>`).join('')}</div></div>
      </section>
      <section id="track" class="section wrap"><div class="track-panel"><div><span class="kicker">03 / WI9AYAH</span><h2>${t.trackTitle}</h2><p>${t.trackDesc}</p></div>
        <form id="track-form"><div class="track-input"><input id="track-id" placeholder="${t.trackPlaceholder}" aria-label="${t.trackCode}" dir="ltr" maxlength="12" required/><button class="primary" id="track-submit" type="submit">${icon('search')} ${t.lookup}</button></div><div id="track-result" aria-live="polite"></div></form>
      </div></section>
    </main>
    <footer><div class="wrap footer-inner"><span>${t.footer}</span><div class="footer-links"><a href="/about" data-nav="/about">${t.about}</a><a href="/faq" data-nav="/faq">${t.faq}</a><a href="/privacy" data-nav="/privacy">${t.privacy}</a><a href="/terms" data-nav="/terms">${t.terms}</a></div><a href="mailto:support@wi9ayah.pro" dir="ltr">support@wi9ayah.pro</a></div></footer>`;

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
      p.className = 'notice';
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
        p.className = 'notice';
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
      p.className = 'error';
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

  dialog.innerHTML = `<div class="dialog-inner"><div class="dialog-top"><span class="kicker">WI9AYAH PRO</span><button class="icon-button" id="close" type="button" aria-label="${t.close}">${icon('close')}</button></div>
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
  dialog.innerHTML = `<div class="dialog-inner processing${reduced ? ' reduced' : ''}">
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
  dialog.innerHTML = `<div class="dialog-inner">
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
  dialog.innerHTML = `<div class="dialog-inner">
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
