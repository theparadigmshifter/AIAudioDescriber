import { useState, useRef, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { 
  Play, 
  Pause, 
  SkipBack, 
  SkipForward, 
  Volume2, 
  Settings,
  Eye,
  FileText,
  Zap,
  AlertTriangle,
  CheckCircle2,
  Loader2
} from "lucide-react";

interface VideoSegment {
  id: number;
  startTime: number;
  endTime: number;
  text: string;
  emotion: string;
  description?: string;
  thumbnail?: string;
  speaker?: string;
  isActive?: boolean;
}

interface VideoGap {
  startTime: number;
  endTime: number;
  duration: number;
  type: 'natural' | 'extended';
}

interface EnhancedVideoSyncProps {
  videoSrc: string;
  segments: VideoSegment[];
  gaps: VideoGap[];
  onSegmentClick: (segment: VideoSegment) => void;
  onEmotionUpdate: (segmentId: number, emotion: string) => void;
  onDescriptionUpdate: (gapIndex: number, description: string) => void;
}

const emotionColors = {
  happy: 'bg-yellow-100 text-yellow-800 border-yellow-300',
  sad: 'bg-blue-100 text-blue-800 border-blue-300',
  angry: 'bg-red-100 text-red-800 border-red-300',
  surprised: 'bg-purple-100 text-purple-800 border-purple-300',
  fearful: 'bg-gray-100 text-gray-800 border-gray-300',
  disgusted: 'bg-green-100 text-green-800 border-green-300',
  neutral: 'bg-gray-50 text-gray-600 border-gray-200',
  intense: 'bg-orange-100 text-orange-800 border-orange-300',
  calm: 'bg-green-50 text-green-700 border-green-200'
};

export function EnhancedVideoSync({ 
  videoSrc, 
  segments, 
  gaps, 
  onSegmentClick, 
  onEmotionUpdate,
  onDescriptionUpdate 
}: EnhancedVideoSyncProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [activeSegmentId, setActiveSegmentId] = useState<number | null>(null);
  const [showTimeline, setShowTimeline] = useState(true);
  const [isGeneratingADs, setIsGeneratingADs] = useState(false);
  const [adGenerationProgress, setAdGenerationProgress] = useState(0);

  // Update current time and active segment
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const handleTimeUpdate = () => {
      const time = video.currentTime;
      setCurrentTime(time);

      // Find active segment
      const active = segments.find(seg => 
        time >= seg.startTime && time <= seg.endTime
      );
      
      if (active && active.id !== activeSegmentId) {
        setActiveSegmentId(active.id);
        // Auto-scroll to active segment in script panel
        const element = document.getElementById(`segment-${active.id}`);
        element?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    };

    const handleLoadedMetadata = () => {
      setDuration(video.duration);
    };

    video.addEventListener('timeupdate', handleTimeUpdate);
    video.addEventListener('loadedmetadata', handleLoadedMetadata);

    return () => {
      video.removeEventListener('timeupdate', handleTimeUpdate);
      video.removeEventListener('loadedmetadata', handleLoadedMetadata);
    };
  }, [segments, activeSegmentId]);

  const togglePlayPause = () => {
    const video = videoRef.current;
    if (!video) return;

    if (isPlaying) {
      video.pause();
    } else {
      video.play();
    }
    setIsPlaying(!isPlaying);
  };

  const handleSeek = (time: number) => {
    const video = videoRef.current;
    if (!video) return;
    
    video.currentTime = time;
    setCurrentTime(time);
  };

  const jumpToSegment = (segment: VideoSegment) => {
    handleSeek(segment.startTime);
    onSegmentClick(segment);
  };

  const handleVolumeChange = (newVolume: number) => {
    const video = videoRef.current;
    if (!video) return;
    
    video.volume = newVolume;
    setVolume(newVolume);
  };

  const handlePlaybackRateChange = (rate: string) => {
    const video = videoRef.current;
    if (!video) return;
    
    const newRate = parseFloat(rate);
    video.playbackRate = newRate;
    setPlaybackRate(newRate);
  };

  const formatTime = (time: number) => {
    const minutes = Math.floor(time / 60);
    const seconds = Math.floor(time % 60);
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
  };

  const generateAudioDescriptions = async () => {
    setIsGeneratingADs(true);
    setAdGenerationProgress(0);

    try {
      // Prepare gaps data for AI generation
      const gapsWithContext = gaps.map((gap, index) => {
        const precedingSegment = segments.find(s => s.endTime <= gap.startTime);
        const followingSegment = segments.find(s => s.startTime >= gap.endTime);
        
        return {
          startTime: gap.startTime,
          endTime: gap.endTime,
          duration: gap.duration,
          precedingEmotion: precedingSegment?.emotion,
          followingEmotion: followingSegment?.emotion,
          sceneContext: `Video scene at ${formatTime(gap.startTime)}`
        };
      });

      // Simulate progress updates
      const progressInterval = setInterval(() => {
        setAdGenerationProgress(prev => Math.min(prev + 10, 90));
      }, 200);

      const response = await fetch('/api/generateAD', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gaps: gapsWithContext,
          style: 'concise'
        })
      });

      clearInterval(progressInterval);
      setAdGenerationProgress(100);

      if (response.ok) {
        const result = await response.json();
        // Update gaps with generated descriptions
        result.audioDescriptions.forEach((ad: any, index: number) => {
          onDescriptionUpdate(index, ad.text);
        });
      }
    } catch (error) {
      console.error('Failed to generate audio descriptions:', error);
    } finally {
      setIsGeneratingADs(false);
      setTimeout(() => setAdGenerationProgress(0), 1000);
    }
  };

  return (
    <div className="space-y-4">
      {/* Video Player */}
      <Card>
        <CardContent className="p-6">
          <video
            ref={videoRef}
            src={videoSrc}
            className="w-full rounded-lg"
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
          />

          {/* Video Controls */}
          <div className="mt-4 space-y-4">
            {/* Progress Bar */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-sm text-gray-500">
                <span>{formatTime(currentTime)}</span>
                <span>{formatTime(duration)}</span>
              </div>
              <div 
                className="relative h-2 bg-gray-200 rounded-full cursor-pointer"
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const pos = (e.clientX - rect.left) / rect.width;
                  handleSeek(pos * duration);
                }}
              >
                <div 
                  className="absolute h-full bg-blue-500 rounded-full"
                  style={{ width: `${(currentTime / duration) * 100}%` }}
                />
                
                {/* Segment Markers */}
                {segments.map(segment => (
                  <div
                    key={segment.id}
                    className={`absolute top-0 h-full w-1 ${
                      segment.id === activeSegmentId ? 'bg-yellow-400' : 'bg-gray-400'
                    }`}
                    style={{ left: `${(segment.startTime / duration) * 100}%` }}
                    title={`${segment.emotion}: ${segment.text.substring(0, 30)}...`}
                  />
                ))}
                
                {/* Gap Markers */}
                {gaps.map((gap, index) => (
                  <div
                    key={index}
                    className="absolute top-0 h-full bg-green-300 opacity-50"
                    style={{ 
                      left: `${(gap.startTime / duration) * 100}%`,
                      width: `${((gap.endTime - gap.startTime) / duration) * 100}%`
                    }}
                    title={`AD Gap: ${gap.duration.toFixed(1)}s`}
                  />
                ))}
              </div>
            </div>

            {/* Control Buttons */}
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleSeek(Math.max(0, currentTime - 10))}
                >
                  <SkipBack className="w-4 h-4" />
                </Button>
                
                <Button
                  variant="outline"
                  size="sm"
                  onClick={togglePlayPause}
                >
                  {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                </Button>
                
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleSeek(Math.min(duration, currentTime + 10))}
                >
                  <SkipForward className="w-4 h-4" />
                </Button>
              </div>

              <div className="flex items-center space-x-4">
                {/* Volume Control */}
                <div className="flex items-center space-x-2">
                  <Volume2 className="w-4 h-4" />
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.1"
                    value={volume}
                    onChange={(e) => handleVolumeChange(parseFloat(e.target.value))}
                    className="w-20"
                  />
                </div>

                {/* Playback Speed */}
                <Select value={playbackRate.toString()} onValueChange={handlePlaybackRateChange}>
                  <SelectTrigger className="w-20">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="0.5">0.5x</SelectItem>
                    <SelectItem value="0.75">0.75x</SelectItem>
                    <SelectItem value="1">1x</SelectItem>
                    <SelectItem value="1.25">1.25x</SelectItem>
                    <SelectItem value="1.5">1.5x</SelectItem>
                    <SelectItem value="2">2x</SelectItem>
                  </SelectContent>
                </Select>

                {/* Timeline Toggle */}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowTimeline(!showTimeline)}
                >
                  <Eye className="w-4 h-4" />
                </Button>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* AI Audio Description Generation */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center space-x-2">
            <Zap className="w-5 h-5" />
            <span>AI Audio Description Generator</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-600">
                  Generate professional audio descriptions for {gaps.length} detected gaps
                </p>
                <p className="text-xs text-gray-500">
                  Total gap time: {gaps.reduce((sum, gap) => sum + gap.duration, 0).toFixed(1)}s
                </p>
              </div>
              <Button 
                onClick={generateAudioDescriptions}
                disabled={isGeneratingADs || gaps.length === 0}
                className="flex items-center space-x-2"
              >
                {isGeneratingADs ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FileText className="w-4 h-4" />
                )}
                <span>{isGeneratingADs ? 'Generating...' : 'Generate AD'}</span>
              </Button>
            </div>

            {isGeneratingADs && (
              <div className="space-y-2">
                <Progress value={adGenerationProgress} className="w-full" />
                <p className="text-sm text-gray-500">
                  Processing gaps with GPT-4o... {adGenerationProgress}%
                </p>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Interactive Timeline */}
      {showTimeline && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between">
              <span>Interactive Timeline</span>
              <Badge variant="outline">
                {segments.length} segments • {gaps.length} gaps
              </Badge>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {segments.map((segment) => (
                <div
                  key={segment.id}
                  id={`segment-${segment.id}`}
                  className={`p-3 rounded-lg border transition-all cursor-pointer ${
                    segment.id === activeSegmentId 
                      ? 'border-blue-500 bg-blue-50' 
                      : 'border-gray-200 hover:border-gray-300'
                  }`}
                  onClick={() => jumpToSegment(segment)}
                >
                  <div className="flex items-start space-x-3">
                    {/* Thumbnail */}
                    {segment.thumbnail && (
                      <img
                        src={segment.thumbnail}
                        alt={`Scene at ${formatTime(segment.startTime)}`}
                        className="w-16 h-12 rounded object-cover"
                      />
                    )}
                    
                    <div className="flex-1 space-y-2">
                      {/* Header */}
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-2">
                          <Badge className={emotionColors[segment.emotion as keyof typeof emotionColors] || emotionColors.neutral}>
                            {segment.emotion}
                          </Badge>
                          <span className="text-sm text-gray-500">
                            {formatTime(segment.startTime)} - {formatTime(segment.endTime)}
                          </span>
                          {segment.speaker && (
                            <Badge variant="outline" className="text-xs">
                              {segment.speaker}
                            </Badge>
                          )}
                        </div>
                        
                        {segment.id === activeSegmentId && (
                          <Badge className="bg-blue-100 text-blue-800">
                            Active
                          </Badge>
                        )}
                      </div>
                      
                      {/* Text Content */}
                      <p className="text-sm">{segment.text}</p>
                      
                      {/* Audio Description */}
                      {segment.description && (
                        <div className="mt-2 p-2 bg-green-50 border border-green-200 rounded">
                          <p className="text-sm text-green-800">
                            <strong>AD:</strong> {segment.description}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}