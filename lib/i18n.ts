import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';

import en from '../locale/en.json';
import id from '../locale/id.json';
import zh from '../locale/zh.json';
import ar from '../locale/ar.json';

const resources = {
  en: { translation: en },
  id: { translation: id },
  zh: { translation: zh },
  ar: { translation: ar }
};

// Di production (.gameforsmart.com): set cookie di level domain agar
// bisa dibagi antar subdomain (memoryquiz <-> app.gameforsmart.com)
const isProd = typeof window !== 'undefined' &&
  window.location.hostname.endsWith('gameforsmart.com');
const cookieDomain = isProd ? '.gameforsmart.com' : undefined;

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources,
    fallbackLng: 'en', // Default language untuk user baru
    debug: false,
    interpolation: {
      escapeValue: false
    },
    detection: {
      // Cookie i18next (shared dari app.gameforsmart.com) diprioritaskan
      order: ['cookie', 'localStorage'],
      caches: ['cookie', 'localStorage'],
      lookupCookie: 'i18next',
      lookupLocalStorage: 'i18nextLng',
      cookieMinutes: 525600, // 1 tahun
      cookieDomain,
    }
  });

export default i18n;
