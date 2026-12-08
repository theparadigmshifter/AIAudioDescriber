/**
 * The app's own language (buttons, messages). This is separate from the
 * language of the descriptions themselves.
 *
 * Keys are the English text itself, so English needs no file: a missing key
 * shows the English. Spanish lives in locales/es.json. When you change an
 * English text, update es.json too (a test checks that every text has one).
 */
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import es from "./locales/es.json";

export const APP_LANGUAGES = [
  { code: "en", label: "English" },
  { code: "es", label: "Español" },
] as const;
export type AppLanguage = (typeof APP_LANGUAGES)[number]["code"];

/** Where the chosen language is remembered in this browser. */
export const LANGUAGE_STORAGE_KEY = "narratecue-lang";

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: { es: { translation: es } },
    supportedLngs: APP_LANGUAGES.map((l) => l.code),
    nonExplicitSupportedLngs: true, // es-MX, es-419 … use Spanish
    fallbackLng: "en",
    keySeparator: false, // keys are English sentences, which contain dots
    nsSeparator: false, // … and colons
    interpolation: { escapeValue: false }, // React escapes already
    returnEmptyString: false,
    detection: {
      // ?lang=es in a shared link opens the app in Spanish (and remembers it).
      order: ["querystring", "localStorage", "navigator"],
      lookupQuerystring: "lang",
      lookupLocalStorage: LANGUAGE_STORAGE_KEY,
      caches: ["localStorage"],
    },
  });

/** Screen readers use this to pick the right pronunciation. */
const setHtmlLang = (lng: string) => { document.documentElement.lang = lng.split("-")[0] || "en"; };
setHtmlLang(i18n.resolvedLanguage ?? "en");
i18n.on("languageChanged", setHtmlLang);

/** Translate a text. Used by the whole app; the page re-renders when the language changes. */
export const t = (text: string, vars?: Record<string, unknown>): string => i18n.t(text, vars ?? {}) as string;

/** The locale for dates and numbers, e.g. "es-419" or "en-US". */
export const formatLocale = (): string => ((i18n.resolvedLanguage ?? "en") === "es" ? "es-419" : "en-US");

export default i18n;
