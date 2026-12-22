import './style.css';
import { renderAdmin } from './admin';
import {
  ApiError,
  formatBytes,
  getApiErrorMessage,
  lookupRequest,
  submitAdditionFlow,
  submitRequestFlow,
  validateSelectedFiles,
  type Language,
  type ServiceType,
  type SubmitResult
} from './api';

let language: Language = 'ar';
let step = 0;
let mode: 'request' | 'addition' = 'request';
let activeTrackingCode = '';
let selectedService: ServiceType = 'free';
let draft = { first: '', last: '', email: '', text: '', website: '', files: [] as File[] };
let submitting = false;

const copy = {
  ar: {
    brand: 'وقاية للخدمات الأكاديمية',
    home: 'الرئيسية',
    services: 'الخدمات',
    process: 'كيف نعمل',
    track: 'تتبع ملفاتي',
    start: 'ابدأ طلبك',
    eyebrow: 'خدمات أكاديمية للطلبة والباحثين',
    title1: 'عملك الأكاديمي،',
    title2: 'بصورة أكثر احترافية.',
    intro: 'نساعدك في تنسيق مستنداتك وإعداد أعمالك الأكاديمية بمساندة نخبة من الأساتذة والباحثين المتخصصين في مصر.',
    free: 'التنسيق المجاني',
    freeDesc: 'أرسل نصك أو ملفك لننسّقه لك خلال 24 ساعة كحد أقصى.',
    paid: 'الخدمات المتقدمة المدفوعة',
    paidDesc: 'طلبات تجهيز مذكرات الماجستير والخدمات الأكاديمية المتقدمة.',
    time: 'خلال 24 ساعة',
    timeDesc: 'قد يصلك الملف قبل الموعد',
    location: 'مصر',
    locationDesc: 'مقر وقاية وفريقها الأكاديمي',
    servicesTitle: 'خدمات تناسب احتياجك',
    servicesIntro: 'اختر الخدمة المناسبة وابدأ طلبك بخطوات بسيطة.',
    requestFree: 'اطلب التنسيق المجاني',
    requestPaid: 'اطلب خدمة متقدمة',
    freeTag: 'للطلبة',
    paidTag: 'للباحثين',
    processTitle: 'كيف نعمل',
    processIntro: 'ثلاث خطوات واضحة من تقديم الطلب إلى استلام العمل.',
    p1: 'أرسل طلبك',
    p1d: 'أدخل بياناتك وأرفق الملف أو الصق النص.',
    p2: 'تجهيز الطلب',
    p2d: 'يُنسّق العمل وفق الخدمة التي اخترتها.',
    p3: 'استلم عبر بريدك',
    p3d: 'المدة المستهدفة للخدمة المجانية حتى 24 ساعة.',
    trackTitle: 'تتبع ملفاتي',
    trackDesc: 'أدخل رقم التتبع للاطلاع على حالة طلبك أو إضافة ملف جديد من أي جهاز.',
    trackPlaceholder: 'WIQ-XXXXXX',
    lookup: 'عرض الطلب',
    lookingUp: 'جارٍ البحث...',
    footer: 'من تطوير وقاية | Developed by WI9AYAH',
    retentionNote: 'تُحذف البيانات والملفات تلقائياً من أنظمتنا بعد 48 ساعة من إنشاء الطلب.',
    step: 'الخطوة',
    of: 'من',
    first: 'الاسم',
    last: 'اللقب',
    email: 'البريد الإلكتروني للاستلام',
    upload: 'اختر ملفاً أو عدة ملفات',
    formats: 'PDF أو DOC أو DOCX · حتى 10 ميجابايت للملف (18 ميجابايت إجمالي)',
    paste: 'أو الصق النص هنا',
    service: 'نوع الخدمة',
    freeOption: 'تنسيق مجاني للطلبة',
    paidOption: 'خدمة متقدمة / تجهيز مذكرات الماجستير',
    consent: 'أفهم وأوافق على أن سياسة الخدمة تنص على حذف الملفات والبيانات خلال 48 ساعة.',
    next: 'التالي',
    back: 'السابق',
    send: 'تأكيد الطلب',
    close: 'إغلاق',
    success: 'تم استلام طلبك بنجاح',
    code: 'رقم التتبع',
    copy: 'نسخ الرقم',
    copied: 'تم النسخ',
    deliveryFree: 'المدة المستهدفة للتنسيق المجاني تصل إلى 24 ساعة، وقد يصلك العمل قبل ذلك.',
    deliveryPaid: 'سيتم التواصل معك عبر بريدك الإلكتروني لتحديد تفاصيل الخدمة المتقدمة وموعدها.',
    mailWarn: 'تم حفظ طلبك برقم المتابعة أعلاه بنجاح، لكن تعذر إرسال الإشعار البريدي الفوري حالياً. احتفظ برقم التتبع أو تواصل معنا عبر support@wi9ayah.pro.',
    done: 'تم',
    missing: 'يرجى إكمال الحقول المطلوبة.',
    invalidEmail: 'يرجى إدخال بريد إلكتروني صحيح.',
    needContent: 'أرفق ملفاً أو ألصق نصاً للمتابعة.',
    notFound: 'لم نعثر على طلب نشط بهذا الرقم. تأكد من الرقم أو أن مدة الاحتفاظ (48 ساعة) لم تنتهِ.',
    inProgress: 'قيد التنفيذ',
    completed: 'مكتمل',
    cancelled: 'ملغى',
    add: 'إضافة شيء للملف',
    addTitle: 'إضافة إلى الطلب',
    addNotice: 'تدخل الإضافة الجديدة دورة انتظار تصل إلى 24 ساعة.',
    addSend: 'إرسال الإضافة',
    added: 'تم إرسال الإضافة بنجاح',
    addMailWarn: 'تم حفظ إضافتك وربطها بطلبك، لكن تعذر إرسال الإشعار البريدي الفوري حالياً.',
    trackCode: 'رقم التتبع',
    artLabel: 'مساحة العمل الأكاديمية',
    artCaption: 'تنسيق • مراجعة • إعداد',
    remove: 'إزالة',
    processing: 'جارٍ إرسال طلبك',
    phases: ['تجهيز الطلب', 'رفع المرفقات بأمان', 'تأكيد الاستلام'],
    copyFail: 'تعذر النسخ. يمكنك تحديد الرقم ونسخه يدوياً.',
    additionsCount: 'الإضافات',
    waitUntilLabel: 'فترة انتظار الإضافة حتى',
    expiresLabel: 'الحذف التلقائي بعد 48 ساعة في',
    filesCount: 'الملفات'
  },
  en: {
    brand: 'WI9AYAH Academic Services',
    home: 'Home',
    services: 'Services',
    process: 'How it works',
    track: 'Track my files',
    start: 'Start a request',
    eyebrow: 'Academic services for students and researchers',
    title1: 'Your academic work,',
    title2: 'professionally presented.',
    intro: 'We help format documents and prepare academic work with a select team of specialist professors and researchers in Egypt.',
    free: 'Free formatting',
    freeDesc: 'Send your text or file for formatting within 24 hours.',
    paid: 'Paid advanced services',
    paidDesc: 'Master’s thesis preparation and advanced academic services.',
    time: 'Within 24 hours',
    timeDesc: 'Your file may arrive sooner',
    location: 'Egypt',
    locationDesc: 'Home of WI9AYAH and its academic team',
    servicesTitle: 'Services for your needs',
    servicesIntro: 'Choose a service and start your request in a few steps.',
    requestFree: 'Request free formatting',
    requestPaid: 'Request an advanced service',
    freeTag: 'For students',
    paidTag: 'For researchers',
    processTitle: 'How it works',
    processIntro: 'Three clear steps from submission to delivery.',
    p1: 'Send your request',
    p1d: 'Enter your details and attach a file or paste your text.',
    p2: 'Prepare the work',
    p2d: 'Your work is prepared for the selected service.',
    p3: 'Receive by email',
    p3d: 'Free formatting has a target turnaround of up to 24 hours.',
    trackTitle: 'Track my files',
    trackDesc: 'Enter your tracking number to view your request or add a file from any device.',
    trackPlaceholder: 'WIQ-XXXXXX',
    lookup: 'View request',
    lookingUp: 'Checking...',
    footer: 'من تطوير وقاية | Developed by WI9AYAH',
    retentionNote: 'Submitted data and files are scheduled for automatic deletion 48 hours after request creation.',
    step: 'Step',
    of: 'of',
    first: 'First name',
    last: 'Last name',
    email: 'Delivery email address',
    upload: 'Choose a file or files',
    formats: 'PDF, DOC or DOCX · Up to 10 MB per file (18 MB total)',
    paste: 'Or paste your text here',
    service: 'Service type',
    freeOption: 'Free student formatting',
    paidOption: 'Advanced service / master’s thesis preparation',
    consent: 'I understand and agree that the service policy deletes files and data within 48 hours.',
    next: 'Next',
    back: 'Previous',
    send: 'Confirm request',
    close: 'Close',
    success: 'Your request has been received',
    code: 'Tracking number',
    copy: 'Copy number',
    copied: 'Copied',
    deliveryFree: 'Free formatting has a target turnaround of up to 24 hours, and may arrive sooner.',
    deliveryPaid: 'We will follow up by email with the details and schedule for your advanced service.',
    mailWarn: 'Your request is safely saved under the tracking number above, but instant email notification is temporarily delayed. Keep your code or email support@wi9ayah.pro.',
    done: 'Done',
    missing: 'Please complete the required fields.',
    invalidEmail: 'Please enter a valid email address.',
    needContent: 'Attach a file or paste text to continue.',
    notFound: 'No active request was found with that number. Check the code or note that 48-hour retention may have expired.',
    inProgress: 'In progress',
    completed: 'Completed',
    cancelled: 'Cancelled',
    add: 'Add to this request',
    addTitle: 'Add to request',
    addNotice: 'A new addition enters a waiting period of up to 24 hours.',
    addSend: 'Submit addition',
    added: 'Addition submitted successfully',
    addMailWarn: 'Your addition is saved and linked to your request, but instant email notification is temporarily delayed.',
    trackCode: 'Tracking number',
    artLabel: 'Academic workspace',
    artCaption: 'Format · Review · Prepare',
    remove: 'Remove',
    processing: 'Submitting your request',
    phases: ['Preparing request', 'Uploading files securely', 'Confirming receipt'],
    copyFail: 'Copy unavailable. Select and copy the number manually.',
    additionsCount: 'Additions',
    waitUntilLabel: 'Addition wait window until',
    expiresLabel: 'Scheduled 48h deletion',
    filesCount: 'Files'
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

function isAdminRoute(): boolean {
  const path = location.pathname.replace(/\/+$/, '');
  return path === '/admin' || location.hash === '#admin';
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

function render() {
  const t = copy[language];
  document.documentElement.lang = language;
  document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
  document.title = `WI9AYAH PRO | ${t.brand}`;

  if (isAdminRoute()) {
    setRobotsMeta(true);
    void renderAdmin(
      document.querySelector<HTMLElement>('#app')!,
      language,
      logo,
      () => {
        language = language === 'ar' ? 'en' : 'ar';
        render();
      },
      () => {
        if (location.pathname.replace(/\/+$/, '') === '/admin') {
          history.pushState(null, '', '/');
        } else {
          location.hash = '#home';
        }
        render();
        window.scrollTo(0, 0);
      }
    );
    return;
  }

  setRobotsMeta(false);

  // Public interface contains ZERO links to the admin panel.
  document.querySelector('#app')!.innerHTML = `
    <header class="header"><div class="header-inner wrap">
      <a class="brand" href="#home" aria-label="WI9AYAH PRO">${logo}<span><strong class="brand-name">${language === 'ar' ? 'وقاية <b>برو</b>' : 'WI9AYAH <b>PRO</b>'}</strong><small class="brand-caption">${language === 'ar' ? 'WI9AYAH PRO' : 'Academic Services'}</small></span></a>
      <nav aria-label="${t.home}"><a class="nav-home" href="#home">${t.home}</a><a href="#services">${t.services}</a><a href="#process">${t.process}</a><a href="#track">${t.track}</a></nav>
      <div class="header-actions"><button class="language" id="language" type="button">${icon('globe')} ${language === 'ar' ? 'English' : 'العربية'}</button><button class="primary header-start" type="button" data-start="free">${t.start}</button></div>
    </div></header>
    <main id="home">
      <section class="hero wrap"><div class="hero-copy"><div class="eyebrow"><span></span>${t.eyebrow}</div>
        <h1>${t.title1}<br/><em>${t.title2}</em></h1><p class="intro">${t.intro}</p>
        <div class="hero-actions"><button class="primary large" type="button" data-start="free">${t.start} ${icon('arrow')}</button><a class="secondary large" href="#track">${icon('search')} ${t.track}</a></div>
      </div>${art}</section>
      <section class="facts wrap" aria-label="${t.services}">
        <div class="fact"><span class="fact-icon">${icon('clock')}</span><span><strong>${t.time}</strong><small>${t.timeDesc}</small></span></div>
        <div class="fact"><span class="fact-icon">${icon('pin')}</span><span><strong>${t.location}</strong><small>${t.locationDesc}</small></span></div>
        <div class="fact"><span class="fact-icon">${icon('layers')}</span><span><strong>WI9AYAH PRO</strong><small>${t.brand}</small></span></div>
      </section>
      <section id="services" class="section wrap"><div class="section-head"><span class="kicker">01 / WI9AYAH</span><h2>${t.servicesTitle}</h2><p>${t.servicesIntro}</p></div>
        <div class="service-grid">
          <article class="service-card"><div class="card-top"><span class="card-icon">${icon('file')}</span><span class="tag">${t.freeTag}</span></div><h3>${t.free}</h3><p>${t.freeDesc}</p><button class="text-button" type="button" data-start="free">${t.requestFree} ${icon('arrow')}</button></article>
          <article class="service-card"><div class="card-top"><span class="card-icon warm">${icon('layers')}</span><span class="tag">${t.paidTag}</span></div><h3>${t.paid}</h3><p>${t.paidDesc}</p><button class="text-button" type="button" data-start="paid">${t.requestPaid} ${icon('arrow')}</button></article>
        </div>
      </section>
      <section id="process" class="process-section"><div class="wrap section"><div class="section-head"><span class="kicker">02 / WI9AYAH</span><h2>${t.processTitle}</h2><p>${t.processIntro}</p></div>
        <div class="process-grid">${[[t.p1, t.p1d], [t.p2, t.p2d], [t.p3, t.p3d]].map(([a, b], i) => `<article><span class="number">0${i + 1}</span><h3>${a}</h3><p>${b}</p></article>`).join('')}</div></div>
      </section>
      <section id="track" class="section wrap"><div class="track-panel"><div><span class="kicker">03 / WI9AYAH</span><h2>${t.trackTitle}</h2><p>${t.trackDesc}</p></div>
        <form id="track-form"><div class="track-input"><input id="track-id" placeholder="${t.trackPlaceholder}" aria-label="${t.trackCode}" dir="ltr" maxlength="12" required/><button class="primary" id="track-submit" type="submit">${icon('search')} ${t.lookup}</button></div><div id="track-result" aria-live="polite"></div></form>
      </div></section>
    </main>
    <footer><div class="wrap footer-inner"><span>${t.footer}</span><a href="mailto:support@wi9ayah.pro" dir="ltr">support@wi9ayah.pro</a></div></footer>
    <dialog id="wizard" aria-label="${t.start}"></dialog>`;

  document.querySelector('#art-label')!.textContent = `${t.artLabel} · ${t.artCaption}`;
  document.querySelector('#language')!.addEventListener('click', () => {
    language = language === 'ar' ? 'en' : 'ar';
    render();
  });
  document.querySelectorAll<HTMLButtonElement>('[data-start]').forEach(b =>
    b.addEventListener('click', () => startRequest((b.dataset.start === 'paid' ? 'paid' : 'free')))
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
      statusBadge.className = 'tag success';
      statusBadge.textContent =
        res.status === 'completed' ? t.completed : res.status === 'cancelled' ? t.cancelled : t.inProgress;
      const codeSpan = document.createElement('span');
      codeSpan.dir = 'ltr';
      codeSpan.textContent = res.code;
      top.append(statusBadge, codeSpan);

      const meta = document.createElement('div');
      meta.className = 'result-meta';
      const counts = document.createElement('small');
      counts.textContent = `${t.filesCount}: ${res.filesCount ?? 0} · ${t.additionsCount}: ${res.additionsCount ?? 0}`;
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

      const addBtn = document.createElement('button');
      addBtn.className = 'secondary';
      addBtn.type = 'button';
      addBtn.textContent = t.add;
      addBtn.addEventListener('click', () => {
        activeTrackingCode = res.code!;
        mode = 'addition';
        step = 0;
        draft = { first: '', last: '', email: '', text: '', website: '', files: [] };
        openWizard();
      });

      box.append(top, meta, addBtn);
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

function startRequest(service: ServiceType) {
  mode = 'request';
  step = 0;
  selectedService = service;
  draft = { first: '', last: '', email: '', text: '', website: '', files: [] };
  openWizard();
}

function openWizard() {
  drawWizard();
  const dialog = document.querySelector<HTMLDialogElement>('#wizard')!;
  if (!dialog.open) dialog.showModal();
}

function drawWizard(initialError = '') {
  const t = copy[language];
  const dialog = document.querySelector<HTMLDialogElement>('#wizard')!;
  const total = mode === 'addition' ? 1 : 4;
  let body = '';
  if (mode === 'addition' || step === 2) {
    body = `<label class="upload">${icon('file')} <strong>${t.upload}</strong><small>${t.formats}</small><input id="files" type="file" multiple accept=".pdf,.doc,.docx"/></label>
      <div id="file-list" class="file-list"></div><label>${t.paste}<textarea id="text" rows="5" maxlength="50000"></textarea></label>`;
  } else if (step === 0) {
    body = `<label>${t.first}<input id="first" autocomplete="given-name" maxlength="100" required/></label><label>${t.last}<input id="last" autocomplete="family-name" maxlength="100" required/></label>`;
  } else if (step === 1) {
    body = `<label>${t.email}<input id="email" type="email" autocomplete="email" dir="ltr" maxlength="254" required/></label>`;
  } else {
    body = `<label>${t.service}<select id="service"><option value="free">${t.freeOption}</option><option value="paid">${t.paidOption}</option></select></label>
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
    <button class="primary" type="submit">${mode === 'addition' ? t.addSend : step === 3 ? t.send : t.next} ${icon('arrow')}</button></div></form>
    <p class="demo-note">${t.retentionNote}</p></div>`;

  const errorEl = dialog.querySelector<HTMLElement>('#error')!;
  if (initialError) errorEl.textContent = initialError;

  for (const field of ['first', 'last', 'email', 'text', 'website'] as const) {
    const input = dialog.querySelector<HTMLInputElement | HTMLTextAreaElement>(`#${field}`);
    if (input) {
      input.value = draft[field];
      input.addEventListener('input', () => {
        draft[field] = input.value;
      });
    }
  }

  const service = dialog.querySelector<HTMLSelectElement>('#service');
  if (service) {
    service.value = selectedService;
    service.addEventListener('change', () => {
      selectedService = service.value === 'paid' ? 'paid' : 'free';
    });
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
      if (fileError) {
        errorEl.textContent = fileError;
      } else {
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

    if (mode === 'request' && step === 0) {
      if (!draft.first.trim() || !draft.last.trim()) {
        errorEl.textContent = t.missing;
        return;
      }
      step++;
      drawWizard();
      return;
    }

    if (mode === 'request' && step === 1) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(draft.email.trim())) {
        errorEl.textContent = t.invalidEmail;
        return;
      }
      step++;
      drawWizard();
      return;
    }

    if (mode === 'addition' || step === 2) {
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

    if (mode === 'request' && step === 3) {
      const consentEl = dialog.querySelector<HTMLInputElement>('#consent');
      if (!consentEl?.checked) {
        errorEl.textContent = getApiErrorMessage('consent_required', language);
        return;
      }
    }

    submitting = true;
    const setPhase = renderProcessing();

    try {
      if (mode === 'addition') {
        const res = await submitAdditionFlow(
          {
            code: activeTrackingCode,
            text: draft.text.trim(),
            website: draft.website,
            files: draft.files
          },
          setPhase
        );
        showAdditionSuccess(res);
      } else {
        const res = await submitRequestFlow(
          {
            first: draft.first.trim(),
            last: draft.last.trim(),
            email: draft.email.trim(),
            text: draft.text.trim(),
            service: selectedService,
            consent: true,
            lang: language,
            website: draft.website,
            files: draft.files
          },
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
  const dialog = document.querySelector<HTMLDialogElement>('#wizard')!;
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
  const dialog = document.querySelector<HTMLDialogElement>('#wizard')!;
  dialog.innerHTML = `<div class="dialog-inner">
    <span class="success-icon">${icon('check')}</span>
    <h2>${t.success}</h2>
    <p>${t.code}</p>
    <div class="code-box"><strong id="success-code" dir="ltr"></strong><button class="secondary" id="copy" type="button">${t.copy}</button></div>
    <p>${selectedService === 'paid' ? t.deliveryPaid : t.deliveryFree}</p>
    <p class="demo-note">${t.expiresLabel}: <span id="success-expiry"></span></p>
    <p id="mail-warning" class="notice hidden"></p>
    <p id="copy-status" aria-live="polite"></p>
    <button class="primary" id="done" type="button">${t.done}</button>
  </div>`;
  dialog.querySelector('#success-code')!.textContent = res.code;
  dialog.querySelector('#success-expiry')!.textContent = formatDateTime(res.expiresAt);
  if (res.notification === 'failed') {
    const warn = dialog.querySelector('#mail-warning')!;
    warn.textContent = t.mailWarn;
    warn.classList.remove('hidden');
  }
  dialog.querySelector('#done')!.addEventListener('click', () => dialog.close());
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
  const dialog = document.querySelector<HTMLDialogElement>('#wizard')!;
  dialog.innerHTML = `<div class="dialog-inner">
    <span class="success-icon">${icon('check')}</span>
    <h2>${t.added}</h2>
    <p>${t.addNotice}</p>
    <p class="demo-note" id="add-wait"></p>
    <p id="add-mail-warning" class="notice hidden"></p>
    <button class="primary" id="done" type="button">${t.done}</button>
  </div>`;
  if (res.waitUntil) {
    dialog.querySelector('#add-wait')!.textContent = `${t.waitUntilLabel}: ${formatDateTime(res.waitUntil)}`;
  }
  if (res.notification === 'failed') {
    const warn = dialog.querySelector('#add-mail-warning')!;
    warn.textContent = t.addMailWarn;
    warn.classList.remove('hidden');
  }
  dialog.querySelector('#done')!.addEventListener('click', () => dialog.close());
}

let lastAdminState = isAdminRoute();
function syncRoute() {
  const next = isAdminRoute();
  if (next !== lastAdminState) {
    lastAdminState = next;
    render();
    window.scrollTo(0, 0);
  }
}
window.addEventListener('hashchange', syncRoute);
window.addEventListener('popstate', syncRoute);
render();
