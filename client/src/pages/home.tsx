import { StatusCards } from "@/components/status-cards";
import { BRAND } from "@shared/brand";
import { LanguageSwitcher } from "@/components/language-switcher";
import { WhyNow } from "@/components/why-now";
import { MediaDropzone } from "@/components/media-dropzone-clean";
import { SettingsPreviewPanel } from "@/components/settings-preview-panel";
import { LibraryView } from "@/components/library-view";
import { IntroTour } from "@/components/intro-tour";
import { BuildLabel } from "@/components/build-label";
import { Settings } from "lucide-react";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { t as tx } from "@/i18n";
export default function Home() {
  const [showSettings, setShowSettings] = useState(false);
  // Library first (owner, Dec 8, 2026) once a person has a project; someone new sees the welcome and upload first.
  // Same query as the Library, so no extra request. While it loads, the Library goes first (returning people are most).
  const { data: files, isLoading } = useQuery<unknown[]>({ queryKey: ['/api/files'] });
  const libraryFirst = isLoading || (files?.length ?? 0) > 0;

  return (
    <div className="min-h-screen bg-brand-tint">
      {/* Header */}
      <header className="bg-brand-header border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          {/* On a phone: the name, language and settings only; the tagline and "Connected" from sm up. */}
          <div className="flex justify-between items-center gap-3 h-16 sm:h-20">
            <div className="flex min-w-0 items-center gap-2 sm:gap-3">
              {/* Brand mark: the cue in the gap */}
              <img src="/brand/narratecue-mark.svg" alt="" aria-hidden="true" className="w-9 h-9 sm:w-11 sm:h-11 shrink-0" />
              <div className="min-w-0">
                <h1 className="text-xl sm:text-2xl font-medium text-brand-ink tracking-tight">{BRAND.NAME}</h1>
                <p className="hidden sm:block text-xs text-gray-600">{tx("Audio description, drafted with AI and approved by you")}</p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2 sm:gap-4">
              <LanguageSwitcher />
              <div className="hidden sm:flex items-center space-x-2 text-sm text-gray-700">
                <div className="w-2 h-2 bg-brand-green rounded-full" aria-hidden="true"></div>
                <span>{tx("Connected")}</span>
                <BuildLabel className="text-xs text-gray-500" />
              </div>
              <button 
                className={`p-2 rounded-md transition-colors ${showSettings ? 'text-white bg-brand-blue-strong' : 'text-gray-600 hover:text-brand-blue-strong'}`}
                onClick={() => setShowSettings(!showSettings)}
                title={tx("Settings")}
                aria-label={tx("Settings")}
                aria-pressed={showSettings}
              >
                <Settings className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        <SettingsPreviewPanel 
          isVisible={showSettings} 
          onSettingsChange={(settings) => {
            console.log('Settings updated:', settings);
          }}
        />

        {libraryFirst && <LibraryView />}

        {/* Centerpiece: welcome and upload on the left, the self-playing tour on the right */}
        <section className="grid gap-6 lg:grid-cols-5" aria-labelledby="welcome-heading">
          <div className="lg:col-span-3 flex flex-col justify-between gap-6 rounded-2xl bg-white p-6 sm:p-8 shadow-sm ring-1 ring-gray-200">
            <div>
              <p className="text-sm font-semibold uppercase tracking-wider text-brand-blue-strong">{tx("Welcome to")} {BRAND.NAME}</p>
              <h2 id="welcome-heading" className="mt-2 text-3xl sm:text-4xl font-semibold tracking-tight text-brand-night">
                {tx("Describe what matters,")} <span className="text-brand-orange-strong">{tx("between the lines.")}</span>
              </h2>
              <p className="mt-3 max-w-xl text-gray-700">
                {tx("Add your first video to start an audio description. AI drafts the lines; you review, listen and approve every one.")}
              </p>
              <ol className="mt-6 grid gap-3 sm:grid-cols-3">
                {[
                  ["1", tx("Upload your video.")],
                  ["2", tx("AI drafts descriptions for gaps in the dialogue.")],
                  ["3", tx("Review each line. Hear it read aloud. Export your script.")],
                ].map(([n, t]) => (
                  <li key={n} className="flex gap-3 rounded-xl bg-brand-tint p-3 text-sm text-gray-800">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-orange-strong text-xs font-bold text-white" aria-hidden="true">{n}</span>
                    <span><span className="sr-only">{tx("Step")} {n}: </span>{t}</span>
                  </li>
                ))}
              </ol>
            </div>
            <MediaDropzone embedded />
          </div>
          <div className="lg:col-span-2 min-h-[22rem]">
            <IntroTour />
          </div>
        </section>

        <WhyNow />

        <StatusCards />
        {!libraryFirst && <LibraryView />}
      </main>
      {/* On a phone the header hides it: the same label at the bottom. */}
      <footer className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-6 text-center text-xs text-gray-500">
        <BuildLabel />
      </footer>
    </div>
  );
}
