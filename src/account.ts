import {
  ApiError,
  fetchAccountFileUrl,
  fetchAccountMe,
  fetchAccountMessages,
  formatBytes,
  formatCountdown,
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

function formatDateTime(iso: string, lang: Language): string {
  try {
    return new Date(iso).toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-GB', {
      dateStyle: 'medium',
      timeStyle: 'short'
    });
  } catch {
    return iso;
  }
}

function statusLabel(status: RequestStatus, ar: boolean): { text: string; tone: string } {
  if (status === 'waiting_merge') {
    return { text: ar ? 'في انتظار الدمج (حتى 24 ساعة)' : 'Waiting to merge (up to 24h)', tone: 'warning' };
  }
  if (status === 'completed') {
    return { text: ar ? 'جاهز للتسليم' : 'Ready / Delivered', tone: 'success' };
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
  onAuthChanged: () => void;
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
        signOut: 'تسجيل الخروج',
        authTitle: 'حساب الطالب',
        authSub: 'سجّل دخولك أو أنشئ حسابك فوراً بدون الحاجة لتفعيل البريد الإلكتروني.',
        tabLogin: 'تسجيل الدخول',
        tabSignup: 'إنشاء حساب',
        first: 'الاسم',
        last: 'اللقب',
        email: 'البريد الإلكتروني',
        password: 'كلمة المرور',
        passHint: '8 أحرف على الأقل',
        avatarLabel: 'ارفع صورة يظهر فيها الوجه',
        avatarRequiredBadge: 'خطوة أساسية قبل إنشاء الحساب',
        avatarHint: 'اختر صورة واضحة يظهر فيها وجهك · PNG أو JPG أو WebP · حتى 2 ميجابايت',
        avatarPickBtn: 'اختيار صورة من جهازك',
        avatarChange: 'تغيير الصورة',
        nextStep: 'التالي',
        prevStep: 'السابق',
        stepLabel: 'الخطوة',
        ofLabel: 'من',
        terms: 'أوافق على الشروط وسياسة حذف ملفات الطلبات والملفات المسلّمة خلال 48 ساعة.',
        loginBtn: 'تسجيل الدخول',
        signupBtn: 'إنشاء الحساب والدخول فوراً',
        working: 'جارٍ المعالجة...',
        notConfigured: 'خدمة الحسابات غير مهيأة حالياً.',
        tabRequests: 'طلباتي وملفاتي',
        tabSupport: 'الدعم المباشر',
        tabProfile: 'الملف الشخصي',
        newRequest: 'طلب تنسيق مجاني جديد',
        thesisBtn: 'تجهيز مذكرة (مدفوع)',
        emptyReqs: 'لا توجد طلبات نشطة في حسابك بعد. ابدأ أول طلب تنسيق مجاني الآن.',
        prefsTitle: 'تفضيلات التنسيق',
        tlReceived: 'تم الاستلام',
        tlProgress: 'قيد التنفيذ',
        tlMerge: 'دمج إضافة',
        tlDone: 'جاهز للتسليم',
        rateTitle: 'قيّم جودة التنسيق',
        ratePlaceholder: 'تعليق اختياري عن تجربتك...',
        rateSave: 'حفظ التقييم',
        rateSaved: 'شكراً لتقييمك!',
        revTitle: 'طلب تعديل بسيط (مرة واحدة)',
        revOpenBtn: 'طلب تعديل بسيط',
        revPlaceholder: 'اكتب التعديل البسيط المطلوب بدقة...',
        revSend: 'إرسال طلب التعديل',
        revSubmitted: 'تم إرسال طلب التعديل البسيط المرتبط بهذا الطلب:',
        pushTitle: 'إشعارات الهاتف والتطبيق',
        pushDesc: 'استلم إشعاراً فورياً بمجرد تسليم ملفك المنسّق أو رد فريق الدعم.',
        pushEnable: 'تفعيل الإشعارات',
        pushDisable: 'إيقاف الإشعارات',
        pushEnabledMsg: 'الإشعارات مفعّلة على هذا الجهاز.',
        pushUnavailable: 'إشعارات Web Push غير مهيأة على الخادم بعد (يلزم مفاتيح VAPID في Vercel).',
        pushDenied: 'تم حظر إذن الإشعارات في المتصفح. يرجى السماح بها من إعدادات الموقع.',
        pushUnsupported: 'المتصفح لا يدعم Web Push حالياً. على iPhone ثبّت التطبيق على الشاشة الرئيسية أولاً.',
        submittedFiles: 'ملفاتك المرسلة',
        additionsTitle: 'الإضافات',
        deliverablesTitle: 'الملفات المستلمة (العمل المنجز)',
        deliveryNote: 'ملاحظة الفريق',
        addMore: 'إضافة ملفات أو نص للدمج',
        waitNotice: 'في انتظار دمج الإضافة حتى',
        expiresLabel: 'الحذف التلقائي للملفات في',
        submittedAt: 'تاريخ الإرسال',
        deliveredAt: 'تاريخ التسليم',
        view: 'عرض',
        download: 'تنزيل',
        copy: 'نسخ الرقم',
        copied: 'تم النسخ',
        textLabel: 'النص المرفق',
        supportTitle: 'تواصل مباشرة مع الدعم',
        supportSub: 'اكتب سؤالك أو ملاحظتك وسيصلك رد الفريق هنا مباشرة.',
        supportPlaceholder: 'اكتب رسالتك لفريق الدعم...',
        supportSend: 'إرسال الرسالة',
        supportEmpty: 'لا توجد رسائل بعد. يمكنك بدء المحادثة الآن.',
        supportYou: 'أنت',
        supportStaff: 'فريق وقاية',
        refresh: 'تحديث',
        profileTitle: 'تعديل الملف الشخصي',
        saveProfile: 'حفظ التعديلات',
        savedProfile: 'تم تحديث بيانات الحساب بنجاح.',
        removeAvatar: 'إزالة الصورة',
        changePassTitle: 'تغيير كلمة المرور',
        newPassword: 'كلمة المرور الجديدة',
        updatePass: 'تحديث كلمة المرور',
        passUpdated: 'تم تحديث كلمة المرور بنجاح.',
        loading: 'جارٍ تحميل حسابك...'
      }
    : {
        home: 'Home',
        signOut: 'Sign out',
        authTitle: 'Student account',
        authSub: 'Sign in or create your account instantly — no email verification required.',
        tabLogin: 'Sign in',
        tabSignup: 'Create account',
        first: 'First name',
        last: 'Last name',
        email: 'Email address',
        password: 'Password',
        passHint: 'At least 8 characters',
        avatarLabel: 'Upload a photo showing your face',
        avatarRequiredBadge: 'Required step before creating your account',
        avatarHint: 'Choose a clear photo where your face is visible · PNG, JPG or WebP · Up to 2 MB',
        avatarPickBtn: 'Choose photo from device',
        avatarChange: 'Change photo',
        nextStep: 'Next',
        prevStep: 'Previous',
        stepLabel: 'Step',
        ofLabel: 'of',
        terms: 'I agree to the terms and 48-hour deletion policy for submitted and delivered files.',
        loginBtn: 'Sign in',
        signupBtn: 'Create account & enter',
        working: 'Processing...',
        notConfigured: 'Account service is not configured yet.',
        tabRequests: 'My requests & files',
        tabSupport: 'Direct support',
        tabProfile: 'Profile',
        newRequest: 'New free formatting request',
        thesisBtn: 'Thesis prep (paid)',
        emptyReqs: 'No active requests yet. Submit your first free formatting request now.',
        prefsTitle: 'Formatting preferences',
        tlReceived: 'Received',
        tlProgress: 'In progress',
        tlMerge: 'Merge wait',
        tlDone: 'Delivered',
        rateTitle: 'Rate this delivery',
        ratePlaceholder: 'Optional feedback comment...',
        rateSave: 'Save rating',
        rateSaved: 'Thanks for rating!',
        revTitle: 'Minor revision request (1 allowed)',
        revOpenBtn: 'Request minor revision',
        revPlaceholder: 'Describe the small edit you need...',
        revSend: 'Send revision request',
        revSubmitted: 'Minor revision submitted for this request:',
        pushTitle: 'App & Push Notifications',
        pushDesc: 'Get instant alerts on your device when your file is delivered or support replies.',
        pushEnable: 'Enable notifications',
        pushDisable: 'Disable notifications',
        pushEnabledMsg: 'Push notifications are active on this device.',
        pushUnavailable: 'Web Push is not configured on the server yet (VAPID keys needed in Vercel).',
        pushDenied: 'Notification permission is blocked in your browser settings.',
        pushUnsupported: 'Web Push is unsupported here. On iPhone, add the app to Home Screen first.',
        submittedFiles: 'Your submitted files',
        additionsTitle: 'Additions',
        deliverablesTitle: 'Received files (completed work)',
        deliveryNote: 'Team note',
        addMore: 'Add files or text to merge',
        waitNotice: 'Waiting to merge addition until',
        expiresLabel: 'Auto-deletion scheduled',
        submittedAt: 'Submitted',
        deliveredAt: 'Delivered',
        view: 'View',
        download: 'Download',
        copy: 'Copy code',
        copied: 'Copied',
        textLabel: 'Attached text',
        supportTitle: 'Message support directly',
        supportSub: 'Send a question or note and our team will reply right here.',
        supportPlaceholder: 'Write your message to support...',
        supportSend: 'Send message',
        supportEmpty: 'No messages yet. Start a conversation anytime.',
        supportYou: 'You',
        supportStaff: 'WI9AYAH Support',
        refresh: 'Refresh',
        profileTitle: 'Edit profile',
        saveProfile: 'Save changes',
        savedProfile: 'Profile updated successfully.',
        removeAvatar: 'Remove picture',
        changePassTitle: 'Change password',
        newPassword: 'New password',
        updatePass: 'Update password',
        passUpdated: 'Password updated successfully.',
        loading: 'Loading your account...'
      };

  root.innerHTML = `<header class="header"><div class="header-inner wrap">
    <a class="brand" href="/" id="acc-brand">${logo}<span><strong class="brand-name">${ar ? 'وقاية <b>برو</b>' : 'WI9AYAH <b>PRO</b>'}</strong><small class="brand-caption">${ar ? 'حسابي' : 'My Account'}</small></span></a>
    <div class="header-actions">
      <button class="secondary" id="acc-home" type="button">${t.home}</button>
      <button class="language" id="acc-lang" type="button">${ar ? 'English' : 'العربية'}</button>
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

  body.append(el('p', t.loading, 'admin-empty'));
  let me: AccountMeResponse;
  try {
    me = await fetchAccountMe(token);
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      await supabase.auth.signOut().catch(() => {});
      opts.onAuthChanged();
      renderAuthCard(body, 'login', getApiErrorMessage('unauthorized', lang));
      return;
    }
    body.replaceChildren(el('div', getApiErrorMessage(err instanceof ApiError ? err.code : 'service_error', lang), 'admin-alert error'));
    return;
  }

  renderPortal(body, token, me, opts.initialTab || 'requests');

  function renderAuthCard(container: HTMLElement, mode: 'login' | 'signup', notice: string) {
    container.replaceChildren();
    const card = el('section', undefined, 'auth-card');
    card.append(el('span', 'WI9AYAH PRO / ACCOUNT', 'kicker'));
    card.append(el('h1', t.authTitle));
    card.append(el('p', t.authSub, 'admin-date'));

    if (notice) {
      card.append(el('div', notice, 'admin-alert info'));
    }

    const tabs = el('div', undefined, 'seg-tabs');
    const loginTab = el('button', t.tabLogin, mode === 'login' ? 'seg-tab active' : 'seg-tab');
    loginTab.type = 'button';
    const signupTab = el('button', t.tabSignup, mode === 'signup' ? 'seg-tab active' : 'seg-tab');
    signupTab.type = 'button';
    tabs.append(loginTab, signupTab);
    card.append(tabs);

    const formHolder = el('div');
    card.append(formHolder);

    loginTab.addEventListener('click', () => renderAuthCard(container, 'login', ''));
    signupTab.addEventListener('click', () => renderAuthCard(container, 'signup', ''));

    const form = el('form', undefined, 'auth-form');
    const errorEl = el('p', '', 'error');
    errorEl.setAttribute('role', 'alert');

    if (mode === 'login') {
      const emailL = el('label', t.email);
      const emailI = el('input');
      emailI.type = 'email';
      emailI.dir = 'ltr';
      emailI.required = true;
      emailI.autocomplete = 'email';
      emailL.append(emailI);

      const passL = el('label', t.password);
      const passI = el('input');
      passI.type = 'password';
      passI.dir = 'ltr';
      passI.required = true;
      passI.autocomplete = 'current-password';
      passL.append(passI);

      const submitBtn = el('button', t.loginBtn, 'primary');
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
            errorEl.textContent = ar
              ? 'البريد الإلكتروني أو كلمة المرور غير صحيحة.'
              : 'Invalid email or password.';
            return;
          }
          opts.onAuthChanged();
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

        const progressLabel = el('div', `${t.stepLabel} ${signupStep} ${t.ofLabel} 2`, 'progress-label');
        const progressBar = el('div', undefined, 'progress');
        progressBar.append(
          el('span', undefined, 'filled'),
          el('span', undefined, signupStep === 2 ? 'filled' : '')
        );
        form.append(progressLabel, progressBar);

        if (signupStep === 1) {
          const stepBox = el('div', undefined, 'avatar-step-box');
          stepBox.append(el('span', t.avatarRequiredBadge, 'tag warning'));
          stepBox.append(el('h2', t.avatarLabel));
          stepBox.append(el('p', t.avatarHint, 'admin-date'));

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

          stepBox.append(previewNode, uploadLabel, pickedName);
          form.append(stepBox, errorEl, nextBtn);
          return;
        }

        // Step 2: Account details after face photo is uploaded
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
        const firstL = el('label', t.first);
        const firstI = el('input');
        firstI.required = true;
        firstI.maxLength = 100;
        firstI.autocomplete = 'given-name';
        firstL.append(firstI);

        const lastL = el('label', t.last);
        const lastI = el('input');
        lastI.required = true;
        lastI.maxLength = 100;
        lastI.autocomplete = 'family-name';
        lastL.append(lastI);
        row.append(firstL, lastL);

        const emailL = el('label', t.email);
        const emailI = el('input');
        emailI.type = 'email';
        emailI.dir = 'ltr';
        emailI.required = true;
        emailI.maxLength = 254;
        emailI.autocomplete = 'email';
        emailL.append(emailI);

        const passL = el('label', `${t.password} (${t.passHint})`);
        const passI = el('input');
        passI.type = 'password';
        passI.dir = 'ltr';
        passI.required = true;
        passI.minLength = 8;
        passI.maxLength = 128;
        passI.autocomplete = 'new-password';
        passL.append(passI);

        const termsL = el('label', undefined, 'check');
        const termsC = el('input');
        termsC.type = 'checkbox';
        termsC.required = true;
        const termsSpan = el('span');
        if (ar) {
          const l1 = el('a', 'الشروط والأحكام', 'inline-link');
          l1.href = '/terms';
          l1.target = '_blank';
          l1.rel = 'noopener noreferrer';
          const l2 = el('a', 'سياسة الخصوصية', 'inline-link');
          l2.href = '/privacy';
          l2.target = '_blank';
          l2.rel = 'noopener noreferrer';
          termsSpan.append('أوافق على ', l1, ' و', l2, ' وحذف ملفات الطلبات والملفات المسلّمة خلال 48 ساعة.');
        } else {
          const l1 = el('a', 'Terms of Service', 'inline-link');
          l1.href = '/terms';
          l1.target = '_blank';
          l1.rel = 'noopener noreferrer';
          const l2 = el('a', 'Privacy Policy', 'inline-link');
          l2.href = '/privacy';
          l2.target = '_blank';
          l2.rel = 'noopener noreferrer';
          termsSpan.append('I agree to the ', l1, ', ', l2, ', and 48-hour deletion of request and delivered files.');
        }
        termsL.append(termsC, termsSpan);

        const actions = el('div', undefined, 'dialog-actions');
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
            opts.onAuthChanged();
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

    formHolder.append(form);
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
      const signOutBtn = el('button', t.signOut, 'secondary');
      signOutBtn.id = 'acc-signout';
      signOutBtn.type = 'button';
      signOutBtn.addEventListener('click', async () => {
        clearAccountPolling();
        await supabase!.auth.signOut().catch(() => {});
        signOutBtn.remove();
        opts.onAuthChanged();
        renderAuthCard(body, 'login', '');
      });
      headerActions.prepend(signOutBtn);
    }

    function draw() {
      clearAccountPolling();
      container.replaceChildren();

      // Profile Summary Header
      const profileBar = el('section', undefined, 'account-header');
      const idBlock = el('div', undefined, 'account-identity');
      idBlock.append(avatarNode(data.profile.avatarUrl, data.profile.name, 'avatar-lg'));
      const names = el('div');
      names.append(el('h1', data.profile.name));
      const em = el('p', data.profile.email, 'admin-email');
      em.dir = 'ltr';
      names.append(em);
      idBlock.append(names);

      const ctaBlock = el('div', undefined, 'account-header-actions');
      const newReqBtn = el('button', `+ ${t.newRequest}`, 'primary');
      newReqBtn.type = 'button';
      newReqBtn.addEventListener('click', () => opts.onOpenNewRequest());
      ctaBlock.append(newReqBtn);
      if (opts.onOpenThesis) {
        const thBtn = el('button', t.thesisBtn, 'secondary');
        thBtn.type = 'button';
        thBtn.addEventListener('click', () => opts.onOpenThesis?.());
        ctaBlock.append(thBtn);
      }

      profileBar.append(idBlock, ctaBlock);
      container.append(profileBar);

      // Tabs
      const tabs = el('div', undefined, 'portal-tabs');
      const mkTab = (id: 'requests' | 'support' | 'profile', label: string, badge = 0) => {
        const b = el('button', undefined, activeTab === id ? 'portal-tab active' : 'portal-tab');
        b.type = 'button';
        b.append(el('span', label));
        if (badge > 0) b.append(el('span', String(badge), 'count-badge'));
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

      const panel = el('section', undefined, 'portal-panel');
      container.append(panel);

      if (activeTab === 'requests') drawRequestsTab(panel);
      else if (activeTab === 'support') drawSupportTab(panel);
      else drawProfileTab(panel);
    }

    function fileRow(file: FileDTO, highlight = false) {
      const li = el('li', undefined, highlight ? 'file-row-delivered' : undefined);
      const label = el('span', `${file.name} · ${formatBytes(file.size)}`);
      label.dir = 'auto';
      const btns = el('div', undefined, 'admin-meta');

      if (file.contentType === 'application/pdf' || isImageFile(file)) {
        const viewBtn = el('button', t.view, 'text-button');
        viewBtn.type = 'button';
        viewBtn.addEventListener('click', async () => {
          viewBtn.disabled = true;
          try {
            const signed = await fetchAccountFileUrl(accessToken, file.id, 'view');
            window.open(signed.url, '_blank', 'noopener,noreferrer');
          } catch (err) {
            window.alert(getApiErrorMessage(err instanceof ApiError ? err.code : 'service_error', lang));
          } finally {
            viewBtn.disabled = false;
          }
        });
        btns.append(viewBtn);
      }

      const dlBtn = el('button', t.download, 'text-button');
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
      li.append(label, btns);
      return li;
    }

    function renderTimeline(r: AccountRequestDTO): HTMLElement {
      const hasMerge = r.additions.length > 0 || r.status === 'waiting_merge';
      const steps: { label: string; state: 'done' | 'active' | 'pending' }[] = [
        { label: t.tlReceived, state: 'done' },
        {
          label: t.tlProgress,
          state: r.status === 'completed' || hasMerge ? 'done' : 'active'
        }
      ];
      if (hasMerge) {
        steps.push({
          label: t.tlMerge,
          state: r.status === 'completed' ? 'done' : 'active'
        });
      }
      steps.push({
        label: t.tlDone,
        state: r.status === 'completed' ? 'done' : 'pending'
      });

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

      const wrap = el('div', undefined, 'prefs-display');
      if (chips.length) {
        const row = el('div', undefined, 'pref-chips-summary');
        chips.forEach(c => row.append(el('span', c, 'pref-chip')));
        wrap.append(row);
      }
      if (r.formattingNotes) {
        wrap.append(el('small', `${t.prefsTitle}: ${r.formattingNotes}`, 'admin-date'));
      }
      return wrap;
    }

    function renderFeedbackControls(r: AccountRequestDTO): HTMLElement {
      const wrap = el('div', undefined, 'feedback-panel');

      // Star Rating
      const rateBox = el('div', undefined, 'rate-box');
      rateBox.append(el('strong', t.rateTitle));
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
        sb.setAttribute('aria-label', `${i} / 5`);
        sb.addEventListener('click', () => {
          chosen = i;
          syncStars();
        });
        starBtns.push(sb);
        starsRow.append(sb);
      }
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
      rateBox.append(starsRow, rateRow, rateMsg, rateErr);
      wrap.append(rateBox);

      // Single Minor Revision Request
      const revBox = el('div', undefined, 'revision-box');
      if ((r.revisionCount || 0) >= 1) {
        revBox.append(
          el('strong', t.revSubmitted),
          el('p', r.revisionNote || '', 'admin-text')
        );
      } else {
        const revToggle = el('button', `↻ ${t.revOpenBtn}`, 'secondary small');
        revToggle.type = 'button';
        const revForm = el('form', undefined, 'revision-form hidden');
        revForm.append(el('small', t.revTitle, 'admin-date'));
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
      const topRow = el('div', undefined, 'panel-top-row');
      const refreshBtn = el('button', t.refresh, 'secondary');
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

      if (!data.requests.length) {
        const empty = el('div', undefined, 'empty-card');
        empty.append(el('p', t.emptyReqs));
        const btn = el('button', `+ ${t.newRequest}`, 'primary');
        btn.type = 'button';
        btn.addEventListener('click', () => opts.onOpenNewRequest());
        empty.append(btn);
        panel.append(empty);
        return;
      }

      const list = el('div', undefined, 'admin-cards');
      const countdownEls: { node: HTMLElement; expiresAt: string }[] = [];

      for (const r of data.requests) {
        const card = el('article', undefined, 'request-card');
        const head = el('div', undefined, 'request-card-head');
        const left = el('div', undefined, 'admin-meta');
        const codeStrong = el('strong', r.code, 'req-code');
        codeStrong.dir = 'ltr';
        const copyBtn = el('button', t.copy, 'text-button copy-mini');
        copyBtn.type = 'button';
        copyBtn.addEventListener('click', async () => {
          try {
            await navigator.clipboard.writeText(r.code);
            copyBtn.textContent = t.copied;
            window.setTimeout(() => { copyBtn.textContent = t.copy; }, 1600);
          } catch { /* ignore */ }
        });
        const st = statusLabel(r.status, ar);
        const cd = formatCountdown(r.expiresAt, lang);
        const cdPill = el('span', `⏱ ${cd.label}`, `countdown-pill is-${cd.level}`);
        countdownEls.push({ node: cdPill, expiresAt: r.expiresAt });
        left.append(codeStrong, copyBtn, el('span', st.text, `tag ${st.tone}`), cdPill);

        const addBtn = el('button', `+ ${t.addMore}`, 'secondary');
        addBtn.type = 'button';
        addBtn.addEventListener('click', () => opts.onOpenAddition(r.code));
        head.append(left, addBtn);
        card.append(head);

        if (r.status !== 'cancelled') {
          card.append(renderTimeline(r));
        }

        const dates = el('div', undefined, 'admin-meta');
        dates.append(
          el('small', `${t.submittedAt}: ${formatDateTime(r.createdAt, lang)}`, 'admin-date'),
          el('small', `${t.expiresLabel}: ${formatDateTime(r.expiresAt, lang)}`, 'admin-date')
        );
        card.append(dates);

        const prefsEl = renderPrefsChips(r);
        if (prefsEl) card.append(prefsEl);

        if (r.activeWaitUntil) {
          card.append(
            el('div', `${t.waitNotice}: ${formatDateTime(r.activeWaitUntil, lang)}`, 'admin-alert warning')
          );
        }

        // Deliverables (completed files received from team!) + Rating & single revision
        if (r.deliverables.length || r.deliveryNote || r.status === 'completed') {
          const delivBox = el('section', undefined, 'deliverables-box');
          delivBox.append(el('h3', t.deliverablesTitle));
          if (r.deliveredAt) {
            delivBox.append(el('small', `${t.deliveredAt}: ${formatDateTime(r.deliveredAt, lang)}`, 'admin-date'));
          }
          if (r.deliveryNote) {
            delivBox.append(el('p', r.deliveryNote, 'admin-text'));
          }
          if (r.deliverables.length) {
            const ul = el('ul', undefined, 'admin-files');
            r.deliverables.forEach(f => ul.append(fileRow(f, true)));
            delivBox.append(ul);
          }
          if (r.status === 'completed') {
            delivBox.append(renderFeedbackControls(r));
          }
          card.append(delivBox);
        }

        // Submitted files & text
        if (r.files.length) {
          const sec = el('section');
          sec.append(el('h3', t.submittedFiles));
          const ul = el('ul', undefined, 'admin-files');
          r.files.forEach(f => ul.append(fileRow(f)));
          sec.append(ul);
          card.append(sec);
        }
        if (r.text) {
          const sec = el('section');
          sec.append(el('h3', t.textLabel), el('p', r.text, 'admin-text'));
          card.append(sec);
        }

        // Additions
        r.additions.forEach((a, idx) => {
          const addSec = el('section', undefined, 'admin-addition');
          addSec.append(
            el('h3', `${t.additionsTitle} · ${idx + 1}`),
            el('small', `${t.submittedAt}: ${formatDateTime(a.createdAt, lang)} · ${t.waitNotice}: ${formatDateTime(a.waitUntil, lang)}`, 'admin-date')
          );
          if (a.files.length) {
            const ul = el('ul', undefined, 'admin-files');
            a.files.forEach(f => ul.append(fileRow(f)));
            addSec.append(ul);
          }
          if (a.text) addSec.append(el('p', a.text, 'admin-text'));
          card.append(addSec);
        });

        list.append(card);
      }
      panel.append(list);

      if (countdownEls.length) {
        countdownTimer = window.setInterval(() => {
          for (const item of countdownEls) {
            const next = formatCountdown(item.expiresAt, lang);
            item.node.textContent = `⏱ ${next.label}`;
            item.node.className = `countdown-pill is-${next.level}`;
          }
        }, 30_000);
      }
    }

    function drawSupportTab(panel: HTMLElement) {
      const box = el('div', undefined, 'support-card');
      const head = el('div', undefined, 'panel-top-row');
      const titles = el('div');
      titles.append(el('h2', t.supportTitle), el('p', t.supportSub, 'admin-date'));
      const refreshBtn = el('button', t.refresh, 'secondary');
      refreshBtn.type = 'button';
      head.append(titles, refreshBtn);

      const thread = el('div', undefined, 'chat-thread');
      thread.setAttribute('aria-live', 'polite');

      const form = el('form', undefined, 'chat-form');
      const textarea = el('textarea');
      textarea.rows = 3;
      textarea.maxLength = 5000;
      textarea.placeholder = t.supportPlaceholder;
      textarea.required = true;
      const errEl = el('p', '', 'error');
      const sendBtn = el('button', t.supportSend, 'primary');
      sendBtn.type = 'submit';
      form.append(textarea, errEl, sendBtn);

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
          meta.append(el('strong', isMe ? t.supportYou : t.supportStaff), el('small', formatDateTime(m.createdAt, lang)));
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
        } catch { /* ignore transient poll errors */ }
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
      const card = el('div', undefined, 'profile-card');
      card.append(el('h2', t.profileTitle));

      const form = el('form', undefined, 'auth-form');
      let nextAvatar: File | null = null;
      let removeAvatar = false;

      const picker = el('div', undefined, 'avatar-picker');
      let prev = avatarNode(data.profile.avatarUrl, data.profile.name, 'avatar-lg');
      const inp = el('input');
      inp.type = 'file';
      inp.accept = 'image/png,image/jpeg,image/webp';
      const meta = el('div', undefined, 'avatar-picker-meta');
      meta.append(el('strong', t.avatarLabel), el('small', t.avatarHint), inp);
      picker.append(prev, meta);

      const statusMsg = el('p', '', 'notice');
      const errMsg = el('p', '', 'error');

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
        removeAvatar = false;
        const img = el('img', undefined, 'avatar avatar-lg');
        img.src = URL.createObjectURL(f);
        img.alt = '';
        prev.replaceWith(img);
        prev = img;
      });

      const row = el('div', undefined, 'form-two-col');
      const firstL = el('label', t.first);
      const firstI = el('input');
      firstI.required = true;
      firstI.maxLength = 100;
      firstI.value = data.profile.firstName;
      firstL.append(firstI);

      const lastL = el('label', t.last);
      const lastI = el('input');
      lastI.required = true;
      lastI.maxLength = 100;
      lastI.value = data.profile.lastName;
      lastL.append(lastI);
      row.append(firstL, lastL);

      const saveBtn = el('button', t.saveProfile, 'primary');
      saveBtn.type = 'submit';
      form.append(picker, row, errMsg, statusMsg, saveBtn);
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
            removeAvatar
          });
          data.profile = updated.profile;
          nextAvatar = null;
          removeAvatar = false;
          statusMsg.textContent = t.savedProfile;
          opts.onAuthChanged();
          draw();
        } catch (err) {
          errMsg.textContent = getApiErrorMessage(err instanceof ApiError ? err.code : 'save_failed', lang);
        } finally {
          saveBtn.disabled = false;
        }
      });

      // Change password section
      const passCard = el('form', undefined, 'auth-form password-section');
      passCard.append(el('h3', t.changePassTitle));
      const newPassL = el('label', `${t.newPassword} (${t.passHint})`);
      const newPassI = el('input');
      newPassI.type = 'password';
      newPassI.dir = 'ltr';
      newPassI.minLength = 8;
      newPassI.required = true;
      newPassL.append(newPassI);
      const passStatus = el('p', '', 'notice');
      const passErr = el('p', '', 'error');
      const passBtn = el('button', t.updatePass, 'secondary');
      passBtn.type = 'submit';
      passCard.append(newPassL, passErr, passStatus, passBtn);
      passCard.addEventListener('submit', async e => {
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

      // Push Notifications section
      const pushCard = el('div', undefined, 'push-settings-card');
      pushCard.append(el('h3', t.pushTitle), el('p', t.pushDesc, 'admin-date'));
      const pushStatus = el('p', '', 'notice');
      const pushBtn = el('button', t.pushEnable, 'secondary');
      pushBtn.type = 'button';
      pushCard.append(pushBtn, pushStatus);

      const initPushState = async () => {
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
          const existing = await reg.pushManager.getSubscription();
          let subscribed = Boolean(existing);
          const syncBtn = () => {
            pushBtn.textContent = subscribed ? t.pushDisable : t.pushEnable;
            pushBtn.className = subscribed ? 'secondary' : 'primary';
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
      void initPushState();

      card.append(form, pushCard, passCard);
      panel.append(card);
    }

    draw();
  }
}
