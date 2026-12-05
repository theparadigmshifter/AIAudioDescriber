import { StatusCards } from "@/components/status-cards";
import { BRAND } from "@shared/brand";
import { MediaDropzone } from "@/components/media-dropzone-clean";
import { SettingsPreviewPanel } from "@/components/settings-preview-panel";
import { LibraryView } from "@/components/library-view";
import { IntroTour } from "@/components/intro-tour";
import { Settings, Radio } from "lucide-react";
import { useState } from "react";

export default function Home() {
  const [showSettings, setShowSettings] = useState(false);

  return (
    <div className="min-h-screen bg-brand-tint">
      {/* Header */}
      <header className="bg-brand-header border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-20">
            <div className="flex items-center space-x-3">
              {/* Brand mark: the four brand colours around the broadcast icon */}
              <div
                className="w-11 h-11 rounded-full p-[3px]"
                style={{ background: "conic-gradient(#8dc640 0 25%, #ffb414 0 50%, #e45325 0 75%, #23bde0 0)" }}
                aria-hidden="true"
              >
                <div className="w-full h-full rounded-full bg-white flex items-center justify-center">
                  <Radio className="w-5 h-5 text-brand-blue-strong" />
                </div>
              </div>
              <div>
                <h1 className="text-2xl font-medium text-brand-ink tracking-tight">{BRAND.NAME}</h1>
                <p className="text-xs text-gray-600">Audio description, drafted with AI and approved by you</p>
              </div>
            </div>
            <div className="flex items-center space-x-4">
              <div className="flex items-center space-x-2 text-sm text-gray-700">
                <div className="w-2 h-2 bg-brand-green rounded-full" aria-hidden="true"></div>
                <span>Connected</span>
              </div>
              <button 
                className={`p-2 rounded-md transition-colors ${showSettings ? 'text-white bg-brand-blue-strong' : 'text-gray-600 hover:text-brand-blue-strong'}`}
                onClick={() => setShowSettings(!showSettings)}
                title="Settings"
                aria-label="Settings"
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

        {/* Centerpiece: welcome and upload on the left, the self-playing tour on the right */}
        <section className="grid gap-6 lg:grid-cols-5" aria-labelledby="welcome-heading">
          <div className="lg:col-span-3 flex flex-col justify-between gap-6 rounded-2xl bg-white p-6 sm:p-8 shadow-sm ring-1 ring-gray-200">
            <div>
              <p className="text-sm font-semibold uppercase tracking-wider text-brand-blue-strong">Welcome to {BRAND.NAME}</p>
              <h2 id="welcome-heading" className="mt-2 text-3xl sm:text-4xl font-semibold tracking-tight text-brand-night">
                Describe what matters, <span className="text-brand-orange-strong">between the lines.</span>
              </h2>
              <p className="mt-3 max-w-xl text-gray-700">
                Add your first video to start an audio description. AI drafts the lines; you review, listen and approve every one.
              </p>
              <ol className="mt-6 grid gap-3 sm:grid-cols-3">
                {[
                  ["1", "Upload your video."],
                  ["2", "AI drafts descriptions for gaps in the dialogue."],
                  ["3", "Review each line. Hear it read aloud. Export your script."],
                ].map(([n, t]) => (
                  <li key={n} className="flex gap-3 rounded-xl bg-brand-tint p-3 text-sm text-gray-800">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-orange-strong text-xs font-bold text-white" aria-hidden="true">{n}</span>
                    <span><span className="sr-only">Step {n}: </span>{t}</span>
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

        <StatusCards />
        <LibraryView />
      </main>
    </div>
  );
}
