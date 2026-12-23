import type { Language } from './api';

export type BottomNavTab = 'home' | 'services' | 'track' | 'account' | 'none';

const icons: Record<string, string> = {
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6.5h-5V21H4a1 1 0 0 1-1-1z"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="10.5" cy="10.5" r="6"/><path d="m15.5 15.5 5 5"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 20c1.5-4 5-6 8-6s6.5 2 8 6"/>'
};

function navIcon(name: string) {
  return `<svg class="bnav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
}

/**
 * Shared mobile-only native bottom tab bar.
 * Shown exclusively on viewports <= 760px; never exposes /admin.
 */
export function mountBottomNav(opts: {
  lang: Language;
  active: BottomNavTab;
  isLoggedIn: boolean;
  onHome: () => void;
  onServices: () => void;
  onNewRequest: () => void;
  onTrack: () => void;
  onAccount: () => void;
}): HTMLElement {
  document.querySelector('#app-bottom-nav')?.remove();

  const ar = opts.lang === 'ar';
  const labels = ar
    ? {
        nav: 'التنقل السريع',
        home: 'الرئيسية',
        services: 'الخدمات',
        newReq: 'طلب جديد',
        track: 'تتبع',
        account: opts.isLoggedIn ? 'حسابي' : 'دخول'
      }
    : {
        nav: 'Quick navigation',
        home: 'Home',
        services: 'Services',
        newReq: 'New',
        track: 'Track',
        account: opts.isLoggedIn ? 'Account' : 'Sign in'
      };

  const nav = document.createElement('nav');
  nav.id = 'app-bottom-nav';
  nav.className = 'bottom-nav';
  nav.setAttribute('aria-label', labels.nav);

  const items: Array<{
    key: string;
    label: string;
    iconName: string;
    active: boolean;
    primary?: boolean;
    onClick: () => void;
  }> = [
    { key: 'home', label: labels.home, iconName: 'home', active: opts.active === 'home', onClick: opts.onHome },
    { key: 'services', label: labels.services, iconName: 'layers', active: opts.active === 'services', onClick: opts.onServices },
    { key: 'new', label: labels.newReq, iconName: 'plus', active: false, primary: true, onClick: opts.onNewRequest },
    { key: 'track', label: labels.track, iconName: 'search', active: opts.active === 'track', onClick: opts.onTrack },
    { key: 'account', label: labels.account, iconName: 'user', active: opts.active === 'account', onClick: opts.onAccount }
  ];

  for (const item of items) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = item.primary
      ? 'bnav-item bnav-fab'
      : `bnav-item${item.active ? ' active' : ''}`;
    if (item.active) btn.setAttribute('aria-current', 'page');
    btn.setAttribute('aria-label', item.label);
    btn.innerHTML = item.primary
      ? `<span class="bnav-fab-circle">${navIcon(item.iconName)}</span><span class="bnav-label">${item.label}</span>`
      : `<span class="bnav-ico-wrap">${navIcon(item.iconName)}</span><span class="bnav-label">${item.label}</span>`;
    btn.addEventListener('click', item.onClick);
    nav.append(btn);
  }

  document.body.append(nav);
  document.body.classList.add('has-bottom-nav');
  return nav;
}

export function unmountBottomNav() {
  document.querySelector('#app-bottom-nav')?.remove();
  document.body.classList.remove('has-bottom-nav');
}
