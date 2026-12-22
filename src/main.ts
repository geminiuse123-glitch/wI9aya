import './style.css';
import { renderAdmin, type RequestRecord } from './admin';
import { supabase } from './supabase';

type Language = 'ar' | 'en';
let language: Language = 'ar';
const records = new Map<string, RequestRecord>();
let step = 0;
let mode: 'request' | 'addition' = 'request';
let activeRecord: RequestRecord | undefined;
let selectedService = 'free';
let draft = { first: '', last: '', email: '', text: '', files: [] as File[] };

const copy = {
  ar: {
    brand: 'وقاية للخدمات الأكاديمية', home: 'الرئيسية', services: 'الخدمات', process: 'كيف نعمل', track: 'تتبع ملفاتي',
    start: 'ابدأ طلبك', eyebrow: 'خدمات أكاديمية للطلبة والباحثين', title1: 'عملك الأكاديمي،', title2: 'بصورة أكثر احترافية.',
    intro: 'نساعدك في تنسيق مستنداتك وإعداد أعمالك الأكاديمية بمساندة نخبة من الأساتذة والباحثين المتخصصين في مصر.',
    free: 'التنسيق المجاني', freeDesc: 'أرسل نصك أو ملفك لننسّقه لك خلال 24 ساعة كحد أقصى.',
    paid: 'الخدمات المتقدمة المدفوعة', paidDesc: 'طلبات تجهيز مذكرات الماجستير والخدمات الأكاديمية المتقدمة.',
    time: 'خلال 24 ساعة', timeDesc: 'قد يصلك الملف قبل الموعد', location: 'مصر', locationDesc: 'مقر وقاية وفريقها الأكاديمي',
    servicesTitle: 'خدمات تناسب احتياجك', servicesIntro: 'اختر الخدمة المناسبة وابدأ طلبك بخطوات بسيطة.',
    requestFree: 'اطلب التنسيق المجاني', requestPaid: 'اطلب خدمة متقدمة', freeTag: 'للطلبة', paidTag: 'للباحثين',
    processTitle: 'كيف نعمل', processIntro: 'ثلاث خطوات واضحة من تقديم الطلب إلى استلام العمل.',
    p1: 'أرسل طلبك', p1d: 'أدخل بياناتك وأرفق الملف أو الصق النص.', p2: 'تجهيز الطلب', p2d: 'يُنسّق العمل وفق الخدمة التي اخترتها.',
    p3: 'استلم عبر بريدك', p3d: 'المدة المستهدفة للخدمة المجانية حتى 24 ساعة.',
    trackTitle: 'تتبع ملفاتي', trackDesc: 'أدخل رقم التتبع للاطلاع على حالة طلبك أو إضافة ملف جديد.',
    trackPlaceholder: 'WIQ-XXXXXX', lookup: 'عرض الطلب', support: 'للتواصل', footer: 'من تطوير وقاية | Developed by WI9AYAH',
    demo: 'نسخة معاينة محلية. لا ترسل الطلبات فعلياً، وتبقى بياناتها متاحة خلال جلسة الصفحة فقط.',
    step: 'الخطوة', of: 'من', first: 'الاسم', last: 'اللقب', email: 'البريد الإلكتروني للاستلام',
    upload: 'اختر ملفاً', formats: 'PDF أو DOC أو DOCX', paste: 'أو الصق النص هنا', service: 'نوع الخدمة',
    freeOption: 'تنسيق مجاني للطلبة', paidOption: 'خدمة متقدمة / تجهيز مذكرات الماجستير',
    consent: 'أفهم أن سياسة الخدمة تنص على حذف الملفات والبيانات خلال 48 ساعة.', next: 'التالي', back: 'السابق',
    send: 'تأكيد الطلب', close: 'إغلاق', success: 'تم تسجيل الطلب في المعاينة', code: 'رقم التتبع', copy: 'نسخ الرقم',
    copied: 'تم النسخ', delivery: 'المدة المستهدفة للتنسيق المجاني تصل إلى 24 ساعة.', done: 'تم',
    missing: 'يرجى إكمال الحقول المطلوبة.', needContent: 'أرفق ملفاً أو ألصق نصاً للمتابعة.',
    notFound: 'لم نعثر على طلب بهذا الرقم في جلسة المعاينة الحالية.', pending: 'قيد التنفيذ',
    add: 'إضافة شيء للملف', addTitle: 'إضافة إلى الطلب', addNotice: 'تدخل الإضافة الجديدة دورة انتظار تصل إلى 24 ساعة.',
    addSend: 'تسجيل الإضافة', added: 'تم تسجيل الإضافة في المعاينة.', trackCode: 'رقم التتبع',
    artLabel: 'مساحة العمل الأكاديمية', artCaption: 'تنسيق • مراجعة • إعداد', files: 'الملفات المختارة',
    processing: 'تجهيز معاينة الطلب', phases: ['تجهيز معاينة الملف', 'ترتيب تفاصيل الطلب', 'إتمام المعاينة'],
    copyFail: 'تعذر النسخ. يمكنك تحديد الرقم ونسخه.'
  },
  en: {
    brand: 'WI9AYAH Academic Services', home: 'Home', services: 'Services', process: 'How it works', track: 'Track my files',
    start: 'Start a request', eyebrow: 'Academic services for students and researchers', title1: 'Your academic work,', title2: 'professionally presented.',
    intro: 'We help format documents and prepare academic work with a select team of specialist professors and researchers in Egypt.',
    free: 'Free formatting', freeDesc: 'Send your text or file for formatting within 24 hours.',
    paid: 'Paid advanced services', paidDesc: 'Master’s thesis preparation and advanced academic services.',
    time: 'Within 24 hours', timeDesc: 'Your file may arrive sooner', location: 'Egypt', locationDesc: 'Home of WI9AYAH and its academic team',
    servicesTitle: 'Services for your needs', servicesIntro: 'Choose a service and start your request in a few steps.',
    requestFree: 'Request free formatting', requestPaid: 'Request an advanced service', freeTag: 'For students', paidTag: 'For researchers',
    processTitle: 'How it works', processIntro: 'Three clear steps from submission to delivery.',
    p1: 'Send your request', p1d: 'Enter your details and attach a file or paste your text.', p2: 'Prepare the work', p2d: 'Your work is prepared for the selected service.',
    p3: 'Receive by email', p3d: 'Free formatting has a target turnaround of up to 24 hours.',
    trackTitle: 'Track my files', trackDesc: 'Enter your tracking number to view your request or add a file.',
    trackPlaceholder: 'WIQ-XXXXXX', lookup: 'View request', support: 'Contact', footer: 'من تطوير وقاية | Developed by WI9AYAH',
    demo: 'Local preview. Requests are not sent, and their data is available only during this page session.',
    step: 'Step', of: 'of', first: 'First name', last: 'Last name', email: 'Delivery email address',
    upload: 'Choose a file', formats: 'PDF, DOC or DOCX', paste: 'Or paste your text here', service: 'Service type',
    freeOption: 'Free student formatting', paidOption: 'Advanced service / master’s thesis preparation',
    consent: 'I understand the service policy calls for deletion of files and data within 48 hours.', next: 'Next', back: 'Previous',
    send: 'Confirm request', close: 'Close', success: 'Request recorded in preview', code: 'Tracking number', copy: 'Copy number',
    copied: 'Copied', delivery: 'Free formatting has a target turnaround of up to 24 hours.', done: 'Done',
    missing: 'Please complete the required fields.', needContent: 'Attach a file or paste text to continue.',
    notFound: 'No request with that number was found in this preview session.', pending: 'In progress',
    add: 'Add to this request', addTitle: 'Add to request', addNotice: 'A new addition enters a waiting period of up to 24 hours.',
    addSend: 'Record addition', added: 'Addition recorded in preview.', trackCode: 'Tracking number',
    artLabel: 'Academic workspace', artCaption: 'Format · Review · Prepare', files: 'Selected files',
    processing: 'Preparing request preview', phases: ['Preparing file preview', 'Organizing request details', 'Finishing preview'],
    copyFail: 'Copy unavailable. Select and copy the number manually.'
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
function render() {
  const t = copy[language];
  document.documentElement.lang = language;
  document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
  document.title = `WI9AYAH PRO | ${t.brand}`;
  if (location.hash === '#admin') {
    renderAdmin(document.querySelector<HTMLElement>('#app')!, [...records.values()], language, logo, Boolean(supabase), () => {
      language = language === 'ar' ? 'en' : 'ar'; render();
    });
    return;
  }
  document.querySelector('#app')!.innerHTML = `
    <div class="preview-banner" role="note">${language === 'ar' ? 'نسخة معاينة · استقبال الملفات الفعلي غير مفعّل بعد' : 'Preview · Live file submissions are not enabled yet'}</div>
    <header class="header"><div class="header-inner wrap">
      <a class="brand" href="#home" aria-label="WI9AYAH PRO">${logo}<span><strong class="brand-name">${language === 'ar' ? 'وقاية <b>برو</b>' : 'WI9AYAH <b>PRO</b>'}</strong><small class="brand-caption">${language === 'ar' ? 'WI9AYAH PRO' : 'Academic Services'}</small></span></a>
      <nav aria-label="${t.home}"><a class="nav-home" href="#home">${t.home}</a><a href="#services">${t.services}</a><a href="#process">${t.process}</a><a href="#track">${t.track}</a></nav>
      <div class="header-actions"><button class="language" id="language">${icon('globe')} ${language === 'ar' ? 'English' : 'العربية'}</button><button class="primary header-start" data-start="free">${t.start}</button></div>
    </div></header>
    <main id="home">
      <section class="hero wrap"><div class="hero-copy"><div class="eyebrow"><span></span>${t.eyebrow}</div>
        <h1>${t.title1}<br/><em>${t.title2}</em></h1><p class="intro">${t.intro}</p>
        <div class="hero-actions"><button class="primary large" data-start="free">${t.start} ${icon('arrow')}</button><a class="secondary large" href="#track">${icon('search')} ${t.track}</a></div>
      </div>${art}</section>
      <section class="facts wrap" aria-label="${t.services}">
        <div class="fact"><span class="fact-icon">${icon('clock')}</span><span><strong>${t.time}</strong><small>${t.timeDesc}</small></span></div>
        <div class="fact"><span class="fact-icon">${icon('pin')}</span><span><strong>${t.location}</strong><small>${t.locationDesc}</small></span></div>
        <div class="fact"><span class="fact-icon">${icon('layers')}</span><span><strong>WI9AYAH PRO</strong><small>${t.brand}</small></span></div>
      </section>
      <section id="services" class="section wrap"><div class="section-head"><span class="kicker">01 / WI9AYAH</span><h2>${t.servicesTitle}</h2><p>${t.servicesIntro}</p></div>
        <div class="service-grid">
          <article class="service-card"><div class="card-top"><span class="card-icon">${icon('file')}</span><span class="tag">${t.freeTag}</span></div><h3>${t.free}</h3><p>${t.freeDesc}</p><button class="text-button" data-start="free">${t.requestFree} ${icon('arrow')}</button></article>
          <article class="service-card"><div class="card-top"><span class="card-icon warm">${icon('layers')}</span><span class="tag">${t.paidTag}</span></div><h3>${t.paid}</h3><p>${t.paidDesc}</p><button class="text-button" data-start="paid">${t.requestPaid} ${icon('arrow')}</button></article>
        </div>
      </section>
      <section id="process" class="process-section"><div class="wrap section"><div class="section-head"><span class="kicker">02 / WI9AYAH</span><h2>${t.processTitle}</h2><p>${t.processIntro}</p></div>
        <div class="process-grid">${[[t.p1,t.p1d],[t.p2,t.p2d],[t.p3,t.p3d]].map(([a,b],i)=>`<article><span class="number">0${i+1}</span><h3>${a}</h3><p>${b}</p></article>`).join('')}</div></div>
      </section>
      <section id="track" class="section wrap"><div class="track-panel"><div><span class="kicker">03 / WI9AYAH</span><h2>${t.trackTitle}</h2><p>${t.trackDesc}</p></div>
        <form id="track-form"><div class="track-input"><input id="track-id" placeholder="${t.trackPlaceholder}" aria-label="${t.trackCode}" dir="ltr" required/><button class="primary" type="submit">${icon('search')} ${t.lookup}</button></div><div id="track-result" aria-live="polite"></div></form>
      </div></section>
    </main>
    <footer><div class="wrap footer-inner"><span>${t.footer}</span><a href="mailto:support@wi9ayah.pro" dir="ltr">support@wi9ayah.pro</a><a href="#admin">${language === 'ar' ? 'إدارة الطلبات · معاينة' : 'Request management · Preview'}</a></div></footer>
    <dialog id="wizard" aria-label="${t.start}"></dialog>`;
  document.querySelector('#art-label')!.textContent = `${t.artLabel} · ${t.artCaption}`;
  document.querySelector('#language')!.addEventListener('click', () => { language = language === 'ar' ? 'en' : 'ar'; render(); });
  document.querySelectorAll<HTMLButtonElement>('[data-start]').forEach(b => b.addEventListener('click', () => startRequest(b.dataset.start || 'free')));
  document.querySelector('#track-form')!.addEventListener('submit', e => {
    e.preventDefault();
    const id = (document.querySelector<HTMLInputElement>('#track-id')!.value).trim().toUpperCase();
    const result = document.querySelector<HTMLElement>('#track-result')!;
    const rec = records.get(id);
    result.innerHTML = rec ? `<div class="result-box"><strong>${t.pending}</strong><span dir="ltr">${rec.id}</span><button class="secondary" id="add-request">${t.add}</button></div>` : `<p class="notice">${t.notFound}</p>`;
    if (rec) document.querySelector('#add-request')!.addEventListener('click', () => { activeRecord = rec; mode = 'addition'; step = 0; draft = {first:'',last:'',email:'',text:'',files:[]}; openWizard(); });
  });
}
function startRequest(service: string) {
  mode = 'request'; step = 0; selectedService = service;
  draft = {first:'',last:'',email:'',text:'',files:[]}; openWizard();
}
function openWizard() {
  drawWizard();
  const dialog = document.querySelector<HTMLDialogElement>('#wizard')!;
  dialog.showModal();
}
function drawWizard() {
  const t = copy[language];
  const dialog = document.querySelector<HTMLDialogElement>('#wizard')!;
  const total = mode === 'addition' ? 1 : 4;
  let body = '';
  if (mode === 'addition' || step === 2) {
    body = `<label class="upload">${icon('file')} <strong>${t.upload}</strong><small>${t.formats}</small><input id="files" type="file" multiple accept=".pdf,.doc,.docx"/></label>
      <div id="file-list" class="file-list"></div><label>${t.paste}<textarea id="text" rows="5"></textarea></label>`;
  } else if (step === 0) {
    body = `<label>${t.first}<input id="first" autocomplete="given-name" required/></label><label>${t.last}<input id="last" autocomplete="family-name" required/></label>`;
  } else if (step === 1) {
    body = `<label>${t.email}<input id="email" type="email" autocomplete="email" dir="ltr" required/></label>`;
  } else {
    body = `<label>${t.service}<select id="service"><option value="free">${t.freeOption}</option><option value="paid">${t.paidOption}</option></select></label>
      <label class="check"><input id="consent" type="checkbox" required/><span>${t.consent}</span></label>`;
  }
  dialog.innerHTML = `<div class="dialog-inner"><div class="dialog-top"><span class="kicker">WI9AYAH PRO</span><button class="icon-button" id="close" aria-label="${t.close}">${icon('close')}</button></div>
    <h2>${mode === 'addition' ? t.addTitle : t.start}</h2>
    ${mode === 'request' ? `<div class="progress-label">${t.step} ${step+1} ${t.of} ${total}</div><div class="progress">${Array.from({length:total},(_,i)=>`<span class="${i<=step?'filled':''}"></span>`).join('')}</div>` : `<p>${t.addNotice}</p>`}
    <form id="wizard-form">${body}<p id="error" class="error" role="alert"></p><div class="dialog-actions">
    ${step>0 && mode==='request' ? `<button type="button" class="secondary" id="back">${t.back}</button>` : ''}
    <button class="primary" type="submit">${mode==='addition'?t.addSend:step===3?t.send:t.next} ${icon('arrow')}</button></div></form>
    <p class="demo-note">${t.demo}</p></div>`;
  for (const field of ['first','last','email','text'] as const) {
    const el = dialog.querySelector<HTMLInputElement | HTMLTextAreaElement>(`#${field}`);
    if (el) { el.value = draft[field]; el.addEventListener('input', () => { draft[field] = el.value; }); }
  }
  const service = dialog.querySelector<HTMLSelectElement>('#service');
  if (service) { service.value = selectedService; service.addEventListener('change', () => { selectedService = service.value; }); }
  const files = dialog.querySelector<HTMLInputElement>('#files');
  function showFiles() {
    const list = dialog.querySelector<HTMLElement>('#file-list');
    if (list) { list.replaceChildren(); for (const file of draft.files) { const item = document.createElement('div'); item.textContent = file.name; list.append(item); } }
  }
  if (files) { showFiles(); files.addEventListener('change', () => { draft.files = Array.from(files.files || []); showFiles(); }); }
  dialog.querySelector('#close')!.addEventListener('click', () => dialog.close());
  dialog.querySelector('#back')?.addEventListener('click', () => { step--; drawWizard(); });
  dialog.querySelector('#wizard-form')!.addEventListener('submit', e => {
    e.preventDefault();
    const error = dialog.querySelector<HTMLElement>('#error')!;
    if ((mode === 'addition' || step === 2) && !draft.files.length && !draft.text.trim()) { error.textContent = t.needContent; return; }
    if (mode === 'addition') {
      showProcessing(() => {
        if (activeRecord) activeRecord.additions.push({ created: Date.now(), text: draft.text, files: draft.files.map(file => ({ name: file.name, file })) });
        dialog.innerHTML = `<div class="dialog-inner"><span class="success-icon">${icon('check')}</span><h2>${t.added}</h2><p>${t.addNotice}</p><button class="primary" id="done">${t.done}</button></div>`;
        dialog.querySelector('#done')!.addEventListener('click', () => dialog.close());
      });
      return;
    }
    if (step < 3) { step++; drawWizard(); return; }
    const random = Math.random().toString(36).slice(2,8).toUpperCase().padEnd(6,'0');
    const id = `WIQ-${random}`;
    showProcessing(() => {
      records.set(id, { id, service: selectedService, created: Date.now(), first: draft.first, last: draft.last, email: draft.email,
        text: draft.text, files: draft.files.map(file => ({ name: file.name, file })), additions: [] });
      showSuccess(id);
    });
  });
}
function showProcessing(complete: () => void) {
  const t = copy[language];
  const dialog = document.querySelector<HTMLDialogElement>('#wizard')!;
  dialog.innerHTML = `<div class="dialog-inner processing">
    <div class="processing-art" aria-hidden="true"><span class="processing-orbit"></span>
      <span class="processing-paper">${icon('file')}</span><span class="processing-spark">✦</span></div>
    <div role="status" aria-live="polite"><h2>${t.processing}</h2><p id="processing-phase">${t.phases[0]}</p></div>
    <div class="processing-track" aria-hidden="true"><span></span></div>
    <div class="processing-dots" aria-hidden="true"><i class="current"></i><i></i><i></i></div>
  </div>`;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { complete(); return; }
  const timers: number[] = [];
  const cancel = () => timers.forEach(timer => window.clearTimeout(timer));
  dialog.addEventListener('close', cancel, { once: true });
  [1, 2].forEach((phase, index) => {
    timers.push(window.setTimeout(() => {
      const label = dialog.querySelector('#processing-phase');
      if (label) label.textContent = t.phases[phase];
      dialog.querySelectorAll('.processing-dots i').forEach((dot, i) => dot.classList.toggle('current', i <= phase));
    }, index === 0 ? 420 : 850));
  });
  timers.push(window.setTimeout(() => {
    dialog.removeEventListener('close', cancel);
    if (dialog.open) complete();
  }, 1350));
}
function showSuccess(id: string) {
  const t = copy[language];
  const dialog = document.querySelector<HTMLDialogElement>('#wizard')!;
  dialog.innerHTML = `<div class="dialog-inner"><span class="success-icon">${icon('check')}</span><h2>${t.success}</h2><p>${t.code}</p>
    <div class="code-box"><strong dir="ltr">${id}</strong><button class="secondary" id="copy">${t.copy}</button></div><p>${t.delivery}</p>
    <p id="copy-status" aria-live="polite"></p><button class="primary" id="done">${t.done}</button></div>`;
  dialog.querySelector('#done')!.addEventListener('click', () => dialog.close());
  dialog.querySelector('#copy')!.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(id); dialog.querySelector('#copy-status')!.textContent = t.copied; }
    catch { dialog.querySelector('#copy-status')!.textContent = t.copyFail; }
  });
}
let adminVisible = location.hash === '#admin';
window.addEventListener('hashchange', () => {
  const next = location.hash === '#admin';
  if (next !== adminVisible) {
    adminVisible = next; render(); window.scrollTo(0, 0);
  }
});
render();
