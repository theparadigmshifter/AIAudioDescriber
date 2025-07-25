import { StatusCards } from "@/components/status-cards";
import { MediaDropzone } from "@/components/media-dropzone-clean";
import { SettingsPreviewPanel } from "@/components/settings-preview-panel";
import { LibraryView } from "@/components/library-view";
import { Settings, Radio, TestTube } from "lucide-react";
import { Link } from "wouter";
import { useState } from "react";

export default function Home() {
  const [showSettings, setShowSettings] = useState(false);

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white shadow-sm border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 bg-primary rounded-xl flex items-center justify-center">
                <Radio className="text-white text-lg" />
              </div>
              <div>
                <h1 className="text-xl font-semibold text-gray-900">AI Audio Description</h1>
                <p className="text-xs text-gray-500">Intelligent audio processing platform</p>
              </div>
            </div>
            <div className="flex items-center space-x-4">
              <div className="flex items-center space-x-2 text-sm text-gray-600">
                <div className="w-2 h-2 bg-success rounded-full"></div>
                <span>Connected</span>
              </div>
              <Link href="/test">
                <button className="p-2 text-gray-400 hover:text-gray-600 transition-colors" title="Simple Upload Test">
                  <TestTube className="w-5 h-5" />
                </button>
              </Link>
              <button 
                className={`p-2 transition-colors ${showSettings ? 'text-purple-600 bg-purple-50' : 'text-gray-400 hover:text-gray-600'}`}
                onClick={() => setShowSettings(!showSettings)}
                title="Settings"
              >
                <Settings className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        <StatusCards />
        <SettingsPreviewPanel 
          isVisible={showSettings} 
          onSettingsChange={(settings) => {
            console.log('Settings updated:', settings);
          }}
        />
        <MediaDropzone />
        <LibraryView />
      </main>
    </div>
  );
}
