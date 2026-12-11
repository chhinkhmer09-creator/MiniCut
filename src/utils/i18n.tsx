import React, { createContext, useContext, useEffect, useState } from 'react';

export type AppLocale = 'km' | 'en';

interface LocaleContextValue {
  locale: AppLocale;
  setLocale: (loc: AppLocale) => void;
  toggleLocale: () => void;
  t: (km: string, en: string) => string;
}

const STORAGE_KEY = 'minicut_locale';

const LocaleContext = createContext<LocaleContextValue>({
  locale: 'km',
  setLocale: () => {},
  toggleLocale: () => {},
  t: (km) => km,
});

export const LocaleProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [locale, setLocaleState] = useState<AppLocale>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved === 'en' ? 'en' : 'km';
    } catch {
      return 'km';
    }
  });

  const setLocale = (loc: AppLocale) => {
    setLocaleState(loc);
    try {
      localStorage.setItem(STORAGE_KEY, loc);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const toggleLocale = () => setLocale(locale === 'km' ? 'en' : 'km');
  const t = (km: string, en: string) => (locale === 'en' ? en : km);

  return (
    <LocaleContext.Provider value={{ locale, setLocale, toggleLocale, t }}>
      {children}
    </LocaleContext.Provider>
  );
};

export function useLocale(): LocaleContextValue {
  return useContext(LocaleContext);
}
