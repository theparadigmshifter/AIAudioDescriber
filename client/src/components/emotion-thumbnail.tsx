import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Play, ImageIcon, Clock } from "lucide-react";

import { t as tx } from "@/i18n";
interface EmotionThumbnailProps {
  segment: {
    start: number;
    end: number;
    text: string;
    emotion: string;
    speaker?: string;
    thumbnail?: string;
  };
  onClick?: () => void;
  isActive?: boolean;
}

export function EmotionThumbnail({ segment, onClick, isActive = false }: EmotionThumbnailProps) {
  const [imageError, setImageError] = useState(false);

  const formatTime = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const getEmotionColor = (emotion: string): string => {
    const colors: Record<string, string> = {
      'happy': 'bg-yellow-100 text-yellow-800 border-yellow-300',
      'sad': 'bg-blue-100 text-blue-800 border-blue-300',
      'angry': 'bg-red-100 text-red-800 border-red-300',
      'neutral': 'bg-gray-100 text-gray-800 border-gray-300',
      'excited': 'bg-orange-100 text-orange-800 border-orange-300',
      'calm': 'bg-green-100 text-green-800 border-green-300',
      'intense': 'bg-purple-100 text-purple-800 border-purple-300',
      'menacing': 'bg-red-200 text-red-900 border-red-400',
      'powerful': 'bg-indigo-100 text-indigo-800 border-indigo-300',
    };
    return colors[emotion] || colors['neutral'];
  };

  const handleImageError = () => {
    setImageError(true);
  };

  return (
    <Card 
      className={`cursor-pointer transition-all hover:shadow-md ${
        isActive ? 'ring-2 ring-blue-500 bg-blue-50' : ''
      }`}
      onClick={onClick}
    >
      <CardContent className="p-3">
        <div className="space-y-3">
          {/* Thumbnail */}
          <div className="relative">
            {segment.thumbnail && !imageError ? (
              <div className="relative">
                <img
                  src={segment.thumbnail}
                  alt={tx("Thumbnail for {{emotion}} emotion", { emotion: segment.emotion })}
                  className="w-full h-24 object-cover rounded-md"
                  onError={handleImageError}
                />
                <div className="absolute bottom-1 right-1 bg-black bg-opacity-75 text-white text-xs px-1 rounded">
                  <Clock className="w-3 h-3 inline mr-1" />
                  {formatTime(segment.start)}
                </div>
                {isActive && (
                  <div className="absolute inset-0 flex items-center justify-center bg-black bg-opacity-50 rounded-md">
                    <Play className="w-8 h-8 text-white" />
                  </div>
                )}
              </div>
            ) : (
              <div className="w-full h-24 bg-gray-100 rounded-md flex items-center justify-center">
                <div className="text-center text-gray-400">
                  <ImageIcon className="w-8 h-8 mx-auto mb-1" />
                  <div className="text-xs">
                    {segment.thumbnail ? tx("Failed to load") : tx("No thumbnail")}
                  </div>
                  <div className="text-xs mt-1">
                    <Clock className="w-3 h-3 inline mr-1" />
                    {formatTime(segment.start)}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Metadata */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Badge 
                variant="outline" 
                className={`text-xs ${getEmotionColor(segment.emotion)}`}
              >
                {segment.emotion}
              </Badge>
              {segment.speaker && (
                <span className="text-xs text-gray-500">{segment.speaker}</span>
              )}
            </div>

            <div className="text-xs text-gray-600">
              {formatTime(segment.start)} - {formatTime(segment.end)}
            </div>

            <p className="text-sm text-gray-800 line-clamp-2">
              "{segment.text}"
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}