import { CheckCircle, Clock, AlertCircle, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";

interface PipelineStage {
  name: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  message?: string;
}

interface ProgressPipelineProps {
  stages: PipelineStage[];
  onRetryStage?: (stageIndex: number) => void;
  className?: string;
}

export function ProgressPipeline({ stages, onRetryStage, className = "" }: ProgressPipelineProps) {
  const completedStages = stages.filter(stage => stage.status === 'completed').length;
  const progressPercentage = (completedStages / stages.length) * 100;

  const getStageIcon = (stage: PipelineStage, index: number) => {
    switch (stage.status) {
      case 'completed':
        return <CheckCircle className="w-4 h-4 text-green-600" />;
      case 'processing':
        return <RefreshCw className="w-4 h-4 text-blue-600 animate-spin" />;
      case 'failed':
        return <AlertCircle className="w-4 h-4 text-red-600" />;
      case 'pending':
        return <Clock className="w-4 h-4 text-gray-400" />;
      default:
        return <Clock className="w-4 h-4 text-gray-400" />;
    }
  };

  const getStageColor = (status: string) => {
    switch (status) {
      case 'completed': return 'bg-green-100 text-green-800 border-green-300';
      case 'processing': return 'bg-blue-100 text-blue-800 border-blue-300';
      case 'failed': return 'bg-red-100 text-red-800 border-red-300';
      case 'pending': return 'bg-gray-100 text-gray-600 border-gray-300';
      default: return 'bg-gray-100 text-gray-600 border-gray-300';
    }
  };

  return (
    <div className={`space-y-4 ${className}`}>
      {/* Overall Progress */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h4 className="text-sm font-medium text-gray-700">Processing Pipeline</h4>
          <span className="text-xs text-gray-500">
            {completedStages}/{stages.length} completed
          </span>
        </div>
        <Progress value={progressPercentage} className="h-2" />
      </div>

      {/* Stage Details */}
      <div className="space-y-2">
        {stages.map((stage, index) => (
          <div key={index} className="flex items-center justify-between p-3 rounded-lg border bg-white">
            <div className="flex items-center space-x-3">
              {getStageIcon(stage, index)}
              <div>
                <div className="flex items-center space-x-2">
                  <span className="text-sm font-medium">{stage.name}</span>
                  <Badge className={`text-xs px-2 py-1 ${getStageColor(stage.status)}`}>
                    {stage.status}
                  </Badge>
                </div>
                {stage.message && (
                  <p className="text-xs text-gray-500 mt-1">{stage.message}</p>
                )}
              </div>
            </div>
            
            {stage.status === 'failed' && onRetryStage && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => onRetryStage(index)}
                className="h-8 px-3 text-xs"
              >
                <RefreshCw className="w-3 h-3 mr-1" />
                Retry
              </Button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}