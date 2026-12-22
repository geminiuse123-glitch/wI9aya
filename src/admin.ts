import {
  deleteRequestRecord,
  fetchAdminStudents,
  fetchSignedFileUrl,
  formatBytes,
  getAdminSession,
  getApiErrorMessage,
  retryNotification,
  runAdminCleanup,
  updateRequestStatus,
  type AdminFileDTO,
  type AdminListResponse,
  type Language,
  type RequestStatus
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
        title: 'إدارة طلبات الطلاب',
        subtitle: 'كل طالب وطلباته وملفاته وإضافاته في مكان واحد.',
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
        allStatuses: 'جميع الحالات',
        inProgress: 'قيد التنفيذ',
        completed: 'مكتمل',
        cancelled: 'ملغى',
        refresh: 'تحديث',
        loading: 'جارٍ تحميل الطلبات...',
        students: 'الطلاب',
        requests: 'الطلبات',
        files: 'الملفات',
        additions: 'الإضافات',
        request: 'الطلب',
        free: 'تنسيق مجاني',
        paid: 'خدمة متقدمة',
        text: 'النص المرفق',
        empty: 'لا توجد طلبات مسجلة حالياً.',
        noMatches: 'لا توجد نتائج مطابقة للبحث.',
        download: 'تنزيل',
        view: 'عرض',
        downloading: 'جارٍ التجهيز...',
        delete: 'حذف الطلب',
        deleteConfirm: 'هل تريد حذف هذا الطلب وجميع ملفاته نهائياً من قاعدة البيانات والتخزين؟',
        createdAt: 'تاريخ الإرسال',
        expiresAt: 'موعد الحذف (48 ساعة)',
        waitUntil: 'انتظار الإضافة (حتى 24 ساعة)',
        expiredBadge: 'منتهي الصلاحية',
        mailSent: 'أُرسل البريد',
        mailFailed: 'تعذر البريد',
        mailPending: 'بانتظار الإرسال',
        mailSkipped: 'محفوظ باللوحة (البريد غير مهيأ)',
        mailBanner: 'جميع الطلبات والملفات تُحفظ وتظهر كاملة هنا في لوحة التحكم. لتفعيل نسخ الإشعار البريدي أيضاً، أضف RESEND_API_KEY وMAIL_FROM في إعدادات Vercel.',
        expandAll: 'توسيع الكل',
        collapseAll: 'طي الكل',
        retryMail: 'إرسال بالبريد',
        overduePrefix: 'توجد طلبات تجاوزت مدة الاحتفاظ (48 ساعة):',
        runCleanup: 'تشغيل الحذف الآن',
        cleanupDone: 'اكتمل التنظيف:'
      }
    : {
        title: 'Student request management',
        subtitle: 'Each student’s requests, files, and additions in one place.',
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
        allStatuses: 'All statuses',
        inProgress: 'In progress',
        completed: 'Completed',
        cancelled: 'Cancelled',
        refresh: 'Refresh',
        loading: 'Loading requests...',
        students: 'Students',
        requests: 'Requests',
        files: 'Files',
        additions: 'Additions',
        request: 'Request',
        free: 'Free formatting',
        paid: 'Advanced service',
        text: 'Attached text',
        empty: 'No requests are currently stored.',
        noMatches: 'No matching results.',
        download: 'Download',
        view: 'View',
        downloading: 'Preparing...',
        delete: 'Delete request',
        deleteConfirm: 'Permanently delete this request and all its files from database and storage?',
        createdAt: 'Submitted',
        expiresAt: '48h deletion target',
        waitUntil: 'Addition wait (up to 24h)',
        expiredBadge: 'Expired',
        mailSent: 'Email sent',
        mailFailed: 'Email failed',
        mailPending: 'Email pending',
        mailSkipped: 'Saved here (email not configured)',
        mailBanner: 'All requests and files are saved and displayed completely in this dashboard. To also send email copies, add RESEND_API_KEY and MAIL_FROM in Vercel.',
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
    const notice = el('div', t.notConfigured, 'admin-alert warning');
    body.append(notice);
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
          const code = (err as { code?: string })?.code || 'forbidden';
          errorEl.textContent = getApiErrorMessage(code, lang);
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
    const subRow = el('p', t.subtitle);
    heading.append(subRow);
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
      ['in_progress', t.inProgress],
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
      cards.querySelectorAll<HTMLDetailsElement>('details').forEach(d => {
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

    let lastData: AdminListResponse | null = null;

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

    function renderFileList(files: AdminFileDTO[]) {
      const list = el('ul', undefined, 'admin-files');
      for (const f of files) {
        const li = el('li');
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
              const code = (err as { code?: string })?.code || 'service_error';
              showBanner(getApiErrorMessage(code, lang), 'error');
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
            const code = (err as { code?: string })?.code || 'service_error';
            showBanner(getApiErrorMessage(code, lang), 'error');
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

    function renderData(data: AdminListResponse) {
      statsEl.replaceChildren();
      for (const [label, value] of [
        [t.students, data.stats.students],
        [t.requests, data.stats.requests],
        [t.files, data.stats.files],
        [t.additions, data.stats.additions]
      ] as const) {
        const box = el('div');
        box.append(el('strong', String(value)), el('span', label));
        statsEl.append(box);
      }

      if (data.mailConfigured === false) {
        mailBanner.classList.remove('hidden');
      } else {
        mailBanner.classList.add('hidden');
      }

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
        card.open = shouldAutoOpen;
        const summary = el('summary');
        const identity = el('div');
        identity.append(el('h2', student.name));
        const emailP = el('p', student.email, 'admin-email');
        emailP.dir = 'ltr';
        identity.append(emailP);

        const totalFiles = student.requests.reduce(
          (acc, r) => acc + r.files.length + r.additions.reduce((a, add) => a + add.files.length, 0),
          0
        );
        const meta = el('div', undefined, 'admin-meta');
        meta.append(
          el('span', `${student.requests.length} · ${t.requests}`, 'tag'),
          el('span', `${totalFiles} · ${t.files}`, 'tag')
        );
        summary.append(identity, meta);
        card.append(summary);

        const cardBody = el('div', undefined, 'admin-card-body');
        for (const r of student.requests) {
          const detail = el('details', undefined, 'admin-request');
          detail.open = shouldAutoOpen;
          const rSum = el('summary');
          const rTitle = el('span', `${t.request} · ${r.code} · ${r.service === 'free' ? t.free : t.paid}`);
          rSum.append(rTitle);
          if (r.isExpired) rSum.append(el('span', t.expiredBadge, 'tag danger'));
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

          if (r.files.length) rBody.append(renderFileList(r.files));
          if (r.text) {
            rBody.append(el('h3', t.text), el('p', r.text, 'admin-text'));
          }

          r.additions.forEach((a, idx) => {
            const section = el('section', undefined, 'admin-addition');
            const addHead = el('div', undefined, 'admin-meta');
            addHead.append(
              el('h3', `${t.additions} · ${idx + 1}`),
              mailBadge(a.notificationState, a.notificationError)
            );
            section.append(addHead);
            section.append(
              el(
                'p',
                `${t.createdAt}: ${formatDateTime(a.createdAt, lang)} · ${t.waitUntil}: ${formatDateTime(a.waitUntil, lang)}`,
                'admin-date'
              )
            );
            if (a.files.length) section.append(renderFileList(a.files));
            if (a.text) section.append(el('p', a.text, 'admin-text'));
            if (data.mailConfigured !== false && (a.notificationState === 'failed' || a.notificationState === 'pending' || a.notificationState === 'skipped')) {
              const retryAdd = el('button', t.retryMail, 'text-button');
              retryAdd.type = 'button';
              retryAdd.addEventListener('click', async () => {
                retryAdd.disabled = true;
                try {
                  await retryNotification(token, 'addition', a.id);
                  await loadData();
                } catch (err) {
                  showBanner(getApiErrorMessage((err as { code?: string })?.code || 'service_error', lang), 'error');
                } finally {
                  retryAdd.disabled = false;
                }
              });
              section.append(retryAdd);
            }
            rBody.append(section);
          });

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
        lastData = await fetchAdminStudents(token, searchInput.value, filterSelect.value);
        renderData(lastData);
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
