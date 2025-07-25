import { AlertTriangle, Clock, CheckCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface TimingValidatorProps {
  description: string;
  availableTime: number;
  onAutoTruncate?: () => void;
  className?: string;
}

export function TimingValidator({ 
  description, 
  availableTime, 
  onAutoTruncate, 
  className = "" 
}: TimingValidatorProps) {
  // Calculate timing constraints
  const wordsPerSecond = 3.5; // Industry standard
  const wordCount = description.trim().split(/\s+/).filter(word => word.length > 0).length;
  const estimatedDuration = wordCount / wordsPerSecond;
  const maxAllowedTime = availableTime * 1.2; // 20% buffer
  const characterLimit = 200;
  
  const isTooLong = estimatedDuration > maxAllowedTime;
  const isTooManyChars = description.length > characterLimit;
  const hasIssues = isTooLong || isTooManyChars;

  if (!hasIssues && wordCount > 0) {
    return (
      <div className={`flex items-center space-x-2 text-green-600 ${className}`}>
        <CheckCircle className="w-4 h-4" />
        <span className="text-xs">
          {estimatedDuration.toFixed(1)}s / {maxAllowedTime.toFixed(1)}s available
        </span>
      </div>
    );
  }

  return (
    <div className={`space-y-2 ${className}`}>
      {hasIssues && (
        <div className="flex items-center space-x-2 text-amber-600">
          <AlertTriangle className="w-4 h-4" />
          <span className="text-xs font-medium">Timing Issues Detected</span>
        </div>
      )}
      
      <div className="flex flex-wrap items-center gap-2">
        {/* Duration warning */}
        {isTooLong && (
          <Badge variant="destructive" className="text-xs">
            <Clock className="w-3 h-3 mr-1" />
            {estimatedDuration.toFixed(1)}s exceeds {maxAllowedTime.toFixed(1)}s limit
          </Badge>
        )}
        
        {/* Character count warning */}
        {isTooManyChars && (
          <Badge variant="destructive" className="text-xs">
            {description.length}/{characterLimit} chars
          </Badge>
        )}
        
        {/* Auto-truncate option */}
        {hasIssues && onAutoTruncate && (
          <Button
            size="sm"
            variant="outline"
            onClick={onAutoTruncate}
            className="h-6 text-xs px-2"
          >
            Auto-truncate
          </Button>
        )}
      </div>
      
      {/* Timing details */}
      <div className="text-xs text-gray-500">
        Available gap: {availableTime.toFixed(1)}s | Words: {wordCount} | Est. duration: {estimatedDuration.toFixed(1)}s
      </div>
    </div>
  );
}