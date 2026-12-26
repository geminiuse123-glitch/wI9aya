import {
  ALLOWED_FILE_ACCEPT,
  deleteRequestRecord,
  deleteThesisInquiry,
  fetchAdminStudents,
  fetchAdminSupportMessages,
  fetchSignedFileUrl,
  formatBytes,
  formatCountdown,
  getAdminSession,
  getApiErrorMessage,
  getCitationLabel,
  getDegreeLabel,
  getDocTypeLabel,
  getFontLabel,
  getSpacingLabel,
  getThesisStatusLabel,
  isImageFile,
  replyAdminSupport,
  retryNotification,
  runAdminCleanup,
  updateRequestStatus,
  updateThesisStatus,
  uploadDeliverableFlow,
  validateSelectedFiles,
  type AdminFileDTO,
  type AdminListResponse,
  type AdminNotificationDTO,
  type AdminRequestDTO,
  type AdminStudentDTO,
  type Language,
  type RequestStatus,
  type SupportMessageDTO,
  type ThesisInquiryDTO,
  type ThesisStatus
} from './api';
import { supabase } from './supabase';
import { openFileViewer } from './viewer';
import { localizePath } from './i18n';

const SEEN_STORAGE_KEY = 'wi9ayah_admin_seen_notifs_v1';
const SOUND_STORAGE_KEY = 'wi9ayah_admin_sound_enabled_v1';
const POLL_INTERVAL_MS = 15_000;

let adminPollTimer: number | undefined;

export function clearAdminPolling() {
  if (adminPollTimer !== undefined) {
    window.clearInterval(adminPollTimer);
    adminPollTimer = undefined;
  }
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
    return new Date(iso).toLocaleString(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {
      dateStyle: 'medium',
      timeStyle: 'short'
    });
  } catch {
    return iso;
  }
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

function fileExtTag(file: AdminFileDTO): { ext: string; tone: string } {
  const ext = file.name.split('.').pop()?.toUpperCase() || 'FILE';
  if (ext === 'PDF') return { ext: 'PDF', tone: 'pdf' };
  if (ext === 'DOC' || ext === 'DOCX') return { ext, tone: 'doc' };
  if (ext === 'PNG' || ext === 'JPG' || ext === 'JPEG' || ext === 'WEBP') return { ext: ext === 'JPEG' ? 'JPG' : ext, tone: 'img' };
  return { ext: ext.slice(0, 4), tone: 'generic' };
}

function folderSvg(accent: 'student' | 'request' | 'merge' | 'done' | 'expired'): string {
  const colors = {
    student: ['#1e7a6d', '#14554b', '#d9b266'],
    request: ['#2a7d72', '#17574d', '#e5c17a'],
    merge: ['#c48a2c', '#93641a', '#f2d38d'],
    done: ['#1f8054', '#145b3a', '#a8ddb8'],
    expired: ['#9b443b', '#702d26', '#e4b3ad']
  }[accent];
  return `<svg class="folder-svg" viewBox="0 0 88 70" fill="none" aria-hidden="true">
    <path d="M4 14a8 8 0 0 1 8-8h22l8 9h34a8 8 0 0 1 8 8v33a8 8 0 0 1-8 8H12a8 8 0 0 1-8-8V14z" fill="${colors[1]}"/>
    <rect x="10" y="18" width="68" height="22" rx="4" fill="#fffdf6" opacity="0.92"/>
    <path d="M4 26a6 6 0 0 1 6-6h68a6 6 0 0 1 6 6v30a8 8 0 0 1-8 8H12a8 8 0 0 1-8-8V26z" fill="${colors[0]}"/>
    <path d="M12 24h64" stroke="${colors[2]}" stroke-width="2" stroke-linecap="round" opacity="0.65"/>
  </svg>`;
}

function bellSvg(): string {
  return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/>
    <path d="M13.73 21a2 2 0 0 1-3.46 0"/>
  </svg>`;
}

function gridSvg(): string {
  return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/>
    <rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>
  </svg>`;
}

function listSvg(): string {
  return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>
  </svg>`;
}

function loadSeenIds(): Set<string> {
  try {
    const raw = localStorage.getItem(SEEN_STORAGE_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.filter((v): v is string => typeof v === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

function saveSeenIds(ids: Set<string>) {
  try {
    const compact = [...ids].slice(-400);
    localStorage.setItem(SEEN_STORAGE_KEY, JSON.stringify(compact));
  } catch { /* ignore storage errors */ }
}

function loadSoundPref(): boolean {
  try {
    const raw = localStorage.getItem(SOUND_STORAGE_KEY);
    return raw === null ? true : raw === '1';
  } catch {
    return true;
  }
}

function saveSoundPref(enabled: boolean) {
  try {
    localStorage.setItem(SOUND_STORAGE_KEY, enabled ? '1' : '0');
  } catch { /* ignore */ }
}

function playNotificationChime() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const now = ctx.currentTime;
    const playTone = (freq: number, startOffset: number, dur: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(0.08, now + startOffset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + dur + 0.02);
    };
    playTone(660, 0, 0.16);
    playTone(880, 0.14, 0.24);
    window.setTimeout(() => { void ctx.close().catch(() => {}); }, 600);
  } catch { /* ignore autoplay restrictions */ }
}

export async function renderAdmin(
  root: HTMLElement,
  lang: Language,
  logo: string,
  toggleLanguage: () => void,
  goHome: () => void
) {
  clearAdminPolling();
  const ar = lang === 'ar';
  const baseTitle = ar ? 'WI9AYAH PRO | إدارة طلبات الطلاب' : 'WI9AYAH PRO | Admin Dashboard';
  document.title = baseTitle;

  const t = ar
    ? {
        title: 'إدارة الملفات والطلاب',
        subtitle: 'مجلدات مرتبة لكل طالب وطلب كسطح المكتب، مع إشعارات فورية عند وصول أي ملف أو رسالة.',
        home: 'العودة للموقع',
        signInTitle: 'دخول الموظفين المخوّلين',
        signInHint: 'هذه الصفحة مخصصة لفريق العمل المصرح له فقط.',
        email: 'البريد الإلكتروني',
        password: 'كلمة المرور',
        signIn: 'تسجيل الدخول',
        signingIn: 'جارٍ التحقق...',
        signOut: 'تسجيل الخروج',
        notConfigured: 'إعداد Supabase غير متوفر في هذه البيئة.',
        search: 'ابحث باسم الطالب أو رقم الطلب أو اسم الملف...',
        allStatuses: 'جميع الحسابات والحالات',
        unreadSupportFilter: 'رسائل دعم غير مقروءة',
        inProgress: 'قيد التنفيذ',
        waitingMerge: 'في انتظار الدمج',
        completed: 'جاهز للتسليم',
        cancelled: 'ملغى',
        refresh: 'تحديث',
        loading: 'جارٍ تحميل المجلدات...',
        students: 'مجلدات الطلاب',
        requests: 'الطلبات',
        files: 'الملفات',
        unreadNotifs: 'إشعارات جديدة',
        viewFolders: 'مجلدات',
        viewList: 'قائمة',
        rootFolder: 'جميع الطلاب',
        back: 'رجوع',
        request: 'الطلب',
        free: 'تنسيق مجاني',
        paid: 'خدمة متقدمة',
        registered: 'حساب مسجل',
        newBadge: 'جديد',
        text: 'النص المرفق',
        submittedFiles: 'الملفات المرسلة من الطالب',
        additionsTitle: 'الإضافات (انتظار الدمج)',
        deliveredFiles: 'الملفات المسلّمة للطالب',
        deliverSectionTitle: 'تسليم الملف المنجز للطالب',
        deliveryNotePlaceholder: 'ملاحظة اختيارية تظهر للطالب مع العمل المنجز...',
        deliverFilesBtn: 'إرسال التسليم للطالب',
        delivering: 'جارٍ الرفع والتسليم...',
        deliveredOk: 'تم تسليم الملف للطالب وتحديث حالة الطلب إلى "جاهز للتسليم".',
        supportTitle: 'محادثة الدعم المباشر',
        supportUnreadBadge: 'رسالة جديدة',
        supportPlaceholder: 'اكتب رد الدعم للطالب...',
        supportSend: 'إرسال الرد',
        supportEmpty: 'لا توجد رسائل دعم لهذا الطالب بعد.',
        studentLabel: 'الطالب',
        staffLabel: 'فريق وقاية',
        noRequests: 'هذا المجلد فارغ حالياً (لا توجد طلبات بعد).',
        empty: 'لا توجد مجلدات أو طلبات مسجلة حالياً.',
        noMatches: 'لا توجد مجلدات أو ملفات مطابقة للبحث.',
        download: 'تنزيل',
        view: 'عرض',
        downloading: 'جارٍ التجهيز...',
        delete: 'حذف الطلب',
        deleteConfirm: 'هل تريد حذف هذا الطلب وجميع ملفاته نهائياً من قاعدة البيانات والتخزين؟',
        createdAt: 'تاريخ الإرسال',
        expiresAt: 'مدة الحفظ (سنة)',
        waitUntil: 'انتظار الدمج حتى',
        expiredBadge: 'منتهي الصلاحية',
        mailSent: 'أُرسل البريد',
        mailFailed: 'تعذر البريد',
        mailPending: 'بانتظار الإرسال',
        mailSkipped: 'محفوظ باللوحة',
        mailBanner: 'جميع الطلبات والملفات تُحفظ وتظهر كاملة هنا. لتفعيل نسخ البريد أيضاً أضف RESEND_API_KEY وMAIL_FROM في Vercel.',
        retryMail: 'إرسال بالبريد',
        overduePrefix: 'طلبات تجاوزت مدة الحفظ (سنة كاملة):',
        runCleanup: 'تشغيل الحذف الآن',
        cleanupDone: 'اكتمل التنظيف:',
        notifTitle: 'الإشعارات',
        notifEmpty: 'لا توجد إشعارات جديدة حالياً.',
        notifMarkAll: 'تحديد الكل كمقروء',
        notifSoundOn: 'الصوت: مفعّل',
        notifSoundOff: 'الصوت: صامت',
        notifDesktopBtn: 'إشعارات المتصفح',
        notifDesktopOn: 'إشعارات المتصفح: مفعّلة',
        notifDesktopDenied: 'إشعارات المتصفح محظورة',
        notifNewReq: (name: string, code: string, n: number) =>
          n > 0 ? `طلب جديد (${n} ملفات) من ${name} · ${code}` : `طلب نصي جديد من ${name} · ${code}`,
        notifNewAdd: (name: string, code: string, n: number) =>
          n > 0 ? `إضافة جديدة (${n} ملفات) من ${name} · ${code}` : `إضافة نصية من ${name} · ${code}`,
        notifNewMsg: (name: string) => `رسالة دعم جديدة من ${name}`,
        notifRevision: (name: string, code: string) => `طلب تعديل بسيط من ${name} · ${code}`,
        notifThesis: (name: string, code: string) => `طلب تجهيز مذكرة جديد من ${name} · ${code}`,
        tabFolders: 'مجلدات الطلاب والطلبات',
        tabThesis: 'طلبات تجهيز المذكرات',
        thesisEmpty: 'لا توجد طلبات تجهيز مذكرات بعد.',
        thesisWaBtn: 'تواصل واتساب',
        thesisDeleteConfirm: 'هل تريد حذف طلب المذكرة هذا نهائياً؟',
        thesisTopicLabel: 'الموضوع',
        thesisNotesLabel: 'ملاحظات',
        prefsTitle: 'تفضيلات التنسيق',
        ratingLabel: 'تقييم الطالب',
        revisionBadge: 'طلب تعديل بسيط',
        notifOpen: 'فتح',
        openFolderHint: 'افتح المجلد',
        expandAll: 'توسيع الكل',
        collapseAll: 'طي الكل'
      }
    : {
        title: 'Desktop File Manager',
        subtitle: 'Organized student & request folders with live notifications when new files or messages arrive.',
        home: 'Back to website',
        signInTitle: 'Authorized staff sign in',
        signInHint: 'This area is restricted to authorized personnel only.',
        email: 'Email address',
        password: 'Password',
        signIn: 'Sign in',
        signingIn: 'Verifying...',
        signOut: 'Sign out',
        notConfigured: 'Supabase is not configured in this environment.',
        search: 'Search student, tracking code, or filename...',
        allStatuses: 'All accounts & statuses',
        unreadSupportFilter: 'Unread support messages',
        inProgress: 'In progress',
        waitingMerge: 'Waiting to merge',
        completed: 'Ready / Delivered',
        cancelled: 'Cancelled',
        refresh: 'Refresh',
        loading: 'Loading folders...',
        students: 'Student folders',
        requests: 'Requests',
        files: 'Files',
        unreadNotifs: 'New alerts',
        viewFolders: 'Folders',
        viewList: 'List',
        rootFolder: 'All Students',
        back: 'Back',
        request: 'Request',
        free: 'Free formatting',
        paid: 'Advanced service',
        registered: 'Registered',
        newBadge: 'New',
        text: 'Attached text',
        submittedFiles: 'Submitted files',
        additionsTitle: 'Additions (waiting merge)',
        deliveredFiles: 'Delivered files',
        deliverSectionTitle: 'Deliver completed work',
        deliveryNotePlaceholder: 'Optional note shown to the student...',
        deliverFilesBtn: 'Send delivery to student',
        delivering: 'Uploading & delivering...',
        deliveredOk: 'Work delivered and marked Ready / Delivered.',
        supportTitle: 'Direct support chat',
        supportUnreadBadge: 'new',
        supportPlaceholder: 'Write a support reply...',
        supportSend: 'Send reply',
        supportEmpty: 'No support messages yet.',
        studentLabel: 'Student',
        staffLabel: 'WI9AYAH Support',
        noRequests: 'This folder is empty (no requests yet).',
        empty: 'No folders or requests yet.',
        noMatches: 'No matching folders or files.',
        download: 'Download',
        view: 'View',
        downloading: 'Preparing...',
        delete: 'Delete request',
        deleteConfirm: 'Permanently delete this request and all its files from database and storage?',
        createdAt: 'Submitted',
        expiresAt: 'Storage expiry (1 year)',
        waitUntil: 'Merge wait until',
        expiredBadge: 'Expired',
        mailSent: 'Email sent',
        mailFailed: 'Email failed',
        mailPending: 'Email pending',
        mailSkipped: 'Saved here',
        mailBanner: 'All requests and files are saved here. To also send email copies, add RESEND_API_KEY and MAIL_FROM in Vercel.',
        retryMail: 'Send email',
        overduePrefix: 'Requests past 1-year storage:',
        runCleanup: 'Run cleanup now',
        cleanupDone: 'Cleanup completed:',
        notifTitle: 'Notifications',
        notifEmpty: 'No new notifications right now.',
        notifMarkAll: 'Mark all read',
        notifSoundOn: 'Sound: On',
        notifSoundOff: 'Sound: Muted',
        notifDesktopBtn: 'Desktop alerts',
        notifDesktopOn: 'Desktop alerts: On',
        notifDesktopDenied: 'Desktop alerts blocked',
        notifNewReq: (name: string, code: string, n: number) =>
          n > 0 ? `New request (${n} files) from ${name} · ${code}` : `New text request from ${name} · ${code}`,
        notifNewAdd: (name: string, code: string, n: number) =>
          n > 0 ? `New addition (${n} files) from ${name} · ${code}` : `New text addition from ${name} · ${code}`,
        notifNewMsg: (name: string) => `New support message from ${name}`,
        notifRevision: (name: string, code: string) => `Minor revision requested by ${name} · ${code}`,
        notifThesis: (name: string, code: string) => `New thesis inquiry from ${name} · ${code}`,
        tabFolders: 'Student folders',
        tabThesis: 'Thesis inquiries',
        thesisEmpty: 'No thesis preparation inquiries yet.',
        thesisWaBtn: 'Chat on WhatsApp',
        thesisDeleteConfirm: 'Permanently delete this thesis inquiry?',
        thesisTopicLabel: 'Topic',
        thesisNotesLabel: 'Notes',
        prefsTitle: 'Formatting preferences',
        ratingLabel: 'Student rating',
        revisionBadge: 'Minor revision requested',
        notifOpen: 'Open',
        openFolderHint: 'Open folder',
        expandAll: 'Expand all',
        collapseAll: 'Collapse all'
      };

  root.innerHTML = `<header class="header"><div class="header-inner wrap">
    <a class="brand" href="${localizePath('/', lang)}" id="admin-brand">${logo}<span><strong>${ar ? 'وقاية <b>برو</b>' : 'WI9AYAH <b>PRO</b>'}</strong><small>${ar ? 'لوحة الإدارة' : 'ADMIN'}</small></span></a>
    <div class="header-actions" id="admin-header-actions">
      <button class="secondary" id="admin-home" type="button">${t.home}</button>
      <button class="language" id="admin-language" type="button">${ar ? 'English' : 'العربية'}</button>
    </div>
  </div></header>
  <main class="wrap admin-main" id="admin-body"></main>
  <div id="admin-toast-stack" class="toast-stack" aria-live="assertive" aria-atomic="true"></div>`;

  root.querySelector('#admin-language')!.addEventListener('click', () => {
    clearAdminPolling();
    toggleLanguage();
  });
  root.querySelector('#admin-home')!.addEventListener('click', () => {
    clearAdminPolling();
    goHome();
  });
  root.querySelector('#admin-brand')!.addEventListener('click', e => {
    e.preventDefault();
    clearAdminPolling();
    goHome();
  });

  const body = root.querySelector<HTMLElement>('#admin-body')!;
  const toastStack = root.querySelector<HTMLElement>('#admin-toast-stack')!;

  if (!supabase) {
    body.append(el('div', t.notConfigured, 'admin-alert warning'));
    return;
  }

  let accessToken = '';
  let staffEmail = '';

  const { data: sessionData } = await supabase.auth.getSession();
  if (sessionData?.session?.access_token) {
    try {
      const check = await getAdminSession(sessionData.session.access_token);
      if (check.authorized) {
        accessToken = sessionData.session.access_token;
        staffEmail = check.email;
      }
    } catch {
      await supabase.auth.signOut().catch(() => {});
    }
  }

  if (!accessToken) {
    renderLoginView(body);
    return;
  }

  renderDashboardView(body, accessToken, staffEmail);

  function renderLoginView(container: HTMLElement, initialError = '') {
    container.replaceChildren();
    const wrap = el('section', undefined, 'admin-login-card');
    wrap.append(el('span', 'WI9AYAH PRO / STAFF ONLY', 'kicker'));
    wrap.append(el('h1', t.signInTitle));
    wrap.append(el('p', t.signInHint, 'admin-date'));

    const form = el('form', undefined, 'admin-login-form');
    const emailLabel = el('label', t.email);
    const emailInput = el('input');
    emailInput.type = 'email';
    emailInput.dir = 'ltr';
    emailInput.required = true;
    emailInput.autocomplete = 'username';
    emailLabel.append(emailInput);

    const passLabel = el('label', t.password);
    const passInput = el('input');
    passInput.type = 'password';
    passInput.dir = 'ltr';
    passInput.required = true;
    passInput.autocomplete = 'current-password';
    passLabel.append(passInput);

    const errorEl = el('p', initialError, 'error');
    errorEl.setAttribute('role', 'alert');

    const submitBtn = el('button', t.signIn, 'primary');
    submitBtn.type = 'submit';

    form.append(emailLabel, passLabel, errorEl, submitBtn);
    form.addEventListener('submit', async e => {
      e.preventDefault();
      errorEl.textContent = '';
      submitBtn.disabled = true;
      submitBtn.textContent = t.signingIn;
      try {
        const { data, error } = await supabase!.auth.signInWithPassword({
          email: emailInput.value.trim(),
          password: passInput.value
        });
        if (error || !data.session?.access_token) {
          errorEl.textContent = getApiErrorMessage('unauthorized', lang);
          return;
        }
        try {
          const check = await getAdminSession(data.session.access_token);
          if (!check.authorized) {
            await supabase!.auth.signOut().catch(() => {});
            errorEl.textContent = getApiErrorMessage('forbidden', lang);
            return;
          }
          renderDashboardView(body, data.session.access_token, check.email);
        } catch (err) {
          await supabase!.auth.signOut().catch(() => {});
          errorEl.textContent = getApiErrorMessage((err as { code?: string })?.code || 'forbidden', lang);
        }
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = t.signIn;
      }
    });

    wrap.append(form);
    container.append(wrap);
  }

  function renderDashboardView(container: HTMLElement, token: string, email: string) {
    container.replaceChildren();

    let viewMode: 'folders' | 'list' = 'folders';
    let mainTab: 'students' | 'thesis' = 'students';
    let selectedStudentId: string | null = null;
    let selectedRequestId: string | null = null;
    let lastData: AdminListResponse | null = null;
    let seenIds = loadSeenIds();
    let knownNotifIds: Set<string> | null = null; // null on first fetch so we don't spam toasts
    let soundEnabled = loadSoundPref();
    let notifPanelOpen = false;
    let isBusy = false;

    const headerActions = root.querySelector('#admin-header-actions')!;
    headerActions.querySelector('#admin-bell-wrap')?.remove();
    headerActions.querySelector('#admin-signout')?.remove();

    // Bell Notification Button + Popover
    const bellWrap = el('div', undefined, 'notif-wrap');
    bellWrap.id = 'admin-bell-wrap';
    const bellBtn = el('button', undefined, 'secondary notif-bell');
    bellBtn.type = 'button';
    bellBtn.setAttribute('aria-label', t.notifTitle);
    bellBtn.innerHTML = bellSvg();
    const bellBadge = el('span', '0', 'notif-badge hidden');
    bellBtn.append(bellBadge);

    const notifPanel = el('section', undefined, 'notif-panel hidden');
    notifPanel.setAttribute('aria-label', t.notifTitle);
    bellWrap.append(bellBtn, notifPanel);

    const signOutBtn = el('button', t.signOut, 'secondary');
    signOutBtn.id = 'admin-signout';
    signOutBtn.type = 'button';
    signOutBtn.addEventListener('click', async () => {
      clearAdminPolling();
      await supabase!.auth.signOut().catch(() => {});
      bellWrap.remove();
      signOutBtn.remove();
      document.title = baseTitle;
      renderLoginView(body);
    });

    headerActions.prepend(signOutBtn);
    headerActions.prepend(bellWrap);

    bellBtn.addEventListener('click', e => {
      e.stopPropagation();
      notifPanelOpen = !notifPanelOpen;
      notifPanel.classList.toggle('hidden', !notifPanelOpen);
      if (notifPanelOpen) renderNotifPanel();
    });

    document.addEventListener('click', e => {
      if (notifPanelOpen && !bellWrap.contains(e.target as Node)) {
        notifPanelOpen = false;
        notifPanel.classList.add('hidden');
      }
    });

    const heading = el('div', undefined, 'admin-heading');
    heading.append(el('span', 'WI9AYAH PRO / ADMIN', 'kicker'));
    heading.append(el('h1', t.title));
    heading.append(el('p', t.subtitle));
    const staffNote = el('p', email, 'admin-staff-email');
    staffNote.dir = 'ltr';
    heading.append(staffNote);

    const statusBanner = el('div', undefined, 'admin-alert hidden');
    statusBanner.setAttribute('aria-live', 'polite');

    const mailBanner = el('div', t.mailBanner, 'admin-alert info hidden');

    const overdueBanner = el('div', undefined, 'admin-alert warning hidden');
    const overdueText = el('span');
    const cleanupBtn = el('button', t.runCleanup, 'secondary');
    cleanupBtn.type = 'button';
    overdueBanner.append(overdueText, cleanupBtn);

    const statsEl = el('div', undefined, 'admin-stats');

    const sectionTabs = el('div', undefined, 'portal-tabs admin-main-tabs');
    const studentsTabBtn = el('button', undefined, 'portal-tab active');
    studentsTabBtn.type = 'button';
    studentsTabBtn.append(el('span', t.tabFolders));
    const thesisTabBtn = el('button', undefined, 'portal-tab');
    thesisTabBtn.type = 'button';
    thesisTabBtn.append(el('span', t.tabThesis));
    const thesisTabBadge = el('span', '0', 'count-badge hidden');
    thesisTabBtn.append(thesisTabBadge);
    sectionTabs.append(studentsTabBtn, thesisTabBtn);

    const toolbar = el('div', undefined, 'admin-toolbar');
    const searchLabel = el('label', undefined, 'admin-search');
    const searchInput = el('input');
    searchInput.type = 'search';
    searchInput.placeholder = t.search;
    searchInput.setAttribute('aria-label', t.search);
    searchLabel.append(searchInput);

    const filterSelect = el('select', undefined, 'admin-filter');
    filterSelect.setAttribute('aria-label', t.allStatuses);
    for (const [val, label] of [
      ['all', t.allStatuses],
      ['unread_support', t.unreadSupportFilter],
      ['in_progress', t.inProgress],
      ['waiting_merge', t.waitingMerge],
      ['completed', t.completed],
      ['cancelled', t.cancelled]
    ] as const) {
      const opt = el('option', label);
      opt.value = val;
      filterSelect.append(opt);
    }

    const viewSwitch = el('div', undefined, 'view-switch');
    const foldersViewBtn = el('button', undefined, 'view-btn active');
    foldersViewBtn.type = 'button';
    foldersViewBtn.innerHTML = `${gridSvg()}<span>${t.viewFolders}</span>`;
    const listViewBtn = el('button', undefined, 'view-btn');
    listViewBtn.type = 'button';
    listViewBtn.innerHTML = `${listSvg()}<span>${t.viewList}</span>`;
    viewSwitch.append(foldersViewBtn, listViewBtn);

    const refreshBtn = el('button', t.refresh, 'secondary');
    refreshBtn.type = 'button';

    toolbar.append(searchLabel, filterSelect, viewSwitch, refreshBtn);

    const explorerBar = el('div', undefined, 'explorer-bar');
    const contentArea = el('div', undefined, 'admin-content-area');
    contentArea.setAttribute('aria-live', 'polite');

    container.append(heading, statusBanner, mailBanner, overdueBanner, statsEl, sectionTabs, toolbar, explorerBar, contentArea);

    studentsTabBtn.addEventListener('click', () => {
      mainTab = 'students';
      studentsTabBtn.classList.add('active');
      thesisTabBtn.classList.remove('active');
      if (lastData) renderData(lastData);
    });
    thesisTabBtn.addEventListener('click', () => {
      mainTab = 'thesis';
      thesisTabBtn.classList.add('active');
      studentsTabBtn.classList.remove('active');
      if (lastData) renderData(lastData);
    });

    foldersViewBtn.addEventListener('click', () => {
      viewMode = 'folders';
      foldersViewBtn.classList.add('active');
      listViewBtn.classList.remove('active');
      if (lastData) renderData(lastData);
    });
    listViewBtn.addEventListener('click', () => {
      viewMode = 'list';
      listViewBtn.classList.add('active');
      foldersViewBtn.classList.remove('active');
      if (lastData) renderData(lastData);
    });

    function showBanner(msg: string, tone: 'info' | 'warning' | 'error' = 'info') {
      statusBanner.className = `admin-alert ${tone}`;
      statusBanner.textContent = msg;
    }

    function clearBanner() {
      statusBanner.className = 'admin-alert hidden';
      statusBanner.textContent = '';
    }

    function formatNotifMessage(n: AdminNotificationDTO): string {
      if (n.kind === 'new_request') return t.notifNewReq(n.studentName, n.trackingCode || '', n.filesCount);
      if (n.kind === 'new_addition') return t.notifNewAdd(n.studentName, n.trackingCode || '', n.filesCount);
      if (n.kind === 'revision_requested') return t.notifRevision(n.studentName, n.trackingCode || '');
      if (n.kind === 'thesis_inquiry') return t.notifThesis(n.studentName, n.trackingCode || '');
      return t.notifNewMsg(n.studentName);
    }

    function getUnreadNotifs(): AdminNotificationDTO[] {
      const list = lastData?.notifications || [];
      return list.filter(n => !seenIds.has(n.id));
    }

    function getUnreadCountForStudent(studentId: string): number {
      return getUnreadNotifs().filter(n => n.studentId === studentId).length;
    }

    function getUnreadCountForRequest(requestId: string): number {
      return getUnreadNotifs().filter(n => n.requestId === requestId).length;
    }

    function updateNotifBadges() {
      const unreadCount = getUnreadNotifs().length;
      if (unreadCount > 0) {
        bellBadge.textContent = unreadCount > 99 ? '99+' : String(unreadCount);
        bellBadge.classList.remove('hidden');
        document.title = `(${unreadCount}) ${baseTitle}`;
      } else {
        bellBadge.classList.add('hidden');
        document.title = baseTitle;
      }
      if (notifPanelOpen) renderNotifPanel();
    }

    function markNotifRead(id: string) {
      seenIds.add(id);
      saveSeenIds(seenIds);
      updateNotifBadges();
    }

    function markRequestNotifsRead(requestId: string) {
      let changed = false;
      for (const n of lastData?.notifications || []) {
        if (n.requestId === requestId && !seenIds.has(n.id)) {
          seenIds.add(n.id);
          changed = true;
        }
      }
      if (changed) {
        saveSeenIds(seenIds);
        updateNotifBadges();
      }
    }

    function openNotificationTarget(n: AdminNotificationDTO) {
      markNotifRead(n.id);
      notifPanelOpen = false;
      notifPanel.classList.add('hidden');
      if (n.kind === 'thesis_inquiry') {
        mainTab = 'thesis';
        thesisTabBtn.classList.add('active');
        studentsTabBtn.classList.remove('active');
        if (lastData) renderData(lastData);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      mainTab = 'students';
      studentsTabBtn.classList.add('active');
      thesisTabBtn.classList.remove('active');
      viewMode = 'folders';
      foldersViewBtn.classList.add('active');
      listViewBtn.classList.remove('active');
      selectedStudentId = n.studentId;
      selectedRequestId = n.kind === 'support_message' ? null : n.requestId;
      if (lastData) renderData(lastData);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function showToast(n: AdminNotificationDTO) {
      const toast = el('div', undefined, 'admin-toast');
      const txtWrap = el('div');
      txtWrap.append(el('strong', t.newBadge), el('span', formatNotifMessage(n)));
      const openBtn = el('button', t.notifOpen, 'primary toast-btn');
      openBtn.type = 'button';
      openBtn.addEventListener('click', () => {
        toast.remove();
        openNotificationTarget(n);
      });
      const closeBtn = el('button', '×', 'chip-remove');
      closeBtn.type = 'button';
      closeBtn.addEventListener('click', () => toast.remove());
      toast.append(txtWrap, openBtn, closeBtn);
      toastStack.append(toast);
      window.setTimeout(() => toast.remove(), 10_000);
    }

    function renderNotifPanel() {
      notifPanel.replaceChildren();
      const head = el('div', undefined, 'notif-panel-head');
      head.append(el('strong', t.notifTitle));
      const markAllBtn = el('button', t.notifMarkAll, 'text-button copy-mini');
      markAllBtn.type = 'button';
      markAllBtn.addEventListener('click', () => {
        for (const n of lastData?.notifications || []) seenIds.add(n.id);
        saveSeenIds(seenIds);
        updateNotifBadges();
        if (lastData) renderData(lastData);
      });
      head.append(markAllBtn);

      const controls = el('div', undefined, 'notif-controls');
      const soundBtn = el('button', soundEnabled ? t.notifSoundOn : t.notifSoundOff, 'secondary notif-mini-btn');
      soundBtn.type = 'button';
      soundBtn.addEventListener('click', () => {
        soundEnabled = !soundEnabled;
        saveSoundPref(soundEnabled);
        soundBtn.textContent = soundEnabled ? t.notifSoundOn : t.notifSoundOff;
        if (soundEnabled) playNotificationChime();
      });
      controls.append(soundBtn);

      if (typeof Notification !== 'undefined') {
        const perm = Notification.permission;
        const deskBtn = el(
          'button',
          perm === 'granted' ? t.notifDesktopOn : perm === 'denied' ? t.notifDesktopDenied : t.notifDesktopBtn,
          'secondary notif-mini-btn'
        );
        deskBtn.type = 'button';
        deskBtn.disabled = perm === 'denied';
        deskBtn.addEventListener('click', async () => {
          try {
            const next = await Notification.requestPermission();
            deskBtn.textContent =
              next === 'granted' ? t.notifDesktopOn : next === 'denied' ? t.notifDesktopDenied : t.notifDesktopBtn;
            if (next === 'denied') deskBtn.disabled = true;
          } catch { /* ignore */ }
        });
        controls.append(deskBtn);
      }

      const listEl = el('div', undefined, 'notif-list');
      const items = lastData?.notifications || [];
      if (!items.length) {
        listEl.append(el('p', t.notifEmpty, 'admin-empty'));
      } else {
        for (const n of items.slice(0, 25)) {
          const isUnread = !seenIds.has(n.id);
          const row = el('button', undefined, `notif-item${isUnread ? ' unread' : ''}`);
          row.type = 'button';
          const top = el('div', undefined, 'notif-item-top');
          top.append(
            el(
              'span',
              n.kind === 'support_message'
                ? '💬'
                : n.kind === 'new_addition'
                  ? '📎'
                  : n.kind === 'revision_requested'
                    ? '↻'
                    : n.kind === 'thesis_inquiry'
                      ? '🎓'
                      : '📁'
            ),
            el('strong', formatNotifMessage(n))
          );
          if (isUnread) top.append(el('span', undefined, 'unread-dot'));
          row.append(top, el('small', formatDateTime(n.createdAt, lang), 'admin-date'));
          row.addEventListener('click', () => openNotificationTarget(n));
          listEl.append(row);
        }
      }

      notifPanel.append(head, controls, listEl);
    }

    function mailBadge(state: string, errorCode: string | null) {
      if (state === 'sent') return el('span', t.mailSent, 'tag success');
      if (state === 'skipped') return el('span', t.mailSkipped, 'tag info');
      if (state === 'failed') return el('span', errorCode ? `${t.mailFailed} (${errorCode})` : t.mailFailed, 'tag danger');
      return el('span', t.mailPending, 'tag warning');
    }

    function renderFileTiles(files: AdminFileDTO[], isDelivered = false) {
      const grid = el('div', undefined, 'file-tiles-grid');
      for (const f of files) {
        const tag = fileExtTag(f);
        const tile = el('div', undefined, `file-tile${isDelivered ? ' file-tile-delivered' : ''}`);
        const badge = el('div', isDelivered ? '✓' : tag.ext, `file-tile-badge ${isDelivered ? 'delivered' : tag.tone}`);
        const name = el('strong', f.name, 'file-tile-name');
        name.dir = 'auto';
        const size = el('small', `${tag.ext} · ${formatBytes(f.size)}`, 'admin-date');
        const actions = el('div', undefined, 'file-tile-actions');

        if (f.contentType === 'application/pdf' || isImageFile(f)) {
          const viewBtn = el('button', t.view, 'text-button copy-mini');
          viewBtn.type = 'button';
          viewBtn.addEventListener('click', async () => {
            viewBtn.disabled = true;
            try {
              const signed = await fetchSignedFileUrl(token, f.id, 'view');
              openFileViewer({
                file: f,
                signedViewUrl: signed.url,
                lang,
                onDownload: async () => {
                  try {
                    const dl = await fetchSignedFileUrl(token, f.id, 'download');
                    const link = document.createElement('a');
                    link.href = dl.url;
                    link.download = dl.name;
                    link.rel = 'noopener noreferrer';
                    link.click();
                  } catch { /* ignore */ }
                }
              });
            } catch (err) {
              showBanner(getApiErrorMessage((err as { code?: string })?.code || 'service_error', lang), 'error');
            } finally {
              viewBtn.disabled = false;
            }
          });
          actions.append(viewBtn);
        }

        const dlBtn = el('button', t.download, 'text-button copy-mini');
        dlBtn.type = 'button';
        dlBtn.addEventListener('click', async () => {
          dlBtn.disabled = true;
          dlBtn.textContent = t.downloading;
          try {
            const signed = await fetchSignedFileUrl(token, f.id, 'download');
            const link = document.createElement('a');
            link.href = signed.url;
            link.download = signed.name;
            link.rel = 'noopener noreferrer';
            link.click();
          } catch (err) {
            showBanner(getApiErrorMessage((err as { code?: string })?.code || 'service_error', lang), 'error');
          } finally {
            dlBtn.disabled = false;
            dlBtn.textContent = t.download;
          }
        });
        actions.append(dlBtn);
        tile.append(badge, name, size, actions);
        grid.append(tile);
      }
      return grid;
    }

    function renderSupportSection(studentId: string, unreadCount: number, totalCount: number, defaultOpen = false): HTMLElement {
      const box = el('details', undefined, 'admin-support-panel');
      const sum = el('summary');
      const label = el('span', `${t.supportTitle} (${totalCount})`);
      sum.append(label);
      const badge = el('span', `${unreadCount} ${t.supportUnreadBadge}`, 'tag danger');
      if (unreadCount === 0) badge.classList.add('hidden');
      sum.append(badge);
      box.append(sum);

      const inner = el('div', undefined, 'admin-support-body');
      const thread = el('div', undefined, 'chat-thread');
      const form = el('form', undefined, 'chat-form');
      const textarea = el('textarea');
      textarea.rows = 2;
      textarea.maxLength = 5000;
      textarea.placeholder = t.supportPlaceholder;
      textarea.required = true;
      const sendBtn = el('button', t.supportSend, 'primary');
      sendBtn.type = 'submit';
      form.append(textarea, sendBtn);
      inner.append(thread, form);
      box.append(inner);

      let loaded = false;
      function drawMsgs(msgs: SupportMessageDTO[]) {
        thread.replaceChildren();
        if (!msgs.length) {
          thread.append(el('p', t.supportEmpty, 'admin-empty'));
          return;
        }
        for (const m of msgs) {
          const isStaff = m.senderRole === 'admin';
          const bubble = el('div', undefined, `chat-bubble ${isStaff ? 'mine' : 'theirs'}`);
          const meta = el('div', undefined, 'chat-meta');
          meta.append(el('strong', isStaff ? t.staffLabel : t.studentLabel), el('small', formatDateTime(m.createdAt, lang)));
          bubble.append(meta, el('p', m.body));
          thread.append(bubble);
        }
        thread.scrollTop = thread.scrollHeight;
      }

      async function loadMsgs() {
        try {
          const res = await fetchAdminSupportMessages(token, studentId);
          drawMsgs(res.messages);
          badge.classList.add('hidden');
          label.textContent = `${t.supportTitle} (${res.messages.length})`;
          // Mark student's support notifications seen locally too
          for (const n of lastData?.notifications || []) {
            if (n.kind === 'support_message' && n.studentId === studentId) seenIds.add(n.id);
          }
          saveSeenIds(seenIds);
          updateNotifBadges();
        } catch (err) {
          showBanner(getApiErrorMessage((err as { code?: string })?.code || 'service_error', lang), 'error');
        }
      }

      box.addEventListener('toggle', () => {
        if (box.open && !loaded) {
          loaded = true;
          void loadMsgs();
        }
      });

      form.addEventListener('submit', async e => {
        e.preventDefault();
        const text = textarea.value.trim();
        if (!text) return;
        sendBtn.disabled = true;
        isBusy = true;
        try {
          await replyAdminSupport(token, studentId, text);
          textarea.value = '';
          await loadMsgs();
        } catch (err) {
          showBanner(getApiErrorMessage((err as { code?: string })?.code || 'service_error', lang), 'error');
        } finally {
          sendBtn.disabled = false;
          isBusy = false;
        }
      });

      if (defaultOpen || unreadCount > 0) {
        box.open = true;
      }
      return box;
    }

    function renderRequestDetailBody(r: AdminRequestDTO, data: AdminListResponse): HTMLElement {
      const rBody = el('div', undefined, 'admin-request-body');

      const metaRow = el('div', undefined, 'admin-meta');
      const cd = formatCountdown(r.expiresAt, lang);
      metaRow.append(
        el('span', `${t.createdAt}: ${formatDateTime(r.createdAt, lang)}`, 'admin-date'),
        el('span', `⏱ ${cd.label}`, `countdown-pill is-${cd.level}`),
        mailBadge(r.notificationState, r.notificationError)
      );
      rBody.append(metaRow);

      // Formatting preferences chips + notes
      const prefChips: string[] = [];
      if (r.docType && r.docType !== 'other') prefChips.push(getDocTypeLabel(r.docType, lang));
      if (r.citationStyle && r.citationStyle !== 'none') prefChips.push(getCitationLabel(r.citationStyle, lang));
      if (r.fontChoice && r.fontChoice !== 'default') prefChips.push(getFontLabel(r.fontChoice, lang));
      if (r.lineSpacing && r.lineSpacing !== 'default') prefChips.push(getSpacingLabel(r.lineSpacing, lang));
      if (prefChips.length || r.formattingNotes) {
        const prefBox = el('div', undefined, 'prefs-display');
        if (prefChips.length) {
          const row = el('div', undefined, 'pref-chips-summary');
          prefChips.forEach(c => row.append(el('span', c, 'pref-chip')));
          prefBox.append(row);
        }
        if (r.formattingNotes) {
          prefBox.append(el('small', `${t.prefsTitle}: ${r.formattingNotes}`, 'admin-date'));
        }
        rBody.append(prefBox);
      }

      // Revision request alert
      if ((r.revisionCount || 0) > 0 && r.revisionNote) {
        const revAlert = el('div', undefined, 'admin-alert warning revision-admin-box');
        revAlert.append(el('strong', `↻ ${t.revisionBadge}`), el('p', r.revisionNote));
        rBody.append(revAlert);
      }

      // Student post-delivery rating
      if (typeof r.rating === 'number' && r.rating >= 1) {
        const rateCard = el('div', undefined, 'admin-rating-box');
        rateCard.append(
          el('strong', `${t.ratingLabel}: ${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)} (${r.rating}/5)`)
        );
        if (r.feedbackComment) rateCard.append(el('p', r.feedbackComment, 'admin-text'));
        rBody.append(rateCard);
      }

      const actionsRow = el('div', undefined, 'admin-request-actions');
      const statusSelect = el('select');
      for (const [val, label] of [
        ['in_progress', t.inProgress],
        ['waiting_merge', t.waitingMerge],
        ['completed', t.completed],
        ['cancelled', t.cancelled]
      ] as const) {
        const opt = el('option', label);
        opt.value = val;
        statusSelect.append(opt);
      }
      statusSelect.value = r.status;
      statusSelect.addEventListener('change', async () => {
        statusSelect.disabled = true;
        try {
          await updateRequestStatus(token, r.id, statusSelect.value as RequestStatus);
          r.status = statusSelect.value as RequestStatus;
        } catch (err) {
          statusSelect.value = r.status;
          showBanner(getApiErrorMessage((err as { code?: string })?.code || 'service_error', lang), 'error');
        } finally {
          statusSelect.disabled = false;
        }
      });
      actionsRow.append(statusSelect);

      if (data.mailConfigured !== false && (r.notificationState === 'failed' || r.notificationState === 'pending' || r.notificationState === 'skipped')) {
        const retryBtn = el('button', t.retryMail, 'secondary');
        retryBtn.type = 'button';
        retryBtn.addEventListener('click', async () => {
          retryBtn.disabled = true;
          try {
            await retryNotification(token, 'request', r.id);
            await loadData(false);
          } catch (err) {
            showBanner(getApiErrorMessage((err as { code?: string })?.code || 'service_error', lang), 'error');
          } finally {
            retryBtn.disabled = false;
          }
        });
        actionsRow.append(retryBtn);
      }

      const deleteBtn = el('button', t.delete, 'secondary danger-btn');
      deleteBtn.type = 'button';
      deleteBtn.addEventListener('click', async () => {
        if (!window.confirm(t.deleteConfirm)) return;
        deleteBtn.disabled = true;
        try {
          await deleteRequestRecord(token, r.id);
          if (selectedRequestId === r.id) selectedRequestId = null;
          await loadData(false);
        } catch (err) {
          showBanner(getApiErrorMessage((err as { code?: string })?.code || 'service_error', lang), 'error');
          deleteBtn.disabled = false;
        }
      });
      actionsRow.append(deleteBtn);
      rBody.append(actionsRow);

      if (r.files.length) {
        rBody.append(el('h3', t.submittedFiles));
        rBody.append(renderFileTiles(r.files));
      }
      if (r.text) {
        rBody.append(el('h3', t.text), el('p', r.text, 'admin-text'));
      }

      if (r.additions.length) {
        rBody.append(el('h3', t.additionsTitle));
        r.additions.forEach((a, idx) => {
          const section = el('section', undefined, 'admin-addition');
          const addHead = el('div', undefined, 'admin-meta');
          addHead.append(el('strong', `#${idx + 1}`), mailBadge(a.notificationState, a.notificationError));
          section.append(addHead);
          section.append(
            el('p', `${t.createdAt}: ${formatDateTime(a.createdAt, lang)} · ${t.waitUntil}: ${formatDateTime(a.waitUntil, lang)}`, 'admin-date')
          );
          if (a.files.length) section.append(renderFileTiles(a.files));
          if (a.text) section.append(el('p', a.text, 'admin-text'));
          rBody.append(section);
        });
      }

      const deliverPanel = el('section', undefined, 'deliverables-box');
      deliverPanel.append(el('h3', t.deliverSectionTitle));
      if (r.deliverables.length) {
        deliverPanel.append(el('small', t.deliveredFiles, 'admin-date'));
        deliverPanel.append(renderFileTiles(r.deliverables, true));
      }
      if (r.deliveryNote) {
        deliverPanel.append(el('p', r.deliveryNote, 'admin-text'));
      }

      const dForm = el('form', undefined, 'deliver-form');
      const dFiles = el('input');
      dFiles.type = 'file';
      dFiles.multiple = true;
      dFiles.accept = ALLOWED_FILE_ACCEPT;
      const dNote = el('textarea');
      dNote.rows = 2;
      dNote.maxLength = 5000;
      dNote.placeholder = t.deliveryNotePlaceholder;
      dNote.value = r.deliveryNote || '';
      const dErr = el('p', '', 'error');
      const dBtn = el('button', t.deliverFilesBtn, 'primary');
      dBtn.type = 'submit';
      dForm.append(dFiles, dNote, dErr, dBtn);

      dForm.addEventListener('submit', async e => {
        e.preventDefault();
        dErr.textContent = '';
        const files = Array.from(dFiles.files || []);
        const note = dNote.value.trim();
        if (!files.length && !note) {
          dErr.textContent = getApiErrorMessage('content_required', lang);
          return;
        }
        const fErr = validateSelectedFiles(files, lang);
        if (fErr) {
          dErr.textContent = fErr;
          return;
        }
        dBtn.disabled = true;
        dBtn.textContent = t.delivering;
        isBusy = true;
        try {
          await uploadDeliverableFlow(token, r.id, note, files);
          showBanner(t.deliveredOk, 'info');
          await loadData(false);
        } catch (err) {
          dErr.textContent = getApiErrorMessage((err as { code?: string })?.code || 'upload_failed', lang);
        } finally {
          dBtn.disabled = false;
          dBtn.textContent = t.deliverFilesBtn;
          isBusy = false;
        }
      });

      deliverPanel.append(dForm);
      rBody.append(deliverPanel);
      return rBody;
    }

    function renderBreadcrumbs(student?: AdminStudentDTO, request?: AdminRequestDTO) {
      explorerBar.replaceChildren();
      if (viewMode !== 'folders') {
        explorerBar.classList.add('hidden');
        return;
      }
      explorerBar.classList.remove('hidden');

      if (student || request) {
        const backBtn = el('button', `← ${t.back}`, 'secondary explorer-back');
        backBtn.type = 'button';
        backBtn.addEventListener('click', () => {
          if (selectedRequestId) selectedRequestId = null;
          else selectedStudentId = null;
          if (lastData) renderData(lastData);
        });
        explorerBar.append(backBtn);
      }

      const crumbs = el('div', undefined, 'breadcrumbs');
      const rootBtn = el('button', `📁 ${t.rootFolder}`, `crumb${!student ? ' active' : ''}`);
      rootBtn.type = 'button';
      rootBtn.addEventListener('click', () => {
        selectedStudentId = null;
        selectedRequestId = null;
        if (lastData) renderData(lastData);
      });
      crumbs.append(rootBtn);

      if (student) {
        crumbs.append(el('span', '/', 'crumb-sep'));
        const stuBtn = el('button', student.name, `crumb${!request ? ' active' : ''}`);
        stuBtn.type = 'button';
        stuBtn.addEventListener('click', () => {
          selectedRequestId = null;
          if (lastData) renderData(lastData);
        });
        crumbs.append(stuBtn);
      }

      if (request) {
        crumbs.append(el('span', '/', 'crumb-sep'));
        const reqCrumb = el('span', request.code, 'crumb active');
        reqCrumb.dir = 'ltr';
        crumbs.append(reqCrumb);
      }

      explorerBar.append(crumbs);
    }

    function renderFolderExplorer(data: AdminListResponse) {
      contentArea.replaceChildren();

      const activeStudent = selectedStudentId
        ? data.students.find(s => s.id === selectedStudentId)
        : undefined;
      if (selectedStudentId && !activeStudent) {
        selectedStudentId = null;
        selectedRequestId = null;
      }
      const activeRequest = activeStudent && selectedRequestId
        ? activeStudent.requests.find(r => r.id === selectedRequestId)
        : undefined;
      if (selectedRequestId && !activeRequest) {
        selectedRequestId = null;
      }

      renderBreadcrumbs(activeStudent, activeRequest);

      // Level 3: Inside a specific request folder -> file tiles + delivery + actions
      if (activeStudent && activeRequest) {
        markRequestNotifsRead(activeRequest.id);
        const panel = el('section', undefined, 'explorer-window');
        const head = el('div', undefined, 'explorer-window-head');
        const idRow = el('div', undefined, 'admin-identity-row');
        idRow.append(avatarNode(activeStudent.avatarUrl, activeStudent.name, 'avatar-md'));
        const info = el('div');
        const codeH2 = el('h2', activeRequest.code);
        codeH2.dir = 'ltr';
        info.append(codeH2, el('p', activeStudent.name, 'admin-email'));
        idRow.append(info);
        head.append(idRow);
        panel.append(head, renderRequestDetailBody(activeRequest, data));
        contentArea.append(panel);
        return;
      }

      // Level 2: Inside a student's folder -> support chat + subfolders per request
      if (activeStudent) {
        const panel = el('section', undefined, 'explorer-window');
        const head = el('div', undefined, 'explorer-window-head');
        const idRow = el('div', undefined, 'admin-identity-row');
        idRow.append(avatarNode(activeStudent.avatarUrl, activeStudent.name, 'avatar-lg'));
        const info = el('div');
        info.append(el('h2', activeStudent.name));
        const em = el('p', activeStudent.email, 'admin-email');
        em.dir = 'ltr';
        info.append(em);
        idRow.append(info);
        const meta = el('div', undefined, 'admin-meta');
        if (activeStudent.hasAccount) meta.append(el('span', t.registered, 'tag info'));
        meta.append(el('span', `${activeStudent.requests.length} · ${t.requests}`, 'tag'));
        head.append(idRow, meta);
        panel.append(head);

        panel.append(renderSupportSection(activeStudent.id, activeStudent.unreadSupport, activeStudent.supportCount, activeStudent.unreadSupport > 0));

        if (!activeStudent.requests.length) {
          panel.append(el('p', t.noRequests, 'admin-empty'));
        } else {
          const grid = el('div', undefined, 'desktop-folder-grid');
          for (const r of activeStudent.requests) {
            const unread = getUnreadCountForRequest(r.id);
            const totalFiles = r.files.length + r.deliverables.length + r.additions.reduce((a, add) => a + add.files.length, 0);
            const accent = r.isExpired ? 'expired' : r.status === 'waiting_merge' ? 'merge' : r.status === 'completed' ? 'done' : 'request';
            const card = el('button', undefined, `folder-card${unread > 0 ? ' has-unread' : ''}`);
            card.type = 'button';
            card.innerHTML = `<div class="folder-icon-wrap">${folderSvg(accent)}</div>`;
            if (unread > 0) {
              card.append(el('span', `${t.newBadge} (${unread})`, 'folder-notif-badge'));
            }
            const codeEl = el('strong', r.code, 'folder-name');
            codeEl.dir = 'ltr';
            const statusText = r.isExpired
              ? t.expiredBadge
              : r.status === 'waiting_merge'
                ? t.waitingMerge
                : r.status === 'completed'
                  ? t.completed
                  : r.status === 'cancelled'
                    ? t.cancelled
                    : t.inProgress;
            card.append(
              codeEl,
              el('small', `${totalFiles} ${t.files} · ${statusText}`, 'folder-meta'),
              el('small', formatDateTime(r.createdAt, lang), 'folder-date')
            );
            card.addEventListener('click', () => {
              selectedRequestId = r.id;
              markRequestNotifsRead(r.id);
              renderData(data);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            });
            grid.append(card);
          }
          panel.append(grid);
        }

        contentArea.append(panel);
        return;
      }

      // Level 1 (Root Desktop): All Students as clickable folders
      if (!data.students.length) {
        contentArea.append(el('p', searchInput.value.trim() ? t.noMatches : t.empty, 'admin-empty'));
        return;
      }

      const grid = el('div', undefined, 'desktop-folder-grid');
      for (const s of data.students) {
        const unread = getUnreadCountForStudent(s.id);
        const totalFiles = s.requests.reduce(
          (acc, r) => acc + r.files.length + r.deliverables.length + r.additions.reduce((a, add) => a + add.files.length, 0),
          0
        );
        const card = el('button', undefined, `folder-card${unread > 0 ? ' has-unread' : ''}`);
        card.type = 'button';
        card.setAttribute('aria-label', `${s.name} - ${t.openFolderHint}`);

        const iconWrap = el('div', undefined, 'folder-icon-wrap');
        iconWrap.innerHTML = folderSvg('student');
        const avBadge = avatarNode(s.avatarUrl, s.name, 'avatar-folder-badge');
        iconWrap.append(avBadge);
        card.append(iconWrap);

        if (unread > 0) {
          card.append(el('span', String(unread), 'folder-notif-badge'));
        }
        card.append(
          el('strong', s.name, 'folder-name'),
          el('small', `${s.requests.length} ${t.requests} · ${totalFiles} ${t.files}`, 'folder-meta')
        );
        const em = el('small', s.email, 'folder-date');
        em.dir = 'ltr';
        card.append(em);
        card.addEventListener('click', () => {
          selectedStudentId = s.id;
          selectedRequestId = null;
          renderData(data);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        });
        grid.append(card);
      }
      contentArea.append(grid);
    }

    function renderListView(data: AdminListResponse) {
      contentArea.replaceChildren();
      renderBreadcrumbs();
      if (!data.students.length) {
        contentArea.append(el('p', searchInput.value.trim() ? t.noMatches : t.empty, 'admin-empty'));
        return;
      }

      const cards = el('div', undefined, 'admin-cards');
      for (const student of data.students) {
        const unread = getUnreadCountForStudent(student.id);
        const card = el('details', undefined, 'admin-card');
        card.open = Boolean(searchInput.value.trim()) || unread > 0 || data.students.length <= 6;
        const summary = el('summary');
        const identity = el('div', undefined, 'admin-identity-row');
        identity.append(avatarNode(student.avatarUrl, student.name));
        const idText = el('div');
        idText.append(el('h2', student.name));
        const emailP = el('p', student.email, 'admin-email');
        emailP.dir = 'ltr';
        idText.append(emailP);
        identity.append(idText);

        const totalFiles = student.requests.reduce(
          (acc, r) => acc + r.files.length + r.deliverables.length + r.additions.reduce((a, add) => a + add.files.length, 0),
          0
        );
        const meta = el('div', undefined, 'admin-meta');
        if (unread > 0) meta.append(el('span', `${unread} ${t.newBadge}`, 'tag danger'));
        if (student.hasAccount) meta.append(el('span', t.registered, 'tag info'));
        meta.append(
          el('span', `${student.requests.length} · ${t.requests}`, 'tag'),
          el('span', `${totalFiles} · ${t.files}`, 'tag')
        );
        summary.append(identity, meta);
        card.append(summary);

        const cardBody = el('div', undefined, 'admin-card-body');
        cardBody.append(renderSupportSection(student.id, student.unreadSupport, student.supportCount, false));
        if (!student.requests.length) cardBody.append(el('p', t.noRequests, 'admin-date'));
        for (const r of student.requests) {
          const detail = el('details', undefined, 'admin-request');
          detail.open = data.students.length <= 4;
          const rSum = el('summary');
          rSum.append(el('span', `${t.request} · ${r.code} · ${r.service === 'free' ? t.free : t.paid}`));
          if (r.isExpired) rSum.append(el('span', t.expiredBadge, 'tag danger'));
          else if (r.status === 'waiting_merge') rSum.append(el('span', t.waitingMerge, 'tag warning'));
          else if (r.status === 'completed') rSum.append(el('span', t.completed, 'tag success'));
          detail.append(rSum, renderRequestDetailBody(r, data));
          cardBody.append(detail);
        }
        card.append(cardBody);
        cards.append(card);
      }
      contentArea.append(cards);
    }

    function renderThesisInquiriesView(data: AdminListResponse) {
      contentArea.replaceChildren();
      explorerBar.classList.add('hidden');
      const q = searchInput.value.trim().toLowerCase();
      let list: ThesisInquiryDTO[] = data.thesisInquiries || [];
      if (q) {
        list = list.filter(item =>
          [item.name, item.code, item.whatsapp, item.topic, item.notes, getDegreeLabel(item.degree, lang)]
            .join(' ')
            .toLowerCase()
            .includes(q)
        );
      }
      if (!list.length) {
        contentArea.append(el('p', q ? t.noMatches : t.thesisEmpty, 'admin-empty'));
        return;
      }

      const grid = el('div', undefined, 'thesis-admin-grid');
      for (const item of list) {
        const card = el('article', undefined, `thesis-admin-card${item.status === 'new' ? ' is-new' : ''}`);
        const top = el('div', undefined, 'thesis-admin-head');
        const nameWrap = el('div');
        nameWrap.append(el('strong', item.name));
        const codeEl = el('small', item.code, 'req-code-sm');
        codeEl.dir = 'ltr';
        nameWrap.append(codeEl);

        const badges = el('div', undefined, 'admin-meta');
        badges.append(el('span', getDegreeLabel(item.degree, lang), 'tag info'));
        const stTone =
          item.status === 'new' ? 'danger' : item.status === 'contacted' ? 'warning' : item.status === 'in_progress' ? 'success' : '';
        badges.append(el('span', getThesisStatusLabel(item.status, lang), `tag${stTone ? ` ${stTone}` : ''}`));
        top.append(nameWrap, badges);

        const topicP = el('p', undefined, 'thesis-admin-topic');
        topicP.append(el('strong', `${t.thesisTopicLabel}: `), item.topic);
        card.append(top, topicP);

        if (item.notes) {
          const notesP = el('p', undefined, 'admin-date');
          notesP.append(el('strong', `${t.thesisNotesLabel}: `), item.notes);
          card.append(notesP);
        }

        const waDigits = item.whatsapp.replace(/\D/g, '');
        const metaRow = el('div', undefined, 'thesis-admin-meta');
        const waSpan = el('span', item.whatsapp, 'thesis-wa-num');
        waSpan.dir = 'ltr';
        metaRow.append(waSpan, el('small', formatDateTime(item.createdAt, lang), 'admin-date'));
        card.append(metaRow);

        const actions = el('div', undefined, 'thesis-admin-actions');
        if (waDigits.length >= 7) {
          const waMsg = encodeURIComponent(
            ar
              ? `مرحباً ${item.firstName}، معك فريق وقاية برو بخصوص طلب تجهيز المذكرة (${item.code}).`
              : `Hello ${item.firstName}, this is WI9AYAH PRO regarding your thesis inquiry (${item.code}).`
          );
          const waLink = document.createElement('a');
          waLink.href = `https://wa.me/${waDigits}?text=${waMsg}`;
          waLink.target = '_blank';
          waLink.rel = 'noopener noreferrer';
          waLink.className = 'primary small wa-btn';
          waLink.textContent = t.thesisWaBtn;
          actions.append(waLink);
        }

        const sel = el('select', undefined, 'thesis-status-select');
        for (const stVal of ['new', 'contacted', 'in_progress', 'closed'] as const) {
          const opt = el('option', getThesisStatusLabel(stVal, lang));
          opt.value = stVal;
          sel.append(opt);
        }
        sel.value = item.status;
        sel.addEventListener('change', async () => {
          sel.disabled = true;
          try {
            const nextStatus = sel.value as ThesisStatus;
            await updateThesisStatus(token, item.id, nextStatus);
            item.status = nextStatus;
            if (nextStatus !== 'new') markNotifRead(`ths:${item.id}`);
            renderData(data);
          } catch (err) {
            sel.value = item.status;
            showBanner(getApiErrorMessage((err as { code?: string })?.code || 'service_error', lang), 'error');
          } finally {
            sel.disabled = false;
          }
        });
        actions.append(sel);

        const delBtn = el('button', t.delete.replace(' الطلب', ''), 'secondary danger-btn small');
        delBtn.type = 'button';
        delBtn.addEventListener('click', async () => {
          if (!window.confirm(t.thesisDeleteConfirm)) return;
          delBtn.disabled = true;
          try {
            await deleteThesisInquiry(token, item.id);
            await loadData(false);
          } catch (err) {
            showBanner(getApiErrorMessage((err as { code?: string })?.code || 'service_error', lang), 'error');
            delBtn.disabled = false;
          }
        });
        actions.append(delBtn);

        card.append(actions);
        grid.append(card);
      }
      contentArea.append(grid);
    }

    function renderData(data: AdminListResponse) {
      statsEl.replaceChildren();
      const unreadCount = getUnreadNotifs().length;
      const thesisNew = data.stats.thesisNew ?? (data.thesisInquiries || []).filter(i => i.status === 'new').length;
      if (thesisNew > 0) {
        thesisTabBadge.textContent = String(thesisNew);
        thesisTabBadge.classList.remove('hidden');
      } else {
        thesisTabBadge.classList.add('hidden');
      }

      for (const [label, value] of [
        [t.students, data.stats.students],
        [t.requests, data.stats.requests],
        [t.files, data.stats.files],
        [t.unreadNotifs, unreadCount]
      ] as const) {
        const box = el('div', undefined, label === t.unreadNotifs && value > 0 ? 'stat-highlight' : undefined);
        box.append(el('strong', String(value)), el('span', label));
        statsEl.append(box);
      }

      mailBanner.classList.toggle('hidden', data.mailConfigured !== false);
      if (data.stats.overdueExpired > 0) {
        overdueBanner.classList.remove('hidden');
        overdueText.textContent = `${t.overduePrefix} ${data.stats.overdueExpired}`;
      } else {
        overdueBanner.classList.add('hidden');
      }

      filterSelect.classList.toggle('hidden', mainTab === 'thesis');
      viewSwitch.classList.toggle('hidden', mainTab === 'thesis');

      if (mainTab === 'thesis') {
        renderThesisInquiriesView(data);
        return;
      }
      if (viewMode === 'folders') renderFolderExplorer(data);
      else renderListView(data);
    }

    async function loadData(isBackgroundPoll = false) {
      if (isBackgroundPoll && isBusy) return;
      if (!isBackgroundPoll) {
        clearBanner();
        contentArea.replaceChildren(el('p', t.loading, 'admin-empty'));
      }
      try {
        const res = await fetchAdminStudents(token, searchInput.value, filterSelect.value);
        const incoming = res.notifications || [];

        if (knownNotifIds === null) {
          knownNotifIds = new Set(incoming.map(n => n.id));
        } else {
          const fresh = incoming.filter(n => !knownNotifIds!.has(n.id));
          if (fresh.length) {
            fresh.forEach(n => knownNotifIds!.add(n.id));
            if (soundEnabled) playNotificationChime();
            fresh.slice(0, 3).forEach(n => {
              showToast(n);
              if (typeof Notification !== 'undefined' && Notification.permission === 'granted' && document.hidden) {
                try {
                  new Notification('WI9AYAH PRO', {
                    body: formatNotifMessage(n),
                    icon: '/wi9ayah-mark.svg'
                  });
                } catch { /* ignore */ }
              }
            });
          }
        }

        lastData = res;
        updateNotifBadges();
        // Avoid wiping open textarea/file picker during quiet background polls with no new events
        if (!isBackgroundPoll || !isBusy) {
          renderData(res);
        }
      } catch (err) {
        if (isBackgroundPoll) return;
        const code = (err as { code?: string })?.code || 'service_error';
        if (code === 'unauthorized' || code === 'forbidden') {
          clearAdminPolling();
          await supabase!.auth.signOut().catch(() => {});
          bellWrap.remove();
          signOutBtn.remove();
          renderLoginView(body, getApiErrorMessage(code, lang));
          return;
        }
        contentArea.replaceChildren();
        showBanner(getApiErrorMessage(code, lang), 'error');
      }
    }

    let searchTimer: number | undefined;
    searchInput.addEventListener('input', () => {
      window.clearTimeout(searchTimer);
      searchTimer = window.setTimeout(() => {
        selectedStudentId = null;
        selectedRequestId = null;
        void loadData(false);
      }, 250);
    });
    filterSelect.addEventListener('change', () => {
      selectedStudentId = null;
      selectedRequestId = null;
      void loadData(false);
    });
    refreshBtn.addEventListener('click', () => void loadData(false));

    cleanupBtn.addEventListener('click', async () => {
      cleanupBtn.disabled = true;
      try {
        const res = await runAdminCleanup(token, false);
        showBanner(
          `${t.cleanupDone} ${res.deletedRequests} ${t.requests}, ${res.deletedStorageObjects} ${t.files}.`,
          res.errors.length ? 'warning' : 'info'
        );
        await loadData(false);
      } catch (err) {
        showBanner(getApiErrorMessage((err as { code?: string })?.code || 'service_error', lang), 'error');
      } finally {
        cleanupBtn.disabled = false;
      }
    });

    void loadData(false);
    adminPollTimer = window.setInterval(() => void loadData(true), POLL_INTERVAL_MS);
  }
}
