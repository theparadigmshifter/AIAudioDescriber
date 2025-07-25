import { useState, useEffect } from "react";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { CheckCircle, Clock, AlertCircle, Loader2, Upload, AudioWaveform, Brain, FileText, Video } from "lucide-react";

interface ProcessingStage {
  id: string;
  name: string;
  description: string;
  status: 'pending' | 'processing' | 'completed' | 'error';
  progress: number;
  message?: string;
  details?: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface DetailedProgressProps {
  stage: 'upload' | 'transcription' | 'emotion' | 'script' | 'completed' | 'error';
  progress: number;
  message: string;
  details?: string;
  className?: string;
}

export function DetailedProgress({ stage, progress, message, details, className = "" }: DetailedProgressProps) {
  const [stages, setStages] = useState<ProcessingStage[]>([
    {
      id: 'upload',
      name: 'File Upload',
      description: 'Uploading media file to secure storage',
      status: 'pending',
      progress: 0,
      icon: Upload
    },
    {
      id: 'transcription',
      name: 'AI Transcription',
      description: 'Processing audio with OpenAI Whisper for speech-to-text',
      status: 'pending',
      progress: 0,
      icon: AudioWaveform
    },
    {
      id: 'emotion',
      name: 'Emotion Analysis',
      description: 'Analyzing emotional context and generating thumbnails',
      status: 'pending',
      progress: 0,
      icon: Brain
    },
    {
      id: 'script',
      name: 'Script Generation',
      description: 'Creating audio description script with timing validation',
      status: 'pending',
      progress: 0,
      icon: FileText
    }
  ]);

  // Update stages based on current progress
  useEffect(() => {
    setStages(prevStages => 
      prevStages.map(stageItem => {
        if (stageItem.id === stage) {
          return {
            ...stageItem,
            status: stage === 'error' ? 'error' : (progress === 100 ? 'completed' : 'processing'),
            progress,
            message,
            details
          };
        }
        
        // Mark previous stages as completed
        const stageOrder = ['upload', 'transcription', 'emotion', 'script'];
        const currentIndex = stageOrder.indexOf(stage);
        const stageIndex = stageOrder.indexOf(stageItem.id);
        
        if (stageIndex < currentIndex) {
          return { ...stageItem, status: 'completed', progress: 100 };
        }
        
        return stageItem;
      })
    );
  }, [stage, progress, message, details]);

  const getStageIcon = (stage: ProcessingStage) => {
    const IconComponent = stage.icon;
    
    switch (stage.status) {
      case 'completed':
        return <CheckCircle className="w-5 h-5 text-green-600" />;
      case 'processing':
        return <Loader2 className="w-5 h-5 text-blue-600 animate-spin" />;
      case 'error':
        return <AlertCircle className="w-5 h-5 text-red-600" />;
      default:
        return <IconComponent className="w-5 h-5 text-gray-400" />;
    }
  };

  const getStageColor = (status: string) => {
    switch (status) {
      case 'completed': return 'bg-green-100 text-green-800 border-green-300';
      case 'processing': return 'bg-blue-100 text-blue-800 border-blue-300';
      case 'error': return 'bg-red-100 text-red-800 border-red-300';
      default: return 'bg-gray-100 text-gray-600 border-gray-300';
    }
  };

  const overallProgress = stages.reduce((sum, stage) => sum + stage.progress, 0) / stages.length;

  return (
    <div className={`space-y-6 ${className}`}>
      {/* Overall Progress */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-semibold text-gray-800">Processing Progress</h3>
          <span className="text-sm text-gray-500">{Math.round(overallProgress)}% Complete</span>
        </div>
        <Progress value={overallProgress} className="h-3" />
      </div>

      {/* Stage Details */}
      <div className="space-y-4">
        {stages.map((stageItem, index) => (
          <div key={stageItem.id} className="border rounded-lg p-4 bg-white">
            <div className="flex items-start space-x-4">
              <div className="flex-shrink-0">
                {getStageIcon(stageItem)}
              </div>
              
              <div className="flex-1 space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="font-medium text-gray-800">{stageItem.name}</h4>
                    <p className="text-sm text-gray-600">{stageItem.description}</p>
                  </div>
                  <Badge className={`text-xs px-2 py-1 ${getStageColor(stageItem.status)}`}>
                    {stageItem.status}
                  </Badge>
                </div>
                
                {stageItem.status === 'processing' && (
                  <div className="space-y-2">
                    <Progress value={stageItem.progress} className="h-2" />
                    <div className="flex justify-between text-xs text-gray-500">
                      <span>{stageItem.progress}%</span>
                      <span>{stageItem.message}</span>
                    </div>
                  </div>
                )}
                
                {stageItem.message && stageItem.status !== 'processing' && (
                  <p className="text-sm text-gray-600">{stageItem.message}</p>
                )}
                
                {stageItem.details && (
                  <p className="text-xs text-gray-500 italic">{stageItem.details}</p>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Current Status Summary */}
      <div className="p-4 bg-blue-50 rounded-lg border border-blue-200">
        <div className="flex items-center space-x-2">
          <Video className="w-4 h-4 text-blue-600" />
          <span className="text-sm font-medium text-blue-800">Current Status:</span>
          <span className="text-sm text-blue-700">{message}</span>
        </div>
        {details && (
          <p className="text-xs text-blue-600 mt-1">{details}</p>
        )}
      </div>
    </div>
  );
}