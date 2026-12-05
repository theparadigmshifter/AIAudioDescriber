import { useTranslation } from "react-i18next";
import { Globe } from "lucide-react";
import { APP_LANGUAGES } from "@/i18n";

/** Switch the app's language. The choice is remembered in this browser. */
export function LanguageSwitcher({ className = "" }: { className?: string }) {
  const { i18n } = useTranslation();
  const current = i18n.resolvedLanguage ?? "en";
  return (
    <label className={`inline-flex items-center gap-1 text-sm text-gray-700 dark:text-gray-300 ${className}`}>
      <Globe className="h-4 w-4" aria-hidden="true" />
      <span className="sr-only">Language / Idioma</span>
      <select
        value={current}
        onChange={(e) => i18n.changeLanguage(e.target.value)}
        className="bg-transparent rounded border border-gray-300 px-1 py-0.5 text-sm"
      >
        {APP_LANGUAGES.map((l) => (
          <option key={l.code} value={l.code} lang={l.code}>{l.label}</option>
        ))}
      </select>
    </label>
  );
}
