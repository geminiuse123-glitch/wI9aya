export type Attachment = { name: string; file?: File };
export type Addition = { created: number; text: string; files: Attachment[] };
export type RequestRecord = {
  id: string; service: string; created: number; first: string; last: string; email: string;
  text: string; files: Attachment[]; additions: Addition[];
};
type Language = 'ar' | 'en';
type Student = { name: string; email: string; requests: RequestRecord[]; sample: boolean };

const sampleRecords: RequestRecord[] = [
  { id: 'WIQ-DEMO01', first: 'سارة', last: 'أحمد', email: 'sara@example.com', service: 'free', created: Date.UTC(2026, 11, 19),
    text: '', files: [{ name: 'بحث_التربية.docx' }, { name: 'مراجع.pdf' }],
    additions: [{ created: Date.UTC(2026, 11, 20), text: '', files: [{ name: 'ملحق.docx' }] }] },
  { id: 'WIQ-DEMO02', first: 'سارة', last: 'أحمد', email: 'sara@example.com', service: 'paid', created: Date.UTC(2026, 11, 20),
    text: 'نموذج طلب تجريبي', files: [{ name: 'خطة_الرسالة.docx' }], additions: [] },
  { id: 'WIQ-DEMO03', first: 'عمر', last: 'حسن', email: 'omar@example.com', service: 'free', created: Date.UTC(2026, 11, 21),
    text: '', files: [{ name: 'مراجعة_الأدبيات.pdf' }], additions: [] }
];

export function renderAdmin(root: HTMLElement, records: RequestRecord[], lang: Language, logo: string, supabaseConfigured: boolean, toggleLanguage: () => void) {
  const ar = lang === 'ar';
  const t = ar ? {
    title: 'إدارة طلبات الطلاب', subtitle: 'كل طالب وطلباته وملفاته في مكان واحد.',
    preview: 'معاينة محلية · البيانات المعروضة تجريبية ولا تُرسل إلى أي خدمة.',
    home: 'العودة للموقع', search: 'ابحث بالاسم أو البريد أو رقم الطلب أو اسم الملف',
    students: 'الطلاب', requests: 'الطلبات', files: 'الملفات', additions: 'الإضافات',
    request: 'الطلب', free: 'تنسيق مجاني', paid: 'خدمة مدفوعة', pending: 'قيد التنفيذ',
    text: 'النص المرفق', sample: 'بيانات نموذجية', empty: 'لا توجد نتائج مطابقة.',
    download: 'تنزيل الملف المحلي', example: 'اسم ملف نموذجي', all: 'عرض الطلبات'
  } : {
    title: 'Student request management', subtitle: 'Each student’s requests and files in one place.',
    preview: 'Local preview · Displayed sample data is not sent to any service.',
    home: 'Back to website', search: 'Search by name, email, request number or filename',
    students: 'Students', requests: 'Requests', files: 'Files', additions: 'Additions',
    request: 'Request', free: 'Free formatting', paid: 'Paid service', pending: 'In progress',
    text: 'Attached text', sample: 'Sample data', empty: 'No matching results.',
    download: 'Download local file', example: 'Sample filename', all: 'View requests'
  };
  root.innerHTML = `<header class="header"><div class="header-inner wrap">
    <a class="brand" href="#home">${logo}<span><strong>WI9AYAH <b>PRO</b></strong><small>WI9AYAH</small></span></a>
    <div class="header-actions"><a class="secondary" href="#home">${t.home}</a><button class="language" id="admin-language">${ar ? 'English' : 'العربية'}</button></div>
    </div></header>
    <main class="wrap admin-main"><div class="admin-heading"><span class="kicker">WI9AYAH PRO / ADMIN</span>
    <h1>${t.title}</h1><p>${t.subtitle}</p></div>
    <p class="admin-preview">${t.preview}</p><div id="admin-stats" class="admin-stats"></div>
    <label class="admin-search"><span>${t.search}</span><input id="admin-search" type="search" placeholder="${t.search}"/></label>
    <div id="admin-cards" class="admin-cards" aria-live="polite"></div></main>`;
  const preview = root.querySelector('.admin-preview')!;
  const connectionNote = document.createElement('span');
  connectionNote.textContent = ar
    ? (supabaseConfigured ? ' · إعداد عميل Supabase موجود، ولم تُفعّل مزامنة الطلبات.' : ' · إعداد Supabase غير متوفر.')
    : (supabaseConfigured ? ' · Supabase client configured; request sync is not enabled.' : ' · Supabase is not configured.');
  preview.append(connectionNote);
  root.querySelector('#admin-language')!.addEventListener('click', toggleLanguage);
  const groups = new Map<string, Student>();
  for (const [items, sample] of [[records, false], [sampleRecords, true]] as const) {
    for (const r of items) {
      const key = `${sample ? 'sample' : 'local'}:${r.email.trim().toLowerCase()}`;
      let student = groups.get(key);
      if (!student) { student = { name: `${r.first} ${r.last}`, email: r.email, requests: [], sample }; groups.set(key, student); }
      student.requests.push(r);
    }
  }
  const students = [...groups.values()].sort((a,b) => a.name.localeCompare(b.name, lang));
  const countFiles = (r: RequestRecord) => r.files.length + r.additions.reduce((n,a) => n + a.files.length, 0);
  const stats = root.querySelector<HTMLElement>('#admin-stats')!;
  for (const [label, value] of [[t.students, students.length], [t.requests, students.reduce((n,s)=>n+s.requests.length,0)],
    [t.files, students.reduce((n,s)=>n+s.requests.reduce((v,r)=>v+countFiles(r),0),0)]] as const) {
    const box = document.createElement('div');
    const strong = document.createElement('strong'); strong.textContent = String(value);
    const small = document.createElement('span'); small.textContent = label;
    box.append(strong, small); stats.append(box);
  }
  const cards = root.querySelector<HTMLElement>('#admin-cards')!;
  function element(tag: string, text: string, className = '') {
    const el = document.createElement(tag); el.textContent = text; el.className = className; return el;
  }
  function fileList(files: Attachment[]) {
    const list = document.createElement('ul'); list.className = 'admin-files';
    for (const attachment of files) {
      const item = document.createElement('li');
      item.append(element('span', attachment.name));
      if (attachment.file) {
        const button = element('button', t.download, 'text-button') as HTMLButtonElement;
        button.addEventListener('click', () => {
          const url = URL.createObjectURL(attachment.file!);
          const link = document.createElement('a'); link.href = url; link.download = attachment.name; link.click();
          window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        });
        item.append(button);
      } else { item.append(element('small', t.example)); }
      list.append(item);
    }
    return list;
  }
  function show(query: string) {
    cards.replaceChildren();
    const matching = students.filter(s => [s.name,s.email,...s.requests.flatMap(r =>
      [r.id,...r.files.map(f=>f.name),...r.additions.flatMap(a=>a.files.map(f=>f.name))])].join(' ').toLowerCase().includes(query));
    if (!matching.length) { cards.append(element('p', t.empty, 'admin-empty')); return; }
    for (const student of matching) {
      const card = document.createElement('details'); card.className = 'admin-card';
      const summary = document.createElement('summary');
      const identity = document.createElement('div');
      identity.append(element('h2', student.name), element('p', student.email, 'admin-email'));
      const meta = document.createElement('div'); meta.className = 'admin-meta';
      meta.append(element('span', `${student.requests.length} · ${t.requests}`, 'tag'),
        element('span', `${student.requests.reduce((n,r)=>n+countFiles(r),0)} · ${t.files}`, 'tag'));
      if (student.sample) meta.append(element('span', t.sample, 'tag'));
      summary.append(identity, meta); card.append(summary);
      const body = document.createElement('div'); body.className = 'admin-card-body';
      for (const r of [...student.requests].sort((a,b)=>b.created-a.created)) {
        const detail = document.createElement('details'); detail.className = 'admin-request';
        const heading = document.createElement('summary');
        heading.textContent = `${t.request} · ${r.id} · ${r.service === 'free' ? t.free : t.paid}`;
        detail.append(heading);
        const content = document.createElement('div'); content.className = 'admin-request-body';
        content.append(element('p', `${new Date(r.created).toLocaleDateString(lang)} · ${t.pending}`, 'admin-date'));
        content.append(fileList(r.files));
        if (r.text) content.append(element('h3', t.text), element('p', r.text, 'admin-text'));
        r.additions.forEach((a,i) => {
          const section = document.createElement('section'); section.className = 'admin-addition';
          section.append(element('h3', `${t.additions} · ${i+1}`), element('p', new Date(a.created).toLocaleDateString(lang), 'admin-date'), fileList(a.files));
          if (a.text) section.append(element('p', a.text, 'admin-text'));
          content.append(section);
        });
        detail.append(content); body.append(detail);
      }
      card.append(body); cards.append(card);
    }
  }
  root.querySelector<HTMLInputElement>('#admin-search')!.addEventListener('input', e => show((e.target as HTMLInputElement).value.trim().toLowerCase()));
  show('');
}
