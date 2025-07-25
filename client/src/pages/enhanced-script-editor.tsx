import { useState, useEffect, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useParams, Link } from "wouter";
import { Card, CardHeader, CardContent, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Slider } from "@/components/ui/slider";
import { EmotionThumbnail } from "@/components/emotion-thumbnail";
import { EmotionTag } from "@/components/emotion-tag";
import { TimingValidator } from "@/components/timing-validator";
import { ArrowLeft, Play, Pause, SkipBack, SkipForward, Save, RefreshCw, Edit3, Check, X, Volume2, Maximize, RotateCcw, Users, Wand2, FileText, Brain } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { AISuggestionPanel } from "@/components/ai-suggestion-panel";
import { OCRDetectionPanel } from "@/components/ocr-detection-panel";
import { TranscriptAnalysisPanel } from "@/components/transcript-analysis-panel";
import { NetflixCompliancePanel } from "@/components/netflix-compliance-panel";

interface ScriptSegment {
  id: number | string;
  startTime: number;
  endTime: number;
  text: string;
  emotion: string;
  speaker?: string;
  thumbnail?: string;
  description: string;
  isEditing: boolean;
  type?: 'dialog' | 'ad' | 'ocr'; // Segment type for visual differentiation
  canAddAI?: boolean; // Flag for "Add AI AD" button
  duration?: number;
  ocrData?: {
    id: string;
    confidence: number;
    bbox: { x: number; y: number; width: number; height: number };
    textType: 'title' | 'subtitle' | 'caption' | 'graphic' | 'other';
    correctedText?: string;
    isVerified: boolean;
  };
}

interface ScriptData {
  fileId: number;
  fileName: string;
  s3Url?: string; // Add S3 URL for video playback
  segments: ScriptSegment[];
  gaps?: Array<{
    start: number;
    end: number;
    duration: number;
    type: 'brief' | 'extended';
  }>;
  totalDuration: number;
}

export default function EnhancedScriptEditor() {
  const params = useParams();
  const fileId = parseInt(params.fileId || "0");
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const videoRef = useRef<HTMLVideoElement>(null);

  const [editingSegments, setEditingSegments] = useState<Set<number>>(new Set());
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [currentSegmentIndex, setCurrentSegmentIndex] = useState(0);
  const [segmentTexts, setSegmentTexts] = useState<Record<number, string>>({});
  const [autoScroll, setAutoScroll] = useState(true);
  const [showSpeakerList, setShowSpeakerList] = useState(false);
  const [showAISuggestions, setShowAISuggestions] = useState(false);
  const [selectedSegmentForAI, setSelectedSegmentForAI] = useState<ScriptSegment | null>(null);
  const [showOCRPanel, setShowOCRPanel] = useState(false);
  const [showAnalysisPanel, setShowAnalysisPanel] = useState(false);
  const scriptContainerRef = useRef<HTMLDivElement>(null);

  const { data: scriptData, isLoading, error } = useQuery<ScriptData>({
    queryKey: [`/api/script/${fileId}`],
    enabled: fileId > 0,
  });

  // Get file data for correct video path
  const { data: fileData } = useQuery({
    queryKey: [`/api/files/${fileId}`],
    enabled: fileId > 0,
  });

  // Extract unique speakers from segments
  const uniqueSpeakers = scriptData?.segments
    ? Array.from(new Set(scriptData.segments.map(s => s.speaker).filter(Boolean)))
    : [];

  // Calculate gaps between dialog segments for Audio Description insertion
  const calculateGaps = () => {
    if (!scriptData?.segments) return [];
    
    const dialogSegments = scriptData.segments
      .filter(seg => seg.text) // Only dialog segments
      .sort((a, b) => a.startTime - b.startTime);
    
    const gaps = [];
    for (let i = 0; i < dialogSegments.length - 1; i++) {
      const current = dialogSegments[i];
      const next = dialogSegments[i + 1];
      const gapStart = current.endTime;
      const gapEnd = next.startTime;
      const duration = gapEnd - gapStart;
      
      // Only include gaps longer than 2 seconds for AD insertion
      if (duration >= 2) {
        gaps.push({
          id: `gap-${i}`,
          startTime: gapStart,
          endTime: gapEnd,
          duration,
          position: i + 1, // Position after dialog segment
          type: 'ad-gap' as const
        });
      }
    }
    return gaps;
  };

  const dialogGaps = calculateGaps();

  // Video event handlers
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const handleTimeUpdate = () => setCurrentTime(video.currentTime);
    const handleDurationChange = () => setDuration(video.duration);
    const handlePlay = () => setIsPlaying(true);
    const handlePause = () => setIsPlaying(false);
    const handleEnded = () => setIsPlaying(false);

    video.addEventListener('timeupdate', handleTimeUpdate);
    video.addEventListener('durationchange', handleDurationChange);
    video.addEventListener('play', handlePlay);
    video.addEventListener('pause', handlePause);
    video.addEventListener('ended', handleEnded);

    return () => {
      video.removeEventListener('timeupdate', handleTimeUpdate);
      video.removeEventListener('durationchange', handleDurationChange);
      video.removeEventListener('play', handlePlay);
      video.removeEventListener('pause', handlePause);
      video.removeEventListener('ended', handleEnded);
    };
  }, []);

  // Update current segment based on video time and auto-scroll
  useEffect(() => {
    if (!scriptData?.segments) return;
    
    const segmentIndex = scriptData.segments.findIndex(segment => 
      currentTime >= segment.startTime && currentTime < segment.endTime
    );
    
    if (segmentIndex !== -1 && segmentIndex !== currentSegmentIndex) {
      setCurrentSegmentIndex(segmentIndex);
      
      // Auto-scroll to active segment
      if (autoScroll && scriptContainerRef.current) {
        const activeSegmentElement = scriptContainerRef.current.querySelector(
          `[data-segment-index="${segmentIndex}"]`
        );
        if (activeSegmentElement) {
          activeSegmentElement.scrollIntoView({ 
            behavior: 'smooth', 
            block: 'center' 
          });
        }
      }
    }
    
    if (segmentIndex !== -1) {
      setCurrentSegmentIndex(segmentIndex);
    }
  }, [currentTime, scriptData?.segments]);

  const updateMutation = useMutation({
    mutationFn: async (segments: ScriptSegment[]) => {
      return await apiRequest('PUT', `/api/script/${fileId}`, { segments });
    },
    onSuccess: () => {
      toast({
        title: "Script updated",
        description: "Your changes have been saved successfully.",
      });
      queryClient.invalidateQueries({ queryKey: [`/api/script/${fileId}`] });
    },
    onError: (error: Error) => {
      toast({
        title: "Update failed",
        description: error.message,
        variant: "destructive",
      });
    },
  });



  // Video controls
  const togglePlayPause = () => {
    const video = videoRef.current;
    if (!video) return;

    if (isPlaying) {
      video.pause();
    } else {
      video.play();
    }
  };

  const jumpToTime = (time: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = time;
  };

  const jumpToSegment = (segmentIndex: number) => {
    if (!scriptData?.segments[segmentIndex]) return;
    jumpToTime(scriptData.segments[segmentIndex].startTime);
    setCurrentSegmentIndex(segmentIndex);
    
    // Temporarily disable auto-scroll when manually jumping
    setAutoScroll(false);
    setTimeout(() => setAutoScroll(true), 2000);
  };

  const handleSeek = (value: number[]) => {
    jumpToTime(value[0]);
  };

  const handleVolumeChange = (value: number[]) => {
    const video = videoRef.current;
    if (!video) return;
    const newVolume = value[0];
    video.volume = newVolume;
    setVolume(newVolume);
  };

  const changePlaybackRate = (rate: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.playbackRate = rate;
    setPlaybackRate(rate);
  };

  const handleEdit = (segmentId: number, currentDescription: string) => {
    setEditingSegments(prev => new Set([...Array.from(prev), segmentId]));
    setSegmentTexts(prev => ({ ...prev, [segmentId]: currentDescription }));
  };

  const handleEmotionChange = (segmentId: number, newEmotion: string) => {
    if (!scriptData) return;
    
    const updatedSegments = scriptData.segments.map(segment =>
      segment.id === segmentId ? { ...segment, emotion: newEmotion } : segment
    );
    
    updateMutation.mutate(updatedSegments);
  };

  const handleSpeakerChange = (segmentId: number, newSpeaker: string) => {
    if (!scriptData) return;
    
    const updatedSegments = scriptData.segments.map(segment =>
      segment.id === segmentId ? { ...segment, speaker: newSpeaker } : segment
    );
    
    updateMutation.mutate(updatedSegments);
  };

  const getAvailableTimeForSegment = (segmentIndex: number): number => {
    if (!scriptData?.gaps) return 2.0; // Default fallback
    
    // Find the gap after this segment
    const segment = scriptData.segments[segmentIndex];
    const gap = scriptData.gaps.find(g => 
      g.start >= segment.endTime && g.start <= segment.endTime + 1
    );
    
    return gap?.duration || 2.0;
  };

  const autoTruncateDescription = (segmentId: number) => {
    const segment = scriptData?.segments.find(s => s.id === segmentId);
    if (!segment) return;
    
    const segmentIndex = scriptData.segments.findIndex(s => s.id === segmentId);
    const availableTime = getAvailableTimeForSegment(segmentIndex);
    const wordsPerSecond = 3.5;
    const maxWords = Math.floor(availableTime * wordsPerSecond * 0.9);
    
    const currentText = segmentTexts[segmentId] || segment.description;
    const words = currentText.trim().split(/\s+/);
    
    if (words.length <= maxWords) return;
    
    const truncated = words.slice(0, maxWords).join(' ') + '...';
    setSegmentTexts(prev => ({ ...prev, [segmentId]: truncated }));
  };

  const handleSave = (segmentId: number) => {
    if (!scriptData) return;
    
    const newDescription = segmentTexts[segmentId];
    const updatedSegments = scriptData.segments.map(segment =>
      segment.id === segmentId ? { ...segment, description: newDescription } : segment
    );
    
    updateMutation.mutate(updatedSegments);
    setEditingSegments(prev => {
      const next = new Set([...Array.from(prev)]);
      next.delete(segmentId);
      return next;
    });
  };

  const handleCancel = (segmentId: number) => {
    setEditingSegments(prev => {
      const next = new Set([...Array.from(prev)]);
      next.delete(segmentId);
      return next;
    });
    setSegmentTexts(prev => {
      const { [segmentId]: _, ...rest } = prev;
      return rest;
    });
  };

  const formatTime = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  // AI Regeneration mutation
  const regenerateMutation = useMutation({
    mutationFn: async (segmentId: number | string) => {
      const segment = scriptData?.segments.find(s => s.id === segmentId);
      const segmentIndex = scriptData?.segments.findIndex(s => s.id === segmentId);
      
      if (!segment || segmentIndex === -1) throw new Error('Segment not found');
      
      const availableTime = segment.duration || getAvailableTimeForSegment(segmentIndex);
      const previousSegment = segmentIndex > 0 ? scriptData.segments[segmentIndex - 1] : undefined;
      const nextSegment = segmentIndex < scriptData.segments.length - 1 ? scriptData.segments[segmentIndex + 1] : undefined;
      
      const response = await apiRequest('POST', '/api/generateAD/segment', {
        gap: {
          duration: availableTime,
          startTime: segment.startTime,
          endTime: segment.endTime
        },
        sceneContext: `${segment.emotion} scene with ${segment.speaker || 'unknown speaker'}`,
        previousSegment: previousSegment ? { text: previousSegment.text, emotion: previousSegment.emotion } : undefined,
        nextSegment: nextSegment ? { text: nextSegment.text, emotion: nextSegment.emotion } : undefined,
        style: 'detailed'
      });
      
      return response.json();
    },
    onSuccess: (data, segmentId) => {
      const updatedSegments = scriptData!.segments.map(segment =>
        segment.id === segmentId ? { ...segment, description: data.description } : segment
      );
      
      updateMutation.mutate(updatedSegments);
      
      toast({
        title: "AI Rewrite Complete",
        description: "The audio description has been regenerated with AI.",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "AI Rewrite Failed",
        description: error.message,
        variant: "destructive"
      });
    }
  });

  const regenerateWithAI = (segmentId: number | string, segmentIndex: number) => {
    regenerateMutation.mutate(segmentId);
  };

  // Add AI AD mutation for gap segments
  const addAIMutation = useMutation({
    mutationFn: async (segmentId: string) => {
      const segment = scriptData?.segments.find(s => s.id === segmentId);
      if (!segment || segment.type !== 'ad') throw new Error('Invalid gap segment');
      
      const response = await apiRequest('POST', '/api/generateAD/segment', {
        gap: {
          duration: segment.duration || (segment.endTime - segment.startTime),
          startTime: segment.startTime,
          endTime: segment.endTime
        },
        sceneContext: 'Transitional scene gap suitable for audio description',
        style: 'concise'
      });
      
      return response.json();
    },
    onSuccess: (data, segmentId) => {
      // Update segment description locally
      setSegmentTexts(prev => ({ ...prev, [segmentId]: data.description }));
      
      toast({
        title: "AI Audio Description Added",
        description: "Generated description for the gap segment.",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "AI Generation failed",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  // AI Suggestions functionality
  const openAISuggestions = (segment: ScriptSegment) => {
    setSelectedSegmentForAI(segment);
    setShowAISuggestions(true);
  };

  const handleAISuggestionSelect = (description: string) => {
    if (selectedSegmentForAI) {
      setSegmentTexts(prev => ({ 
        ...prev, 
        [selectedSegmentForAI.id]: description 
      }));
      
      // Auto-save the description
      handleSave(selectedSegmentForAI.id);
    }
  };

  const getSegmentContext = (segment: ScriptSegment, index: number) => {
    const previousSegment = index > 0 ? scriptData!.segments[index - 1] : undefined;
    const nextSegment = index < scriptData!.segments.length - 1 ? scriptData!.segments[index + 1] : undefined;
    
    return {
      previousSegment: previousSegment && previousSegment.text ? {
        text: previousSegment.text,
        emotion: previousSegment.emotion,
        speaker: previousSegment.speaker
      } : undefined,
      nextSegment: nextSegment && nextSegment.text ? {
        text: nextSegment.text,
        emotion: nextSegment.emotion,
        speaker: nextSegment.speaker
      } : undefined
    };
  };

  // OCR functionality
  const handleOCRSegmentsGenerated = (ocrSegments: any[]) => {
    // Merge OCR segments with existing script data
    if (scriptData) {
      const allSegments = [...scriptData.segments, ...ocrSegments].sort((a, b) => a.startTime - b.startTime);
      
      // Force a re-fetch of script data to include OCR segments
      queryClient.invalidateQueries({ queryKey: [`/api/script/${fileId}`] });
      
      toast({
        title: "OCR Segments Added",
        description: `Added ${ocrSegments.length} OCR text segments to the script editor.`,
      });
    }
  };

  const getEmotionColor = (emotion: string): string => {
    const colors: Record<string, string> = {
      'happy': 'bg-yellow-100 text-yellow-800',
      'sad': 'bg-blue-100 text-blue-800',
      'angry': 'bg-red-100 text-red-800',
      'neutral': 'bg-gray-100 text-gray-800',
      'excited': 'bg-orange-100 text-orange-800',
      'calm': 'bg-green-100 text-green-800',
      'intense': 'bg-purple-100 text-purple-800',
      'menacing': 'bg-red-200 text-red-900',
      'powerful': 'bg-indigo-100 text-indigo-800',
    };
    return colors[emotion] || colors['neutral'];
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <RefreshCw className="w-6 h-6 text-gray-400 animate-spin" />
          </div>
          <p className="text-gray-500">Loading script editor...</p>
        </div>
      </div>
    );
  }

  if (error || !scriptData) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <h2 className="text-xl font-semibold text-gray-900 mb-2">Script not found</h2>
          <p className="text-gray-500 mb-4">The script you're looking for doesn't exist or couldn't be loaded.</p>
          <Link href="/">
            <Button>
              <ArrowLeft className="w-4 h-4 mr-2" />
              Back to Home
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white shadow-sm border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            <div className="flex items-center space-x-4">
              <Link href="/">
                <Button variant="ghost" size="sm">
                  <ArrowLeft className="w-4 h-4 mr-2" />
                  Back
                </Button>
              </Link>
              <div>
                <h1 className="text-xl font-semibold text-gray-900">Script Editor</h1>
                <p className="text-sm text-gray-500">{scriptData.fileName}</p>
              </div>
            </div>
            <div className="flex items-center space-x-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => queryClient.invalidateQueries({ queryKey: [`/api/script/${fileId}`] })}
              >
                <RefreshCw className="w-4 h-4 mr-2" />
                Refresh
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowSpeakerList(!showSpeakerList)}
              >
                <Users className="w-4 h-4 mr-2" />
                Speakers ({uniqueSpeakers.length})
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowOCRPanel(true)}
                className="text-blue-600 border-blue-300 hover:bg-blue-50"
              >
                <FileText className="w-4 h-4 mr-2" />
                OCR Text Detection
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowAnalysisPanel(true)}
                className="text-purple-600 border-purple-300 hover:bg-purple-50"
              >
                <Brain className="w-4 h-4 mr-2" />
                AI Analysis
              </Button>
              <Button size="sm">
                <Save className="w-4 h-4 mr-2" />
                Save All
              </Button>
            </div>
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* Speaker List Panel */}
        {showSpeakerList && (
          <Card className="mb-6">
            <CardHeader>
              <CardTitle className="text-lg flex items-center space-x-2">
                <Users className="w-5 h-5" />
                <span>Speaker Management</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {uniqueSpeakers.map((speaker, index) => {
                  const speakerSegments = scriptData?.segments.filter(s => s.speaker === speaker) || [];
                  
                  return (
                    <div key={speaker} className="border rounded-lg p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <Badge variant="outline">{speaker}</Badge>
                        <span className="text-xs text-gray-500">
                          {speakerSegments.length} segment{speakerSegments.length !== 1 ? 's' : ''}
                        </span>
                      </div>
                      
                      {/* Speaker Thumbnail if available */}
                      {fileData?.thumbnailMap?.[speaker] && (
                        <div className="flex justify-center">
                          <img
                            src={`/${fileData.thumbnailMap[speaker]}`}
                            alt={`${speaker} thumbnail`}
                            className="w-16 h-16 rounded-full object-cover border"
                            onError={(e) => {
                              e.currentTarget.style.display = 'none';
                            }}
                          />
                        </div>
                      )}
                      
                      {/* Speaker Name Editor */}
                      <div className="space-y-2">
                        <label className="text-xs text-gray-500">Display Name:</label>
                        <Input
                          value={speaker || ''}
                          onChange={(e) => {
                            // Update all segments with this speaker
                            const updatedSegments = scriptData!.segments.map(segment =>
                              segment.speaker === speaker 
                                ? { ...segment, speaker: e.target.value }
                                : segment
                            );
                            updateMutation.mutate(updatedSegments);
                          }}
                          className="text-sm"
                          placeholder="Speaker name"
                        />
                      </div>
                      
                      {/* Speaker Stats */}
                      <div className="text-xs text-gray-500 space-y-1">
                        <div>
                          Total time: {formatTime(
                            speakerSegments.reduce((acc, seg) => acc + (seg.endTime - seg.startTime), 0)
                          )}
                        </div>
                        <div>
                          First appears: {speakerSegments.length > 0 ? formatTime(speakerSegments[0].startTime) : 'N/A'}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
              
              <div className="mt-4 pt-4 border-t flex justify-end">
                <Button variant="outline" onClick={() => setShowSpeakerList(false)}>
                  Close Speaker List
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Video Player Section */}
          <div className="space-y-4">
            <Card>
              <CardContent className="p-0">
                <div className="relative">
                  <video
                    ref={videoRef}
                    className="w-full rounded-t-lg"
                    poster="/api/placeholder/640/360"
                    preload="metadata"
                    controls={false}
                    width="100%"
                    onLoadedMetadata={() => {
                      const video = videoRef.current;
                      if (video) {
                        setDuration(video.duration);
                        console.log('Video metadata loaded. Duration:', video.duration);
                      }
                    }}
                    onError={(e) => {
                      console.error('Video load error:', e);
                      console.log('Available data:', { 
                        scriptFileName: scriptData?.fileName, 
                        fileData: fileData,
                        s3Url: fileData?.s3Url 
                      });
                    }}
                  >
                    {/* Use correct file source from fileData */}
                    {fileData?.s3Url && <source src={fileData.s3Url} type="video/mp4" />}
                    {fileData?.fileName && !fileData?.s3Url && (
                      <source src={`/uploads/${encodeURIComponent(fileData.fileName)}`} type="video/mp4" />
                    )}
                    Your browser does not support the video tag.
                  </video>
                  
                  {/* Video Controls Overlay */}
                  <div className="absolute bottom-0 left-0 right-0 bg-black bg-opacity-75 text-white p-4 rounded-b-lg">
                    {/* Progress Bar */}
                    <div className="mb-3">
                      <Slider
                        value={[currentTime]}
                        max={duration || scriptData.totalDuration}
                        step={0.1}
                        onValueChange={handleSeek}
                        className="cursor-pointer"
                      />
                      <div className="flex justify-between text-xs mt-1">
                        <span>{formatTime(currentTime)}</span>
                        <span>{formatTime(duration || scriptData.totalDuration)}</span>
                      </div>
                    </div>

                    {/* Control Buttons */}
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => jumpToTime(Math.max(0, currentTime - 10))}
                          className="text-white hover:bg-white/20"
                        >
                          <SkipBack className="w-4 h-4" />
                        </Button>
                        
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={togglePlayPause}
                          className="text-white hover:bg-white/20"
                        >
                          {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
                        </Button>
                        
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => jumpToTime(Math.min(duration || scriptData.totalDuration, currentTime + 10))}
                          className="text-white hover:bg-white/20"
                        >
                          <SkipForward className="w-4 h-4" />
                        </Button>
                      </div>

                      <div className="flex items-center space-x-4">
                        {/* Volume Control */}
                        <div className="flex items-center space-x-2">
                          <Volume2 className="w-4 h-4" />
                          <Slider
                            value={[volume]}
                            max={1}
                            step={0.1}
                            onValueChange={handleVolumeChange}
                            className="w-20"
                          />
                        </div>

                        {/* Playback Speed */}
                        <div className="flex items-center space-x-1">
                          {[0.5, 1, 1.5, 2].map(rate => (
                            <Button
                              key={rate}
                              variant="ghost"
                              size="sm"
                              onClick={() => changePlaybackRate(rate)}
                              className={`text-white hover:bg-white/20 text-xs ${
                                playbackRate === rate ? 'bg-white/30' : ''
                              }`}
                            >
                              {rate}x
                            </Button>
                          ))}
                        </div>

                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => videoRef.current?.requestFullscreen()}
                          className="text-white hover:bg-white/20"
                        >
                          <Maximize className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Emotion-Tagged Thumbnails */}
            <Card>
              <CardHeader>
                <h3 className="font-medium">Emotion-Tagged Scene Preview</h3>
                <p className="text-sm text-gray-500">Click thumbnails to jump to scenes</p>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 gap-3 max-h-[600px] overflow-y-auto">
                  {scriptData.segments.map((segment, index) => (
                    <EmotionThumbnail
                      key={segment.id}
                      segment={{
                        start: segment.startTime,
                        end: segment.endTime,
                        text: segment.text,
                        emotion: segment.emotion,
                        speaker: segment.speaker,
                        thumbnail: segment.thumbnail
                      }}
                      onClick={() => jumpToSegment(index)}
                      isActive={index === currentSegmentIndex}
                    />
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Script Editor Section */}
          <div className="space-y-4">
            <Card>
              <CardHeader>
                <div className="flex justify-between items-center">
                  <h3 className="font-medium">Audio Description Script</h3>
                  <div className="text-sm text-gray-500">
                    {scriptData.segments.length} segments • {formatTime(scriptData.totalDuration)}
                  </div>
                </div>
              </CardHeader>
              <CardContent 
                ref={scriptContainerRef}
                className="space-y-4 max-h-[600px] overflow-y-auto"
              >
                <div className="mb-4 flex items-center justify-between">
                  <Button 
                    size="sm" 
                    variant="outline" 
                    onClick={() => setAutoScroll(!autoScroll)}
                    className={autoScroll ? 'bg-blue-50 border-blue-300' : ''}
                  >
                    Auto-scroll: {autoScroll ? 'ON' : 'OFF'}
                  </Button>
                  <div className="text-sm text-gray-500">
                    Active segment: {currentSegmentIndex + 1} of {scriptData.segments.length}
                  </div>
                </div>
                
                {scriptData.segments.map((segment, index) => {
                  const renderSegment = (
                    <div
                      key={segment.id}
                      data-segment-index={index}
                      className={`border rounded-lg p-4 transition-all ${
                        index === currentSegmentIndex 
                          ? 'border-blue-500 bg-blue-50 shadow-md ring-2 ring-blue-200' 
                          : 'border-gray-200 hover:border-gray-300'
                      }`}
                    >
                    {/* Segment Header with Thumbnail */}
                    {/* Visual separation: Dialog vs AD segments */}
                    <div className={`flex items-start justify-between mb-3 ${
                      segment.text ? 'border-l-4 border-l-blue-500 pl-3' : 'border-l-4 border-l-purple-500 pl-3'
                    }`}>
                      <div className="flex items-start space-x-3">
                        {/* Emotion Thumbnail for video segments */}
                        {segment.thumbnail && (
                          <div className="flex-shrink-0">
                            <img
                              src={`/thumbnails/${segment.thumbnail}`}
                              alt={`${segment.emotion} emotion thumbnail`}
                              className="w-20 h-15 object-cover rounded cursor-pointer hover:shadow-lg transition-shadow border"
                              onClick={() => jumpToSegment(index)}
                              onError={(e) => {
                                console.log('Thumbnail load error:', e.currentTarget.src);
                                e.currentTarget.style.display = 'none';
                              }}
                            />
                          </div>
                        )}
                        
                        <div className="flex flex-col space-y-2">
                          <div className="flex items-center space-x-3">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => jumpToSegment(index)}
                              className="text-blue-600 hover:text-blue-800 hover:bg-blue-50"
                            >
                              <Play className="w-3 h-3 mr-1" />
                              Go to {formatTime(segment.startTime)}
                            </Button>
                            
                            {/* Segment type indicator */}
                            <Badge 
                              variant={segment.type === 'dialog' ? "default" : segment.type === 'ocr' ? "secondary" : "secondary"}
                              className={
                                segment.type === 'dialog' ? "bg-blue-100 text-blue-800" :
                                segment.type === 'ocr' ? "bg-green-100 text-green-800" :
                                "bg-purple-100 text-purple-800"
                              }
                            >
                              {segment.type === 'dialog' ? "📢 Dialog" : 
                               segment.type === 'ocr' ? "📝 Text On Screen" : 
                               "🎭 Audio Description"}
                            </Badge>
                            
                            {/* Enhanced Emotion Tag with Edit Capability */}
                            <EmotionTag
                              emotion={segment.emotion}
                              onEmotionChange={(newEmotion) => handleEmotionChange(segment.id, newEmotion)}
                              editable={true}
                            />
                            
                            {segment.speaker && (
                              <div className="relative group">
                                <select
                                  value={segment.speaker}
                                  onChange={(e) => handleSpeakerChange(segment.id, e.target.value)}
                                  className="appearance-none bg-gray-100 text-xs px-2 py-1 rounded border-0 outline-none hover:bg-gray-200 focus:bg-white focus:ring-2 focus:ring-blue-500"
                                >
                                  <option value="SPEAKER_1">👤 Speaker 1</option>
                                  <option value="SPEAKER_2">👥 Speaker 2</option>
                                  <option value="SPEAKER_3">🎭 Speaker 3</option>
                                  <option value="Walter White">🧪 Walter White</option>
                                  <option value="Skyler White">👩 Skyler White</option>
                                  <option value="Narrator">📢 Narrator</option>
                                </select>
                              </div>
                            )}
                            
                            {/* Voice Model Dropdown for AD segments */}
                            {!segment.text && (
                              <div className="relative group">
                                <select
                                  className="appearance-none bg-purple-100 text-xs px-2 py-1 rounded border-0 outline-none hover:bg-purple-200 focus:bg-white focus:ring-2 focus:ring-purple-500"
                                  title="Voice Style for Audio Description"
                                >
                                  <option value="female-calm">🎤 Female (Calm)</option>
                                  <option value="male-narrator">🎙️ Male (Narrator)</option>
                                  <option value="energetic-young">⚡ Energetic (Young)</option>
                                  <option value="professional">💼 Professional</option>
                                </select>
                              </div>
                            )}
                            {index === currentSegmentIndex && (
                              <Badge variant="default" className="bg-blue-600 animate-pulse">
                                ▶ Active
                              </Badge>
                            )}
                          </div>
                          <span className="text-xs text-gray-400">
                            {formatTime(segment.startTime)} - {formatTime(segment.endTime)}
                          </span>
                        </div>
                      </div>
                      {/* Only show edit controls for AD segments (description-only), not dialog segments */}
                      {!segment.text && (
                        <div className="flex items-center space-x-2">
                          {editingSegments.has(segment.id) ? (
                            <>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => handleSave(segment.id)}
                                className="text-green-600 hover:text-green-700"
                              >
                                <Check className="w-4 h-4" />
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => handleCancel(segment.id)}
                                className="text-gray-400 hover:text-gray-600"
                              >
                                <X className="w-4 h-4" />
                              </Button>
                            </>
                          ) : (
                            <>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => handleEdit(segment.id, segment.description)}
                                className="text-gray-400 hover:text-blue-600"
                                title="Edit Audio Description"
                              >
                                <Edit3 className="w-4 h-4" />
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => regenerateWithAI(segment.id, index)}
                                disabled={regenerateMutation.isPending}
                                className="text-gray-400 hover:text-purple-600"
                                title="Quick Rewrite"
                              >
                                {regenerateMutation.isPending ? (
                                  <RefreshCw className="w-4 h-4 animate-spin" />
                                ) : (
                                  <RotateCcw className="w-4 h-4" />
                                )}
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => openAISuggestions(segment)}
                                className="text-gray-400 hover:text-purple-600"
                                title="AI Suggestions"
                              >
                                <Wand2 className="w-4 h-4" />
                              </Button>
                            </>
                          )}
                        </div>
                      )}

                    </div>

                    {/* Dialog Text (Read-only) */}
                    {segment.text && (
                      <div className="mb-3 bg-blue-50 p-3 rounded border border-blue-200">
                        <p className="text-sm text-blue-800 font-medium mb-1">Dialog:</p>
                        <p className="text-sm text-blue-700 italic">"{segment.text}"</p>
                      </div>
                    )}

                    {/* Audio Description (Editable only for AD segments) */}
                    {!segment.text && (
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <p className="text-sm text-purple-600 font-medium">Audio Description:</p>
                          {!editingSegments.has(segment.id) && (
                            <TimingValidator
                              description={segment.description}
                              availableTime={getAvailableTimeForSegment(index)}
                            />
                          )}
                        </div>
                        
                        {/* Add AI AD Button for empty gap segments */}
                        {segment.canAddAI && !segment.description && (
                          <div className="flex items-center justify-center py-6 border-2 border-dashed border-purple-300 rounded-lg bg-purple-50">
                            <div className="flex space-x-3">
                              <Button
                                onClick={() => addAIMutation.mutate(segment.id as string)}
                                disabled={addAIMutation.isPending}
                                className="bg-purple-600 hover:bg-purple-700 text-white"
                              >
                                {addAIMutation.isPending ? (
                                  <>
                                    <RefreshCw className="w-4 h-4 mr-2 animate-spin" />
                                    Generating AI AD...
                                  </>
                                ) : (
                                  <>
                                    <RotateCcw className="w-4 h-4 mr-2" />
                                    Quick Generate
                                  </>
                                )}
                              </Button>
                              <Button
                                onClick={() => openAISuggestions(segment)}
                                variant="outline"
                                className="border-purple-300 text-purple-700 hover:bg-purple-50"
                              >
                                <Wand2 className="w-4 h-4 mr-2" />
                                AI Suggestions
                              </Button>
                            </div>
                          </div>
                        )}
                        
                        {/* Show existing description or editing area */}
                        {(segment.description || editingSegments.has(segment.id)) && (
                          <>
                            {editingSegments.has(segment.id) ? (
                              <div className="space-y-3">
                                <Textarea
                                  value={segmentTexts[segment.id] || segment.description}
                                  onChange={(e) => setSegmentTexts(prev => ({ ...prev, [segment.id]: e.target.value }))}
                                  className="min-h-[100px] resize-none"
                                  placeholder="Enter audio description..."
                                />
                                
                                {/* Live Timing Validation During Editing */}
                                <TimingValidator
                                  description={segmentTexts[segment.id] || segment.description}
                                  availableTime={getAvailableTimeForSegment(index)}
                                  onAutoTruncate={() => autoTruncateDescription(segment.id)}
                                />
                              </div>
                            ) : (
                              <p className="text-sm text-gray-700 leading-relaxed bg-purple-50 p-3 rounded border border-purple-200">
                                {segment.description}
                              </p>
                            )}
                          </>
                        )}
                      </div>
                    )}
                    </div>
                  );

                  const elements = [renderSegment];
                  
                  // Add Audio Description gap after dialog segments
                  if (segment.text && index < scriptData.segments.length - 1) {
                    const nextSegment = scriptData.segments[index + 1];
                    const gapDuration = nextSegment.startTime - segment.endTime;
                    
                    // Only show gap if there's enough time (2+ seconds) and next segment exists
                    if (gapDuration >= 2) {
                      elements.push(
                        <div
                          key={`gap-after-${segment.id}`}
                          className="border-2 border-dashed border-purple-300 rounded-lg p-4 bg-purple-50/50 mb-4"
                        >
                          <div className="flex items-center justify-between mb-3">
                            <div className="flex items-center space-x-2">
                              <Badge variant="outline" className="bg-purple-100 text-purple-700">
                                🎭 Audio Description Gap
                              </Badge>
                              <span className="text-xs text-gray-500">
                                {formatTime(segment.endTime)} - {formatTime(nextSegment.startTime)} 
                                ({gapDuration.toFixed(1)}s available)
                              </span>
                            </div>
                          </div>
                          
                          <div className="space-y-3">
                            <Textarea
                              placeholder="Add audio description here for visual elements, actions, or scene details..."
                              className="min-h-[80px] bg-white border-purple-200 focus:border-purple-400"
                              rows={3}
                            />
                            
                            <div className="flex items-center justify-between">
                              <div className="text-xs text-gray-500">
                                Timing: Max {Math.floor(gapDuration * 2.8)} words or {Math.floor(gapDuration * 18)} characters
                              </div>
                              
                              <div className="space-x-2">
                                <Button size="sm" variant="outline" className="text-purple-600 border-purple-300">
                                  <Check className="w-3 h-3 mr-1" />
                                  Save AD
                                </Button>
                                <Button size="sm" variant="ghost" className="text-gray-500">
                                  Skip Gap
                                </Button>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    }
                  }
                  
                  return elements;
                })}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>

      {/* AI Suggestions Panel */}
      {showAISuggestions && selectedSegmentForAI && (
        <AISuggestionPanel
          segmentId={selectedSegmentForAI.id}
          currentDescription={selectedSegmentForAI.description}
          availableTime={selectedSegmentForAI.duration || (selectedSegmentForAI.endTime - selectedSegmentForAI.startTime)}
          gapStart={selectedSegmentForAI.startTime}
          gapEnd={selectedSegmentForAI.endTime}
          previousSegment={getSegmentContext(selectedSegmentForAI, scriptData!.segments.findIndex(s => s.id === selectedSegmentForAI.id)).previousSegment}
          nextSegment={getSegmentContext(selectedSegmentForAI, scriptData!.segments.findIndex(s => s.id === selectedSegmentForAI.id)).nextSegment}
          onSuggestionSelect={handleAISuggestionSelect}
          onClose={() => {
            setShowAISuggestions(false);
            setSelectedSegmentForAI(null);
          }}
        />
      )}

      {/* OCR Detection Panel */}
      {showOCRPanel && (
        <OCRDetectionPanel
          fileId={fileId}
          onClose={() => setShowOCRPanel(false)}
          onSegmentsGenerated={handleOCRSegmentsGenerated}
        />
      )}

      {/* Transcript Analysis Panel */}
      {showAnalysisPanel && (
        <TranscriptAnalysisPanel
          fileId={fileId}
          onClose={() => setShowAnalysisPanel(false)}
          onAnalysisComplete={(analysis) => {
            // Refresh script data to potentially incorporate analysis insights
            queryClient.invalidateQueries({ queryKey: [`/api/script/${fileId}`] });
            toast({
              title: "Analysis Complete",
              description: "Scene context and speaker insights have been generated.",
            });
          }}
        />
      )}
    </div>
  );
}