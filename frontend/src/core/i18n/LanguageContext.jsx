import { createContext, useContext, useEffect, useState } from "react";
import vi from "./messages/vi.js";
import en from "./messages/en.js";
import { translate } from "./translate.js";

const DICTIONARIES = { vi, en };
const STORAGE_KEY = "lang";

const LanguageContext = createContext(null);

function readSavedLanguage() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return Object.hasOwn(DICTIONARIES, saved) ? saved : "vi";
  } catch {
    return "vi";
  }
}

export function LanguageProvider({ children }) {
  const [lang, setLang] = useState(readSavedLanguage);

  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      // Storage blocked (private mode): the choice just won't survive a reload.
    }
  }, [lang]);

  const t = (key, params) => translate(DICTIONARIES[lang], vi, key, params);

  return (
    <LanguageContext.Provider value={{ lang, setLang, t }}>{children}</LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}
