import { useState, useRef, useCallback } from "react";
import { friendlyError } from "@shared/friendly-error";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { FileVideo, FileAudio, Users, Play, Upload, Edit, Loader2, Trash2, FileText } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { Link } from "wouter";
import { MediaExpiryNotice } from "@/components/media-expiry-notice";
import { LibraryCast } from "@/components/cast-and-approvals";
import type { MediaStatus } from "@shared/media-retention";

interface LibraryFile {
  id: number;
  filename: string;
  status: string;
  transcript?: Array<{ start: number; end: number; text: string; speaker?: string }>;
  thumbnailMap?: Record<string, string>;
  hasCustomTranscript: boolean;
  mimeType: string;
  size: number;
  processingProgress?: number | null;
  metadata?: { duration?: number; transcribeError?: string; language?: string | null; transcribedWith?: string };
  createdAt: string;
  media?: MediaStatus;
  ownerName?: string; // only in the owner's view: whose project it is
}

export function LibraryView() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadingScript, setUploadingScript] = useState<number | null>(null);
  // The Cast window opens here, over the Library; closing or saving it stays on this page.
  const [castFor, setCastFor] = useState<number | null>(null);
  const closeCast = useCallback(() => {
    setCastFor(null);
    queryClient.invalidateQueries({ queryKey: ['/api/files'] }); // speaker count on the card
  }, [queryClient]);
  /** A script whose times need the video's start timecode (asked for, then sent again). */
  const [askTimecode, setAskTimecode] = useState<{ fileId: number; scriptFile: File; message: string } | null>(null);
  const [timecode, setTimecode] = useState("");

  const { data: files = [], isLoading } = useQuery<LibraryFile[]>({
    queryKey: ['/api/files'],
    // While a transcription runs (minutes, on the server), check back every few seconds.
    refetchInterval: (query) =>
      (query.state.data as LibraryFile[] | undefined)?.some((f) => f.status === 'transcribing') ? 4000 : false,
  });

  const retryTranscription = useMutation({
    mutationFn: async (fileId: number) => {
      const res = await fetch(`/api/files/${fileId}/transcribe`, { method: 'POST' });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Could not start transcription');
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['/api/files'] }),
    onError: (error: Error) => toast({ title: "Transcription didn't start", description: friendlyError(error), variant: "destructive" }),
  });

  const deleteFileMutation = useMutation({
    mutationFn: async (fileId: number) => {
      const response = await apiRequest('DELETE', `/api/files/${fileId}`);
      return response.json();
    },
    onSuccess: () => {
      toast({
        title: "File deleted",
        description: "File has been removed from library",
      });
      queryClient.invalidateQueries({ queryKey: ['/api/files'] });
    },
    onError: (error: Error) => {
      toast({
        title: "Delete failed",
        description: friendlyError(error),
        variant: "destructive",
      });
    },
  });

  const uploadScriptMutation = useMutation({
    mutationFn: async ({ fileId, scriptFile, startTimecode }: { fileId: number; scriptFile: File; startTimecode?: string }) => {
      const formData = new FormData();
      if (startTimecode) formData.append('startTimecode', startTimecode);
      formData.append('scriptFile', scriptFile);

      const response = await fetch(`/api/files/${fileId}/upload-script`, {
        method: 'POST',
        body: formData,
      });
      const out = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw Object.assign(new Error(out.error || 'Upload failed'), { needsStartTimecode: !!out.needsStartTimecode, suggested: out.suggestedStartTimecode as string | undefined, fileId, scriptFile });
      }
      return out as { lines: number; speakers: string[]; offsetMs: number; offsetFrom: string; startTimecode: string | null; carriedDescriptions: number };
    },
    onSuccess: (out) => {
      const start = out.offsetMs
        ? ` The video starts at ${out.startTimecode ?? 'its first frame'} (${out.offsetFrom === 'video' ? "from the video's own timecode" : out.offsetFrom === 'matched' ? "found by matching the script's words to the video" : 'the timecode you typed'}).`
        : '';
      toast({
        title: "Script applied",
        description:
          `${out.lines} lines from ${out.speakers.length} speaker(s): ${out.speakers.join(', ')}.${start}` +
          (out.carriedDescriptions ? ` ${out.carriedDescriptions} written description(s) kept.` : '') +
          ' Check the cast and approve it again.',
      });
      queryClient.invalidateQueries({ queryKey: ['/api/files'] });
      setUploadingScript(null);
      setAskTimecode(null);
    },
    onError: (error: Error & { needsStartTimecode?: boolean; suggested?: string; fileId?: number; scriptFile?: File }) => {
      setUploadingScript(null);
      if (error.needsStartTimecode && error.fileId && error.scriptFile) {
        if (error.suggested) setTimecode(error.suggested);
        setAskTimecode({ fileId: error.fileId, scriptFile: error.scriptFile, message: error.message });
        return;
      }
      toast({
        title: "Script not applied",
        description: friendlyError(error),
        variant: "destructive",
      });
    },
  });

  const handleUploadScript = (fileId: number) => {
    setUploadingScript(fileId);
    fileInputRef.current?.click();
  };

  const handleFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file && uploadingScript) {
      if (!file.name.endsWith('.txt') && !file.name.endsWith('.srt')) {
        toast({
          title: "Invalid file type",
          description: "Please upload a .txt or .srt file",
          variant: "destructive",
        });
        return;
      }
      
      uploadScriptMutation.mutate({ fileId: uploadingScript, scriptFile: file });
    }
    // Reset file input
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const formatDuration = (seconds: number): string => {
    const whole = Math.round(seconds); // e.g. 132.024 s -> "2:12"
    const mins = Math.floor(whole / 60);
    const secs = whole % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const getStatusBadge = (status: string) => {
    const statusMap = {
      uploaded: { label: "Uploaded", variant: "secondary" as const },
      transcribing: { label: "Transcribing", variant: "default" as const },
      transcribed: { label: "Transcribed", variant: "outline" as const },
      speakers_detected: { label: "Transcribed", variant: "outline" as const },
      speakers_validated: { label: "Transcribed", variant: "outline" as const },
      completed: { label: "Complete", variant: "default" as const },
      failed: { label: "Failed", variant: "destructive" as const },
    };
    
    const config = statusMap[status as keyof typeof statusMap] || { label: status, variant: "secondary" as const };
    return <Badge variant={config.variant}>{config.label}</Badge>;
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin" />
        <span className="ml-2">Loading library...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-medium text-brand-orange-strong">Media Library</h2>
        <p className="text-sm text-gray-500">{files.length} files in library</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {files.map((file) => (
          <Card key={file.id} className="overflow-hidden">
            <CardHeader className="pb-3">
              <div className="flex items-start justify-between">
                <div className="flex items-center space-x-2">
                  {file.mimeType.startsWith('video') ? (
                    <FileVideo className="w-5 h-5 text-blue-500" />
                  ) : (
                    <FileAudio className="w-5 h-5 text-green-500" />
                  )}
                  <CardTitle className="text-sm font-medium truncate max-w-[180px]" title={file.filename}>
                    {file.filename}
                  </CardTitle>
                </div>
                {getStatusBadge(file.status)}
              </div>
            </CardHeader>
            
            <CardContent className="space-y-4">
              {file.ownerName && (
                <p className="text-xs text-gray-600" data-testid={`owner-${file.id}`}>
                  <span className="font-medium">By</span> {file.ownerName}
                </p>
              )}
              <MediaExpiryNotice media={file.media} />

              {/* File Info */}
              <div className="grid grid-cols-2 gap-2 text-xs text-gray-500">
                <div>Size: {formatFileSize(file.size)}</div>
                <div>Duration: {file.metadata?.duration ? formatDuration(file.metadata.duration) : 'Unknown'}</div>
              </div>

              {file.status === 'transcribing' && (
                <div className="flex items-center gap-2 text-xs text-gray-600" role="status">
                  <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                  Transcribing… {file.processingProgress ? `${file.processingProgress}%` : ''}
                </div>
              )}
              {file.status === 'failed' && (
                <div className="rounded border border-red-200 bg-red-50 p-2 text-xs text-red-800" role="alert">
                  <p>Transcription failed. {file.metadata?.transcribeError ? friendlyError(file.metadata.transcribeError) : 'Try again.'}</p>
                  <Button
                    size="sm"
                    variant="outline"
                    className="mt-2 h-7"
                    onClick={() => retryTranscription.mutate(file.id)}
                    disabled={retryTranscription.isPending}
                  >
                    Try again
                  </Button>
                </div>
              )}

              {/* Transcript Status */}
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-1">
                  <span className="text-xs text-gray-500">Transcript:</span>
                  <Badge variant={file.hasCustomTranscript ? "default" : "outline"} className="text-xs">
                    {file.hasCustomTranscript ? "Custom Uploaded" : "Auto Generated"}
                  </Badge>
                </div>
              </div>

              {/* Speakers: the distinct voices Amazon Transcribe heard (named in the editor's Cast window). */}
              {(() => {
                const n = new Set((file.transcript ?? []).map((l) => l.speaker).filter(Boolean)).size;
                return n > 0 ? (
                  <div className="flex items-center space-x-2">
                    <Users className="w-4 h-4 text-gray-400" aria-hidden="true" />
                    <span className="text-sm text-gray-600">{n} speaker{n !== 1 ? 's' : ''}</span>
                  </div>
                ) : null;
              })()}

              {/* Action Buttons */}
              <div className="space-y-2">
                <div className="flex space-x-2">
                  <Link href={`/enhanced-script-editor/${file.id}`}>
                    <Button size="sm" className="flex-1">
                      <Edit className="w-4 h-4 mr-1" />
                      Edit Script
                    </Button>
                  </Link>
                  
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button size="sm" variant="destructive">
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Delete File</AlertDialogTitle>
                        <AlertDialogDescription>
                          Are you sure you want to delete "{file.filename}"? This action cannot be undone.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                          onClick={() => deleteFileMutation.mutate(file.id)}
                          className="bg-red-600 hover:bg-red-700"
                        >
                          Delete
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {['transcribed', 'speakers_detected', 'speakers_validated', 'completed'].includes(file.status) && (
                    <Button size="sm" variant="outline" className="w-full" onClick={() => setCastFor(file.id)}>
                      <Users className="w-4 h-4 mr-1" />
                      Cast
                    </Button>
                  )}

                  <Button 
                    size="sm" 
                    variant="outline"
                    onClick={() => handleUploadScript(file.id)}
                    disabled={uploadScriptMutation.isPending && uploadingScript === file.id}
                  >
                    {uploadScriptMutation.isPending && uploadingScript === file.id ? (
                      <Loader2 className="w-4 h-4 animate-spin mr-1" />
                    ) : (
                      <Upload className="w-4 h-4 mr-1" />
                    )}
                    Upload Script
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {files.length === 0 && (
        <div className="text-center py-12">
          <FileVideo className="w-12 h-12 text-gray-400 mx-auto mb-4" />
          <h3 className="text-lg font-medium text-gray-900 mb-2">No files in library</h3>
          <p className="text-gray-500">Upload your first media file to get started</p>
        </div>
      )}

      {/* The script's timecodes need the video's start timecode */}
      <AlertDialog open={!!askTimecode} onOpenChange={(o) => { if (!o) setAskTimecode(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Where does the video start?</AlertDialogTitle>
            <AlertDialogDescription>{askTimecode?.message}</AlertDialogDescription>
          </AlertDialogHeader>
          <Input
            value={timecode}
            onChange={(e) => setTimecode(e.target.value)}
            placeholder="00;28;09;00"
            aria-label="Timecode of the video's first frame"
            autoFocus
          />
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={!timecode.trim()}
              onClick={() => {
                if (!askTimecode) return;
                setUploadingScript(askTimecode.fileId);
                uploadScriptMutation.mutate({ fileId: askTimecode.fileId, scriptFile: askTimecode.scriptFile, startTimecode: timecode.trim() });
              }}
            >
              Apply script
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Hidden file input for script upload */}
      <Input
        ref={fileInputRef}
        type="file"
        accept=".txt,.srt"
        onChange={handleFileSelect}
        className="hidden"
      />

      {castFor !== null && <LibraryCast key={castFor} fileId={castFor} onDone={closeCast} />}
    </div>
  );
}