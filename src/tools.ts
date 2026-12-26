import type { Language } from './api';
import { drawerTriggerHtml } from './drawer';
import { localizePath } from './i18n';

type RefStyle = 'apa' | 'mla' | 'chicago';
type SourceType = 'book' | 'article' | 'website';

interface RefInput {
  author: string;
  year: string;
  title: string;
  source: string; // publisher / journal / website name
  volume: string;
  issue: string;
  pages: string;
  url: string;
  accessDate: string;
}

function clean(v: string): string {
  return v.trim().replace(/\s+/g, ' ');
}

function formatReference(style: RefStyle, type: SourceType, input: RefInput, lang: Language): string {
  const ar = lang === 'ar';
  const author = clean(input.author) || (ar ? 'اسم المؤلف' : 'Author Name');
  const year = clean(input.year) || (ar ? 'د.ت' : 'n.d.');
  const title = clean(input.title) || (ar ? 'عنوان العمل' : 'Title of the work');
  const source = clean(input.source);
  const volume = clean(input.volume);
  const issue = clean(input.issue);
  const pages = clean(input.pages);
  const url = clean(input.url);
  const accessDate = clean(input.accessDate);

  if (style === 'apa') {
    if (type === 'book') {
      return `${author} (${year}). ${title}.${source ? ` ${source}.` : ''}${url ? ` ${url}` : ''}`;
    }
    if (type === 'article') {
      const volIssue = volume ? `${volume}${issue ? `(${issue})` : ''}` : '';
      const meta = [source, volIssue, pages].filter(Boolean).join(', ');
      return `${author} (${year}). ${title}.${meta ? ` ${meta}.` : ''}${url ? ` ${url}` : ''}`;
    }
    return `${author} (${year}). ${title}.${source ? ` ${source}.` : ''}${url ? ` ${url}` : ''}`;
  }

  if (style === 'mla') {
    if (type === 'book') {
      return `${author}. ${title}.${source ? ` ${source},` : ''} ${year}.${url ? ` ${url}.` : ''}`;
    }
    if (type === 'article') {
      const volPart = volume ? (ar ? `مجلد ${volume}` : `vol. ${volume}`) : '';
      const issuePart = issue ? (ar ? `عدد ${issue}` : `no. ${issue}`) : '';
      const pagesPart = pages ? (ar ? `ص. ${pages}` : `pp. ${pages}`) : '';
      const tail = [source, volPart, issuePart, year, pagesPart].filter(Boolean).join(', ');
      return `${author}. "${title}."${tail ? ` ${tail}.` : ''}${url ? ` ${url}.` : ''}`;
    }
    const access = accessDate ? (ar ? `تاريخ الوصول: ${accessDate}` : `Accessed ${accessDate}`) : '';
    const tail = [source, year, url, access].filter(Boolean).join(', ');
    return `${author}. "${title}."${tail ? ` ${tail}.` : ''}`;
  }

  // Chicago (Notes/Bibliography style simplified)
  if (type === 'book') {
    return `${author}. ${title}.${source ? ` ${source},` : ''} ${year}.${url ? ` ${url}.` : ''}`;
  }
  if (type === 'article') {
    const volIssue = volume ? `${volume}${issue ? `, no. ${issue}` : ''}` : '';
    const parts = [source, volIssue].filter(Boolean).join(' ');
    const tail = `${parts ? ` ${parts}` : ''} (${year})${pages ? `: ${pages}` : ''}.`;
    return `${author}. "${title}."${tail}${url ? ` ${url}.` : ''}`;
  }
  const access = accessDate ? (ar ? `تم الوصول في ${accessDate}.` : `Accessed ${accessDate}.`) : '';
  return `${author}. "${title}."${source ? ` ${source}.` : ''} ${year}.${access ? ` ${access}` : ''}${url ? ` ${url}.` : ''}`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderToolsPage(opts: {
  root: HTMLElement;
  lang: Language;
  logo: string;
  footerHtml: string;
  isLoggedIn: boolean;
  onToggleLanguage: () => void;
  onNavigate: (path: string) => void;
  onStartFree: () => void;
  onOpenThesis: () => void;
  onBindFooter: (scope: HTMLElement) => void;
}) {
  const { root, lang, logo, footerHtml, isLoggedIn, onToggleLanguage, onNavigate, onStartFree, onOpenThesis, onBindFooter } = opts;
  const ar = lang === 'ar';

  const t = ar
    ? {
        home: 'الرئيسية',
        tools: 'الأدوات',
        about: 'من نحن',
        faq: 'الأسئلة',
        account: isLoggedIn ? 'حسابي' : 'دخول',
        kicker: 'أدوات أكاديمية مجانية / FREE TOOLS',
        title: 'أدوات الباحث والطالب الذكية',
        intro: 'احسب عدد الكلمات والصفحات المتوقعة لبحثك، وأنشئ مراجع علمية دقيقة بصيغ APA 7 وMLA 9 وChicago بنقرة واحدة — مجاناً وبدون تسجيل.',
        tabCount: 'حاسبة الكلمات والصفحات',
        tabCite: 'مولّد المراجع العلمية',
        countHint: 'ألصق نص البحث أو الفصل أدناه لحساب الإحصاءات فورياً داخل متصفحك (لا يُرسل النص لأي خادم).',
        textLabel: 'النص المراد حسابه',
        textPlaceholder: 'ألصق هنا فقرة أو فصلاً من بحثك الجامعي...',
        sampleBtn: 'تجربة نص نموذجي',
        clearBtn: 'مسح النص',
        densityLabel: 'متوسط الكلمات في الصفحة',
        d250: '250 كلمة/صفحة (عربي / تباعد 1.5)',
        d300: '300 كلمة/صفحة (إنجليزي / قياسي)',
        d400: '400 كلمة/صفحة (خط مدمج / مفرد)',
        words: 'كلمة',
        charsWith: 'حرف (بالمسافات)',
        charsNo: 'حرف (دون مسافات)',
        paragraphs: 'فقرة',
        estPages: 'صفحة متوقعة',
        readMin: 'دقيقة قراءة',
        citeHint: 'أدخل بيانات المصدر واختر أسلوب التوثيق ليُنشأ المرجع جاهزاً للنسخ مباشرة.',
        styleLabel: 'أسلوب التوثيق',
        typeLabel: 'نوع المصدر',
        typeBook: 'كتاب',
        typeArticle: 'مقال علمي / دورية',
        typeWeb: 'موقع إلكتروني',
        authorLabel: 'المؤلف (مثال: أحمد، محمد أو Smith, J.)',
        yearLabel: 'سنة النشر',
        titleLabel: 'عنوان الكتاب أو المقال أو الصفحة',
        sourceLabelBook: 'دار النشر',
        sourceLabelArticle: 'اسم المجلة العلمية',
        sourceLabelWeb: 'اسم الموقع',
        volumeLabel: 'المجلد',
        issueLabel: 'العدد',
        pagesLabel: 'الصفحات (مثال: 12-28)',
        urlLabel: 'الرابط (DOI أو URL اختياري)',
        accessLabel: 'تاريخ الوصول (اختياري)',
        resultLabel: 'المرجع الجاهز للنسخ',
        copyBtn: 'نسخ المرجع',
        copied: 'تم النسخ!',
        ctaTitle: 'انتهيت من الكتابة وتحتاج تنسيقاً احترافياً؟',
        ctaDesc: 'أرسل ملفك الآن لفريق وقاية برو لتنسيقه مجاناً خلال 24 ساعة، أو اطلب تجهيز مذكرتك الجامعية مع فريق متخصص.',
        ctaFree: 'اطلب التنسيق المجاني',
        ctaThesis: 'اطلب تجهيز مذكرة'
      }
    : {
        home: 'Home',
        tools: 'Tools',
        about: 'About',
        faq: 'FAQ',
        account: isLoggedIn ? 'My account' : 'Sign in',
        kicker: 'FREE ACADEMIC TOOLS',
        title: 'Smart Research & Student Tools',
        intro: 'Calculate word count and estimated pages, or generate clean APA 7, MLA 9, and Chicago citations instantly — free with zero signup.',
        tabCount: 'Word & Page Counter',
        tabCite: 'Citation Generator',
        countHint: 'Paste your draft below for instant stats inside your browser (your text never leaves your device).',
        textLabel: 'Text to analyze',
        textPlaceholder: 'Paste a section or chapter of your research paper here...',
        sampleBtn: 'Try sample text',
        clearBtn: 'Clear',
        densityLabel: 'Words per page estimate',
        d250: '250 words/page (Arabic / 1.5 spacing)',
        d300: '300 words/page (Standard English)',
        d400: '400 words/page (Compact / single)',
        words: 'Words',
        charsWith: 'Chars (with spaces)',
        charsNo: 'Chars (no spaces)',
        paragraphs: 'Paragraphs',
        estPages: 'Est. pages',
        readMin: 'Min. read',
        citeHint: 'Enter source details and pick a citation style to generate a copy-ready reference.',
        styleLabel: 'Citation style',
        typeLabel: 'Source type',
        typeBook: 'Book',
        typeArticle: 'Journal article',
        typeWeb: 'Website',
        authorLabel: 'Author (e.g. Smith, J. A.)',
        yearLabel: 'Year',
        titleLabel: 'Title of work',
        sourceLabelBook: 'Publisher',
        sourceLabelArticle: 'Journal name',
        sourceLabelWeb: 'Website name',
        volumeLabel: 'Volume',
        issueLabel: 'Issue',
        pagesLabel: 'Pages (e.g. 12-28)',
        urlLabel: 'DOI or URL (optional)',
        accessLabel: 'Access date (optional)',
        resultLabel: 'Ready-to-copy citation',
        copyBtn: 'Copy citation',
        copied: 'Copied!',
        ctaTitle: 'Ready to polish your document?',
        ctaDesc: 'Submit your file for free student formatting within 24 hours, or request paid thesis preparation with our team.',
        ctaFree: 'Start free formatting',
        ctaThesis: 'Request thesis prep'
      };

  root.innerHTML = `<header class="header"><div class="header-inner wrap">
    <div class="header-start-group">
      ${drawerTriggerHtml(lang)}
      <a class="brand" href="${localizePath('/', lang)}" data-nav="/">${logo}<span><strong class="brand-name">${ar ? 'وقاية <b>برو</b>' : 'WI9AYAH <b>PRO</b>'}</strong><small class="brand-caption">${ar ? 'الأدوات الأكاديمية' : 'Academic Tools'}</small></span></a>
    </div>
    <nav class="desktop-nav" aria-label="${t.home}">
      <a href="${localizePath('/', lang)}" data-nav="/">${t.home}</a>
      <a href="${localizePath('/tools', lang)}" data-nav="/tools" class="nav-home">${t.tools}</a>
      <a href="${localizePath('/about', lang)}" data-nav="/about">${t.about}</a>
      <a href="${localizePath('/faq', lang)}" data-nav="/faq">${t.faq}</a>
    </nav>
    <div class="header-actions">
      <button class="language" id="tl-lang" type="button"><span class="lang-desktop">${ar ? 'English' : 'العربية'}</span><span class="lang-mobile">${ar ? 'EN' : 'AR'}</span></button>
      <button class="primary header-account" id="tl-account" type="button">${t.account}</button>
    </div>
  </div></header>

  <main class="wrap tools-main">
    <div class="tools-hero">
      <span class="kicker">${t.kicker}</span>
      <h1>${t.title}</h1>
      <p>${t.intro}</p>
    </div>

    <div class="tools-tabs" role="tablist">
      <button type="button" class="tools-tab is-active" data-tab="counter" role="tab" aria-selected="true">${t.tabCount}</button>
      <button type="button" class="tools-tab" data-tab="citation" role="tab" aria-selected="false">${t.tabCite}</button>
    </div>

    <section class="tools-panel" id="tl-panel-counter" role="tabpanel">
      <p class="tools-hint">${t.countHint}</p>
      <div class="tools-stats-grid">
        <div class="tool-stat"><strong id="tl-words">0</strong><span>${t.words}</span></div>
        <div class="tool-stat"><strong id="tl-pages">0</strong><span>${t.estPages}</span></div>
        <div class="tool-stat"><strong id="tl-read">0</strong><span>${t.readMin}</span></div>
        <div class="tool-stat"><strong id="tl-paras">0</strong><span>${t.paragraphs}</span></div>
        <div class="tool-stat"><strong id="tl-chars-with">0</strong><span>${t.charsWith}</span></div>
        <div class="tool-stat"><strong id="tl-chars-no">0</strong><span>${t.charsNo}</span></div>
      </div>
      <div class="tools-controls-row">
        <label>${t.densityLabel}
          <select id="tl-density">
            <option value="250"${ar ? ' selected' : ''}>${t.d250}</option>
            <option value="300"${ar ? '' : ' selected'}>${t.d300}</option>
            <option value="400">${t.d400}</option>
          </select>
        </label>
        <div class="tools-btn-group">
          <button type="button" class="secondary small" id="tl-sample">${t.sampleBtn}</button>
          <button type="button" class="secondary small" id="tl-clear">${t.clearBtn}</button>
        </div>
      </div>
      <label class="tools-textarea-label">${t.textLabel}
        <textarea id="tl-text" rows="10" placeholder="${escapeHtml(t.textPlaceholder)}"></textarea>
      </label>
    </section>

    <section class="tools-panel" id="tl-panel-citation" role="tabpanel" hidden>
      <p class="tools-hint">${t.citeHint}</p>
      <div class="cite-top-row">
        <div class="cite-pill-group" role="group" aria-label="${t.styleLabel}">
          <span class="cite-group-label">${t.styleLabel}</span>
          <button type="button" class="cite-pill is-active" data-style="apa">APA 7</button>
          <button type="button" class="cite-pill" data-style="mla">MLA 9</button>
          <button type="button" class="cite-pill" data-style="chicago">Chicago</button>
        </div>
        <div class="cite-pill-group" role="group" aria-label="${t.typeLabel}">
          <span class="cite-group-label">${t.typeLabel}</span>
          <button type="button" class="cite-pill is-active" data-source="book">${t.typeBook}</button>
          <button type="button" class="cite-pill" data-source="article">${t.typeArticle}</button>
          <button type="button" class="cite-pill" data-source="website">${t.typeWeb}</button>
        </div>
      </div>

      <div class="cite-grid">
        <label>${t.authorLabel}<input id="ci-author" type="text" placeholder="${ar ? 'الخطيب، عمر' : 'Al-Khatib, Omar'}" /></label>
        <label>${t.yearLabel}<input id="ci-year" type="text" maxlength="12" placeholder="2025" dir="ltr" /></label>
        <label class="cite-span-2">${t.titleLabel}<input id="ci-title" type="text" placeholder="${ar ? 'مناهج البحث العلمي في الدراسات الجامعية' : 'Research Methods in Higher Education'}" /></label>
        <label><span id="ci-source-label">${t.sourceLabelBook}</span><input id="ci-source" type="text" placeholder="${ar ? 'دار الفكر العربي' : 'Academic Press'}" /></label>
        <label id="ci-url-wrap">${t.urlLabel}<input id="ci-url" type="url" placeholder="https://doi.org/..." dir="ltr" /></label>
        <label id="ci-vol-wrap" hidden>${t.volumeLabel}<input id="ci-vol" type="text" placeholder="12" dir="ltr" /></label>
        <label id="ci-issue-wrap" hidden>${t.issueLabel}<input id="ci-issue" type="text" placeholder="3" dir="ltr" /></label>
        <label id="ci-pages-wrap" hidden>${t.pagesLabel}<input id="ci-pages" type="text" placeholder="45-67" dir="ltr" /></label>
        <label id="ci-access-wrap" hidden>${t.accessLabel}<input id="ci-access" type="text" placeholder="${ar ? '23 ديسمبر 2026' : 'December 23, 2026'}" /></label>
      </div>

      <div class="cite-output-card">
        <span class="cite-output-label">${t.resultLabel}</span>
        <p class="cite-output-text" id="ci-output"></p>
        <div class="cite-output-actions">
          <button type="button" class="primary small" id="ci-copy">${t.copyBtn}</button>
          <span class="cite-copy-note" id="ci-copy-note" role="status" aria-live="polite"></span>
        </div>
      </div>
    </section>

    <section class="tools-cta-band">
      <div>
        <h2>${t.ctaTitle}</h2>
        <p>${t.ctaDesc}</p>
      </div>
      <div class="tools-cta-actions">
        <button type="button" class="primary" id="tl-cta-free">${t.ctaFree}</button>
        <button type="button" class="secondary" id="tl-cta-thesis">${t.ctaThesis}</button>
      </div>
    </section>
  </main>

  ${footerHtml}`;

  // Navigation & header
  root.querySelector('#tl-lang')!.addEventListener('click', onToggleLanguage);
  root.querySelector('#tl-account')!.addEventListener('click', () => onNavigate('/account'));
  root.querySelector('#tl-cta-free')!.addEventListener('click', onStartFree);
  root.querySelector('#tl-cta-thesis')!.addEventListener('click', onOpenThesis);
  root.querySelectorAll<HTMLAnchorElement>('[data-nav]').forEach(a => {
    a.addEventListener('click', e => {
      e.preventDefault();
      onNavigate(a.dataset.nav || '/');
    });
  });
  onBindFooter(root);

  // Tabs
  const tabs = root.querySelectorAll<HTMLButtonElement>('.tools-tab');
  const panelCounter = root.querySelector<HTMLElement>('#tl-panel-counter')!;
  const panelCite = root.querySelector<HTMLElement>('#tl-panel-citation')!;
  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      const target = tab.dataset.tab;
      tabs.forEach(b => {
        const active = b === tab;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', String(active));
      });
      panelCounter.hidden = target !== 'counter';
      panelCite.hidden = target !== 'citation';
    });
  });

  // Counter logic
  const textEl = root.querySelector<HTMLTextAreaElement>('#tl-text')!;
  const densityEl = root.querySelector<HTMLSelectElement>('#tl-density')!;
  const updateCounts = () => {
    const val = textEl.value;
    const trimmed = val.trim();
    const words = trimmed ? trimmed.split(/\s+/).filter(Boolean).length : 0;
    const charsWith = val.length;
    const charsNo = val.replace(/\s/g, '').length;
    const paras = trimmed ? trimmed.split(/\n+/).map(p => p.trim()).filter(Boolean).length : 0;
    const wpp = Math.max(100, Number(densityEl.value) || 250);
    const pages = words ? (words / wpp).toFixed(words < wpp ? 1 : 1) : '0';
    const readMin = words ? Math.max(1, Math.ceil(words / 200)) : 0;
    root.querySelector('#tl-words')!.textContent = words.toLocaleString('en-US');
    root.querySelector('#tl-chars-with')!.textContent = charsWith.toLocaleString('en-US');
    root.querySelector('#tl-chars-no')!.textContent = charsNo.toLocaleString('en-US');
    root.querySelector('#tl-paras')!.textContent = paras.toLocaleString('en-US');
    root.querySelector('#tl-pages')!.textContent = String(pages);
    root.querySelector('#tl-read')!.textContent = String(readMin);
  };
  textEl.addEventListener('input', updateCounts);
  densityEl.addEventListener('change', updateCounts);
  root.querySelector('#tl-sample')!.addEventListener('click', () => {
    textEl.value = ar
      ? 'يُعدّ البحث العلمي ركيزةً أساسيةً في تطور الجامعات وبناء المعرفة التطبيقية. ويسهم التنسيق المنهجي الواضح في تسهيل قراءة النتائج وتقييم جودة الحجج العلمية من قِبل المشرفين ولجان المناقشة.\n\nتهدف هذه الدراسة إلى تحليل أثر توحيد أنماط التوثيق والعناوين والهوامش على وضوح التقارير والمذكرات الجامعية لدى طلبة الليسانس والماستر والدكتوراه.'
      : 'Scientific research serves as a cornerstone of academic excellence and applied knowledge. Clear, methodical document formatting allows supervisors and reviewers to evaluate findings without visual friction.\n\nThis study explores how standardized citation styles, heading hierarchy, and page layout elevate clarity across bachelor, master, and doctoral theses.';
    updateCounts();
  });
  root.querySelector('#tl-clear')!.addEventListener('click', () => {
    textEl.value = '';
    updateCounts();
    textEl.focus();
  });
  updateCounts();

  // Citation generator logic
  let activeStyle: RefStyle = 'apa';
  let activeSource: SourceType = 'book';
  const sourceLabelEl = root.querySelector<HTMLElement>('#ci-source-label')!;
  const volWrap = root.querySelector<HTMLElement>('#ci-vol-wrap')!;
  const issueWrap = root.querySelector<HTMLElement>('#ci-issue-wrap')!;
  const pagesWrap = root.querySelector<HTMLElement>('#ci-pages-wrap')!;
  const accessWrap = root.querySelector<HTMLElement>('#ci-access-wrap')!;
  const outputEl = root.querySelector<HTMLElement>('#ci-output')!;
  const copyNote = root.querySelector<HTMLElement>('#ci-copy-note')!;

  const syncCitationFields = () => {
    sourceLabelEl.textContent =
      activeSource === 'book' ? t.sourceLabelBook : activeSource === 'article' ? t.sourceLabelArticle : t.sourceLabelWeb;
    const isArticle = activeSource === 'article';
    const isWeb = activeSource === 'website';
    volWrap.hidden = !isArticle;
    issueWrap.hidden = !isArticle;
    pagesWrap.hidden = !isArticle;
    accessWrap.hidden = !isWeb;
  };

  const updateCitation = () => {
    const input: RefInput = {
      author: root.querySelector<HTMLInputElement>('#ci-author')!.value,
      year: root.querySelector<HTMLInputElement>('#ci-year')!.value,
      title: root.querySelector<HTMLInputElement>('#ci-title')!.value,
      source: root.querySelector<HTMLInputElement>('#ci-source')!.value,
      volume: root.querySelector<HTMLInputElement>('#ci-vol')!.value,
      issue: root.querySelector<HTMLInputElement>('#ci-issue')!.value,
      pages: root.querySelector<HTMLInputElement>('#ci-pages')!.value,
      url: root.querySelector<HTMLInputElement>('#ci-url')!.value,
      accessDate: root.querySelector<HTMLInputElement>('#ci-access')!.value
    };
    outputEl.textContent = formatReference(activeStyle, activeSource, input, lang);
  };

  root.querySelectorAll<HTMLButtonElement>('[data-style]').forEach(btn => {
    btn.addEventListener('click', () => {
      activeStyle = (btn.dataset.style as RefStyle) || 'apa';
      root.querySelectorAll('[data-style]').forEach(b => b.classList.toggle('is-active', b === btn));
      updateCitation();
    });
  });

  root.querySelectorAll<HTMLButtonElement>('[data-source]').forEach(btn => {
    btn.addEventListener('click', () => {
      activeSource = (btn.dataset.source as SourceType) || 'book';
      root.querySelectorAll('[data-source]').forEach(b => b.classList.toggle('is-active', b === btn));
      syncCitationFields();
      updateCitation();
    });
  });

  root.querySelectorAll<HTMLInputElement>('#tl-panel-citation input').forEach(inp => {
    inp.addEventListener('input', updateCitation);
  });

  root.querySelector('#ci-copy')!.addEventListener('click', async () => {
    const text = outputEl.textContent || '';
    try {
      await navigator.clipboard.writeText(text);
      copyNote.textContent = t.copied;
    } catch {
      const range = document.createRange();
      range.selectNodeContents(outputEl);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
      copyNote.textContent = t.copied;
    }
    setTimeout(() => {
      copyNote.textContent = '';
    }, 2200);
  });

  syncCitationFields();
  updateCitation();
}
