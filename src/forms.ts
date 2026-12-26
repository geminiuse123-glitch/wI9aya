import {
  ALLOWED_FILE_ACCEPT,
  ApiError,
  formatBytes,
  formatDateTimeLatn,
  getApiErrorMessage,
  isImageFile,
  submitAdditionFlow,
  submitRequestFlow,
  submitThesisInquiry,
  validateSelectedFiles,
  type CitationStyle,
  type DocType,
  type FontChoice,
  type FormattingPrefs,
  type Language,
  type LineSpacing,
  type SubmitResult,
  type ThesisDegree
} from './api';
import { drawerTriggerHtml } from './drawer';
import { localizePath } from './i18n';

const icons = {
  arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
  back: '<path d="M19 12H5m6 6-6-6 6-6"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
  file: '<path d="M6 3h8l5 5v13H6z"/><path d="M14 3v6h5M9 13h7M9 17h7"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  shield: '<path d="M12 3 4.5 6.5v5.3c0 5 3.2 8.7 7.5 10.2 4.3-1.5 7.5-5.2 7.5-10.2V6.5z"/><path d="m9 12 2.2 2.2L15.5 10"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  cap: '<path d="m2 10 10-5 10 5-10 5z"/><path d="M6 12v5c0 1.5 2.7 3 6 3s6-1.5 6-3v-5"/>',
  spark: '<path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  wa: '<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>'
};

function ico(name: keyof typeof icons): string {
  return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface RequestPageOptions {
  root: HTMLElement;
  lang: Language;
  logo: string;
  footerHtml: string;
  accessToken: string;
  additionCode?: string;
  onToggleLanguage: () => void;
  onNavigate: (path: string) => void;
  onBindFooter: (scope: HTMLElement) => void;
  onRefreshToken: () => Promise<string>;
  onRequireAuth: (returnPath: string) => void;
}

export function renderRequestPage(opts: RequestPageOptions) {
  const { root, lang, logo, footerHtml, additionCode, onToggleLanguage, onNavigate, onBindFooter, onRefreshToken, onRequireAuth } = opts;
  const ar = lang === 'ar';
  const isAdd = Boolean(additionCode);

  const t = ar
    ? {
        home: 'الرئيسية',
        backAccount: 'العودة إلى حسابي',
        backHome: 'العودة للرئيسية',
        kickerReq: 'طلب تنسيق مجاني / FREE REQUEST',
        kickerAdd: 'إضافة ملفات للدمج / MERGE ADDITION',
        titleReq: 'أرسل ملفاتك للتنسيق المجاني',
        titleAdd: `إضافة ملفات أو نص للطلب ${additionCode || ''}`,
        subReq: 'أرفق مستنداتك أو صور تعليمات الأستاذ، وحدّد تفضيلات التنسيق لنبدأ العمل خلال مدة مستهدفة تصل إلى 24 ساعة.',
        subAdd: 'تدخل الإضافة الجديدة فترة انتظار دمج تصل إلى 24 ساعة وتُربط تلقائياً بنفس الطلب.',
        stepLabels: ['الملفات والنص', 'تفضيلات التنسيق', 'المراجعة والتأكيد'],
        stepWord: 'الخطوة',
        ofWord: 'من',
        uploadTitle: 'اضغط لاختيار الملفات أو الصور المرجعية',
        uploadSub: 'PDF · DOC · DOCX · PNG · JPG · WebP (حتى 10 ملفات · 10 MB للملف · 18 MB إجمالي)',
        pasteLabel: 'أو الصق النص هنا (اختياري عند رفع ملف)',
        pastePlaceholder: 'ألصق نص البحث أو التعليمات أو الملاحظات المبدئية...',
        prefsHeading: 'تفضيلات التنسيق (اختيارية)',
        prefsSub: 'تحديد نوع المستند وأسلوب التوثيق والخط يسرّع التسليم ويقلل الأسئلة المتكررة.',
        docTypeLabel: 'نوع المستند',
        citationLabel: 'نظام التوثيق',
        fontLabel: 'الخط المفضل',
        spacingLabel: 'تباعد الأسطر',
        notesLabel: 'ملاحظات إضافية للفريق',
        notesPlaceholder: 'مثال: إضافة غلاف جامعي، ترقيم الصفحات أسفل الوسط، هوامش 2.5 سم...',
        reviewTitle: 'مراجعة الطلب والموافقة',
        reviewFree: 'الخدمة: تنسيق مجاني للطلبة (100% مجاني)',
        reviewFiles: 'عدد المرفقات',
        reviewText: 'النص المرفق',
        reviewTextYes: 'مرفق',
        reviewTextNo: 'بدون نص ملصق',
        consent: 'أفهم وأوافق على شروط الاستخدام وحفظ ملفات الطلبات والملفات المسلّمة داخل حسابي لمدة سنة كاملة.',
        next: 'التالي',
        prev: 'السابق',
        submitReq: 'تأكيد وإرسال الطلب',
        submitAdd: 'إرسال الإضافة للدمج',
        needContent: 'يرجى إرفاق ملف أو صورة أو لصق نص للمتابعة.',
        remove: 'إزالة',
        processing: 'جارٍ إرسال طلبك بأمان',
        phases: ['تجهيز الطلب', 'رفع المرفقات بأمان', 'تأكيد الاستلام'],
        successReq: 'تم استلام طلبك بنجاح',
        successAdd: 'تم إرسال الإضافة بنجاح',
        codeLabel: 'رقم التتبع الخاص بك',
        copy: 'نسخ الرقم',
        copied: 'تم النسخ!',
        copyFail: 'تعذر النسخ يدوياً، حدد الرقم وانسخه.',
        expiresLabel: 'مدة الحفظ داخل حسابك (سنة كاملة)',
        waitUntilLabel: 'فترة انتظار الدمج حتى',
        goAccount: 'الانتقال إلى طلباتي',
        newReq: 'إرسال طلب آخر',
        asideTitle: 'ملخص الخدمة المجانية',
        asideItems: [
          ['clock', 'مدة مستهدفة تصل إلى 24 ساعة للتنسيق المجاني.'],
          ['file', 'دعم PDF وDOC وDOCX وصور مرجعية PNG/JPG/WebP.'],
          ['shield', 'تخزين خاص مشفّر وحفظ ملفاتك داخل حسابك لمدة سنة كاملة.'],
          ['spark', 'إمكانية التقييم وطلب تعديل بسيط واحد بعد التسليم.']
        ]
      }
    : {
        home: 'Home',
        backAccount: 'Back to my account',
        backHome: 'Back home',
        kickerReq: 'FREE FORMATTING REQUEST',
        kickerAdd: 'MERGE ADDITION',
        titleReq: 'Submit your files for free formatting',
        titleAdd: `Add files or text to ${additionCode || ''}`,
        subReq: 'Upload your documents or reference images and pick formatting preferences — target turnaround is up to 24 hours.',
        subAdd: 'This addition enters a merge waiting period of up to 24 hours and stays linked to your request.',
        stepLabels: ['Files & Text', 'Preferences', 'Review & Submit'],
        stepWord: 'Step',
        ofWord: 'of',
        uploadTitle: 'Tap to choose files or reference images',
        uploadSub: 'PDF · DOC · DOCX · PNG · JPG · WebP (up to 10 files · 10 MB/file · 18 MB total)',
        pasteLabel: 'Or paste your text here (optional if attaching files)',
        pastePlaceholder: 'Paste your research text or initial notes...',
        prefsHeading: 'Formatting preferences (optional)',
        prefsSub: 'Specifying document type, citations, font, and spacing speeds up delivery.',
        docTypeLabel: 'Document type',
        citationLabel: 'Citation style',
        fontLabel: 'Preferred font',
        spacingLabel: 'Line spacing',
        notesLabel: 'Extra notes for our team',
        notesPlaceholder: 'e.g. Cover page, centered page numbers, 2.5 cm margins...',
        reviewTitle: 'Review & confirm',
        reviewFree: 'Service: Free student formatting (100% Free)',
        reviewFiles: 'Attachments',
        reviewText: 'Pasted text',
        reviewTextYes: 'Included',
        reviewTextNo: 'None',
        consent: 'I agree to the terms of service and 1-year private storage for my submitted and delivered files.',
        next: 'Next',
        prev: 'Back',
        submitReq: 'Confirm & submit request',
        submitAdd: 'Submit addition',
        needContent: 'Please attach a file, reference image, or paste text to continue.',
        remove: 'Remove',
        processing: 'Submitting securely',
        phases: ['Preparing request', 'Uploading attachments', 'Confirming receipt'],
        successReq: 'Your request has been received',
        successAdd: 'Addition submitted successfully',
        codeLabel: 'Your tracking number',
        copy: 'Copy code',
        copied: 'Copied!',
        copyFail: 'Copy unavailable — please copy manually.',
        expiresLabel: 'Stored privately until (1 year)',
        waitUntilLabel: 'Merge wait until',
        goAccount: 'Go to my requests',
        newReq: 'New request',
        asideTitle: 'Free service summary',
        asideItems: [
          ['clock', 'Target turnaround of up to 24 hours.'],
          ['file', 'Accepts PDF, DOC, DOCX plus PNG/JPG/WebP images.'],
          ['shield', 'Private encrypted storage kept for 1 full year.'],
          ['spark', 'Includes rating and 1 minor revision after delivery.']
        ]
      };

  const docTypes: Record<DocType, string> = ar
    ? { university_research: 'بحث جامعي', report: 'تقرير أكاديمي', thesis_plan: 'خطة رسالة', graduation_thesis: 'مذكرة تخرج', other: 'مستند آخر' }
    : { university_research: 'University research', report: 'Academic report', thesis_plan: 'Thesis proposal', graduation_thesis: 'Graduation thesis', other: 'Other document' };
  const citations: Record<CitationStyle, string> = ar
    ? { none: 'بدون توثيق محدد', apa: 'APA 7', mla: 'MLA 9', chicago: 'Chicago', harvard: 'Harvard' }
    : { none: 'No specific style', apa: 'APA 7', mla: 'MLA 9', chicago: 'Chicago', harvard: 'Harvard' };
  const fonts: Record<FontChoice, string> = ar
    ? { default: 'خط قياسي مناسب', traditional_arabic: 'Traditional Arabic', amiri: 'Amiri', cairo: 'Cairo', times_new_roman: 'Times New Roman', arial: 'Arial' }
    : { default: 'Standard default', traditional_arabic: 'Traditional Arabic', amiri: 'Amiri', cairo: 'Cairo', times_new_roman: 'Times New Roman', arial: 'Arial' };
  const spacings: Record<LineSpacing, string> = ar
    ? { default: 'قياسي', '1.0': 'مفرد (1.0)', '1.15': '1.15', '1.5': '1.5 (موصى به)', '2.0': 'مزدوج (2.0)' }
    : { default: 'Default', '1.0': 'Single (1.0)', '1.15': '1.15', '1.5': '1.5 (Recommended)', '2.0': 'Double (2.0)' };

  let step = 0;
  let busy = false;
  const state = {
    text: '',
    website: '',
    files: [] as File[],
    consent: false,
    prefs: {
      docType: 'university_research' as DocType,
      citationStyle: 'none' as CitationStyle,
      fontChoice: 'default' as FontChoice,
      lineSpacing: 'default' as LineSpacing,
      formattingNotes: ''
    }
  };

  root.innerHTML = `<header class="header"><div class="header-inner wrap">
    <div class="header-start-group">
      ${drawerTriggerHtml(lang)}
      <a class="brand" href="${localizePath('/', lang)}" data-nav="/">${logo}<span><strong class="brand-name">${ar ? 'وقاية <b>برو</b>' : 'WI9AYAH <b>PRO</b>'}</strong><small class="brand-caption">${ar ? 'خدمات أكاديمية' : 'Academic Services'}</small></span></a>
    </div>
    <div class="header-actions">
      <button class="secondary small header-desktop-only" id="rq-back-top" type="button">${ico('back')} ${isAdd ? t.backAccount : t.backHome}</button>
      <button class="language" id="rq-lang" type="button"><span class="lang-desktop">${ar ? 'English' : 'العربية'}</span><span class="lang-mobile">${ar ? 'EN' : 'AR'}</span></button>
    </div>
  </div></header>
  <main class="wrap service-page-main">
    <div class="service-page-head">
      <span class="kicker">${isAdd ? t.kickerAdd : t.kickerReq}</span>
      <h1>${isAdd ? t.titleAdd : t.titleReq}</h1>
      <p>${isAdd ? t.subAdd : t.subReq}</p>
    </div>
    <div class="service-page-grid">
      <section class="service-page-card" id="rq-card"></section>
      <aside class="service-page-aside">
        <h2>${t.asideTitle}</h2>
        <ul class="aside-checklist">
          ${t.asideItems.map(([k, txt]) => `<li><span class="aside-ico">${ico(k as keyof typeof icons)}</span><span>${txt}</span></li>`).join('')}
        </ul>
      </aside>
    </div>
  </main>
  ${footerHtml}`;

  root.querySelector('#rq-lang')!.addEventListener('click', onToggleLanguage);
  root.querySelector('#rq-back-top')!.addEventListener('click', () => onNavigate(isAdd ? '/account' : '/'));
  onBindFooter(root);

  const card = root.querySelector<HTMLElement>('#rq-card')!;

  const drawStep = (initialErr = '') => {
    const total = isAdd ? 1 : 3;
    const stepperHtml = !isAdd
      ? `<ol class="page-stepper" aria-label="${t.stepWord}">
          ${t.stepLabels
            .map(
              (lbl, idx) => `<li class="pstep${idx < step ? ' is-done' : idx === step ? ' is-active' : ''}">
                <span class="pstep-num">${idx < step ? '✓' : idx + 1}</span>
                <span class="pstep-lbl">${lbl}</span>
              </li>`
            )
            .join('')}
        </ol>`
      : '';

    let bodyHtml = '';
    if (isAdd || step === 0) {
      bodyHtml = `<label class="upload-dropzone">
          <input id="rq-files" type="file" class="sr-only" multiple accept="${ALLOWED_FILE_ACCEPT}" />
          <span class="upload-dz-ico">${ico('upload')}</span>
          <strong>${t.uploadTitle}</strong>
          <small>${t.uploadSub}</small>
        </label>
        <div id="rq-file-list" class="file-list"></div>
        <label class="field-block">${t.pasteLabel}
          <textarea id="rq-text" rows="6" maxlength="50000" placeholder="${escapeHtml(t.pastePlaceholder)}"></textarea>
        </label>`;
    } else if (step === 1) {
      bodyHtml = `<div class="prefs-head"><strong>${t.prefsHeading}</strong><small>${t.prefsSub}</small></div>
        <div class="prefs-grid">
          <label class="field-block">${t.docTypeLabel}
            <select id="rq-doc-type">
              ${(Object.entries(docTypes) as [DocType, string][])
                .map(([v, l]) => `<option value="${v}"${state.prefs.docType === v ? ' selected' : ''}>${l}</option>`)
                .join('')}
            </select>
          </label>
          <label class="field-block">${t.citationLabel}
            <select id="rq-citation">
              ${(Object.entries(citations) as [CitationStyle, string][])
                .map(([v, l]) => `<option value="${v}"${state.prefs.citationStyle === v ? ' selected' : ''}>${l}</option>`)
                .join('')}
            </select>
          </label>
          <label class="field-block">${t.fontLabel}
            <select id="rq-font">
              ${(Object.entries(fonts) as [FontChoice, string][])
                .map(([v, l]) => `<option value="${v}"${state.prefs.fontChoice === v ? ' selected' : ''}>${l}</option>`)
                .join('')}
            </select>
          </label>
          <label class="field-block">${t.spacingLabel}
            <select id="rq-spacing">
              ${(Object.entries(spacings) as [LineSpacing, string][])
                .map(([v, l]) => `<option value="${v}"${state.prefs.lineSpacing === v ? ' selected' : ''}>${l}</option>`)
                .join('')}
            </select>
          </label>
        </div>
        <label class="field-block">${t.notesLabel}
          <textarea id="rq-notes" rows="4" maxlength="2000" placeholder="${escapeHtml(t.notesPlaceholder)}"></textarea>
        </label>`;
    } else {
      bodyHtml = `<div class="review-box">
          <h3>${t.reviewTitle}</h3>
          <p class="review-line"><strong>${t.reviewFree}</strong></p>
          <div class="review-meta-grid">
            <div><small>${t.reviewFiles}</small><strong class="num-latn">${state.files.length}</strong></div>
            <div><small>${t.reviewText}</small><strong>${state.text.trim() ? t.reviewTextYes : t.reviewTextNo}</strong></div>
          </div>
          <div class="pref-chips-summary">
            <span class="pref-chip">${docTypes[state.prefs.docType]}</span>
            ${state.prefs.citationStyle !== 'none' ? `<span class="pref-chip">${citations[state.prefs.citationStyle]}</span>` : ''}
            ${state.prefs.fontChoice !== 'default' ? `<span class="pref-chip">${fonts[state.prefs.fontChoice]}</span>` : ''}
            ${state.prefs.lineSpacing !== 'default' ? `<span class="pref-chip">${spacings[state.prefs.lineSpacing]}</span>` : ''}
          </div>
          ${state.prefs.formattingNotes.trim() ? `<p class="admin-date">${escapeHtml(state.prefs.formattingNotes.trim())}</p>` : ''}
        </div>
        <label class="check consent-card"><input id="rq-consent" type="checkbox"${state.consent ? ' checked' : ''} required/><span>${t.consent}</span></label>
        <input class="hp-field" id="rq-web" name="website" type="text" tabindex="-1" autocomplete="off" aria-hidden="true" />`;
    }

    card.innerHTML = `${stepperHtml}
      <form id="rq-form" class="service-page-form" novalidate>
        ${bodyHtml}
        <p id="rq-error" class="error" role="alert"></p>
        <div class="service-form-actions">
          ${step > 0 && !isAdd ? `<button type="button" class="secondary" id="rq-prev">${ico('back')} ${t.prev}</button>` : '<span></span>'}
          <button type="submit" class="primary large">${isAdd ? t.submitAdd : step === total - 1 ? t.submitReq : t.next} ${ico('arrow')}</button>
        </div>
      </form>`;

    const errEl = card.querySelector<HTMLElement>('#rq-error')!;
    if (initialErr) errEl.textContent = initialErr;

    const textEl = card.querySelector<HTMLTextAreaElement>('#rq-text');
    if (textEl) {
      textEl.value = state.text;
      textEl.addEventListener('input', () => { state.text = textEl.value; });
    }
    const webEl = card.querySelector<HTMLInputElement>('#rq-web');
    if (webEl) {
      webEl.value = state.website;
      webEl.addEventListener('input', () => { state.website = webEl.value; });
    }
    const consentEl = card.querySelector<HTMLInputElement>('#rq-consent');
    if (consentEl) {
      consentEl.addEventListener('change', () => { state.consent = consentEl.checked; });
    }

    const docTypeEl = card.querySelector<HTMLSelectElement>('#rq-doc-type');
    const citEl = card.querySelector<HTMLSelectElement>('#rq-citation');
    const fontEl = card.querySelector<HTMLSelectElement>('#rq-font');
    const spaceEl = card.querySelector<HTMLSelectElement>('#rq-spacing');
    const notesEl = card.querySelector<HTMLTextAreaElement>('#rq-notes');
    if (docTypeEl) docTypeEl.addEventListener('change', () => { state.prefs.docType = docTypeEl.value as DocType; });
    if (citEl) citEl.addEventListener('change', () => { state.prefs.citationStyle = citEl.value as CitationStyle; });
    if (fontEl) fontEl.addEventListener('change', () => { state.prefs.fontChoice = fontEl.value as FontChoice; });
    if (spaceEl) spaceEl.addEventListener('change', () => { state.prefs.lineSpacing = spaceEl.value as LineSpacing; });
    if (notesEl) {
      notesEl.value = state.prefs.formattingNotes;
      notesEl.addEventListener('input', () => { state.prefs.formattingNotes = notesEl.value; });
    }

    const filesInput = card.querySelector<HTMLInputElement>('#rq-files');
    const showFiles = () => {
      const list = card.querySelector<HTMLElement>('#rq-file-list');
      if (!list) return;
      list.replaceChildren();
      state.files.forEach((f, idx) => {
        const chip = document.createElement('div');
        chip.className = 'file-chip';
        const span = document.createElement('span');
        const prefix = isImageFile({ name: f.name, contentType: f.type }) ? 'IMG · ' : '';
        span.textContent = `${prefix}${f.name} (${formatBytes(f.size)})`;
        const rm = document.createElement('button');
        rm.type = 'button';
        rm.className = 'chip-remove';
        rm.setAttribute('aria-label', `${t.remove} ${f.name}`);
        rm.textContent = '×';
        rm.addEventListener('click', () => {
          state.files.splice(idx, 1);
          errEl.textContent = '';
          showFiles();
        });
        chip.append(span, rm);
        list.append(chip);
      });
    };
    if (filesInput) {
      showFiles();
      filesInput.addEventListener('change', () => {
        const picked = Array.from(filesInput.files || []);
        const combined = [...state.files, ...picked];
        const vErr = validateSelectedFiles(combined, lang);
        if (vErr) errEl.textContent = vErr;
        else {
          errEl.textContent = '';
          state.files = combined;
        }
        filesInput.value = '';
        showFiles();
      });
    }

    card.querySelector('#rq-prev')?.addEventListener('click', () => {
      if (!busy && step > 0) {
        step--;
        drawStep();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });

    card.querySelector('#rq-form')!.addEventListener('submit', async e => {
      e.preventDefault();
      if (busy) return;
      errEl.textContent = '';

      if (isAdd || step === 0) {
        if (!state.files.length && !state.text.trim()) {
          errEl.textContent = t.needContent;
          return;
        }
        const fErr = validateSelectedFiles(state.files, lang);
        if (fErr) {
          errEl.textContent = fErr;
          return;
        }
        if (!isAdd) {
          step = 1;
          drawStep();
          window.scrollTo({ top: 0, behavior: 'smooth' });
          return;
        }
      }

      if (!isAdd && step === 1) {
        step = 2;
        drawStep();
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (!isAdd && step === 2 && !state.consent) {
        errEl.textContent = getApiErrorMessage('consent_required', lang);
        return;
      }

      const freshToken = (await onRefreshToken()) || opts.accessToken;
      if (!freshToken) {
        onRequireAuth(isAdd ? `/request?add=${encodeURIComponent(additionCode || '')}` : '/request');
        return;
      }

      busy = true;
      const setPhase = drawProcessing();
      try {
        if (isAdd && additionCode) {
          const res = await submitAdditionFlow(
            freshToken,
            { code: additionCode, text: state.text.trim(), website: state.website, files: state.files },
            setPhase
          );
          drawSuccess(res, true);
        } else {
          const res = await submitRequestFlow(
            freshToken,
            {
              text: state.text.trim(),
              consent: true,
              lang,
              website: state.website,
              files: state.files,
              prefs: state.prefs as FormattingPrefs
            },
            setPhase
          );
          drawSuccess(res, false);
        }
      } catch (err) {
        const code = err instanceof ApiError ? err.code : 'service_error';
        const file = err instanceof ApiError ? err.file : undefined;
        drawStep(getApiErrorMessage(code, lang, file));
      } finally {
        busy = false;
      }
    });
  };

  const drawProcessing = (): ((idx: 0 | 1 | 2) => void) => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    card.innerHTML = `<div class="processing${reduced ? ' reduced' : ''}">
      <div class="processing-art" aria-hidden="true">
        <span class="processing-orbit"></span>
        <span class="processing-paper">${ico('file')}</span>
        <span class="processing-spark">✦</span>
      </div>
      <div role="status" aria-live="polite">
        <h2>${t.processing}</h2>
        <p id="rq-phase">${t.phases[0]}</p>
      </div>
      <div class="processing-track" aria-hidden="true"><span id="rq-bar"></span></div>
      <div class="processing-dots" aria-hidden="true"><i class="current"></i><i></i><i></i></div>
    </div>`;
    return (idx: 0 | 1 | 2) => {
      const p = card.querySelector('#rq-phase');
      if (p) p.textContent = t.phases[idx];
      card.querySelectorAll('.processing-dots i').forEach((d, i) => d.classList.toggle('current', i <= idx));
      const b = card.querySelector<HTMLElement>('#rq-bar');
      if (b) b.style.width = `${idx === 0 ? 30 : idx === 1 ? 68 : 96}%`;
    };
  };

  const drawSuccess = (res: SubmitResult, added: boolean) => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    card.innerHTML = `<div class="thesis-success${reduced ? ' reduced' : ''}">
      <div class="thesis-check-stage" aria-hidden="true">
        <span class="thesis-pulse-ring"></span>
        <svg class="thesis-check-svg" viewBox="0 0 80 80" fill="none">
          <circle class="thesis-circle" cx="40" cy="40" r="35" stroke="#17665c" stroke-width="4" stroke-linecap="round"/>
          <path class="thesis-tick" d="M24 41.5 34.5 52 57 29" stroke="#17665c" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </div>
      <h2>${added ? t.successAdd : t.successReq}</h2>
      <div class="thesis-ref-box">
        <small>${t.codeLabel}</small>
        <div class="code-box">
          <strong class="num-latn" dir="ltr" id="rq-done-code"></strong>
          <button type="button" class="secondary small" id="rq-copy">${ico('copy')} ${t.copy}</button>
        </div>
        <span class="copy-status" id="rq-copy-status" aria-live="polite"></span>
      </div>
      <p class="demo-note num-latn">${added && res.waitUntil ? `${t.waitUntilLabel}: ${formatDateTimeLatn(res.waitUntil, lang)}` : `${t.expiresLabel}: ${formatDateTimeLatn(res.expiresAt, lang)}`}</p>
      <div class="service-form-actions center-actions">
        <button type="button" class="primary large" id="rq-go-account">${t.goAccount}</button>
        ${!added ? `<button type="button" class="secondary" id="rq-new">${t.newReq}</button>` : ''}
      </div>
    </div>`;
    card.querySelector('#rq-done-code')!.textContent = res.code;
    card.querySelector('#rq-go-account')!.addEventListener('click', () => onNavigate('/account'));
    card.querySelector('#rq-new')?.addEventListener('click', () => {
      step = 0;
      state.text = '';
      state.files = [];
      state.consent = false;
      drawStep();
    });
    card.querySelector('#rq-copy')!.addEventListener('click', async () => {
      const note = card.querySelector('#rq-copy-status')!;
      try {
        await navigator.clipboard.writeText(res.code);
        note.textContent = t.copied;
      } catch {
        note.textContent = t.copyFail;
      }
    });
  };

  drawStep();
}

export interface ThesisPageOptions {
  root: HTMLElement;
  lang: Language;
  logo: string;
  footerHtml: string;
  accessToken?: string;
  onToggleLanguage: () => void;
  onNavigate: (path: string) => void;
  onBindFooter: (scope: HTMLElement) => void;
}

export function renderThesisPage(opts: ThesisPageOptions) {
  const { root, lang, logo, footerHtml, accessToken, onToggleLanguage, onNavigate, onBindFooter } = opts;
  const ar = lang === 'ar';

  const t = ar
    ? {
        backHome: 'العودة للرئيسية',
        kicker: 'خدمة متقدمة مدفوعة / THESIS PREPARATION',
        title: 'طلب تجهيز مذكرة أو رسالة جامعية',
        sub: 'أدخل بياناتك ورقم واتساب والدرجة العلمية وموضوع المذكرة — وسيتواصل معك فريقنا قريباً لتحديد الخطة والمدة والتكلفة المناسبة.',
        first: 'الاسم',
        last: 'اللقب',
        whatsapp: 'رقم واتساب (مع رمز الدولة)',
        degree: 'الدرجة العلمية',
        degBachelor: 'ليسانس / بكالوريوس',
        degMaster: 'ماستر / ماجستير',
        degPhd: 'دكتوراه',
        topic: 'موضوع المذكرة أو عنوان البحث',
        topicPlaceholder: 'مثال: أثر التحول الرقمي على جودة الخدمات الجامعية...',
        notes: 'ملاحظات إضافية (اختياري)',
        notesPlaceholder: 'التخصص، الجامعة، عدد الفصول المطلوب، الموعد المقترح...',
        send: 'إرسال طلب تجهيز المذكرة',
        sending: 'جارٍ إرسال طلبك...',
        successTitle: 'سيتم التواصل معك قريباً من قبل فريقنا',
        successDesc: 'استلمنا طلب تجهيز المذكرة بنجاح. سيتواصل معك أحد أعضاء فريقنا عبر واتساب في أقرب وقت لمناقشة التفاصيل.',
        refLabel: 'رقم مرجع الطلب',
        copy: 'نسخ الرقم',
        copied: 'تم النسخ!',
        copyFail: 'تعذر النسخ يدوياً.',
        goHome: 'العودة للرئيسية',
        goTools: 'تصفح الأدوات المجانية',
        asideTitle: 'كيف تتم الخدمة؟',
        asideSteps: [
          ['cap', 'تحديد الدرجة (ليسانس، ماستر، أو دكتوراه) وموضوع البحث.'],
          ['wa', 'يتواصل معك فريقنا عبر واتساب بالخطة والمدة والتفاصيل.'],
          ['spark', 'بدء التجهيز والمتابعة خطوة بخطوة حتى الجاهزية الكاملة.']
        ],
        privacyNote: 'تُحفظ بيانات التواصل بسرية تامة ولا تُشارك مع أي طرف ثالث.'
      }
    : {
        backHome: 'Back home',
        kicker: 'PAID ADVANCED SERVICE',
        title: 'Thesis & dissertation preparation inquiry',
        sub: 'Share your details, WhatsApp number, degree level, and topic — our academic team will contact you shortly with a plan, timeline, and quote.',
        first: 'First name',
        last: 'Last name',
        whatsapp: 'WhatsApp number (with country code)',
        degree: 'Degree level',
        degBachelor: 'Bachelor',
        degMaster: 'Master',
        degPhd: 'PhD',
        topic: 'Thesis topic / working title',
        topicPlaceholder: 'e.g. Impact of digital transformation on higher education...',
        notes: 'Extra notes (optional)',
        notesPlaceholder: 'Major, university, target chapters, preferred timeline...',
        send: 'Submit thesis inquiry',
        sending: 'Submitting inquiry...',
        successTitle: 'Our team will contact you soon',
        successDesc: 'We received your inquiry successfully. Expect a WhatsApp message from our team shortly to confirm details.',
        refLabel: 'Inquiry reference code',
        copy: 'Copy code',
        copied: 'Copied!',
        copyFail: 'Please copy manually.',
        goHome: 'Back home',
        goTools: 'Explore free tools',
        asideTitle: 'How it works',
        asideSteps: [
          ['cap', 'Choose Bachelor, Master, or PhD and enter your topic.'],
          ['wa', 'Our team messages you on WhatsApp with scope & schedule.'],
          ['spark', 'Step-by-step preparation until final submission readiness.']
        ],
        privacyNote: 'Your contact info is kept strictly private and never shared with third parties.'
      };

  const selectedDegree: { value: ThesisDegree } = { value: 'master' };
  let busy = false;

  root.innerHTML = `<header class="header"><div class="header-inner wrap">
    <div class="header-start-group">
      ${drawerTriggerHtml(lang)}
      <a class="brand" href="${localizePath('/', lang)}" data-nav="/">${logo}<span><strong class="brand-name">${ar ? 'وقاية <b>برو</b>' : 'WI9AYAH <b>PRO</b>'}</strong><small class="brand-caption">${ar ? 'خدمات أكاديمية' : 'Academic Services'}</small></span></a>
    </div>
    <div class="header-actions">
      <button class="secondary small header-desktop-only" id="thp-back" type="button">${ico('back')} ${t.backHome}</button>
      <button class="language" id="thp-lang" type="button"><span class="lang-desktop">${ar ? 'English' : 'العربية'}</span><span class="lang-mobile">${ar ? 'EN' : 'AR'}</span></button>
    </div>
  </div></header>
  <main class="wrap service-page-main">
    <div class="service-page-head">
      <span class="kicker">${t.kicker}</span>
      <h1>${t.title}</h1>
      <p>${t.sub}</p>
    </div>
    <div class="service-page-grid">
      <section class="service-page-card" id="thp-card"></section>
      <aside class="service-page-aside aside-warm">
        <h2>${t.asideTitle}</h2>
        <ul class="aside-checklist">
          ${t.asideSteps.map(([k, txt]) => `<li><span class="aside-ico warm">${ico(k as keyof typeof icons)}</span><span>${txt}</span></li>`).join('')}
        </ul>
        <p class="aside-privacy">${ico('shield')} <span>${t.privacyNote}</span></p>
      </aside>
    </div>
  </main>
  ${footerHtml}`;

  root.querySelector('#thp-back')!.addEventListener('click', () => onNavigate('/'));
  root.querySelector('#thp-lang')!.addEventListener('click', onToggleLanguage);
  onBindFooter(root);

  const card = root.querySelector<HTMLElement>('#thp-card')!;

  const drawForm = () => {
    card.innerHTML = `<form id="thp-form" class="thesis-form service-page-form" novalidate>
      <div class="form-two-col">
        <label class="field-block">${t.first}<input id="thp-first" type="text" required maxlength="100" autocomplete="given-name" /></label>
        <label class="field-block">${t.last}<input id="thp-last" type="text" required maxlength="100" autocomplete="family-name" /></label>
      </div>
      <label class="field-block">${t.whatsapp}
        <input id="thp-wa" class="num-latn" type="tel" required dir="ltr" maxlength="32" placeholder="+20 100 123 4567" autocomplete="tel" />
      </label>
      <fieldset class="degree-fieldset">
        <legend>${t.degree}</legend>
        <div class="degree-pills">
          <button type="button" class="degree-pill" data-deg="bachelor">${t.degBachelor}</button>
          <button type="button" class="degree-pill is-active" data-deg="master">${t.degMaster}</button>
          <button type="button" class="degree-pill" data-deg="phd">${t.degPhd}</button>
        </div>
      </fieldset>
      <label class="field-block">${t.topic}
        <input id="thp-topic" type="text" required minlength="3" maxlength="500" placeholder="${escapeHtml(t.topicPlaceholder)}" />
      </label>
      <label class="field-block">${t.notes}
        <textarea id="thp-notes" rows="4" maxlength="2000" placeholder="${escapeHtml(t.notesPlaceholder)}"></textarea>
      </label>
      <input class="hp-field" id="thp-web" name="website" type="text" tabindex="-1" autocomplete="off" aria-hidden="true" />
      <p id="thp-error" class="error" role="alert"></p>
      <div class="service-form-actions">
        <span></span>
        <button type="submit" class="thesis-cta-btn large" id="thp-submit">${t.send} ${ico('arrow')}</button>
      </div>
    </form>`;

    const errEl = card.querySelector<HTMLElement>('#thp-error')!;
    card.querySelectorAll<HTMLButtonElement>('[data-deg]').forEach(btn => {
      btn.addEventListener('click', () => {
        selectedDegree.value = (btn.dataset.deg as ThesisDegree) || 'master';
        card.querySelectorAll('[data-deg]').forEach(b => b.classList.toggle('is-active', b === btn));
      });
    });

    card.querySelector('#thp-form')!.addEventListener('submit', async e => {
      e.preventDefault();
      if (busy) return;
      errEl.textContent = '';

      const first = card.querySelector<HTMLInputElement>('#thp-first')!.value.trim();
      const last = card.querySelector<HTMLInputElement>('#thp-last')!.value.trim();
      const whatsapp = card.querySelector<HTMLInputElement>('#thp-wa')!.value.trim();
      const topic = card.querySelector<HTMLInputElement>('#thp-topic')!.value.trim();
      const notes = card.querySelector<HTMLTextAreaElement>('#thp-notes')!.value.trim();
      const website = card.querySelector<HTMLInputElement>('#thp-web')!.value;

      if (!first || !last) {
        errEl.textContent = getApiErrorMessage('missing_name', lang);
        return;
      }
      if (whatsapp.replace(/\D/g, '').length < 7) {
        errEl.textContent = getApiErrorMessage('invalid_whatsapp', lang);
        return;
      }
      if (topic.length < 3) {
        errEl.textContent = getApiErrorMessage('invalid_topic', lang);
        return;
      }

      const submitBtn = card.querySelector<HTMLButtonElement>('#thp-submit')!;
      busy = true;
      submitBtn.disabled = true;
      submitBtn.textContent = t.sending;

      try {
        const res = await submitThesisInquiry(
          { first, last, whatsapp, degree: selectedDegree.value, topic, notes, lang, website },
          accessToken || null
        );
        drawSuccess(res.code);
      } catch (err) {
        const code = err instanceof ApiError ? err.code : 'service_error';
        errEl.textContent = getApiErrorMessage(code, lang);
      } finally {
        busy = false;
        submitBtn.disabled = false;
        submitBtn.innerHTML = `${t.send} ${ico('arrow')}`;
      }
    });
  };

  const drawSuccess = (refCode: string) => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    card.innerHTML = `<div class="thesis-success${reduced ? ' reduced' : ''}">
      <div class="thesis-check-stage" aria-hidden="true">
        <span class="thesis-pulse-ring"></span>
        <svg class="thesis-check-svg" viewBox="0 0 80 80" fill="none">
          <circle class="thesis-circle" cx="40" cy="40" r="35" stroke="#17665c" stroke-width="4" stroke-linecap="round"/>
          <path class="thesis-tick" d="M24 41.5 34.5 52 57 29" stroke="#17665c" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </div>
      <h2>${t.successTitle}</h2>
      <p class="thesis-success-desc">${t.successDesc}</p>
      <div class="thesis-ref-box">
        <small>${t.refLabel}</small>
        <div class="code-box">
          <strong class="num-latn" id="thp-ref" dir="ltr"></strong>
          <button type="button" class="secondary small" id="thp-copy">${ico('copy')} ${t.copy}</button>
        </div>
        <span id="thp-copy-status" class="copy-status" aria-live="polite"></span>
      </div>
      <div class="service-form-actions center-actions">
        <button type="button" class="primary large" id="thp-home">${t.goHome}</button>
        <button type="button" class="secondary" id="thp-tools">${t.goTools}</button>
      </div>
    </div>`;
    card.querySelector('#thp-ref')!.textContent = refCode;
    card.querySelector('#thp-home')!.addEventListener('click', () => onNavigate('/'));
    card.querySelector('#thp-tools')!.addEventListener('click', () => onNavigate('/tools'));
    card.querySelector('#thp-copy')!.addEventListener('click', async () => {
      const s = card.querySelector('#thp-copy-status')!;
      try {
        await navigator.clipboard.writeText(refCode);
        s.textContent = t.copied;
      } catch {
        s.textContent = t.copyFail;
      }
    });
    window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
  };

  drawForm();
}
