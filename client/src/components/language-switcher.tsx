import { useTranslation } from "react-i18next";
import { Globe } from "lucide-react";
import { APP_LANGUAGES } from "@/i18n";
import { queryClient, ME_KEY } from "@/lib/queryClient";

type Me = { username: string; language?: string | null } | null | undefined;

/** Saves the language on the signed-in account (nothing to do before sign-in). */
export async function saveAccountLanguage(language: string): Promise<void> {
  const me = queryClient.getQueryData<Me>(ME_KEY);
  if (!me) return;
  // Update the cached account first, so it does not switch the language back.
  queryClient.setQueryData(ME_KEY, { ...me, language });
  await fetch("/api/auth/language", {
    method: "PUT", credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ language }),
  }).catch(() => {});
}

/** Switch the app's language. Remembered in this browser and, once signed in, on the account. */
export function LanguageSwitcher({ className = "" }: { className?: string }) {
  const { i18n } = useTranslation();
  const current = i18n.resolvedLanguage ?? "en";
  return (
    <label className={`inline-flex items-center gap-1 text-sm text-gray-700 dark:text-gray-300 ${className}`}>
      <Globe className="h-4 w-4" aria-hidden="true" />
      <span className="sr-only">Language / Idioma</span>
      <select
        value={current}
        onChange={(e) => { void saveAccountLanguage(e.target.value); void i18n.changeLanguage(e.target.value); }}
        className="bg-transparent rounded border border-gray-300 px-1 py-0.5 text-sm"
      >
        {APP_LANGUAGES.map((l) => (
          <option key={l.code} value={l.code} lang={l.code}>{l.label}</option>
        ))}
      </select>
    </label>
  );
}
