import { useState } from "react";
import { Link } from "wouter";
import { ArrowLeft } from "lucide-react";

export default function TestUpload() {
  const [log, setLog] = useState("");
  const [uploading, setUploading] = useState(false);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const file = formData.get("file") as File;
    
    if (!file) return;

    setLog("Uploading…");
    setUploading(true);

    const body = new FormData();
    body.append("file", file);

    try {
      const res = await fetch("/api/upload", { method: "POST", body });
      const json = await res.json();
      
      if (json.success) {
        setLog(`✅ Uploaded!\nURL: ${json.url}`);
      } else {
        setLog(`❌ Error: ${json.error}`);
      }
    } catch (err) {
      setLog(`❌ ${err}`);
    } finally {
      setUploading(false);
    }
  };

  const handleTranscribe = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    
    const formData = new FormData(e.currentTarget);
    const file = formData.get("file") as File;
    
    if (!file) {
      setLog("No file selected for transcription");
      return;
    }
    
    setUploading(true);
    setLog(`Starting Whisper transcription for: ${file.name} (${file.size} bytes)`);
    
    try {
      const transcribeFormData = new FormData();
      transcribeFormData.append("file", file);
      
      const res = await fetch("/api/whisper", { 
        method: "POST", 
        body: transcribeFormData 
      });
      const result = await res.json();
      
      if (result.success) {
        const transcriptText = result.transcript.map((item: any) => 
          `"${item.text}" (${item.emotion})`
        ).join('\n\n');
        
        setLog(`✅ Whisper transcription successful!\n\nTranscript with emotions:\n\n${transcriptText}`);
      } else {
        setLog(`❌ Transcription failed: ${result.error}`);
      }
    } catch (error) {
      setLog(`❌ Transcription error: ${error instanceof Error ? error.message : 'Unknown error'}`);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto p-6">
      <div className="flex items-center space-x-4 mb-6">
        <Link href="/">
          <button className="flex items-center space-x-2 text-gray-600 hover:text-gray-900 transition-colors">
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Main App</span>
          </button>
        </Link>
      </div>
      <h1 className="text-3xl font-bold mb-6">Upload Test (Simple API)</h1>
      <p className="text-muted-foreground mb-4">
        This test page uses the simplified upload endpoint inspired by the attached example code.
      </p>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <input
            type="file"
            name="file"
            accept="video/*,audio/*"
            required
            className="block w-full text-sm text-gray-500
              file:mr-4 file:py-2 file:px-4
              file:rounded-full file:border-0
              file:text-sm file:font-semibold
              file:bg-blue-50 file:text-blue-700
              hover:file:bg-blue-100"
            disabled={uploading}
          />
        </div>
        <button
          type="submit"
          disabled={uploading}
          className="px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600 disabled:opacity-50"
        >
          {uploading ? "Uploading..." : "Upload to S3"}
        </button>
      </form>

      {log && (
        <pre className="mt-4 p-4 bg-gray-100 dark:bg-gray-800 rounded whitespace-pre-wrap text-sm">
          {log}
        </pre>
      )}

      <div className="mt-8 p-4 border-t">
        <h2 className="text-xl font-semibold mb-4">Whisper Transcription Test</h2>
        <form onSubmit={handleTranscribe} className="space-y-4">
          <div>
            <input
              type="file"
              name="file"
              accept="audio/*,video/*"
              required
              className="block w-full text-sm text-gray-500
                file:mr-4 file:py-2 file:px-4
                file:rounded-full file:border-0
                file:text-sm file:font-semibold
                file:bg-green-50 file:text-green-700
                hover:file:bg-green-100"
              disabled={uploading}
            />
          </div>
          <button
            type="submit"
            disabled={uploading}
            className="px-4 py-2 bg-green-500 text-white rounded hover:bg-green-600 disabled:opacity-50"
          >
            {uploading ? "Transcribing..." : "Transcribe with Whisper"}
          </button>
        </form>
      </div>
    </div>
  );
}