import type { Language } from './api';

export const LANG_STORAGE_KEY = 'wi9ayah_lang';
export const LANG_COOKIE_NAME = 'wi9ayah_lang';

const LANG_PREFIX_RE = /^\/(ar|en)(?=\/|$|\?|#)/i;

export function readSavedLanguage(): Language | null {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === 'ar' || saved === 'en') return saved;
  } catch {
    /* ignore storage errors */
  }
  try {
    const match = document.cookie.match(/(?:^|;\s*)wi9ayah_lang=(ar|en)(?:;|$)/i);
    if (match) return match[1].toLowerCase() as Language;
  } catch {
    /* ignore cookie errors */
  }
  return null;
}

export function persistLanguage(lang: Language): void {
  try {
    localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    /* ignore storage errors */
  }
  try {
    document.cookie = `${LANG_COOKIE_NAME}=${lang}; path=/; max-age=31536000; SameSite=Lax`;
  } catch {
    /* ignore cookie errors */
  }
}

export function extractLangFromPath(pathname: string): { urlLang: Language | null; subPath: string } {
  const clean = pathname || '/';
  const match = clean.match(/^\/(ar|en)(\/.*)?$/i);
  if (!match) {
    return { urlLang: null, subPath: clean.startsWith('/') ? clean : `/${clean}` };
  }
  const urlLang = match[1].toLowerCase() as Language;
  const rest = match[2] || '/';
  return { urlLang, subPath: rest.startsWith('/') ? rest : `/${rest}` };
}

export function localizePath(rawTarget: string, lang: Language): string {
  const target = (rawTarget || '/').trim();
  if (/^(https?:|mailto:|tel:)/i.test(target)) return target;

  // Split path, search, and hash cleanly
  const hashIdx = target.indexOf('#');
  const hash = hashIdx >= 0 ? target.slice(hashIdx) : '';
  const beforeHash = hashIdx >= 0 ? target.slice(0, hashIdx) : target;

  const queryIdx = beforeHash.indexOf('?');
  const search = queryIdx >= 0 ? beforeHash.slice(queryIdx) : '';
  let path = queryIdx >= 0 ? beforeHash.slice(0, queryIdx) : beforeHash;

  if (!path) path = '/';
  if (!path.startsWith('/')) path = `/${path}`;

  // Strip any existing /ar or /en prefix before re-applying target language
  if (LANG_PREFIX_RE.test(path)) {
    const stripped = path.replace(/^\/(ar|en)/i, '');
    path = stripped || '/';
  }

  const trimmed = path === '/' ? '' : path.replace(/\/+$/, '');
  return `/${lang}${trimmed}${search}${hash}`;
}

export function switchLanguageUrl(nextLang: Language, loc: Pick<Location, 'pathname' | 'search' | 'hash'> = window.location): string {
  return localizePath(`${loc.pathname}${loc.search}${loc.hash}`, nextLang);
}

export function applyDocumentLanguage(lang: Language): void {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  if (document.body) {
    document.body.dataset.lang = lang;
  }
}

export function resolveInitialLanguage(pathname: string): { lang: Language; needsCanonicalReplace: boolean } {
  const { urlLang } = extractLangFromPath(pathname);
  if (urlLang) {
    persistLanguage(urlLang);
    return { lang: urlLang, needsCanonicalReplace: false };
  }
  const saved = readSavedLanguage() || 'ar';
  return { lang: saved, needsCanonicalReplace: true };
}
