import {
  deleteRequestRecord,
  fetchAdminStudents,
  fetchAdminSupportMessages,
  fetchSignedFileUrl,
  formatBytes,
  getAdminSession,
  getApiErrorMessage,
  replyAdminSupport,
  retryNotification,
  runAdminCleanup,
  updateRequestStatus,
  uploadDeliverableFlow,
  validateSelectedFiles,
  type AdminFileDTO,
  type AdminListResponse,
  type Language,
  type RequestStatus,
  type SupportMessageDTO
} from './api';
import { supabase } from './supabase';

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

function avatarNode(avatarUrl: string | null, name: string): HTMLElement {
  if (avatarUrl) {
    const img = el('img', undefined, 'avatar avatar-md');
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
  return el('span', initials || 'W', 'avatar avatar-fallback avatar-md');
}

export async function renderAdmin(
  root: HTMLElement,
  lang: Language,
  logo: string,
  toggleLanguage: () => void,
  goHome: () => void
) {
  const ar = lang === 'ar';
  const t = ar
    ? {
        title: 'إدارة طلبات الطلاب والحسابات',
        subtitle: 'بطاقات الطلاب، الملفات المستلمة والمسلّمة، والرد المباشر على رسائل الدعم.',
        home: 'العودة للموقع',
        signInTitle: 'دخول الموظفين المخوّلين',
        signInHint: 'هذه الصفحة مخصصة لفريق العمل المصرح له فقط.',
        email: 'البريد الإلكتروني',
        password: 'كلمة المرور',
        signIn: 'تسجيل الدخول',
        signingIn: 'جارٍ التحقق...',
        signOut: 'تسجيل الخروج',
        notConfigured: 'إعداد Supabase غير متوفر في هذه البيئة.',
        search: 'ابحث بالاسم أو البريد أو رقم الطلب أو النص أو اسم الملف',
        allStatuses: 'جميع الحسابات والحالات',
        unreadSupportFilter: 'رسائل دعم غير مقروءة',
        inProgress: 'قيد التنفيذ',
        waitingMerge: 'في انتظار الدمج',
        completed: 'جاهز للتسليم',
        cancelled: 'ملغى',
        refresh: 'تحديث',
        loading: 'جارٍ تحميل البيانات...',
        students: 'الحسابات والطلاب',
        requests: 'الطلبات',
        files: 'الملفات',
        unreadSupport: 'رسائل غير مقروءة',
        request: 'الطلب',
        free: 'تنسيق مجاني',
        paid: 'خدمة متقدمة',
        registered: 'حساب مسجل',
        text: 'النص المرفق',
        submittedFiles: 'الملفات المرسلة من الطالب',
        deliveredFiles: 'الملفات المسلّمة للطالب',
        deliverSectionTitle: 'تسليم الملف المنجز للطالب',
        deliveryNotePlaceholder: 'ملاحظة اختيارية تظهر للطالب مع العمل المنجز...',
        deliverFilesBtn: 'إرسال التسليم للطالب',
        delivering: 'جارٍ الرفع والتسليم...',
        deliveredOk: 'تم تسليم الملف للطالب وتحديث حالة الطلب إلى "جاهز للتسليم".',
        supportTitle: 'محادثة الدعم المباشر',
        supportUnreadBadge: 'رسائل جديدة',
        supportOpen: 'فتح المحادثة والرد',
        supportPlaceholder: 'اكتب رد الدعم للطالب...',
        supportSend: 'إرسال الرد',
        supportEmpty: 'لا توجد رسائل دعم لهذا الطالب بعد.',
        studentLabel: 'الطالب',
        staffLabel: 'فريق وقاية',
        noRequests: 'لا توجد طلبات حالياً لهذا الحساب.',
        empty: 'لا توجد حسابات أو طلبات مسجلة حالياً.',
        noMatches: 'لا توجد نتائج مطابقة للبحث.',
        download: 'تنزيل',
        view: 'عرض',
        downloading: 'جارٍ التجهيز...',
        delete: 'حذف الطلب',
        deleteConfirm: 'هل تريد حذف هذا الطلب وجميع ملفاته نهائياً من قاعدة البيانات والتخزين؟',
        createdAt: 'تاريخ الإرسال',
        expiresAt: 'موعد الحذف (48 ساعة)',
        waitUntil: 'انتظار الدمج (حتى 24 ساعة)',
        expiredBadge: 'منتهي الصلاحية',
        mailSent: 'أُرسل البريد',
        mailFailed: 'تعذر البريد',
        mailPending: 'بانتظار الإرسال',
        mailSkipped: 'محفوظ باللوحة',
        mailBanner: 'جميع الطلبات والملفات تُحفظ وتظهر كاملة هنا في لوحة التحكم. لتفعيل نسخ البريد أيضاً أضف RESEND_API_KEY وMAIL_FROM في Vercel.',
        expandAll: 'توسيع الكل',
        collapseAll: 'طي الكل',
        retryMail: 'إرسال بالبريد',
        overduePrefix: 'توجد طلبات تجاوزت مدة الاحتفاظ (48 ساعة):',
        runCleanup: 'تشغيل الحذف الآن',
        cleanupDone: 'اكتمل التنظيف:'
      }
    : {
        title: 'Student accounts & request management',
        subtitle: 'Student cards, submitted & delivered files, and direct support replies.',
        home: 'Back to website',
        signInTitle: 'Authorized staff sign in',
        signInHint: 'This area is restricted to authorized personnel only.',
        email: 'Email address',
        password: 'Password',
        signIn: 'Sign in',
        signingIn: 'Verifying...',
        signOut: 'Sign out',
        notConfigured: 'Supabase is not configured in this environment.',
        search: 'Search by name, email, tracking code, text, or filename',
        allStatuses: 'All accounts & statuses',
        unreadSupportFilter: 'Unread support messages',
        inProgress: 'In progress',
        waitingMerge: 'Waiting to merge',
        completed: 'Ready / Delivered',
        cancelled: 'Cancelled',
        refresh: 'Refresh',
        loading: 'Loading data...',
        students: 'Accounts & students',
        requests: 'Requests',
        files: 'Files',
        unreadSupport: 'Unread support',
        request: 'Request',
        free: 'Free formatting',
        paid: 'Advanced service',
        registered: 'Registered account',
        text: 'Attached text',
        submittedFiles: 'Files submitted by student',
        deliveredFiles: 'Files delivered to student',
        deliverSectionTitle: 'Deliver completed work',
        deliveryNotePlaceholder: 'Optional note shown to the student with delivered files...',
        deliverFilesBtn: 'Send delivery to student',
        delivering: 'Uploading & delivering...',
        deliveredOk: 'Work delivered and request marked Ready / Delivered.',
        supportTitle: 'Direct support chat',
        supportUnreadBadge: 'new',
        supportOpen: 'Open chat & reply',
        supportPlaceholder: 'Write a support reply...',
        supportSend: 'Send reply',
        supportEmpty: 'No support messages from this student yet.',
        studentLabel: 'Student',
        staffLabel: 'WI9AYAH Support',
        noRequests: 'No active requests for this account.',
        empty: 'No accounts or requests stored yet.',
        noMatches: 'No matching results.',
        download: 'Download',
        view: 'View',
        downloading: 'Preparing...',
        delete: 'Delete request',
        deleteConfirm: 'Permanently delete this request and all its files from database and storage?',
        createdAt: 'Submitted',
        expiresAt: '48h deletion target',
        waitUntil: 'Merge wait (up to 24h)',
        expiredBadge: 'Expired',
        mailSent: 'Email sent',
        mailFailed: 'Email failed',
        mailPending: 'Email pending',
        mailSkipped: 'Saved in dashboard',
        mailBanner: 'All requests and files are saved here. To also send email copies, add RESEND_API_KEY and MAIL_FROM in Vercel.',
        expandAll: 'Expand all',
        collapseAll: 'Collapse all',
        retryMail: 'Send email',
        overduePrefix: 'Requests past 48h retention:',
        runCleanup: 'Run cleanup now',
        cleanupDone: 'Cleanup completed:'
      };

  root.innerHTML = `<header class="header"><div class="header-inner wrap">
    <a class="brand" href="/" id="admin-brand">${logo}<span><strong>WI9AYAH <b>PRO</b></strong><small>ADMIN</small></span></a>
    <div class="header-actions">
      <button class="secondary" id="admin-home" type="button">${t.home}</button>
      <button class="language" id="admin-language" type="button">${ar ? 'English' : 'العربية'}</button>
    </div>
  </div></header>
  <main class="wrap admin-main" id="admin-body"></main>`;

  root.querySelector('#admin-language')!.addEventListener('click', toggleLanguage);
  root.querySelector('#admin-home')!.addEventListener('click', goHome);
  root.querySelector('#admin-brand')!.addEventListener('click', e => {
    e.preventDefault();
    goHome();
  });

  const body = root.querySelector<HTMLElement>('#admin-body')!;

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

    const headerActions = root.querySelector('.header-actions')!;
    if (!headerActions.querySelector('#admin-signout')) {
      const signOutBtn = el('button', t.signOut, 'secondary');
      signOutBtn.id = 'admin-signout';
      signOutBtn.type = 'button';
      signOutBtn.addEventListener('click', async () => {
        await supabase!.auth.signOut().catch(() => {});
        signOutBtn.remove();
        renderLoginView(body);
      });
      headerActions.prepend(signOutBtn);
    }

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

    const toolbar = el('div', undefined, 'admin-toolbar');
    const searchLabel = el('label', undefined, 'admin-search');
    searchLabel.append(el('span', t.search));
    const searchInput = el('input');
    searchInput.type = 'search';
    searchInput.placeholder = t.search;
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

    const toggleExpandBtn = el('button', t.collapseAll, 'secondary');
    toggleExpandBtn.type = 'button';
    let allExpanded = true;
    toggleExpandBtn.addEventListener('click', () => {
      allExpanded = !allExpanded;
      cards.querySelectorAll<HTMLDetailsElement>(':scope > details').forEach(d => {
        d.open = allExpanded;
      });
      toggleExpandBtn.textContent = allExpanded ? t.collapseAll : t.expandAll;
    });

    const refreshBtn = el('button', t.refresh, 'secondary');
    refreshBtn.type = 'button';
    toolbar.append(searchLabel, filterSelect, toggleExpandBtn, refreshBtn);

    const cards = el('div', undefined, 'admin-cards');
    cards.setAttribute('aria-live', 'polite');

    container.append(heading, statusBanner, mailBanner, overdueBanner, statsEl, toolbar, cards);

    function showBanner(msg: string, tone: 'info' | 'warning' | 'error' = 'info') {
      statusBanner.className = `admin-alert ${tone}`;
      statusBanner.textContent = msg;
    }

    function clearBanner() {
      statusBanner.className = 'admin-alert hidden';
      statusBanner.textContent = '';
    }

    function mailBadge(state: string, errorCode: string | null) {
      if (state === 'sent') return el('span', t.mailSent, 'tag success');
      if (state === 'skipped') return el('span', t.mailSkipped, 'tag info');
      if (state === 'failed') return el('span', errorCode ? `${t.mailFailed} (${errorCode})` : t.mailFailed, 'tag danger');
      return el('span', t.mailPending, 'tag warning');
    }

    function renderFileList(files: AdminFileDTO[], highlight = false) {
      const list = el('ul', undefined, 'admin-files');
      for (const f of files) {
        const li = el('li', undefined, highlight ? 'file-row-delivered' : undefined);
        const info = el('span', `${f.name} · ${formatBytes(f.size)}`);
        info.dir = 'auto';
        const btnGroup = el('div', undefined, 'admin-meta');
        if (f.contentType === 'application/pdf') {
          const viewBtn = el('button', t.view, 'text-button');
          viewBtn.type = 'button';
          viewBtn.addEventListener('click', async () => {
            viewBtn.disabled = true;
            clearBanner();
            try {
              const signed = await fetchSignedFileUrl(token, f.id, 'view');
              window.open(signed.url, '_blank', 'noopener,noreferrer');
            } catch (err) {
              showBanner(getApiErrorMessage((err as { code?: string })?.code || 'service_error', lang), 'error');
            } finally {
              viewBtn.disabled = false;
            }
          });
          btnGroup.append(viewBtn);
        }
        const btn = el('button', t.download, 'text-button');
        btn.type = 'button';
        btn.addEventListener('click', async () => {
          btn.disabled = true;
          btn.textContent = t.downloading;
          clearBanner();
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
            btn.disabled = false;
            btn.textContent = t.download;
          }
        });
        btnGroup.append(btn);
        li.append(info, btnGroup);
        list.append(li);
      }
      return list;
    }

    function renderSupportSection(studentId: string, unreadCount: number, totalCount: number): HTMLElement {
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
        try {
          await replyAdminSupport(token, studentId, text);
          textarea.value = '';
          await loadMsgs();
        } catch (err) {
          showBanner(getApiErrorMessage((err as { code?: string })?.code || 'service_error', lang), 'error');
        } finally {
          sendBtn.disabled = false;
        }
      });

      if (unreadCount > 0) {
        box.open = true;
      }
      return box;
    }

    function renderData(data: AdminListResponse) {
      statsEl.replaceChildren();
      for (const [label, value] of [
        [t.students, data.stats.students],
        [t.requests, data.stats.requests],
        [t.files, data.stats.files],
        [t.unreadSupport, data.stats.unreadSupport]
      ] as const) {
        const box = el('div');
        box.append(el('strong', String(value)), el('span', label));
        statsEl.append(box);
      }

      if (data.mailConfigured === false) mailBanner.classList.remove('hidden');
      else mailBanner.classList.add('hidden');

      if (data.stats.overdueExpired > 0) {
        overdueBanner.classList.remove('hidden');
        overdueText.textContent = `${t.overduePrefix} ${data.stats.overdueExpired}`;
      } else {
        overdueBanner.classList.add('hidden');
      }

      cards.replaceChildren();
      const q = searchInput.value.trim().toLowerCase();
      if (!data.students.length) {
        cards.append(el('p', q ? t.noMatches : t.empty, 'admin-empty'));
        return;
      }

      const shouldAutoOpen = Boolean(q) || data.students.length <= 10;
      allExpanded = shouldAutoOpen;
      toggleExpandBtn.textContent = allExpanded ? t.collapseAll : t.expandAll;

      for (const student of data.students) {
        const card = el('details', undefined, 'admin-card');
        card.open = shouldAutoOpen || student.unreadSupport > 0;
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
        if (student.hasAccount) meta.append(el('span', t.registered, 'tag info'));
        if (student.unreadSupport > 0) meta.append(el('span', `${student.unreadSupport} ${t.supportUnreadBadge}`, 'tag danger'));
        meta.append(
          el('span', `${student.requests.length} · ${t.requests}`, 'tag'),
          el('span', `${totalFiles} · ${t.files}`, 'tag')
        );
        summary.append(identity, meta);
        card.append(summary);

        const cardBody = el('div', undefined, 'admin-card-body');

        // Direct Support Chat panel right on the student card
        cardBody.append(renderSupportSection(student.id, student.unreadSupport, student.supportCount));

        if (!student.requests.length) {
          cardBody.append(el('p', t.noRequests, 'admin-date'));
        }

        for (const r of student.requests) {
          const detail = el('details', undefined, 'admin-request');
          detail.open = shouldAutoOpen;
          const rSum = el('summary');
          rSum.append(el('span', `${t.request} · ${r.code} · ${r.service === 'free' ? t.free : t.paid}`));
          if (r.isExpired) rSum.append(el('span', t.expiredBadge, 'tag danger'));
          else if (r.status === 'waiting_merge') rSum.append(el('span', t.waitingMerge, 'tag warning'));
          else if (r.status === 'completed') rSum.append(el('span', t.completed, 'tag success'));
          detail.append(rSum);

          const rBody = el('div', undefined, 'admin-request-body');

          const metaRow = el('div', undefined, 'admin-meta');
          metaRow.append(
            el('span', `${t.createdAt}: ${formatDateTime(r.createdAt, lang)}`, 'admin-date'),
            el('span', `${t.expiresAt}: ${formatDateTime(r.expiresAt, lang)}`, 'admin-date'),
            mailBadge(r.notificationState, r.notificationError)
          );
          rBody.append(metaRow);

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
                await loadData();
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
              await loadData();
            } catch (err) {
              showBanner(getApiErrorMessage((err as { code?: string })?.code || 'service_error', lang), 'error');
              deleteBtn.disabled = false;
            }
          });
          actionsRow.append(deleteBtn);
          rBody.append(actionsRow);

          if (r.files.length) {
            rBody.append(el('h3', t.submittedFiles));
            rBody.append(renderFileList(r.files));
          }
          if (r.text) {
            rBody.append(el('h3', t.text), el('p', r.text, 'admin-text'));
          }

          r.additions.forEach((a, idx) => {
            const section = el('section', undefined, 'admin-addition');
            const addHead = el('div', undefined, 'admin-meta');
            addHead.append(el('h3', `الإضافة · ${idx + 1}`), mailBadge(a.notificationState, a.notificationError));
            section.append(addHead);
            section.append(
              el('p', `${t.createdAt}: ${formatDateTime(a.createdAt, lang)} · ${t.waitUntil}: ${formatDateTime(a.waitUntil, lang)}`, 'admin-date')
            );
            if (a.files.length) section.append(renderFileList(a.files));
            if (a.text) section.append(el('p', a.text, 'admin-text'));
            rBody.append(section);
          });

          // Delivered files & Upload deliverable form
          const deliverPanel = el('section', undefined, 'deliverables-box');
          deliverPanel.append(el('h3', t.deliverSectionTitle));
          if (r.deliverables.length) {
            deliverPanel.append(el('small', t.deliveredFiles, 'admin-date'));
            deliverPanel.append(renderFileList(r.deliverables, true));
          }
          if (r.deliveryNote) {
            deliverPanel.append(el('p', r.deliveryNote, 'admin-text'));
          }

          const dForm = el('form', undefined, 'deliver-form');
          const dFiles = el('input');
          dFiles.type = 'file';
          dFiles.multiple = true;
          dFiles.accept = '.pdf,.doc,.docx';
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
            try {
              await uploadDeliverableFlow(token, r.id, note, files);
              showBanner(t.deliveredOk, 'info');
              await loadData();
            } catch (err) {
              dErr.textContent = getApiErrorMessage((err as { code?: string })?.code || 'upload_failed', lang);
            } finally {
              dBtn.disabled = false;
              dBtn.textContent = t.deliverFilesBtn;
            }
          });

          deliverPanel.append(dForm);
          rBody.append(deliverPanel);

          detail.append(rBody);
          cardBody.append(detail);
        }

        card.append(cardBody);
        cards.append(card);
      }
    }

    async function loadData() {
      clearBanner();
      cards.replaceChildren(el('p', t.loading, 'admin-empty'));
      try {
        const res = await fetchAdminStudents(token, searchInput.value, filterSelect.value);
        renderData(res);
      } catch (err) {
        const code = (err as { code?: string })?.code || 'service_error';
        if (code === 'unauthorized' || code === 'forbidden') {
          await supabase!.auth.signOut().catch(() => {});
          root.querySelector('#admin-signout')?.remove();
          renderLoginView(body, getApiErrorMessage(code, lang));
          return;
        }
        cards.replaceChildren();
        showBanner(getApiErrorMessage(code, lang), 'error');
      }
    }

    let searchTimer: number | undefined;
    searchInput.addEventListener('input', () => {
      window.clearTimeout(searchTimer);
      searchTimer = window.setTimeout(() => void loadData(), 250);
    });
    filterSelect.addEventListener('change', () => void loadData());
    refreshBtn.addEventListener('click', () => void loadData());

    cleanupBtn.addEventListener('click', async () => {
      cleanupBtn.disabled = true;
      try {
        const res = await runAdminCleanup(token, false);
        showBanner(
          `${t.cleanupDone} ${res.deletedRequests} ${t.requests}, ${res.deletedStorageObjects} ${t.files}.`,
          res.errors.length ? 'warning' : 'info'
        );
        await loadData();
      } catch (err) {
        showBanner(getApiErrorMessage((err as { code?: string })?.code || 'service_error', lang), 'error');
      } finally {
        cleanupBtn.disabled = false;
      }
    });

    void loadData();
  }
}
