import { AlertTriangle, Clock, CheckCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { checkFit } from "@shared/timing";

import { t as tx } from "@/i18n";
interface TimingValidatorProps {
  description: string;
  /** Length of the gap in seconds (the safety buffer is applied by checkFit). */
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
  // All limits come from the shared timing rule (shared/timing.ts)
  const fit = checkFit(description, availableTime);
  const wordCount = description.trim().split(/\s+/).filter(word => word.length > 0).length;
  const estimatedDuration = fit.estimatedSeconds;
  const maxAllowedTime = fit.availableSeconds;
  const characterLimit = fit.maxChars;
  
  const isTooLong = !fit.fits;
  const isTooManyChars = isTooLong;
  const hasIssues = isTooLong;

  if (!hasIssues && wordCount > 0) {
    return (
      <div className={`flex items-center space-x-2 text-green-600 ${className}`}>
        <CheckCircle className="w-4 h-4" />
        <span className="text-xs">
          {estimatedDuration.toFixed(1)}s / {maxAllowedTime.toFixed(1)}{tx("s available")}
        </span>
      </div>
    );
  }

  return (
    <div className={`space-y-2 ${className}`}>
      {hasIssues && (
        <div className="flex items-center space-x-2 text-amber-600">
          <AlertTriangle className="w-4 h-4" />
          <span className="text-xs font-medium">{tx("Timing Issues Detected")}</span>
        </div>
      )}
      
      <div className="flex flex-wrap items-center gap-2">
        {/* Duration warning */}
        {isTooLong && (
          <Badge variant="destructive" className="text-xs">
            <Clock className="w-3 h-3 mr-1" />
            {estimatedDuration.toFixed(1)}{tx("s exceeds")} {maxAllowedTime.toFixed(1)}{tx("s limit")}
          </Badge>
        )}
        
        {/* Character count warning */}
        {isTooManyChars && (
          <Badge variant="destructive" className="text-xs">
            {fit.charCount}/{characterLimit} {tx("chars")}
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
            {tx("Trim to fit")}
          </Button>
        )}
      </div>
      
      {/* Timing details */}
      <div className="text-xs text-gray-500">
        {tx("Available:")} {maxAllowedTime.toFixed(1)}{tx("s | Characters:")} {fit.charCount}/{characterLimit} {tx("| Est. duration:")} {estimatedDuration.toFixed(1)}s
      </div>
    </div>
  );
}