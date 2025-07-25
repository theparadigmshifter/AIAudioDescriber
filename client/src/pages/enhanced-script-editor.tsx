import { useState, useEffect, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useParams, Link } from "wouter";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Slider } from "@/components/ui/slider";
import { ArrowLeft, Play, Pause, SkipBack, SkipForward, Save, RefreshCw, Edit3, Check, X, Volume2, Maximize, RotateCcw } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";

interface ScriptSegment {
  id: number;
  startTime: number;
  endTime: number;
  text: string;
  emotion: string;
  description: string;
  isEditing: boolean;
}

interface ScriptData {
  fileId: number;
  fileName: string;
  segments: ScriptSegment[];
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

  const { data: scriptData, isLoading, error } = useQuery<ScriptData>({
    queryKey: [`/api/script/${fileId}`],
    enabled: fileId > 0,
  });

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

  // Update current segment based on video time
  useEffect(() => {
    if (!scriptData?.segments) return;
    
    const segmentIndex = scriptData.segments.findIndex(segment => 
      currentTime >= segment.startTime && currentTime < segment.endTime
    );
    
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

  const regenerateMutation = useMutation({
    mutationFn: async (segmentId: number) => {
      return await apiRequest('POST', `/api/script/${fileId}/regenerate/${segmentId}`);
    },
    onSuccess: () => {
      toast({
        title: "Description regenerated",
        description: "AI has generated a new description for this segment.",
      });
      queryClient.invalidateQueries({ queryKey: [`/api/script/${fileId}`] });
    },
    onError: (error: Error) => {
      toast({
        title: "Regeneration failed",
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
    setEditingSegments(prev => new Set([...prev, segmentId]));
    setSegmentTexts(prev => ({ ...prev, [segmentId]: currentDescription }));
  };

  const handleSave = (segmentId: number) => {
    if (!scriptData) return;
    
    const newDescription = segmentTexts[segmentId];
    const updatedSegments = scriptData.segments.map(segment =>
      segment.id === segmentId ? { ...segment, description: newDescription } : segment
    );
    
    updateMutation.mutate(updatedSegments);
    setEditingSegments(prev => {
      const next = new Set([...prev]);
      next.delete(segmentId);
      return next;
    });
  };

  const handleCancel = (segmentId: number) => {
    setEditingSegments(prev => {
      const next = new Set([...prev]);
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
              <Button size="sm">
                <Save className="w-4 h-4 mr-2" />
                Save All
              </Button>
            </div>
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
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
                  >
                    <source src="/api/placeholder/video" type="video/mp4" />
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

            {/* Timeline Overview */}
            <Card>
              <CardHeader>
                <h3 className="font-medium">Timeline Overview</h3>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {scriptData.segments.map((segment, index) => (
                    <div
                      key={segment.id}
                      className={`flex items-center justify-between p-2 rounded cursor-pointer transition-colors ${
                        index === currentSegmentIndex ? 'bg-blue-100 border-l-4 border-blue-500' : 'bg-gray-50 hover:bg-gray-100'
                      }`}
                      onClick={() => jumpToSegment(index)}
                    >
                      <div className="flex items-center space-x-3">
                        <span className="text-sm text-gray-500 w-16">
                          {formatTime(segment.startTime)} - {formatTime(segment.endTime)}
                        </span>
                        <Badge variant="outline" className={getEmotionColor(segment.emotion)}>
                          {segment.emotion}
                        </Badge>
                      </div>
                      <div className="text-sm text-gray-600 truncate max-w-xs">
                        {segment.text}
                      </div>
                    </div>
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
              <CardContent className="space-y-4 max-h-[600px] overflow-y-auto">
                {scriptData.segments.map((segment, index) => (
                  <div
                    key={segment.id}
                    className={`border rounded-lg p-4 transition-all ${
                      index === currentSegmentIndex ? 'border-blue-500 bg-blue-50' : 'border-gray-200'
                    }`}
                  >
                    {/* Segment Header */}
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center space-x-3">
                        <span 
                          className="text-sm text-gray-500 cursor-pointer hover:text-blue-600"
                          onClick={() => jumpToSegment(index)}
                        >
                          {formatTime(segment.startTime)} - {formatTime(segment.endTime)}
                        </span>
                        <Badge variant="outline" className={getEmotionColor(segment.emotion)}>
                          {segment.emotion}
                        </Badge>
                      </div>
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
                            >
                              <Edit3 className="w-4 h-4" />
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => regenerateMutation.mutate(segment.id)}
                              disabled={regenerateMutation.isPending}
                              className="text-gray-400 hover:text-purple-600"
                            >
                              <RotateCcw className="w-4 h-4" />
                            </Button>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Original Text */}
                    <div className="mb-3">
                      <p className="text-sm text-gray-600 italic">"{segment.text}"</p>
                    </div>

                    {/* Description */}
                    <div>
                      {editingSegments.has(segment.id) ? (
                        <Textarea
                          value={segmentTexts[segment.id] || segment.description}
                          onChange={(e) => setSegmentTexts(prev => ({ ...prev, [segment.id]: e.target.value }))}
                          className="min-h-[100px] resize-none"
                          placeholder="Enter audio description..."
                        />
                      ) : (
                        <p className="text-gray-900 leading-relaxed">{segment.description}</p>
                      )}
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}