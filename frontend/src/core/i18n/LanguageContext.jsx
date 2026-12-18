import { createContext, useContext, useEffect, useState } from "react";
import vi from "./messages/vi.js";
import { translate } from "./translate.js";

const LANGUAGES = ["vi", "en"];
const STORAGE_KEY = "lang";

const LanguageContext = createContext(null);

function readSavedLanguage() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return LANGUAGES.includes(saved) ? saved : "vi";
  } catch {
    return "vi";
  }
}

export function LanguageProvider({ children }) {
  const [lang, setLang] = useState(readSavedLanguage);
  // English is fetched on demand to keep it out of the main bundle; Vietnamese shows until it arrives.
  const [en, setEn] = useState(null);

  useEffect(() => {
    if (lang === "en" && !en) import("./messages/en.js").then((module) => setEn(module.default));
  }, [lang, en]);

  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      // Storage blocked (private mode): the choice just won't survive a reload.
    }
  }, [lang]);

  const t = (key, params) => translate(lang === "en" && en ? en : vi, vi, key, params);

  return (
    <LanguageContext.Provider value={{ lang, setLang, t }}>{children}</LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}
