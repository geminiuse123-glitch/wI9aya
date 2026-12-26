import {
  ApiError,
  fetchAccountFileUrl,
  fetchAccountMe,
  fetchAccountMessages,
  formatBytes,
  formatCountdown,
  formatDateTimeLatn,
  getApiErrorMessage,
  getCitationLabel,
  getDocTypeLabel,
  getFontLabel,
  getPushPublicKey,
  getSpacingLabel,
  isImageFile,
  rateRequest,
  removePushSubscription,
  requestRevision,
  savePushSubscription,
  sendAccountMessage,
  signupAccount,
  updateAccountProfile,
  validateAvatarFile,
  type AccountMeResponse,
  type AccountRequestDTO,
  type FileDTO,
  type Language,
  type RequestStatus,
  type SupportMessageDTO
} from './api';
import { supabase } from './supabase';
import { drawerTriggerHtml } from './drawer';
import { localizePath } from './i18n';
import { openFileViewer } from './viewer';

function renderAccountSkeleton(container: HTMLElement, loadingLabel: string) {
  container.innerHTML = `<div class="acc-skeleton-wrap" role="status" aria-live="polite" aria-label="${loadingLabel}">
    <div class="acc-sk-banner">
      <div class="acc-sk-id">
        <span class="sk sk-circle"></span>
        <div class="acc-sk-lines">
          <span class="sk sk-line sk-w-45"></span>
          <span class="sk sk-line sk-w-30"></span>
        </div>
      </div>
      <div class="acc-sk-pills">
        <span class="sk sk-pill"></span>
        <span class="sk sk-pill"></span>
        <span class="sk sk-pill"></span>
      </div>
    </div>
    <div class="acc-sk-tabs">
      <span class="sk sk-tab"></span>
      <span class="sk sk-tab"></span>
      <span class="sk sk-tab"></span>
    </div>
    <div class="acc-sk-card">
      <span class="sk sk-line sk-w-35"></span>
      <span class="sk sk-bar"></span>
      <span class="sk sk-line sk-w-70"></span>
      <span class="sk sk-line sk-w-50"></span>
    </div>
    <div class="acc-sk-loader-note">
      <span class="acc-clean-spinner" aria-hidden="true"></span>
      <small>${loadingLabel}</small>
    </div>
  </div>`;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const buffer = new ArrayBuffer(raw.length);
  const out = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text?: string,
  className?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function statusLabel(status: RequestStatus, ar: boolean): { text: string; tone: string } {
  if (status === 'waiting_merge') {
    return { text: ar ? 'انتظار الدمج' : 'Waiting merge', tone: 'warning' };
  }
  if (status === 'completed') {
    return { text: ar ? 'جاهز للتسليم' : 'Ready', tone: 'success' };
  }
  if (status === 'cancelled') {
    return { text: ar ? 'ملغى' : 'Cancelled', tone: 'danger' };
  }
  return { text: ar ? 'قيد التنفيذ' : 'In progress', tone: 'info' };
}

function avatarNode(avatarUrl: string | null, name: string, sizeClass = 'avatar-md'): HTMLElement {
  if (avatarUrl) {
    const img = el('img', undefined, `avatar ${sizeClass}`);
    img.src = avatarUrl;
    img.alt = name;
    return img;
  }
  const initials = (name || 'W')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(p => p[0])
    .join('')
    .toUpperCase();
  return el('span', initials || 'W', `avatar avatar-fallback ${sizeClass}`);
}

function fileExtBadge(file: FileDTO): string {
  const ext = (file.name.split('.').pop() || 'FILE').toUpperCase();
  return ext === 'JPEG' ? 'JPG' : ext.slice(0, 4);
}

export interface AccountViewOptions {
  root: HTMLElement;
  lang: Language;
  logo: string;
  initialAuthTab?: 'login' | 'signup';
  authNotice?: string;
  initialTab?: 'requests' | 'support' | 'profile';
  onToggleLanguage: () => void;
  onGoHome: () => void;
  onOpenNewRequest: () => void;
  onOpenAddition: (trackingCode: string) => void;
  onOpenThesis?: () => void;
  onAuthChanged: () => void | Promise<void>;
}

let activePollTimer: number | undefined;
let countdownTimer: number | undefined;

export function clearAccountPolling() {
  if (activePollTimer !== undefined) {
    window.clearInterval(activePollTimer);
    activePollTimer = undefined;
  }
  if (countdownTimer !== undefined) {
    window.clearInterval(countdownTimer);
    countdownTimer = undefined;
  }
}

export async function renderAccount(opts: AccountViewOptions) {
  clearAccountPolling();
  const { root, lang, logo } = opts;
  const ar = lang === 'ar';

  const t = ar
    ? {
        home: 'الرئيسية',
        signOut: 'خروج',
        authTitle: 'حساب الطالب',
        authSub: 'دخول فوري بدون تفعيل البريد الإلكتروني.',
        tabLogin: 'تسجيل الدخول',
        tabSignup: 'إنشاء حساب',
        first: 'الاسم',
        last: 'اللقب',
        email: 'البريد الإلكتروني',
        password: 'كلمة المرور',
        passHint: '8 أحرف على الأقل',
        avatarLabel: 'صورة يظهر فيها الوجه',
        avatarRequiredBadge: 'خطوة 1 مطلوبة',
        avatarHint: 'PNG أو JPG أو WebP · حد أقصى 2 MB',
        avatarPickBtn: 'اختيار صورة',
        avatarChange: 'تغيير الصورة',
        nextStep: 'التالي',
        prevStep: 'السابق',
        stepLabel: 'خطوة',
        ofLabel: 'من',
        loginBtn: 'تسجيل الدخول',
        signupBtn: 'إنشاء الحساب والدخول',
        working: 'جارٍ التنفيذ...',
        notConfigured: 'خدمة الحسابات غير مهيأة حالياً.',
        tabRequests: 'طلباتي',
        tabSupport: 'الدعم',
        tabProfile: 'حسابي',
        statTotal: 'الطلبات',
        statReady: 'المكتملة',
        statUnread: 'ردود جديدة',
        newRequest: 'طلب جديد',
        thesisBtn: 'تجهيز مذكرة',
        emptyTitle: 'لا توجد طلبات بعد',
        emptyReqs: 'ابدأ أول طلب تنسيق مجاني وسيظهر هنا مع خط زمني وتتبع مباشر.',
        detailsSummary: 'تفاصيل الطلب والملفات المرفقة',
        submittedFiles: 'الملفات المرسلة',
        additionsTitle: 'الإضافات',
        deliverablesTitle: 'العمل المنجز',
        deliveryNote: 'ملاحظة الفريق',
        addMore: 'إضافة للدمج',
        waitNotice: 'انتظار الدمج حتى',
        submittedAt: 'الإرسال',
        deliveredAt: 'التسليم',
        view: 'عرض',
        download: 'تنزيل',
        copy: 'نسخ',
        copied: 'تم النسخ',
        textLabel: 'النص المرفق',
        prefsTitle: 'التفضيلات',
        tlReceived: 'تم الاستلام',
        tlProgress: 'قيد التنفيذ',
        tlMerge: 'انتظار الدمج',
        tlDone: 'مكتمل',
        rateTitle: 'قيّم العمل',
        ratePlaceholder: 'ملاحظة اختيارية...',
        rateSave: 'إرسال',
        rateSaved: 'شكراً لتقييمك!',
        revOpenBtn: 'طلب تعديل بسيط',
        revTitle: 'وصف التعديل البسيط (مرة واحدة)',
        revPlaceholder: 'اكتب التعديل المطلوب بدقة...',
        revSend: 'إرسال التعديل',
        revSubmitted: 'تم طلب تعديل بسيط:',
        supportTitle: 'الدعم المباشر',
        supportSub: 'راسلنا وسنرد عليك هنا مباشرة.',
        supportPlaceholder: 'اكتب رسالتك...',
        supportSend: 'إرسال',
        supportEmpty: 'ابدأ المحادثة مع فريق وقاية برو.',
        supportYou: 'أنت',
        supportStaff: 'الدعم',
        refresh: 'تحديث',
        profileTitle: 'المعلومات الشخصية',
        profileSub: 'تحكّم في اسمك وصورتك وأمان حسابك بكل سهولة.',
        memberSince: 'عضو منذ',
        emailReadOnly: 'البريد الإلكتروني (معرّف الدخول)',
        storageCardTitle: 'مساحة التخزين والخصوصية',
        storageCardDesc: 'تُحفظ جميع ملفاتك وطلباتك المنجزة بأمان داخل حسابك لمدة سنة كاملة (365 يوماً) مع إمكانية القراءة والتنزيل في أي وقت.',
        storageBadge: 'حفظ آمن · 365 يوماً',
        privacyLink: 'سياسة الخصوصية',
        termsLink: 'الشروط والأحكام',
        showPass: 'إظهار',
        hidePass: 'إخفاء',
        saveProfile: 'حفظ التغييرات',
        savedProfile: '✓ تم حفظ التغييرات بنجاح',
        changePassTitle: 'الأمان وكلمة المرور',
        newPassword: 'كلمة المرور الجديدة',
        updatePass: 'تحديث كلمة المرور',
        passUpdated: '✓ تم تحديث كلمة المرور بنجاح',
        pushTitle: 'إشعارات الحساب',
        pushDesc: 'تنبيه فوري عند تسليم ملفك أو رد الدعم.',
        pushEnable: 'تفعيل الإشعارات',
        pushDisable: 'إيقاف الإشعارات',
        pushEnabledMsg: 'الإشعارات مفعّلة.',
        pushUnavailable: 'بانتظار تفعيل مفاتيح الإشعارات على الخادم.',
        pushDenied: 'الإشعارات محظورة من إعدادات المتصفح.',
        pushUnsupported: 'غير مدعوم بهذا المتصفح.',
        loading: 'جارٍ تجهيز مساحتك...'
      }
    : {
        home: 'Home',
        signOut: 'Sign out',
        authTitle: 'Student account',
        authSub: 'Instant access — no email verification needed.',
        tabLogin: 'Sign in',
        tabSignup: 'Sign up',
        first: 'First name',
        last: 'Last name',
        email: 'Email address',
        password: 'Password',
        passHint: '8+ characters',
        avatarLabel: 'Face-visible photo',
        avatarRequiredBadge: 'Step 1 required',
        avatarHint: 'PNG, JPG, or WebP · max 2 MB',
        avatarPickBtn: 'Choose photo',
        avatarChange: 'Change photo',
        nextStep: 'Next',
        prevStep: 'Back',
        stepLabel: 'Step',
        ofLabel: 'of',
        loginBtn: 'Sign in',
        signupBtn: 'Create account',
        working: 'Working...',
        notConfigured: 'Account service is not configured yet.',
        tabRequests: 'Requests',
        tabSupport: 'Support',
        tabProfile: 'Profile',
        statTotal: 'Requests',
        statReady: 'Ready',
        statUnread: 'Unread',
        newRequest: 'New request',
        thesisBtn: 'Thesis prep',
        emptyTitle: 'No requests yet',
        emptyReqs: 'Start your first free formatting request to track it right here.',
        detailsSummary: 'Request details & attachments',
        submittedFiles: 'Submitted files',
        additionsTitle: 'Additions',
        deliverablesTitle: 'Completed work',
        deliveryNote: 'Team note',
        addMore: 'Add to merge',
        waitNotice: 'Merge wait until',
        submittedAt: 'Sent',
        deliveredAt: 'Delivered',
        view: 'View',
        download: 'Download',
        copy: 'Copy',
        copied: 'Copied',
        textLabel: 'Attached text',
        prefsTitle: 'Preferences',
        tlReceived: 'Received',
        tlProgress: 'In progress',
        tlMerge: 'Merge wait',
        tlDone: 'Delivered',
        rateTitle: 'Rate work',
        ratePlaceholder: 'Optional note...',
        rateSave: 'Save',
        rateSaved: 'Thanks for rating!',
        revOpenBtn: 'Minor revision',
        revTitle: 'One minor revision allowed',
        revPlaceholder: 'Describe the small edit...',
        revSend: 'Submit edit',
        revSubmitted: 'Revision requested:',
        supportTitle: 'Direct support',
        supportSub: 'Message us and receive replies here.',
        supportPlaceholder: 'Write a message...',
        supportSend: 'Send',
        supportEmpty: 'Start a conversation with WI9AYAH PRO.',
        supportYou: 'You',
        supportStaff: 'Support',
        refresh: 'Refresh',
        profileTitle: 'Personal info',
        profileSub: 'Manage your name, photo, and security effortlessly.',
        memberSince: 'Member since',
        emailReadOnly: 'Email address (sign-in ID)',
        storageCardTitle: 'Storage & privacy',
        storageCardDesc: 'All submitted and delivered files are safely stored inside your account for 1 full year (365 days) with instant in-app reading.',
        storageBadge: 'Safe storage · 365 days',
        privacyLink: 'Privacy policy',
        termsLink: 'Terms',
        showPass: 'Show',
        hidePass: 'Hide',
        saveProfile: 'Save changes',
        savedProfile: '✓ Changes saved successfully',
        changePassTitle: 'Security & password',
        newPassword: 'New password',
        updatePass: 'Update password',
        passUpdated: '✓ Password updated successfully',
        pushTitle: 'Account alerts',
        pushDesc: 'Get notified when files arrive or support replies.',
        pushEnable: 'Enable alerts',
        pushDisable: 'Disable alerts',
        pushEnabledMsg: 'Alerts enabled.',
        pushUnavailable: 'Server push keys pending setup.',
        pushDenied: 'Notifications blocked in browser settings.',
        pushUnsupported: 'Not supported on this browser.',
        loading: 'Preparing your workspace...'
      };

  root.innerHTML = `<header class="header"><div class="header-inner wrap">
    <div class="header-start-group">
      ${drawerTriggerHtml(lang)}
      <a class="brand" href="${localizePath('/', lang)}" id="acc-brand">${logo}<span><strong class="brand-name">${ar ? 'وقاية <b>برو</b>' : 'WI9AYAH <b>PRO</b>'}</strong><small class="brand-caption">${ar ? 'مساحة الطالب' : 'Student Portal'}</small></span></a>
    </div>
    <div class="header-actions">
      <button class="secondary small header-desktop-only" id="acc-home" type="button">${t.home}</button>
      <button class="language" id="acc-lang" type="button"><span class="lang-desktop">${ar ? 'English' : 'العربية'}</span><span class="lang-mobile">${ar ? 'EN' : 'AR'}</span></button>
    </div>
  </div></header>
  <main class="wrap account-main" id="acc-body"></main>`;

  root.querySelector('#acc-home')!.addEventListener('click', () => {
    clearAccountPolling();
    opts.onGoHome();
  });
  root.querySelector('#acc-brand')!.addEventListener('click', e => {
    e.preventDefault();
    clearAccountPolling();
    opts.onGoHome();
  });
  root.querySelector('#acc-lang')!.addEventListener('click', () => {
    clearAccountPolling();
    opts.onToggleLanguage();
  });

  const body = root.querySelector<HTMLElement>('#acc-body')!;

  if (!supabase) {
    body.append(el('div', t.notConfigured, 'admin-alert warning'));
    return;
  }

  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData?.session?.access_token || '';

  if (!token) {
    renderAuthCard(body, opts.initialAuthTab || 'login', opts.authNotice || '');
    return;
  }

  renderAccountSkeleton(body, t.loading);
  let me: AccountMeResponse;
  try {
    me = await fetchAccountMe(token);
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      await supabase.auth.signOut().catch(() => {});
      await opts.onAuthChanged();
      renderAuthCard(body, 'login', getApiErrorMessage('unauthorized', lang));
      return;
    }
    body.replaceChildren(el('div', getApiErrorMessage(err instanceof ApiError ? err.code : 'service_error', lang), 'admin-alert error'));
    return;
  }

  renderPortal(body, token, me, opts.initialTab || 'requests');

  function renderAuthCard(container: HTMLElement, mode: 'login' | 'signup', notice: string) {
    container.replaceChildren();
    const card = el('section', undefined, 'auth-card clean-auth-card');
    card.append(el('span', ar ? 'بوابة الطلبة' : 'WI9AYAH PRO', 'kicker'));
    card.append(el('h1', t.authTitle));
    card.append(el('p', t.authSub, 'clean-muted'));

    if (notice) card.append(el('div', notice, 'admin-alert info'));

    const tabs = el('div', undefined, 'seg-tabs');
    const loginTab = el('button', t.tabLogin, mode === 'login' ? 'seg-tab active' : 'seg-tab');
    loginTab.type = 'button';
    const signupTab = el('button', t.tabSignup, mode === 'signup' ? 'seg-tab active' : 'seg-tab');
    signupTab.type = 'button';
    tabs.append(loginTab, signupTab);
    card.append(tabs);

    const form = el('form', undefined, 'auth-form');
    const errorEl = el('p', '', 'error');
    errorEl.setAttribute('role', 'alert');

    loginTab.addEventListener('click', () => renderAuthCard(container, 'login', ''));
    signupTab.addEventListener('click', () => renderAuthCard(container, 'signup', ''));

    if (mode === 'login') {
      const emailL = el('label', t.email, 'field-block');
      const emailI = el('input');
      emailI.type = 'email';
      emailI.dir = 'ltr';
      emailI.required = true;
      emailI.autocomplete = 'email';
      emailL.append(emailI);

      const passL = el('label', t.password, 'field-block');
      const passI = el('input');
      passI.type = 'password';
      passI.dir = 'ltr';
      passI.required = true;
      passI.autocomplete = 'current-password';
      passL.append(passI);

      const submitBtn = el('button', t.loginBtn, 'primary full-btn');
      submitBtn.type = 'submit';
      form.append(emailL, passL, errorEl, submitBtn);

      form.addEventListener('submit', async e => {
        e.preventDefault();
        errorEl.textContent = '';
        submitBtn.disabled = true;
        submitBtn.textContent = t.working;
        try {
          const { data, error } = await supabase!.auth.signInWithPassword({
            email: emailI.value.trim(),
            password: passI.value
          });
          if (error || !data.session?.access_token) {
            errorEl.textContent = ar ? 'البريد الإلكتروني أو كلمة المرور غير صحيحة.' : 'Invalid email or password.';
            return;
          }
          await opts.onAuthChanged();
          const fresh = await fetchAccountMe(data.session.access_token);
          renderPortal(container, data.session.access_token, fresh, 'requests');
        } catch (err) {
          errorEl.textContent = getApiErrorMessage(err instanceof ApiError ? err.code : 'service_error', lang);
        } finally {
          submitBtn.disabled = false;
          submitBtn.textContent = t.loginBtn;
        }
      });
    } else {
      let pickedAvatar: File | null = null;
      let pickedPreviewUrl = '';
      let signupStep: 1 | 2 = 1;

      const drawSignupStep = () => {
        form.replaceChildren();
        errorEl.textContent = '';

        const progLbl = el('div', `${t.stepLabel} ${signupStep} ${t.ofLabel} 2`, 'progress-label num-latn');
        const progBar = el('div', undefined, 'progress');
        progBar.append(el('span', undefined, 'filled'), el('span', undefined, signupStep === 2 ? 'filled' : ''));
        form.append(progLbl, progBar);

        if (signupStep === 1) {
          const box = el('div', undefined, 'avatar-step-box');
          box.append(el('span', t.avatarRequiredBadge, 'tag warning'));
          box.append(el('h2', t.avatarLabel));
          box.append(el('p', t.avatarHint, 'clean-muted num-latn'));

          let previewNode = pickedPreviewUrl
            ? (() => {
                const img = el('img', undefined, 'avatar avatar-xl');
                img.src = pickedPreviewUrl;
                img.alt = '';
                return img;
              })()
            : avatarNode(null, '?', 'avatar-xl');

          const uploadLabel = el('label', undefined, 'upload-trigger secondary');
          const uploadText = el('span', pickedAvatar ? t.avatarChange : t.avatarPickBtn);
          const avatarInput = el('input');
          avatarInput.type = 'file';
          avatarInput.className = 'sr-only';
          avatarInput.accept = 'image/png,image/jpeg,image/webp';
          uploadLabel.append(uploadText, avatarInput);

          const pickedName = el('small', pickedAvatar ? pickedAvatar.name : '', 'avatar-picked-name');
          if (!pickedAvatar) pickedName.classList.add('hidden');

          avatarInput.addEventListener('change', () => {
            const f = avatarInput.files?.[0] || null;
            if (!f) return;
            const vErr = validateAvatarFile(f, lang);
            if (vErr) {
              errorEl.textContent = vErr;
              avatarInput.value = '';
              return;
            }
            errorEl.textContent = '';
            if (pickedPreviewUrl) URL.revokeObjectURL(pickedPreviewUrl);
            pickedAvatar = f;
            pickedPreviewUrl = URL.createObjectURL(f);
            const img = el('img', undefined, 'avatar avatar-xl');
            img.src = pickedPreviewUrl;
            img.alt = '';
            previewNode.replaceWith(img);
            previewNode = img;
            uploadText.textContent = t.avatarChange;
            pickedName.textContent = f.name;
            pickedName.classList.remove('hidden');
          });

          const nextBtn = el('button', t.nextStep, 'primary full-btn');
          nextBtn.type = 'button';
          nextBtn.addEventListener('click', () => {
            if (!pickedAvatar) {
              errorEl.textContent = getApiErrorMessage('avatar_required', lang);
              return;
            }
            signupStep = 2;
            drawSignupStep();
          });

          box.append(previewNode, uploadLabel, pickedName);
          form.append(box, errorEl, nextBtn);
          return;
        }

        const chosenRow = el('div', undefined, 'avatar-chosen-row');
        const thumb = el('img', undefined, 'avatar avatar-md');
        thumb.src = pickedPreviewUrl;
        thumb.alt = '';
        const chosenMeta = el('div');
        chosenMeta.append(el('strong', pickedAvatar?.name || t.avatarLabel));
        const changeBtn = el('button', t.avatarChange, 'text-button copy-mini');
        changeBtn.type = 'button';
        changeBtn.addEventListener('click', () => {
          signupStep = 1;
          drawSignupStep();
        });
        chosenMeta.append(changeBtn);
        chosenRow.append(thumb, chosenMeta);

        const row = el('div', undefined, 'form-two-col');
        const firstL = el('label', t.first, 'field-block');
        const firstI = el('input');
        firstI.required = true;
        firstI.maxLength = 100;
        firstL.append(firstI);

        const lastL = el('label', t.last, 'field-block');
        const lastI = el('input');
        lastI.required = true;
        lastI.maxLength = 100;
        lastL.append(lastI);
        row.append(firstL, lastL);

        const emailL = el('label', t.email, 'field-block');
        const emailI = el('input');
        emailI.type = 'email';
        emailI.dir = 'ltr';
        emailI.required = true;
        emailL.append(emailI);

        const passL = el('label', `${t.password} (${t.passHint})`, 'field-block');
        const passI = el('input');
        passI.type = 'password';
        passI.dir = 'ltr';
        passI.required = true;
        passI.minLength = 8;
        passL.append(passI);

        const termsL = el('label', undefined, 'check');
        const termsC = el('input');
        termsC.type = 'checkbox';
        termsC.required = true;
        const termsSpan = el('span');
        if (ar) {
          const l1 = el('a', 'الشروط', 'inline-link'); l1.href = localizePath('/terms', lang); l1.target = '_blank';
          const l2 = el('a', 'الخصوصية', 'inline-link'); l2.href = localizePath('/privacy', lang); l2.target = '_blank';
          termsSpan.append('أوافق على ', l1, ' و', l2, ' وحفظ الملفات لمدة سنة كاملة.');
        } else {
          const l1 = el('a', 'Terms', 'inline-link'); l1.href = localizePath('/terms', lang); l1.target = '_blank';
          const l2 = el('a', 'Privacy', 'inline-link'); l2.href = localizePath('/privacy', lang); l2.target = '_blank';
          termsSpan.append('I agree to ', l1, ', ', l2, ', and 1-year file storage.');
        }
        termsL.append(termsC, termsSpan);

        const actions = el('div', undefined, 'service-form-actions');
        const backBtn = el('button', t.prevStep, 'secondary');
        backBtn.type = 'button';
        backBtn.addEventListener('click', () => {
          signupStep = 1;
          drawSignupStep();
        });
        const submitBtn = el('button', t.signupBtn, 'primary');
        submitBtn.type = 'submit';
        actions.append(backBtn, submitBtn);

        form.append(chosenRow, row, emailL, passL, termsL, errorEl, actions);

        form.onsubmit = async e => {
          e.preventDefault();
          errorEl.textContent = '';
          if (!pickedAvatar) {
            errorEl.textContent = getApiErrorMessage('avatar_required', lang);
            return;
          }
          if (!termsC.checked) {
            errorEl.textContent = getApiErrorMessage('terms_required', lang);
            return;
          }
          submitBtn.disabled = true;
          submitBtn.textContent = t.working;
          try {
            await signupAccount({
              first: firstI.value.trim(),
              last: lastI.value.trim(),
              email: emailI.value.trim(),
              password: passI.value,
              terms: true,
              avatarFile: pickedAvatar
            });
            const { data, error } = await supabase!.auth.signInWithPassword({
              email: emailI.value.trim(),
              password: passI.value
            });
            if (error || !data.session?.access_token) {
              errorEl.textContent = getApiErrorMessage('unauthorized', lang);
              return;
            }
            if (pickedPreviewUrl) URL.revokeObjectURL(pickedPreviewUrl);
            await opts.onAuthChanged();
            const fresh = await fetchAccountMe(data.session.access_token);
            renderPortal(container, data.session.access_token, fresh, 'requests');
          } catch (err) {
            errorEl.textContent = getApiErrorMessage(err instanceof ApiError ? err.code : 'signup_failed', lang);
          } finally {
            submitBtn.disabled = false;
            submitBtn.textContent = t.signupBtn;
          }
        };
      };

      drawSignupStep();
    }

    card.append(form);
    container.append(card);
  }

  function renderPortal(
    container: HTMLElement,
    accessToken: string,
    initialData: AccountMeResponse,
    initialTab: 'requests' | 'support' | 'profile'
  ) {
    let data = initialData;
    let activeTab = initialTab;

    const headerActions = root.querySelector('.header-actions')!;
    if (!headerActions.querySelector('#acc-signout')) {
      const signOutBtn = el('button', t.signOut, 'secondary small');
      signOutBtn.id = 'acc-signout';
      signOutBtn.type = 'button';
      signOutBtn.addEventListener('click', async () => {
        clearAccountPolling();
        await supabase!.auth.signOut().catch(() => {});
        signOutBtn.remove();
        await opts.onAuthChanged();
        renderAuthCard(body, 'login', '');
      });
      headerActions.prepend(signOutBtn);
    }

    function draw() {
      clearAccountPolling();
      container.replaceChildren();

      const readyCount = data.requests.filter(r => r.status === 'completed').length;

      // Clean, airy Profile Header Card
      const hero = el('section', undefined, 'acc-hero-card');
      const heroTop = el('div', undefined, 'acc-hero-top');
      const idBlock = el('div', undefined, 'acc-identity');
      idBlock.append(avatarNode(data.profile.avatarUrl, data.profile.name, 'avatar-ring-lg'));
      const names = el('div', undefined, 'acc-id-text');
      names.append(el('h1', data.profile.name));
      const em = el('span', data.profile.email, 'acc-email');
      em.dir = 'ltr';
      names.append(em);
      if (data.profile.createdAt) {
        names.append(el('small', `${t.memberSince}: ${formatDateTimeLatn(data.profile.createdAt, lang)}`, 'acc-member-since num-latn'));
      }
      idBlock.append(names);

      const ctaBlock = el('div', undefined, 'acc-hero-actions');
      const newReqBtn = el('button', `+ ${t.newRequest}`, 'primary small');
      newReqBtn.type = 'button';
      newReqBtn.addEventListener('click', () => opts.onOpenNewRequest());
      ctaBlock.append(newReqBtn);
      if (opts.onOpenThesis) {
        const thBtn = el('button', t.thesisBtn, 'secondary small');
        thBtn.type = 'button';
        thBtn.addEventListener('click', () => opts.onOpenThesis?.());
        ctaBlock.append(thBtn);
      }
      heroTop.append(idBlock, ctaBlock);

      const metricsRow = el('div', undefined, 'acc-metrics');
      const mkMetric = (val: number, lbl: string, tone = '') => {
        const m = el('div', undefined, `acc-metric${tone ? ` is-${tone}` : ''}`);
        m.append(el('strong', String(val), 'num-latn'), el('span', lbl));
        return m;
      };
      metricsRow.append(
        mkMetric(data.requests.length, t.statTotal),
        mkMetric(readyCount, t.statReady, 'good'),
        mkMetric(data.unreadSupportCount, t.statUnread, data.unreadSupportCount > 0 ? 'warn' : '')
      );

      hero.append(heroTop, metricsRow);
      container.append(hero);

      // Clean Segmented Tab Bar
      const tabs = el('div', undefined, 'acc-tabs');
      const mkTab = (id: 'requests' | 'support' | 'profile', label: string, badge = 0) => {
        const b = el('button', undefined, activeTab === id ? 'acc-tab is-active' : 'acc-tab');
        b.type = 'button';
        b.append(el('span', label));
        if (badge > 0) b.append(el('span', String(badge), 'acc-tab-badge num-latn'));
        b.addEventListener('click', () => {
          activeTab = id;
          draw();
        });
        return b;
      };
      tabs.append(
        mkTab('requests', t.tabRequests, data.requests.length),
        mkTab('support', t.tabSupport, data.unreadSupportCount),
        mkTab('profile', t.tabProfile)
      );
      container.append(tabs);

      const panel = el('section', undefined, 'acc-panel');
      container.append(panel);

      if (activeTab === 'requests') drawRequestsTab(panel);
      else if (activeTab === 'support') drawSupportTab(panel);
      else drawProfileTab(panel);
    }

    function fileRow(file: FileDTO, highlight = false) {
      const li = el('li', undefined, `acc-file-row${highlight ? ' is-delivered' : ''}`);
      const info = el('div', undefined, 'acc-file-info');
      info.append(el('span', fileExtBadge(file), `acc-ext-pill${isImageFile(file) ? ' is-img' : highlight ? ' is-done' : ''}`));
      const meta = el('div', undefined, 'acc-file-meta');
      const nameEl = el('strong', file.name);
      nameEl.dir = 'auto';
      meta.append(nameEl, el('small', formatBytes(file.size), 'num-latn'));
      info.append(meta);

      const btns = el('div', undefined, 'acc-file-btns');
      if (file.contentType === 'application/pdf' || isImageFile(file)) {
        const viewBtn = el('button', t.view, 'acc-mini-btn');
        viewBtn.type = 'button';
        viewBtn.addEventListener('click', async () => {
          viewBtn.disabled = true;
          try {
            const signed = await fetchAccountFileUrl(accessToken, file.id, 'view');
            openFileViewer({
              file,
              signedViewUrl: signed.url,
              lang,
              onDownload: async () => {
                try {
                  const dl = await fetchAccountFileUrl(accessToken, file.id, 'download');
                  const a = document.createElement('a');
                  a.href = dl.url;
                  a.download = dl.name;
                  a.rel = 'noopener noreferrer';
                  a.click();
                } catch { /* ignore */ }
              }
            });
          } catch (err) {
            window.alert(getApiErrorMessage(err instanceof ApiError ? err.code : 'service_error', lang));
          } finally {
            viewBtn.disabled = false;
          }
        });
        btns.append(viewBtn);
      }
      const dlBtn = el('button', t.download, 'acc-mini-btn is-primary');
      dlBtn.type = 'button';
      dlBtn.addEventListener('click', async () => {
        dlBtn.disabled = true;
        try {
          const signed = await fetchAccountFileUrl(accessToken, file.id, 'download');
          const a = document.createElement('a');
          a.href = signed.url;
          a.download = signed.name;
          a.rel = 'noopener noreferrer';
          a.click();
        } catch (err) {
          window.alert(getApiErrorMessage(err instanceof ApiError ? err.code : 'service_error', lang));
        } finally {
          dlBtn.disabled = false;
        }
      });
      btns.append(dlBtn);
      li.append(info, btns);
      return li;
    }

    function renderTimeline(r: AccountRequestDTO): HTMLElement {
      const hasMerge = r.additions.length > 0 || r.status === 'waiting_merge';
      const steps: { label: string; state: 'done' | 'active' | 'pending' }[] = [
        { label: t.tlReceived, state: 'done' },
        { label: t.tlProgress, state: r.status === 'completed' || hasMerge ? 'done' : 'active' }
      ];
      if (hasMerge) {
        steps.push({ label: t.tlMerge, state: r.status === 'completed' ? 'done' : 'active' });
      }
      steps.push({ label: t.tlDone, state: r.status === 'completed' ? 'done' : 'pending' });

      const ol = el('ol', undefined, 'req-timeline');
      steps.forEach(s => {
        const li = el('li', undefined, `tl-step is-${s.state}`);
        li.append(el('span', s.state === 'done' ? '✓' : '', 'tl-dot'), el('small', s.label));
        ol.append(li);
      });
      return ol;
    }

    function renderPrefsChips(r: AccountRequestDTO): HTMLElement | null {
      const chips: string[] = [];
      if (r.docType && r.docType !== 'other') chips.push(getDocTypeLabel(r.docType, lang));
      if (r.citationStyle && r.citationStyle !== 'none') chips.push(getCitationLabel(r.citationStyle, lang));
      if (r.fontChoice && r.fontChoice !== 'default') chips.push(getFontLabel(r.fontChoice, lang));
      if (r.lineSpacing && r.lineSpacing !== 'default') chips.push(getSpacingLabel(r.lineSpacing, lang));
      if (!chips.length && !r.formattingNotes) return null;

      const wrap = el('div', undefined, 'acc-prefs-clean');
      if (chips.length) {
        const row = el('div', undefined, 'pref-chips-summary');
        chips.forEach(c => row.append(el('span', c, 'pref-chip')));
        wrap.append(row);
      }
      if (r.formattingNotes) wrap.append(el('small', `${t.prefsTitle}: ${r.formattingNotes}`, 'clean-muted'));
      return wrap;
    }

    function renderFeedbackControls(r: AccountRequestDTO): HTMLElement {
      const wrap = el('div', undefined, 'feedback-panel');

      // Compact Star Rating Bar
      const rateBox = el('div', undefined, 'rate-box-clean');
      const rateTop = el('div', undefined, 'rate-top-line');
      rateTop.append(el('strong', t.rateTitle));
      let chosen = r.rating || 0;
      const starsRow = el('div', undefined, 'star-row');
      const starBtns: HTMLButtonElement[] = [];
      const syncStars = () => {
        starBtns.forEach((b, idx) => {
          const filled = idx + 1 <= chosen;
          b.classList.toggle('is-filled', filled);
          b.textContent = filled ? '★' : '☆';
          b.setAttribute('aria-pressed', String(idx + 1 === chosen));
        });
      };
      for (let i = 1; i <= 5; i++) {
        const sb = el('button', i <= chosen ? '★' : '☆', `star-btn${i <= chosen ? ' is-filled' : ''}`);
        sb.type = 'button';
        sb.setAttribute('aria-label', `${i}/5`);
        sb.addEventListener('click', () => {
          chosen = i;
          syncStars();
        });
        starBtns.push(sb);
        starsRow.append(sb);
      }
      rateTop.append(starsRow);

      const commentInp = el('input');
      commentInp.type = 'text';
      commentInp.maxLength = 1000;
      commentInp.placeholder = t.ratePlaceholder;
      commentInp.value = r.feedbackComment || '';
      const rateMsg = el('small', r.rating ? t.rateSaved : '', 'notice-inline');
      const rateErr = el('small', '', 'error');
      const rateBtn = el('button', t.rateSave, 'secondary small');
      rateBtn.type = 'button';
      rateBtn.addEventListener('click', async () => {
        rateErr.textContent = '';
        if (chosen < 1 || chosen > 5) {
          rateErr.textContent = getApiErrorMessage('invalid_rating', lang);
          return;
        }
        rateBtn.disabled = true;
        try {
          const res = await rateRequest(accessToken, r.id, chosen, commentInp.value.trim());
          r.rating = res.rating;
          r.feedbackComment = res.feedbackComment;
          r.ratedAt = res.ratedAt;
          rateMsg.textContent = t.rateSaved;
        } catch (err) {
          rateErr.textContent = getApiErrorMessage(err instanceof ApiError ? err.code : 'save_failed', lang);
        } finally {
          rateBtn.disabled = false;
        }
      });
      const rateRow = el('div', undefined, 'rate-actions-row');
      rateRow.append(commentInp, rateBtn);
      rateBox.append(rateTop, rateRow, rateMsg, rateErr);
      wrap.append(rateBox);

      // Single Minor Revision Request
      const revBox = el('div', undefined, 'revision-box');
      if ((r.revisionCount || 0) >= 1) {
        const submitted = el('div', undefined, 'acc-rev-done');
        submitted.append(el('strong', t.revSubmitted), el('p', r.revisionNote || ''));
        revBox.append(submitted);
      } else {
        const revToggle = el('button', `↻ ${t.revOpenBtn}`, 'acc-mini-btn');
        revToggle.type = 'button';
        const revForm = el('form', undefined, 'revision-form hidden');
        revForm.append(el('small', t.revTitle, 'clean-muted'));
        const revArea = el('textarea');
        revArea.rows = 2;
        revArea.maxLength = 1500;
        revArea.placeholder = t.revPlaceholder;
        revArea.required = true;
        const revErr = el('small', '', 'error');
        const revSend = el('button', t.revSend, 'primary small');
        revSend.type = 'submit';
        revForm.append(revArea, revErr, revSend);
        revToggle.addEventListener('click', () => {
          revForm.classList.toggle('hidden');
          if (!revForm.classList.contains('hidden')) revArea.focus();
        });
        revForm.addEventListener('submit', async e => {
          e.preventDefault();
          revErr.textContent = '';
          const note = revArea.value.trim();
          if (note.length < 3) {
            revErr.textContent = getApiErrorMessage('revision_note_required', lang);
            return;
          }
          revSend.disabled = true;
          try {
            const res = await requestRevision(accessToken, r.id, note);
            r.revisionCount = res.revisionCount;
            r.revisionNote = res.revisionNote;
            r.revisionRequestedAt = res.revisionRequestedAt;
            r.status = res.status;
            draw();
          } catch (err) {
            revErr.textContent = getApiErrorMessage(err instanceof ApiError ? err.code : 'save_failed', lang);
          } finally {
            revSend.disabled = false;
          }
        });
        revBox.append(revToggle, revForm);
      }
      wrap.append(revBox);
      return wrap;
    }

    function drawRequestsTab(panel: HTMLElement) {
      if (!data.requests.length) {
        const empty = el('div', undefined, 'acc-empty-state');
        empty.append(el('h2', t.emptyTitle), el('p', t.emptyReqs, 'clean-muted'));
        const btn = el('button', `+ ${t.newRequest}`, 'primary');
        btn.type = 'button';
        btn.addEventListener('click', () => opts.onOpenNewRequest());
        empty.append(btn);
        panel.append(empty);
        return;
      }

      const topRow = el('div', undefined, 'acc-list-bar');
      topRow.append(el('small', `${t.statTotal}: ${data.requests.length}`, 'clean-muted num-latn'));
      const refreshBtn = el('button', t.refresh, 'acc-mini-btn');
      refreshBtn.type = 'button';
      refreshBtn.addEventListener('click', async () => {
        refreshBtn.disabled = true;
        try {
          data = await fetchAccountMe(accessToken);
          draw();
        } finally {
          refreshBtn.disabled = false;
        }
      });
      topRow.append(refreshBtn);
      panel.append(topRow);

      const list = el('div', undefined, 'acc-req-list');
      const countdownEls: { node: HTMLElement; expiresAt: string }[] = [];

      for (const r of data.requests) {
        const card = el('article', undefined, `acc-req-card${r.status === 'completed' ? ' is-ready' : ''}`);
        const head = el('div', undefined, 'acc-req-head');
        const idGroup = el('div', undefined, 'acc-req-id');
        const codeStrong = el('strong', r.code, 'req-code num-latn');
        codeStrong.dir = 'ltr';
        const copyBtn = el('button', t.copy, 'acc-copy-btn');
        copyBtn.type = 'button';
        copyBtn.addEventListener('click', async () => {
          try {
            await navigator.clipboard.writeText(r.code);
            copyBtn.textContent = t.copied;
            window.setTimeout(() => { copyBtn.textContent = t.copy; }, 1600);
          } catch { /* ignore */ }
        });
        const st = statusLabel(r.status, ar);
        idGroup.append(codeStrong, copyBtn, el('span', st.text, `tag ${st.tone}`));

        const cd = formatCountdown(r.expiresAt, lang);
        const cdPill = el('span', cd.label, `countdown-pill num-latn is-${cd.level}`);
        countdownEls.push({ node: cdPill, expiresAt: r.expiresAt });
        head.append(idGroup, cdPill);
        card.append(head);

        if (r.status !== 'cancelled') card.append(renderTimeline(r));

        if (r.activeWaitUntil) {
          card.append(el('div', `${t.waitNotice}: ${formatDateTimeLatn(r.activeWaitUntil, lang)}`, 'admin-alert warning num-latn'));
        }

        // Highlighted Deliverables section
        if (r.deliverables.length || r.deliveryNote || r.status === 'completed') {
          const deliv = el('section', undefined, 'acc-deliv-card');
          const dHead = el('div', undefined, 'acc-deliv-head');
          dHead.append(el('h3', t.deliverablesTitle));
          if (r.deliveredAt) dHead.append(el('small', formatDateTimeLatn(r.deliveredAt, lang), 'clean-muted num-latn'));
          deliv.append(dHead);
          if (r.deliveryNote) deliv.append(el('p', r.deliveryNote, 'acc-note-text'));
          if (r.deliverables.length) {
            const ul = el('ul', undefined, 'acc-file-list');
            r.deliverables.forEach(f => ul.append(fileRow(f, true)));
            deliv.append(ul);
          }
          if (r.status === 'completed') deliv.append(renderFeedbackControls(r));
          card.append(deliv);
        }

        // Calm collapsible details for original files/prefs/additions so cards never feel cluttered
        const hasDetails = Boolean(r.files.length || r.text || r.additions.length || (r.docType && r.docType !== 'other') || (r.citationStyle && r.citationStyle !== 'none') || r.formattingNotes);
        if (hasDetails) {
          const det = el('details', undefined, 'acc-details');
          det.open = r.status !== 'completed';
          const countHint = r.files.length + r.additions.reduce((acc, a) => acc + a.files.length, 0);
          const sum = el('summary', countHint > 0 ? `${t.detailsSummary} (${countHint})` : t.detailsSummary, 'num-latn');
          det.append(sum);
          const bodyDiv = el('div', undefined, 'acc-details-body');
          bodyDiv.append(el('small', `${t.submittedAt}: ${formatDateTimeLatn(r.createdAt, lang)}`, 'clean-muted num-latn'));
          const prefsEl = renderPrefsChips(r);
          if (prefsEl) bodyDiv.append(prefsEl);
          if (r.files.length) {
            const ul = el('ul', undefined, 'acc-file-list');
            r.files.forEach(f => ul.append(fileRow(f)));
            bodyDiv.append(ul);
          }
          if (r.text) bodyDiv.append(el('p', r.text, 'admin-text'));
          r.additions.forEach((a, idx) => {
            const addBox = el('div', undefined, 'acc-add-item');
            addBox.append(el('small', `${t.additionsTitle} ${idx + 1} · ${formatDateTimeLatn(a.createdAt, lang)}`, 'clean-muted num-latn'));
            if (a.files.length) {
              const ul = el('ul', undefined, 'acc-file-list');
              a.files.forEach(f => ul.append(fileRow(f)));
              addBox.append(ul);
            }
            if (a.text) addBox.append(el('p', a.text, 'admin-text'));
            bodyDiv.append(addBox);
          });
          det.append(bodyDiv);
          card.append(det);
        }

        const foot = el('div', undefined, 'acc-req-foot');
        const addBtn = el('button', `+ ${t.addMore}`, 'acc-mini-btn');
        addBtn.type = 'button';
        addBtn.addEventListener('click', () => opts.onOpenAddition(r.code));
        foot.append(addBtn);
        card.append(foot);

        list.append(card);
      }

      panel.append(list);

      if (countdownEls.length) {
        countdownTimer = window.setInterval(() => {
          for (const item of countdownEls) {
            const next = formatCountdown(item.expiresAt, lang);
            item.node.textContent = next.label;
            item.node.className = `countdown-pill num-latn is-${next.level}`;
          }
        }, 30_000);
      }
    }

    function drawSupportTab(panel: HTMLElement) {
      const box = el('div', undefined, 'acc-support-card');
      const head = el('div', undefined, 'acc-list-bar');
      const titles = el('div');
      titles.append(el('h2', t.supportTitle), el('small', t.supportSub, 'clean-muted'));
      const refreshBtn = el('button', t.refresh, 'acc-mini-btn');
      refreshBtn.type = 'button';
      head.append(titles, refreshBtn);

      const thread = el('div', undefined, 'chat-thread acc-chat-thread');
      thread.setAttribute('aria-live', 'polite');
      thread.innerHTML = `<div class="chat-sk-wrap"><span class="sk sk-bubble"></span><span class="sk sk-bubble is-mine"></span></div>`;

      const form = el('form', undefined, 'acc-chat-form');
      const textarea = el('textarea');
      textarea.rows = 2;
      textarea.maxLength = 5000;
      textarea.placeholder = t.supportPlaceholder;
      textarea.required = true;
      const sendBtn = el('button', t.supportSend, 'primary small');
      sendBtn.type = 'submit';
      const errEl = el('p', '', 'error');
      const row = el('div', undefined, 'acc-chat-row');
      row.append(textarea, sendBtn);
      form.append(row, errEl);

      box.append(head, thread, form);
      panel.append(box);

      function renderMessages(msgs: SupportMessageDTO[]) {
        thread.replaceChildren();
        if (!msgs.length) {
          thread.append(el('p', t.supportEmpty, 'admin-empty'));
          return;
        }
        for (const m of msgs) {
          const isMe = m.senderRole === 'student';
          const bubble = el('div', undefined, `chat-bubble ${isMe ? 'mine' : 'theirs'}`);
          const meta = el('div', undefined, 'chat-meta');
          meta.append(el('strong', isMe ? t.supportYou : t.supportStaff), el('small', formatDateTimeLatn(m.createdAt, lang), 'num-latn'));
          bubble.append(meta, el('p', m.body));
          thread.append(bubble);
        }
        thread.scrollTop = thread.scrollHeight;
      }

      async function loadMsgs() {
        try {
          const res = await fetchAccountMessages(accessToken);
          data.unreadSupportCount = 0;
          renderMessages(res.messages);
        } catch { /* ignore */ }
      }

      refreshBtn.addEventListener('click', () => void loadMsgs());
      form.addEventListener('submit', async e => {
        e.preventDefault();
        errEl.textContent = '';
        const text = textarea.value.trim();
        if (!text) return;
        sendBtn.disabled = true;
        try {
          await sendAccountMessage(accessToken, text);
          textarea.value = '';
          await loadMsgs();
        } catch (err) {
          errEl.textContent = getApiErrorMessage(err instanceof ApiError ? err.code : 'service_error', lang);
        } finally {
          sendBtn.disabled = false;
        }
      });

      void loadMsgs();
      activePollTimer = window.setInterval(() => void loadMsgs(), 15_000);
    }

    function drawProfileTab(panel: HTMLElement) {
      const grid = el('div', undefined, 'acc-profile-grid');

      // Card 1: Personal Info & Avatar
      const infoCard = el('section', undefined, 'acc-settings-card');
      infoCard.append(el('h2', t.profileTitle), el('p', t.profileSub, 'clean-muted'));

      const form = el('form', undefined, 'auth-form');
      let nextAvatar: File | null = null;

      const picker = el('div', undefined, 'acc-avatar-row');
      let prev = avatarNode(data.profile.avatarUrl, data.profile.name, 'avatar-ring-lg');
      const uploadLbl = el('label', undefined, 'secondary small acc-upload-btn');
      const inp = el('input');
      inp.type = 'file';
      inp.className = 'sr-only';
      inp.accept = 'image/png,image/jpeg,image/webp';
      uploadLbl.append(el('span', t.avatarChange), inp);
      const pickerMeta = el('div', undefined, 'acc-avatar-meta');
      pickerMeta.append(uploadLbl, el('small', t.avatarHint, 'clean-muted num-latn'));
      picker.append(prev, pickerMeta);

      const statusMsg = el('small', '', 'notice-inline');
      const errMsg = el('small', '', 'error');

      inp.addEventListener('change', () => {
        const f = inp.files?.[0] || null;
        if (!f) return;
        const vErr = validateAvatarFile(f, lang);
        if (vErr) {
          errMsg.textContent = vErr;
          inp.value = '';
          return;
        }
        errMsg.textContent = '';
        nextAvatar = f;
        const img = el('img', undefined, 'avatar avatar-ring-lg');
        img.src = URL.createObjectURL(f);
        img.alt = '';
        prev.replaceWith(img);
        prev = img;
      });

      const row = el('div', undefined, 'form-two-col');
      const firstL = el('label', t.first, 'field-block');
      const firstI = el('input');
      firstI.required = true;
      firstI.maxLength = 100;
      firstI.value = data.profile.firstName;
      firstL.append(firstI);

      const lastL = el('label', t.last, 'field-block');
      const lastI = el('input');
      lastI.required = true;
      lastI.maxLength = 100;
      lastI.value = data.profile.lastName;
      lastL.append(lastI);
      row.append(firstL, lastL);

      const emailReadL = el('label', t.emailReadOnly, 'field-block');
      const emailReadI = el('input');
      emailReadI.type = 'email';
      emailReadI.dir = 'ltr';
      emailReadI.value = data.profile.email;
      emailReadI.readOnly = true;
      emailReadI.className = 'readonly-input';
      emailReadL.append(emailReadI);

      const saveBtn = el('button', t.saveProfile, 'primary');
      saveBtn.type = 'submit';
      form.append(picker, row, emailReadL, errMsg, statusMsg, saveBtn);
      form.addEventListener('submit', async e => {
        e.preventDefault();
        errMsg.textContent = '';
        statusMsg.textContent = '';
        saveBtn.disabled = true;
        try {
          const updated = await updateAccountProfile(accessToken, {
            first: firstI.value.trim(),
            last: lastI.value.trim(),
            avatarFile: nextAvatar,
            removeAvatar: false
          });
          data.profile = updated.profile;
          nextAvatar = null;
          statusMsg.textContent = t.savedProfile;
          await opts.onAuthChanged();
          draw();
        } catch (err) {
          errMsg.textContent = getApiErrorMessage(err instanceof ApiError ? err.code : 'save_failed', lang);
        } finally {
          saveBtn.disabled = false;
        }
      });
      infoCard.append(form);

      // Card 2: Notifications & Password
      const secCol = el('div', undefined, 'acc-settings-stack');

      const pushCard = el('section', undefined, 'acc-settings-card');
      pushCard.append(el('h2', t.pushTitle), el('p', t.pushDesc, 'clean-muted'));
      const pushBtn = el('button', t.pushEnable, 'secondary small');
      pushBtn.type = 'button';
      const pushStatus = el('small', '', 'clean-muted');
      pushCard.append(pushBtn, pushStatus);

      const initPush = async () => {
        if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
          pushBtn.disabled = true;
          pushStatus.textContent = t.pushUnsupported;
          return;
        }
        const cfg = await getPushPublicKey();
        if (!cfg.enabled || !cfg.publicKey) {
          pushBtn.disabled = true;
          pushStatus.textContent = t.pushUnavailable;
          return;
        }
        if (typeof Notification !== 'undefined' && Notification.permission === 'denied') {
          pushBtn.disabled = true;
          pushStatus.textContent = t.pushDenied;
          return;
        }
        try {
          const reg = await navigator.serviceWorker.ready;
          let subscribed = Boolean(await reg.pushManager.getSubscription());
          const syncBtn = () => {
            pushBtn.textContent = subscribed ? t.pushDisable : t.pushEnable;
            pushBtn.className = subscribed ? 'secondary small' : 'primary small';
            pushStatus.textContent = subscribed ? t.pushEnabledMsg : '';
          };
          syncBtn();
          pushBtn.addEventListener('click', async () => {
            pushBtn.disabled = true;
            try {
              if (subscribed) {
                const cur = await reg.pushManager.getSubscription();
                if (cur) {
                  await removePushSubscription(accessToken, cur.endpoint).catch(() => {});
                  await cur.unsubscribe().catch(() => {});
                }
                subscribed = false;
                syncBtn();
              } else {
                const perm = await Notification.requestPermission();
                if (perm !== 'granted') {
                  pushStatus.textContent = t.pushDenied;
                  return;
                }
                const sub = await reg.pushManager.subscribe({
                  userVisibleOnly: true,
                  applicationServerKey: urlBase64ToUint8Array(cfg.publicKey!)
                });
                await savePushSubscription(accessToken, sub.toJSON());
                subscribed = true;
                syncBtn();
              }
            } catch {
              pushStatus.textContent = getApiErrorMessage('service_error', lang);
            } finally {
              pushBtn.disabled = false;
            }
          });
        } catch {
          pushBtn.disabled = true;
          pushStatus.textContent = t.pushUnsupported;
        }
      };
      void initPush();

      const storageCard = el('section', undefined, 'acc-settings-card acc-storage-card');
      storageCard.append(
        el('span', t.storageBadge, 'tag success'),
        el('h2', t.storageCardTitle),
        el('p', t.storageCardDesc, 'clean-muted')
      );
      const policyRow = el('div', undefined, 'acc-policy-links');
      const privA = el('a', t.privacyLink, 'inline-link');
      privA.href = localizePath('/privacy', lang);
      const termA = el('a', t.termsLink, 'inline-link');
      termA.href = localizePath('/terms', lang);
      policyRow.append(privA, termA);
      storageCard.append(policyRow);

      const passCard = el('section', undefined, 'acc-settings-card');
      passCard.append(el('h2', t.changePassTitle));
      const passForm = el('form', undefined, 'auth-form');
      const newPassL = el('label', `${t.newPassword} (${t.passHint})`, 'field-block');
      const passWrap = el('div', undefined, 'pass-toggle-wrap');
      const newPassI = el('input');
      newPassI.type = 'password';
      newPassI.dir = 'ltr';
      newPassI.minLength = 8;
      newPassI.required = true;
      const togglePassBtn = el('button', t.showPass, 'acc-mini-btn pass-eye-btn');
      togglePassBtn.type = 'button';
      togglePassBtn.addEventListener('click', () => {
        const show = newPassI.type === 'password';
        newPassI.type = show ? 'text' : 'password';
        togglePassBtn.textContent = show ? t.hidePass : t.showPass;
      });
      passWrap.append(newPassI, togglePassBtn);
      newPassL.append(passWrap);
      const passStatus = el('small', '', 'notice-inline');
      const passErr = el('small', '', 'error');
      const passBtn = el('button', t.updatePass, 'secondary small');
      passBtn.type = 'submit';
      passForm.append(newPassL, passErr, passStatus, passBtn);
      passForm.addEventListener('submit', async e => {
        e.preventDefault();
        passErr.textContent = '';
        passStatus.textContent = '';
        if (newPassI.value.length < 8) {
          passErr.textContent = getApiErrorMessage('weak_password', lang);
          return;
        }
        passBtn.disabled = true;
        const { error } = await supabase!.auth.updateUser({ password: newPassI.value });
        passBtn.disabled = false;
        if (error) passErr.textContent = getApiErrorMessage('service_error', lang);
        else {
          newPassI.value = '';
          passStatus.textContent = t.passUpdated;
        }
      });
      passCard.append(passForm);

      secCol.append(storageCard, pushCard, passCard);
      grid.append(infoCard, secCol);
      panel.append(grid);
    }

    draw();
  }
}
