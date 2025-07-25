import { useCallback, useState, useRef } from "react";
import { useDropzone } from "react-dropzone";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Upload, FileVideo, FileAudio, FileText, Play, X, AlertCircle, CheckCircle, Loader2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { DetailedProgress } from "@/components/detailed-progress";

interface UploadProgress {
  stage: 'upload' | 'transcription' | 'emotion' | 'script' | 'completed' | 'error';
  progress: number;
  message: string;
}

interface MediaPreview {
  file: File;
  duration?: number;
  size: string;
  type: 'video' | 'audio';
  preview?: string;
}

interface TranscriptFile {
  file: File;
  size: string;
  type: 'txt' | 'srt';
}

export function MediaDropzone() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [uploadProgress, setUploadProgress] = useState<UploadProgress | null>(null);
  const [mediaPreview, setMediaPreview] = useState<MediaPreview | null>(null);
  const [transcriptFile, setTranscriptFile] = useState<TranscriptFile | null>(null);
  const [uploadMode, setUploadMode] = useState<'auto' | 'manual' | 'transcript'>('auto');
  const videoRef = useRef<HTMLVideoElement>(null);

  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const validateFile = (file: File): { valid: boolean; error?: string } => {
    // Check file type
    const supportedTypes = ['video/mp4', 'video/mov', 'video/avi', 'audio/mp3', 'audio/wav', 'audio/ogg'];
    if (!supportedTypes.includes(file.type)) {
      return { valid: false, error: 'Unsupported file type. Please use MP4, MOV, AVI, MP3, WAV, or OGG files.' };
    }

    // Check file size (500MB limit)
    const maxSize = 500 * 1024 * 1024;
    if (file.size > maxSize) {
      return { valid: false, error: 'File size exceeds 500MB limit.' };
    }

    return { valid: true };
  };

  const validateTranscriptFile = (file: File): { valid: boolean; error?: string } => {
    // Check file type
    const supportedTypes = ['text/plain', 'application/x-subrip'];
    const extensionMatch = file.name.match(/\.(txt|srt)$/i);
    
    if (!supportedTypes.includes(file.type) && !extensionMatch) {
      return { valid: false, error: 'Unsupported transcript file type. Please use TXT or SRT files.' };
    }

    // Check file size (5MB limit for transcripts)
    const maxSize = 5 * 1024 * 1024;
    if (file.size > maxSize) {
      return { valid: false, error: 'Transcript file size exceeds 5MB limit.' };
    }

    return { valid: true };
  };

  const getMediaDuration = useCallback((file: File): Promise<number> => {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const media = file.type.startsWith('video/') ? document.createElement('video') : document.createElement('audio');
      
      media.onloadedmetadata = () => {
        URL.revokeObjectURL(url);
        const duration = media.duration;
        
        // Check duration limit (15 minutes)
        if (duration > 15 * 60) {
          reject(new Error('File duration exceeds 15 minutes limit.'));
          return;
        }
        
        resolve(duration);
      };
      
      media.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('Could not load media file.'));
      };
      
      media.src = url;
    });
  }, []);

  const uploadMutation = useMutation({
    mutationFn: async (file: File) => {
      // Stage 1: Upload
      setUploadProgress({ stage: 'upload', progress: 0, message: 'Uploading file to server...' });
      
      const formData = new FormData();
      formData.append('file', file);
      
      // Add transcript file if provided
      if (transcriptFile) {
        formData.append('scriptFile', transcriptFile.file);
      }
      
      const uploadRes = await apiRequest('POST', '/api/files/upload', formData);
      const uploadResponse = await uploadRes.json();
      
      setUploadProgress({ stage: 'upload', progress: 100, message: 'Upload completed' });
      
      // Skip transcription if transcript was uploaded or manual mode
      if (uploadMode === 'transcript' && transcriptFile) {
        setUploadProgress({ stage: 'transcription', progress: 100, message: 'Using uploaded transcript' });
      } else if (uploadMode === 'manual') {
        setUploadProgress({ stage: 'transcription', progress: 100, message: 'Manual editing mode selected' });
      } else {
        // Stage 2: Transcription with file upload to whisper endpoint
        setUploadProgress({ stage: 'transcription', progress: 0, message: 'Starting enhanced Whisper transcription...' });
        
        // Create transcription request with the actual file
        const transcribeFormData = new FormData();
        transcribeFormData.append('file', file);
        transcribeFormData.append('fileId', uploadResponse.id.toString());
        
        const transcribeRes = await apiRequest('POST', '/api/whisper', transcribeFormData);
        const transcribeResponse = await transcribeRes.json();
        
        setUploadProgress({ stage: 'transcription', progress: 100, message: 'Transcription completed' });
      }
      
      // Stage 3: Emotion Analysis
      setUploadProgress({ stage: 'emotion', progress: 0, message: 'Analyzing emotions...' });
      
      // Simulate emotion analysis progress
      for (let i = 0; i <= 100; i += 20) {
        setUploadProgress({ stage: 'emotion', progress: i, message: 'Analyzing emotions...' });
        await new Promise(resolve => setTimeout(resolve, 300));
      }
      
      // Stage 4: Script Generation
      setUploadProgress({ stage: 'script', progress: 0, message: 'Generating audio description script...' });
      
      setUploadProgress({ stage: 'completed', progress: 100, message: 'Processing complete!' });
      
      return uploadResponse;
      
      // Display enhanced results
      const speakerCount = transcribeResponse.speakerCount || 1;
      const gapCount = transcribeResponse.gaps?.length || 0;
      const thumbnailCount = transcribeResponse.thumbnailCount || 0;
      const isVideo = transcribeResponse.isVideo || false;
      
      // Final stage
      setUploadProgress({ 
        stage: 'completed', 
        progress: 100, 
        message: `Processing completed! Found ${speakerCount} speaker(s), ${gapCount} dialogue gaps${isVideo && thumbnailCount > 0 ? `, and ${thumbnailCount} emotion-tagged thumbnails` : ''}.`
      });
      
      return uploadResponse;
    },
    onSuccess: () => {
      toast({
        title: "Upload successful",
        description: "Your media file has been processed successfully.",
      });
      queryClient.invalidateQueries({ queryKey: ["/api/files"] });
      queryClient.invalidateQueries({ queryKey: ["/api/storage/usage"] });
      
      // Clear preview and progress after 2 seconds
      setTimeout(() => {
        setMediaPreview(null);
        setUploadProgress(null);
      }, 2000);
    },
    onError: (error: Error) => {
      setUploadProgress({ stage: 'error', progress: 0, message: error.message });
      toast({
        title: "Upload failed",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const onDrop = useCallback(async (acceptedFiles: File[]) => {
    if (acceptedFiles.length === 0) return;
    
    const file = acceptedFiles[0];
    
    // Validate file
    const validation = validateFile(file);
    if (!validation.valid) {
      toast({
        title: "Invalid file",
        description: validation.error,
        variant: "destructive",
      });
      return;
    }

    try {
      // Get media duration
      const duration = await getMediaDuration(file);
      
      // Create preview
      const preview: MediaPreview = {
        file,
        duration,
        size: formatFileSize(file.size),
        type: file.type.startsWith('video/') ? 'video' : 'audio',
      };

      // Create preview URL for video
      if (file.type.startsWith('video/')) {
        preview.preview = URL.createObjectURL(file);
      }

      setMediaPreview(preview);
    } catch (error) {
      toast({
        title: "Invalid media file",
        description: error instanceof Error ? error.message : "Could not process media file",
        variant: "destructive",
      });
    }
  }, [getMediaDuration, toast]);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'video/*': ['.mp4', '.mov', '.avi'],
      'audio/*': ['.mp3', '.wav', '.ogg']
    },
    multiple: false,
    disabled: uploadMutation.isPending
  });

  const handleUpload = () => {
    if (mediaPreview) {
      // Add upload mode to form data
      const formData = new FormData();
      formData.append('file', mediaPreview.file);
      formData.append('mode', uploadMode);
      
      uploadMutation.mutate(mediaPreview.file);
    }
  };

  const clearPreview = () => {
    if (mediaPreview?.preview) {
      URL.revokeObjectURL(mediaPreview.preview);
    }
    setMediaPreview(null);
    setTranscriptFile(null);
    setUploadProgress(null);
  };

  const handleTranscriptDrop = useCallback((acceptedFiles: File[]) => {
    const file = acceptedFiles[0];
    if (!file) return;

    const validation = validateTranscriptFile(file);
    if (!validation.valid) {
      toast({
        title: "Invalid transcript file",
        description: validation.error,
        variant: "destructive",
      });
      return;
    }

    const transcriptPreview: TranscriptFile = {
      file,
      size: formatFileSize(file.size),
      type: file.name.endsWith('.srt') ? 'srt' : 'txt',
    };

    setTranscriptFile(transcriptPreview);
  }, [toast]);

  const transcriptDropzone = useDropzone({
    onDrop: handleTranscriptDrop,
    accept: {
      'text/plain': ['.txt'],
      'application/x-subrip': ['.srt']
    },
    multiple: false,
    disabled: uploadMutation.isPending
  });

  const getStageIcon = (stage: string, isActive: boolean, isCompleted: boolean) => {
    if (stage === 'error') return <AlertCircle className="w-4 h-4 text-red-500" />;
    if (isCompleted) return <CheckCircle className="w-4 h-4 text-green-500" />;
    if (isActive) return <Loader2 className="w-4 h-4 text-blue-500 animate-spin" />;
    return <div className="w-4 h-4 rounded-full bg-gray-300" />;
  };

  const getStageLabel = (stage: string) => {
    switch (stage) {
      case 'upload': return 'Upload';
      case 'transcription': return 'Transcribe';
      case 'emotion': return 'Tag Emotion';
      case 'script': return 'Script';
      default: return stage;
    }
  };

  return (
    <Card className="shadow-sm border border-gray-200">
      <CardContent className="p-6">
        <div className="space-y-6">
          {/* Upload Mode Toggle */}
          {!mediaPreview && !uploadProgress && (
            <div className="flex items-center justify-center space-x-4 p-4 bg-gray-50 rounded-lg">
              <span className="text-sm font-medium text-gray-700">Processing Mode:</span>
              <div className="flex items-center space-x-2">
                <Button
                  size="sm"
                  variant={uploadMode === 'auto' ? 'default' : 'outline'}
                  onClick={() => setUploadMode('auto')}
                  className="text-xs"
                >
                  🤖 Auto AD Generation
                </Button>
                <Button
                  size="sm"
                  variant={uploadMode === 'manual' ? 'default' : 'outline'}
                  onClick={() => setUploadMode('manual')}
                  className="text-xs"
                >
                  ✏️ Manual Edit Mode
                </Button>
                <Button
                  size="sm"
                  variant={uploadMode === 'transcript' ? 'default' : 'outline'}
                  onClick={() => setUploadMode('transcript')}
                  className="text-xs"
                >
                  📄 Upload Transcript
                </Button>
              </div>
            </div>
          )}

          {/* Mode Description */}
          {!mediaPreview && !uploadProgress && (
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-3">
              <p className="text-sm text-blue-800">
                {uploadMode === 'auto' 
                  ? '🤖 Auto AD: AI will automatically generate audio descriptions for dialogue gaps'
                  : uploadMode === 'manual'
                  ? '✏️ Manual Mode: Upload transcription only, you write audio descriptions manually'
                  : '📄 Transcript Mode: Upload your own transcript file (TXT or SRT format)'
                }
              </p>
            </div>
          )}

          {/* Transcript Dropzone (when transcript mode is selected) */}
          {uploadMode === 'transcript' && !transcriptFile && (
            <div
              {...transcriptDropzone.getRootProps()}
              className={`border-2 border-dashed rounded-lg p-6 text-center transition-colors cursor-pointer ${
                transcriptDropzone.isDragActive
                  ? 'border-purple-500 bg-purple-50'
                  : 'border-purple-300 hover:border-purple-400'
              } ${uploadMutation.isPending ? 'pointer-events-none opacity-50' : ''}`}
            >
              <input {...transcriptDropzone.getInputProps()} />
              <FileText className="w-10 h-10 text-purple-400 mx-auto mb-3" />
              <h4 className="text-md font-medium text-gray-900 mb-2">
                {transcriptDropzone.isDragActive ? 'Drop your transcript here' : 'Upload transcript file'}
              </h4>
              <p className="text-gray-500 mb-3">
                Drag and drop your TXT or SRT transcript file, or click to browse
              </p>
              <div className="flex justify-center gap-2 text-sm text-gray-400">
                <Badge variant="outline" className="border-purple-300 text-purple-600">TXT</Badge>
                <Badge variant="outline" className="border-purple-300 text-purple-600">SRT</Badge>
              </div>
              <p className="text-xs text-gray-400 mt-2">Max size: 5MB</p>
            </div>
          )}

          {/* Transcript File Preview */}
          {transcriptFile && (
            <div className="border border-purple-200 rounded-lg p-4 bg-purple-50">
              <div className="flex items-start justify-between mb-3">
                <div className="flex items-center space-x-3">
                  <div className="w-10 h-10 bg-purple-100 rounded-lg flex items-center justify-center">
                    <FileText className="w-5 h-5 text-purple-600" />
                  </div>
                  <div>
                    <h4 className="font-medium text-gray-900">{transcriptFile.file.name}</h4>
                    <div className="flex items-center space-x-3 text-sm text-gray-500">
                      <span>{transcriptFile.size}</span>
                      <Badge variant="outline" className="text-xs border-purple-300 text-purple-600">
                        {transcriptFile.type.toUpperCase()}
                      </Badge>
                    </div>
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setTranscriptFile(null)}
                  className="text-gray-400 hover:text-gray-600"
                >
                  <X className="w-4 h-4" />
                </Button>
              </div>
              <p className="text-sm text-purple-700 bg-purple-100 p-2 rounded">
                📄 Transcript ready for upload. This will be used instead of automatic transcription.
              </p>
            </div>
          )}

          {/* Media Dropzone */}
          {!mediaPreview && (
            <div
              {...getRootProps()}
              className={`border-2 border-dashed rounded-lg p-8 text-center transition-colors cursor-pointer ${
                isDragActive
                  ? 'border-primary bg-primary/5'
                  : 'border-gray-300 hover:border-gray-400'
              } ${uploadMutation.isPending ? 'pointer-events-none opacity-50' : ''}`}
            >
              <input {...getInputProps()} />
              <Upload className="w-12 h-12 text-gray-400 mx-auto mb-4" />
              <h3 className="text-lg font-medium text-gray-900 mb-2">
                {isDragActive ? 'Drop your media file here' : 'Upload your media file'}
              </h3>
              <p className="text-gray-500 mb-4">
                Drag and drop your video or audio file, or click to browse
              </p>
              <div className="flex flex-wrap justify-center gap-2 text-sm text-gray-400">
                <Badge variant="outline">MP4</Badge>
                <Badge variant="outline">MOV</Badge>
                <Badge variant="outline">AVI</Badge>
                <Badge variant="outline">MP3</Badge>
                <Badge variant="outline">WAV</Badge>
                <Badge variant="outline">OGG</Badge>
              </div>
              <p className="text-xs text-gray-400 mt-2">Max size: 500MB • Max duration: 15 minutes</p>
            </div>
          )}

          {/* Media Preview */}
          {mediaPreview && !uploadProgress && (
            <div className="border rounded-lg p-4">
              <div className="flex items-start justify-between mb-4">
                <div className="flex items-center space-x-3">
                  <div className="w-12 h-12 bg-blue-100 rounded-lg flex items-center justify-center">
                    {mediaPreview.type === 'video' ? (
                      <FileVideo className="w-6 h-6 text-blue-600" />
                    ) : (
                      <FileAudio className="w-6 h-6 text-green-600" />
                    )}
                  </div>
                  <div>
                    <h4 className="font-medium text-gray-900">{mediaPreview.file.name}</h4>
                    <div className="flex items-center space-x-4 text-sm text-gray-500">
                      <span>{mediaPreview.size}</span>
                      {mediaPreview.duration && (
                        <span>{Math.floor(mediaPreview.duration / 60)}:{(mediaPreview.duration % 60).toFixed(0).padStart(2, '0')}</span>
                      )}
                      <Badge variant="outline" className="text-xs">
                        {mediaPreview.type}
                      </Badge>
                    </div>
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={clearPreview}
                  className="text-gray-400 hover:text-gray-600"
                >
                  <X className="w-4 h-4" />
                </Button>
              </div>

              {/* Video Preview */}
              {mediaPreview.type === 'video' && mediaPreview.preview && (
                <div className="mb-4">
                  <video
                    ref={videoRef}
                    src={mediaPreview.preview}
                    className="w-full max-w-md rounded-lg"
                    controls
                    preload="metadata"
                  />
                </div>
              )}

              <div className="flex space-x-2">
                <Button 
                  onClick={handleUpload} 
                  className="flex items-center space-x-2"
                  disabled={uploadMode === 'transcript' && !transcriptFile}
                >
                  <Play className="w-4 h-4" />
                  <span>
                    {uploadMode === 'auto' ? 'Generate Audio Descriptions' : 
                     uploadMode === 'manual' ? 'Upload for Manual Editing' : 
                     'Process with Transcript'}
                  </span>
                </Button>
                <Button variant="outline" onClick={clearPreview}>
                  Cancel
                </Button>
              </div>
              
              {uploadMode === 'transcript' && !transcriptFile && (
                <p className="text-sm text-amber-600 bg-amber-50 p-2 rounded mt-2">
                  ⚠️ Please upload a transcript file before processing in transcript mode.
                </p>
              )}
            </div>
          )}

          {/* Progress Indicators */}
          {uploadProgress && (
            <div className="border rounded-lg p-4">
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="font-medium text-gray-900">Processing {mediaPreview?.file.name}</h4>
                  {uploadProgress.stage === 'completed' && (
                    <Button variant="ghost" size="sm" onClick={clearPreview}>
                      <X className="w-4 h-4" />
                    </Button>
                  )}
                </div>

                {/* Progress Stages */}
                <div className="flex items-center justify-between">
                  {['upload', 'transcription', 'emotion', 'script'].map((stage, index) => {
                    const isActive = uploadProgress.stage === stage;
                    const isCompleted = ['upload', 'transcription', 'emotion', 'script'].indexOf(uploadProgress.stage) > index;
                    
                    return (
                      <div key={stage} className="flex items-center">
                        <div className="flex flex-col items-center">
                          {getStageIcon(stage, isActive, isCompleted)}
                          <span className={`text-xs mt-1 ${isActive ? 'text-blue-600 font-medium' : isCompleted ? 'text-green-600' : 'text-gray-400'}`}>
                            {getStageLabel(stage)}
                          </span>
                        </div>
                        {index < 3 && (
                          <div className={`w-8 h-0.5 mx-2 ${isCompleted ? 'bg-green-500' : 'bg-gray-300'}`} />
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Current Progress */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-gray-600">{uploadProgress.message}</span>
                    <span className="text-gray-500">{uploadProgress.progress}%</span>
                  </div>
                  <Progress 
                    value={uploadProgress.progress} 
                    className={`h-2 ${uploadProgress.stage === 'error' ? 'bg-red-100' : ''}`}
                  />
                </div>

                {uploadProgress.stage === 'error' && (
                  <div className="flex items-center space-x-2 text-red-600">
                    <AlertCircle className="w-4 h-4" />
                    <span className="text-sm">Upload failed. Please try again.</span>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleUpload()}
                      className="ml-auto"
                    >
                      Retry
                    </Button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}