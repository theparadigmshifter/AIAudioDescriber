import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { maxCharsForGap } from "@shared/timing";
import { 
  Clock, 
  Volume2, 
  VolumeX, 
  Eye, 
  Edit3, 
  Save, 
  X, 
  AlertTriangle,
  CheckCircle2,
  RefreshCw
} from "lucide-react";

interface TimelineSegment {
  id: number;
  startTime: number;
  endTime: number;
  text: string;
  emotion: string;
  description?: string;
  thumbnail?: string;
  speaker?: string;
  warnings?: string[];
  isValid?: boolean;
}

interface TimelineGap {
  startTime: number;
  endTime: number;
  duration: number;
  type: 'natural' | 'extended';
  suggestedAD?: string;
  hasAD?: boolean;
}

interface EmotionTimelineProps {
  segments: TimelineSegment[];
  gaps: TimelineGap[];
  currentTime: number;
  duration: number;
  onSeek: (time: number) => void;
  onEmotionUpdate: (segmentId: number, emotion: string) => void;
  onDescriptionUpdate: (gapIndex: number, description: string) => void;
  onRetrySegment?: (segmentId: number) => void;
}

const emotionColors = {
  happy: 'bg-yellow-400',
  sad: 'bg-blue-400',
  angry: 'bg-red-400', 
  surprised: 'bg-purple-400',
  fearful: 'bg-gray-400',
  disgusted: 'bg-green-400',
  neutral: 'bg-gray-300',
  intense: 'bg-orange-400',
  calm: 'bg-green-300',
  excited: 'bg-pink-400',
  confused: 'bg-indigo-400'
};

const emotionOptions = Object.keys(emotionColors);

export function EmotionTimeline({
  segments,
  gaps,
  currentTime,
  duration,
  onSeek,
  onEmotionUpdate,
  onDescriptionUpdate,
  onRetrySegment
}: EmotionTimelineProps) {
  const [editingSegment, setEditingSegment] = useState<number | null>(null);
  const [editingEmotion, setEditingEmotion] = useState<string>('');
  const [editingGap, setEditingGap] = useState<number | null>(null);
  const [editingDescription, setEditingDescription] = useState<string>('');
  const [showWarnings, setShowWarnings] = useState(true);
  
  const formatTime = (time: number) => {
    const minutes = Math.floor(time / 60);
    const seconds = Math.floor(time % 60);
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
  };

  const getTimelinePosition = (time: number) => {
    return (time / duration) * 100;
  };

  const handleTimelineClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const pos = (e.clientX - rect.left) / rect.width;
    const clickTime = pos * duration;
    onSeek(clickTime);
  };

  const startEditingEmotion = (segment: TimelineSegment) => {
    setEditingSegment(segment.id);
    setEditingEmotion(segment.emotion);
  };

  const saveEmotionEdit = () => {
    if (editingSegment !== null) {
      onEmotionUpdate(editingSegment, editingEmotion);
      setEditingSegment(null);
    }
  };

  const startEditingDescription = (gapIndex: number, currentDescription?: string) => {
    setEditingGap(gapIndex);
    setEditingDescription(currentDescription || '');
  };

  const saveDescriptionEdit = () => {
    if (editingGap !== null) {
      onDescriptionUpdate(editingGap, editingDescription);
      setEditingGap(null);
    }
  };

  const getSegmentValidationColor = (segment: TimelineSegment) => {
    if (segment.warnings && segment.warnings.length > 0) {
      return segment.isValid ? 'border-yellow-400' : 'border-red-400';
    }
    return 'border-green-400';
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <Clock className="w-5 h-5" />
            <span>Interactive Timeline with Emotion Mapping</span>
          </div>
          <div className="flex items-center space-x-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowWarnings(!showWarnings)}
            >
              {showWarnings ? <Eye className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              {showWarnings ? 'Hide' : 'Show'} Warnings
            </Button>
            <Badge variant="outline">
              {segments.length} segments • {gaps.length} gaps
            </Badge>
          </div>
        </CardTitle>
      </CardHeader>
      
      <CardContent className="space-y-6">
        {/* Visual Timeline */}
        <div className="space-y-4">
          <div className="text-sm text-gray-600">
            Click on timeline to jump to specific time • Color intensity shows emotion strength
          </div>
          
          {/* Timeline Bar */}
          <div 
            className="relative h-12 bg-gray-100 rounded-lg cursor-pointer overflow-hidden"
            onClick={handleTimelineClick}
          >
            {/* Current Time Indicator */}
            <div 
              className="absolute top-0 w-0.5 h-full bg-blue-600 z-20"
              style={{ left: `${getTimelinePosition(currentTime)}%` }}
            >
              <div className="absolute -top-1 -left-2 w-4 h-4 bg-blue-600 rounded-full"></div>
            </div>
            
            {/* Emotion Segments */}
            {segments.map((segment) => (
              <div
                key={segment.id}
                className={`absolute top-0 h-full opacity-80 ${
                  emotionColors[segment.emotion as keyof typeof emotionColors] || emotionColors.neutral
                } ${getSegmentValidationColor(segment)} border-t-2`}
                style={{
                  left: `${getTimelinePosition(segment.startTime)}%`,
                  width: `${getTimelinePosition(segment.endTime - segment.startTime)}%`
                }}
                title={`${segment.emotion}: ${segment.text.substring(0, 50)}...`}
              />
            ))}
            
            {/* Gap Indicators */}
            {gaps.map((gap, index) => (
              <div
                key={index}
                className={`absolute top-0 h-full border-2 border-dashed ${
                  gap.hasAD ? 'border-green-500 bg-green-100' : 'border-gray-400 bg-gray-50'
                } opacity-60`}
                style={{
                  left: `${getTimelinePosition(gap.startTime)}%`,
                  width: `${getTimelinePosition(gap.duration)}%`
                }}
                title={`${gap.type} gap: ${gap.duration.toFixed(1)}s ${gap.hasAD ? '(Has AD)' : '(No AD)'}`}
              />
            ))}
          </div>
          
          {/* Time Markers */}
          <div className="flex justify-between text-xs text-gray-500">
            {Array.from({ length: 6 }, (_, i) => (
              <span key={i}>{formatTime((duration / 5) * i)}</span>
            ))}
          </div>
        </div>

        {/* Segment Details */}
        <div className="space-y-3 max-h-96 overflow-y-auto">
          <h4 className="font-medium text-gray-800">Dialogue Segments & Audio Description Gaps</h4>
          
          {/* Combine segments and gaps in chronological order */}
          {[...segments, ...gaps.map((gap, index) => ({ ...gap, isGap: true, gapIndex: index }))]
            .sort((a, b) => a.startTime - b.startTime)
            .map((item: any, index) => (
              <div
                key={item.isGap ? `gap-${item.gapIndex}` : `segment-${item.id}`}
                className={`p-4 rounded-lg border transition-all ${
                  item.isGap 
                    ? 'border-green-200 bg-green-50' 
                    : `border-gray-200 ${Math.abs(currentTime - item.startTime) < 2 ? 'bg-blue-50 border-blue-300' : ''}`
                }`}
              >
                {item.isGap ? (
                  // Gap rendering
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-2">
                        <Badge className="bg-green-100 text-green-800">
                          AD Gap {item.gapIndex + 1}
                        </Badge>
                        <span className="text-sm text-gray-600">
                          {formatTime(item.startTime)} - {formatTime(item.endTime)} ({item.duration.toFixed(1)}s)
                        </span>
                        <Badge variant="outline" className="text-xs">
                          {item.type}
                        </Badge>
                      </div>
                      
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => onSeek(item.startTime)}
                      >
                        Jump to Gap
                      </Button>
                    </div>
                    
                    {/* Audio Description Editor */}
                    {editingGap === item.gapIndex ? (
                      <div className="space-y-2">
                        <Input
                          value={editingDescription}
                          onChange={(e) => setEditingDescription(e.target.value)}
                          placeholder={`Enter audio description (max ${maxCharsForGap(item.duration)} chars)`}
                          maxLength={maxCharsForGap(item.duration)}
                        />
                        <div className="flex items-center justify-between">
                          <span className="text-xs text-gray-500">
                            {editingDescription.length} / {maxCharsForGap(item.duration)} characters
                          </span>
                          <div className="flex space-x-2">
                            <Button size="sm" onClick={saveDescriptionEdit}>
                              <Save className="w-4 h-4" />
                            </Button>
                            <Button variant="outline" size="sm" onClick={() => setEditingGap(null)}>
                              <X className="w-4 h-4" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {item.suggestedAD ? (
                          <div className="p-2 bg-white border rounded">
                            <p className="text-sm"><strong>AD:</strong> {item.suggestedAD}</p>
                          </div>
                        ) : (
                          <p className="text-sm text-gray-500 italic">No audio description yet</p>
                        )}
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => startEditingDescription(item.gapIndex, item.suggestedAD)}
                        >
                          <Edit3 className="w-4 h-4 mr-1" />
                          {item.suggestedAD ? 'Edit AD' : 'Add AD'}
                        </Button>
                      </div>
                    )}
                  </div>
                ) : (
                  // Segment rendering
                  <div className="space-y-3">
                    <div className="flex items-start justify-between">
                      <div className="flex-1 space-y-2">
                        <div className="flex items-center space-x-2">
                          {/* Emotion Badge - Editable */}
                          {editingSegment === item.id ? (
                            <div className="flex items-center space-x-2">
                              <Select value={editingEmotion} onValueChange={setEditingEmotion}>
                                <SelectTrigger className="w-32">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  {emotionOptions.map(emotion => (
                                    <SelectItem key={emotion} value={emotion}>
                                      <div className="flex items-center space-x-2">
                                        <div className={`w-3 h-3 rounded-full ${emotionColors[emotion as keyof typeof emotionColors]}`} />
                                        <span>{emotion}</span>
                                      </div>
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                              <Button size="sm" onClick={saveEmotionEdit}>
                                <Save className="w-4 h-4" />
                              </Button>
                              <Button variant="outline" size="sm" onClick={() => setEditingSegment(null)}>
                                <X className="w-4 h-4" />
                              </Button>
                            </div>
                          ) : (
                            <Badge 
                              className={`cursor-pointer ${emotionColors[item.emotion as keyof typeof emotionColors] ? 'text-white' : 'bg-gray-100 text-gray-800'}`}
                              style={{ backgroundColor: emotionColors[item.emotion as keyof typeof emotionColors] || '#e5e7eb' }}
                              onClick={() => startEditingEmotion(item)}
                            >
                              {item.emotion} <Edit3 className="w-3 h-3 ml-1" />
                            </Badge>
                          )}
                          
                          <span className="text-sm text-gray-600">
                            {formatTime(item.startTime)} - {formatTime(item.endTime)}
                          </span>
                          
                          {item.speaker && (
                            <Badge variant="outline" className="text-xs">
                              {item.speaker}
                            </Badge>
                          )}
                          
                          {/* Validation Status */}
                          {item.warnings && item.warnings.length > 0 && showWarnings && (
                            <div className="flex items-center space-x-1">
                              {item.isValid ? (
                                <AlertTriangle className="w-4 h-4 text-yellow-500" />
                              ) : (
                                <AlertTriangle className="w-4 h-4 text-red-500" />
                              )}
                            </div>
                          )}
                        </div>
                        
                        {/* Thumbnail */}
                        {item.thumbnail && (
                          <img 
                            src={item.thumbnail} 
                            alt={`Scene at ${formatTime(item.startTime)}`}
                            className="w-20 h-15 rounded object-cover cursor-pointer"
                            onClick={() => onSeek(item.startTime)}
                          />
                        )}
                        
                        {/* Text Content */}
                        <p className="text-sm font-medium">{item.text}</p>
                        
                        {/* Warnings */}
                        {item.warnings && item.warnings.length > 0 && showWarnings && (
                          <div className="space-y-1">
                            {item.warnings.map((warning: string, wIndex: number) => (
                              <div key={wIndex} className="flex items-center space-x-2 text-xs text-yellow-700 bg-yellow-50 p-2 rounded">
                                <AlertTriangle className="w-3 h-3" />
                                <span>{warning}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                      
                      <div className="flex flex-col space-y-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => onSeek(item.startTime)}
                        >
                          Jump to Time
                        </Button>
                        
                        {onRetrySegment && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => onRetrySegment(item.id)}
                          >
                            <RefreshCw className="w-4 h-4" />
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ))
          }
        </div>
      </CardContent>
    </Card>
  );
}