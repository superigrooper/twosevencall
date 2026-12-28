"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  translateText,
  type AppLanguage,
} from "@/i18n/translations";

const LANGUAGE_STORAGE_KEY = "twosevencall:language";

interface LanguageContextValue {
  language: AppLanguage;
  setLanguage: (language: AppLanguage) => void;
  t: (source: string) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<AppLanguage>("ru");
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    try {
      const storedLanguage = window.localStorage.getItem(
        LANGUAGE_STORAGE_KEY,
      );
      if (storedLanguage === "ru" || storedLanguage === "en") {
        setLanguageState(storedLanguage);
      }
    } catch {
      // The app remains usable when browser storage is unavailable.
    }
    setIsReady(true);
  }, []);

  useEffect(() => {
    document.documentElement.lang = language;
    if (!isReady) return;

    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
    } catch {
      // The current selection remains active for this page session.
    }
  }, [isReady, language]);

  const setLanguage = useCallback((nextLanguage: AppLanguage) => {
    setLanguageState(nextLanguage);
  }, []);

  const t = useCallback(
    (source: string) => translateText(language, source),
    [language],
  );

  const value = useMemo(
    () => ({ language, setLanguage, t }),
    [language, setLanguage, t],
  );

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error("useLanguage must be used within LanguageProvider");
  }
  return context;
}
