import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { 
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useState } from "react";
import { Edit3, Check, X } from "lucide-react";

interface EmotionTagProps {
  emotion: string;
  onEmotionChange?: (newEmotion: string) => void;
  editable?: boolean;
}

const emotionConfig = {
  angry: { emoji: "😠", color: "bg-red-100 text-red-800 border-red-300" },
  sad: { emoji: "😢", color: "bg-blue-100 text-blue-800 border-blue-300" },
  happy: { emoji: "😊", color: "bg-green-100 text-green-800 border-green-300" },
  excited: { emoji: "🤩", color: "bg-yellow-100 text-yellow-800 border-yellow-300" },
  calm: { emoji: "😌", color: "bg-gray-100 text-gray-800 border-gray-300" },
  intense: { emoji: "😤", color: "bg-orange-100 text-orange-800 border-orange-300" },
  menacing: { emoji: "😈", color: "bg-purple-100 text-purple-800 border-purple-300" },
  powerful: { emoji: "💪", color: "bg-indigo-100 text-indigo-800 border-indigo-300" },
  frustrated: { emoji: "😤", color: "bg-red-100 text-red-800 border-red-300" },
  neutral: { emoji: "😐", color: "bg-gray-100 text-gray-600 border-gray-300" },
  joyful: { emoji: "😄", color: "bg-green-100 text-green-800 border-green-300" },
  worried: { emoji: "😟", color: "bg-yellow-100 text-yellow-800 border-yellow-300" },
  confident: { emoji: "😎", color: "bg-blue-100 text-blue-800 border-blue-300" }
};

const emotionOptions = Object.keys(emotionConfig);

export function EmotionTag({ emotion, onEmotionChange, editable = false }: EmotionTagProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [selectedEmotion, setSelectedEmotion] = useState(emotion);

  const config = emotionConfig[emotion as keyof typeof emotionConfig] || emotionConfig.neutral;

  const handleSave = () => {
    if (onEmotionChange && selectedEmotion !== emotion) {
      onEmotionChange(selectedEmotion);
    }
    setIsEditing(false);
  };

  const handleCancel = () => {
    setSelectedEmotion(emotion);
    setIsEditing(false);
  };

  if (isEditing) {
    return (
      <div className="flex items-center space-x-2">
        <Select value={selectedEmotion} onValueChange={setSelectedEmotion}>
          <SelectTrigger className="w-32 h-8 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {emotionOptions.map((emo) => {
              const emoConfig = emotionConfig[emo as keyof typeof emotionConfig];
              return (
                <SelectItem key={emo} value={emo}>
                  <span className="flex items-center space-x-1">
                    <span>{emoConfig.emoji}</span>
                    <span>{emo}</span>
                  </span>
                </SelectItem>
              );
            })}
          </SelectContent>
        </Select>
        <Button size="sm" variant="ghost" onClick={handleSave} className="h-6 w-6 p-0">
          <Check className="w-3 h-3 text-green-600" />
        </Button>
        <Button size="sm" variant="ghost" onClick={handleCancel} className="h-6 w-6 p-0">
          <X className="w-3 h-3 text-gray-400" />
        </Button>
      </div>
    );
  }

  return (
    <div className="flex items-center space-x-1">
      <Badge className={`${config.color} flex items-center space-x-1 text-xs px-2 py-1`}>
        <span>{config.emoji}</span>
        <span>{emotion}</span>
      </Badge>
      {editable && (
        <Button
          size="sm"
          variant="ghost"
          onClick={() => setIsEditing(true)}
          className="h-6 w-6 p-0 opacity-50 hover:opacity-100"
        >
          <Edit3 className="w-3 h-3" />
        </Button>
      )}
    </div>
  );
}