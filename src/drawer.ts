import type { Language } from './api';
import { localizePath } from './i18n';

export type DrawerRouteKey =
  | 'home'
  | 'request'
  | 'thesis'
  | 'tools'
  | 'account'
  | 'about'
  | 'faq'
  | 'privacy'
  | 'terms'
  | 'admin';

export interface DrawerConfig {
  lang: Language;
  active: DrawerRouteKey;
  isLoggedIn: boolean;
  logo: string;
  onNavigate: (path: string) => void;
  onScrollSection: (id: string) => void;
  onToggleLanguage: () => void;
  onStartFree: () => void;
}

const dIcons = {
  menu: '<line x1="4" y1="8" x2="20" y2="8"/><line x1="4" y1="16" x2="15" y2="16"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6.5h-5V21H4a1 1 0 0 1-1-1z"/>',
  file: '<path d="M6 3h8l5 5v13H6z"/><path d="M14 3v6h5M9 13h7M9 17h7"/>',
  cap: '<path d="m2 10 10-5 10 5-10 5z"/><path d="M6 12v5c0 1.5 2.7 3 6 3s6-1.5 6-3v-5"/>',
  tools: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17l3 3 5.3-5.3a4 4 0 0 0 5.4-5.4l-2.3 2.3-2-2z"/>',
  search: '<circle cx="10.5" cy="10.5" r="6"/><path d="m15.5 15.5 5 5"/>',
  star: '<path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1L12 16.9 6.6 19.8l1-6.1L3.2 9.4l6.1-.9z"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 20c1.5-4 5-6 8-6s6.5 2 8 6"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.7 2.2c-.8.4-1.2 1-1.2 1.8M12 17h.01"/>',
  shield: '<path d="M12 3 4.5 6.5v5.3c0 5 3.2 8.7 7.5 10.2 4.3-1.5 7.5-5.2 7.5-10.2V6.5z"/>',
  doc: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c5 5 5 13 0 18-5-5-5-13 0-18z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>'
};

function dIcon(name: keyof typeof dIcons): string {
  return `<svg class="drw-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${dIcons[name]}</svg>`;
}

export function drawerTriggerHtml(lang: Language): string {
  const label = lang === 'ar' ? 'فتح القائمة' : 'Open menu';
  return `<button class="drawer-trigger" type="button" data-drawer-open aria-label="${label}" aria-expanded="false" aria-controls="wiq-drawer">${dIcon('menu')}</button>`;
}

let currentConfig: DrawerConfig | null = null;
let drawerOpen = false;
let escListenerBound = false;

export function closeDrawer() {
  drawerOpen = false;
  const panel = document.querySelector<HTMLElement>('#wiq-drawer');
  const backdrop = document.querySelector<HTMLElement>('#wiq-drawer-backdrop');
  panel?.classList.remove('is-open');
  panel?.setAttribute('aria-hidden', 'true');
  backdrop?.classList.remove('is-open');
  document.body.classList.remove('drawer-open');
  document.querySelectorAll('[data-drawer-open]').forEach(btn => {
    btn.setAttribute('aria-expanded', 'false');
  });
}

export function openDrawer() {
  if (!currentConfig) return;
  renderDrawerDom(currentConfig);
  drawerOpen = true;
  window.requestAnimationFrame(() => {
    const panel = document.querySelector<HTMLElement>('#wiq-drawer');
    const backdrop = document.querySelector<HTMLElement>('#wiq-drawer-backdrop');
    panel?.classList.add('is-open');
    panel?.setAttribute('aria-hidden', 'false');
    backdrop?.classList.add('is-open');
    document.body.classList.add('drawer-open');
    document.querySelectorAll('[data-drawer-open]').forEach(btn => {
      btn.setAttribute('aria-expanded', 'true');
    });
    panel?.querySelector<HTMLButtonElement>('#drw-close')?.focus();
  });
}

function renderDrawerDom(cfg: DrawerConfig) {
  const ar = cfg.lang === 'ar';
  let backdrop = document.querySelector<HTMLElement>('#wiq-drawer-backdrop');
  let panel = document.querySelector<HTMLElement>('#wiq-drawer');

  if (!backdrop) {
    backdrop = document.createElement('div');
    backdrop.id = 'wiq-drawer-backdrop';
    backdrop.className = 'drw-backdrop';
    backdrop.addEventListener('click', closeDrawer);
    document.body.append(backdrop);
  }
  if (!panel) {
    panel = document.createElement('aside');
    panel.id = 'wiq-drawer';
    panel.className = 'drw-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-hidden', 'true');
    document.body.append(panel);
  }

  panel.setAttribute('aria-label', ar ? 'القائمة الرئيسية' : 'Main menu');

  const t = ar
    ? {
        close: 'إغلاق القائمة',
        cta: 'طلب تنسيق مجاني',
        grpMain: 'التنقل',
        grpAccount: 'الحساب والمعلومات',
        home: 'الرئيسية',
        thesis: 'تجهيز مذكرة (مدفوع)',
        tools: 'الأدوات المجانية',
        track: 'تتبع ملفاتي',
        reviews: 'آراء الطلبة',
        account: cfg.isLoggedIn ? 'حسابي وطلباتي' : 'تسجيل الدخول',
        about: 'من نحن',
        faq: 'الأسئلة الشائعة',
        privacy: 'سياسة الخصوصية',
        terms: 'الشروط والأحكام',
        langSwitch: 'English'
      }
    : {
        close: 'Close menu',
        cta: 'Start free request',
        grpMain: 'Navigate',
        grpAccount: 'Account & Info',
        home: 'Home',
        thesis: 'Thesis prep (paid)',
        tools: 'Free tools',
        track: 'Track my files',
        reviews: 'Reviews',
        account: cfg.isLoggedIn ? 'My account' : 'Sign in',
        about: 'About us',
        faq: 'FAQ',
        privacy: 'Privacy policy',
        terms: 'Terms',
        langSwitch: 'العربية'
      };

  const navItem = (
    key: DrawerRouteKey | 'track' | 'reviews',
    label: string,
    ic: keyof typeof dIcons,
    href: string,
    isActive: boolean
  ) =>
    `<a class="drw-item${isActive ? ' is-active' : ''}" href="${href}" data-drw-target="${key}">${dIcon(ic)}<span>${label}</span></a>`;

  panel.innerHTML = `
    <div class="drw-head">
      <div class="drw-brand">${cfg.logo}<div><strong>${ar ? 'وقاية برو' : 'WI9AYAH PRO'}</strong><small>${ar ? 'خدمات أكاديمية' : 'Academic Services'}</small></div></div>
      <button type="button" class="drw-close" id="drw-close" aria-label="${t.close}">${dIcon('close')}</button>
    </div>

    <div class="drw-cta-wrap">
      <button type="button" class="drw-cta" id="drw-start-free">${dIcon('plus')}<span>${t.cta}</span></button>
    </div>

    <nav class="drw-nav" aria-label="${t.grpMain}">
      <span class="drw-group-lbl">${t.grpMain}</span>
      ${navItem('home', t.home, 'home', localizePath('/', cfg.lang), cfg.active === 'home')}
      ${navItem('thesis', t.thesis, 'cap', localizePath('/thesis', cfg.lang), cfg.active === 'thesis')}
      ${navItem('tools', t.tools, 'tools', localizePath('/tools', cfg.lang), cfg.active === 'tools')}
      ${navItem('track', t.track, 'search', localizePath('/#track', cfg.lang), false)}
      ${navItem('reviews', t.reviews, 'star', localizePath('/#reviews', cfg.lang), false)}

      <span class="drw-divider" role="separator"></span>
      <span class="drw-group-lbl">${t.grpAccount}</span>
      ${navItem('account', t.account, 'user', localizePath('/account', cfg.lang), cfg.active === 'account')}
      ${navItem('about', t.about, 'info', localizePath('/about', cfg.lang), cfg.active === 'about')}
      ${navItem('faq', t.faq, 'help', localizePath('/faq', cfg.lang), cfg.active === 'faq')}
      ${navItem('privacy', t.privacy, 'shield', localizePath('/privacy', cfg.lang), cfg.active === 'privacy')}
      ${navItem('terms', t.terms, 'doc', localizePath('/terms', cfg.lang), cfg.active === 'terms')}
    </nav>

    <div class="drw-foot">
      <button type="button" class="drw-lang-btn" id="drw-lang">${dIcon('globe')}<span>${t.langSwitch}</span></button>
      <a class="drw-mail" href="mailto:support@wi9ayah.pro" dir="ltr">support@wi9ayah.pro</a>
    </div>
  `;

  panel.querySelector('#drw-close')?.addEventListener('click', closeDrawer);
  panel.querySelector('#drw-start-free')?.addEventListener('click', () => {
    closeDrawer();
    cfg.onStartFree();
  });
  panel.querySelector('#drw-lang')?.addEventListener('click', () => {
    closeDrawer();
    cfg.onToggleLanguage();
  });
  panel.querySelectorAll<HTMLAnchorElement>('[data-drw-target]').forEach(link => {
    link.addEventListener('click', e => {
      e.preventDefault();
      const target = link.dataset.drwTarget;
      closeDrawer();
      if (target === 'track' || target === 'reviews') {
        cfg.onScrollSection(target);
      } else if (target === 'home') {
        cfg.onNavigate('/');
      } else if (target) {
        cfg.onNavigate(`/${target}`);
      }
    });
  });
}

export function bindDrawerTriggers(scope: ParentNode = document) {
  scope.querySelectorAll<HTMLButtonElement>('[data-drawer-open]').forEach(btn => {
    if (btn.dataset.drwBound) return;
    btn.dataset.drwBound = '1';
    btn.addEventListener('click', () => {
      if (drawerOpen) closeDrawer();
      else openDrawer();
    });
  });
}

export function configureDrawer(cfg: DrawerConfig) {
  currentConfig = cfg;
  closeDrawer();
  renderDrawerDom(cfg);
  bindDrawerTriggers(document);

  if (!escListenerBound) {
    escListenerBound = true;
    window.addEventListener('keydown', e => {
      if (e.key === 'Escape' && drawerOpen) closeDrawer();
    });
  }
}
