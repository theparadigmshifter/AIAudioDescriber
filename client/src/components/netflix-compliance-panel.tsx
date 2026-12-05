import { useState } from 'react';
import { Card, CardHeader, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { CheckCircle, AlertCircle, XCircle, Info, Zap } from 'lucide-react';
import { apiRequest } from '@/lib/queryClient';
import { AD_TIMING } from "@shared/constants";

import { t as tx } from "@/i18n";
interface NetflixComplianceProps {
  description: string;
  duration: number;
  /** When given, the check also uses the project's audience and the dialogue around this line. */
  fileId?: number;
  segmentId?: number | string;
  onValidationComplete?: (result: ValidationResult) => void;
}

interface ValidationResult {
  overall: {
    score: number;
    isNetflixCompliant: boolean;
    grade: string;
  };
  content: {
    isValid: boolean;
    issues: string[];
    suggestions: string[];
    complianceScore: number;
  };
  timing: {
    isWithinTiming: boolean;
    estimatedDuration: number;
    availableDuration: number;
    wordCount: number;
    charCount: number;
    maxChars: number;
    recommendation: string;
  };
  recommendations: Array<{
    type: 'error' | 'suggestion' | 'info';
    message: string;
  }>;
}

export function NetflixCompliancePanel({ description, duration, fileId, segmentId, onValidationComplete }: NetflixComplianceProps) {
  const [validation, setValidation] = useState<ValidationResult | null>(null);
  const [isValidating, setIsValidating] = useState(false);
  const [showStandards, setShowStandards] = useState(false);

  const validateCompliance = async () => {
    setIsValidating(true);
    try {
      const response = await fetch('/api/netflix-ad/validate', {
        method: 'POST',
        body: JSON.stringify({
          description,
          duration,
          fileId,
          segmentId,
          context: { genre: 'general' }
        }),
        headers: {
          'Content-Type': 'application/json'
        }
      });

      const data = await response.json();
      if (data.success) {
        setValidation(data.validation);
        onValidationComplete?.(data.validation);
      }
    } catch (error) {
      console.error('Validation failed:', error);
    } finally {
      setIsValidating(false);
    }
  };

  const getScoreColor = (score: number) => {
    if (score >= 90) return 'text-green-600';
    if (score >= 80) return 'text-blue-600';
    if (score >= 70) return 'text-yellow-600';
    return 'text-red-600';
  };

  const getGradeIcon = (grade: string) => {
    switch (grade) {
      case 'A': return <CheckCircle className="h-5 w-5 text-green-600" />;
      case 'B': return <CheckCircle className="h-5 w-5 text-blue-600" />;
      case 'C': return <AlertCircle className="h-5 w-5 text-yellow-600" />;
      default: return <XCircle className="h-5 w-5 text-red-600" />;
    }
  };

  const getRecommendationIcon = (type: string) => {
    switch (type) {
      case 'error': return <XCircle className="h-4 w-4 text-red-500" />;
      case 'suggestion': return <Info className="h-4 w-4 text-blue-500" />;
      default: return <Info className="h-4 w-4 text-gray-500" />;
    }
  };

  return (
    <Card className="w-full">
      <CardHeader>
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <Zap className="h-5 w-5 text-red-600" />
            <h3 className="text-lg font-semibold">{tx("Netflix AD Standards")}</h3>
            <Badge variant="outline" className="text-xs">v2.5</Badge>
          </div>
          <div className="flex space-x-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowStandards(!showStandards)}
            >
              {showStandards ? tx("Hide") : tx("Show")} {tx("Standards")}
            </Button>
            <Button
              onClick={validateCompliance}
              disabled={isValidating || !description.trim()}
              size="sm"
            >
              {isValidating ? tx("Validating...") : tx("Validate Compliance")}
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {showStandards && (
          <Card className="bg-gray-50 dark:bg-gray-800">
            <CardContent className="p-4">
              <h4 className="font-semibold mb-2">{tx("Netflix Guidelines Summary")}</h4>
              <div className="text-sm space-y-2">
                <div><strong>{tx("Language:")}</strong> {tx("Present tense, third-person omniscient, conversational")}</div>
                <div><strong>{tx("Focus:")}</strong> {tx("Plot-critical and character-integral information only")}</div>
                <div><strong>{tx("Timing:")}</strong> {AD_TIMING.CHARS_PER_SECOND} {tx("characters/second,")} {AD_TIMING.BUFFER_SECONDS}{tx("s buffer, respect dialogue priority")}</div>
                <div><strong>{tx("Character:")}</strong> {tx("Person-first language, avoid assumptions about identity")}</div>
                <div><strong>{tx("Style:")}</strong> {tx("Strong verbs over adverbs, specific over general terms")}</div>
              </div>
            </CardContent>
          </Card>
        )}

        {validation && (
          <Tabs defaultValue="overview" className="w-full">
            <TabsList className="grid w-full grid-cols-4">
              <TabsTrigger value="overview">{tx("Overview")}</TabsTrigger>
              <TabsTrigger value="content">{tx("Content")}</TabsTrigger>
              <TabsTrigger value="timing">{tx("Timing")}</TabsTrigger>
              <TabsTrigger value="recommendations">{tx("Fix")}</TabsTrigger>
            </TabsList>

            <TabsContent value="overview" className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-3">
                  {getGradeIcon(validation.overall.grade)}
                  <div>
                    <div className="text-2xl font-bold">
                      {tx("Grade")} {validation.overall.grade}
                    </div>
                    <div className={`text-lg ${getScoreColor(validation.overall.score)}`}>
                      {validation.overall.score}{tx("% Compliant")}
                    </div>
                  </div>
                </div>
                <Badge 
                  variant={validation.overall.isNetflixCompliant ? "default" : "destructive"}
                  className="text-sm"
                >
                  {validation.overall.isNetflixCompliant ? tx("Netflix Compliant") : tx("Needs Improvement")}
                </Badge>
              </div>

              <Progress 
                value={validation.overall.score} 
                className="w-full h-3"
              />

              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <div className="font-medium">{tx("Content Compliance")}</div>
                  <div className={getScoreColor(validation.content.complianceScore)}>
                    {validation.content.complianceScore}%
                  </div>
                </div>
                <div>
                  <div className="font-medium">{tx("Timing Compliance")}</div>
                  <div className={validation.timing.isWithinTiming ? 'text-green-600' : 'text-red-600'}>
                    {validation.timing.isWithinTiming ? tx("Within Limits") : tx("Over Limit")}
                  </div>
                </div>
              </div>
            </TabsContent>

            <TabsContent value="content" className="space-y-3">
              <div className="space-y-2">
                <h4 className="font-semibold">{tx("Content Analysis")}</h4>
                
                {validation.content.issues.length > 0 && (
                  <div className="space-y-2">
                    <h5 className="text-sm font-medium text-red-600">{tx("Issues Found:")}</h5>
                    {validation.content.issues.map((issue, index) => (
                      <div key={index} className="flex items-start space-x-2 text-sm">
                        <XCircle className="h-4 w-4 text-red-500 mt-0.5 flex-shrink-0" />
                        <span>{issue}</span>
                      </div>
                    ))}
                  </div>
                )}

                {validation.content.suggestions.length > 0 && (
                  <div className="space-y-2">
                    <h5 className="text-sm font-medium text-blue-600">{tx("Suggestions:")}</h5>
                    {validation.content.suggestions.map((suggestion, index) => (
                      <div key={index} className="flex items-start space-x-2 text-sm">
                        <Info className="h-4 w-4 text-blue-500 mt-0.5 flex-shrink-0" />
                        <span>{suggestion}</span>
                      </div>
                    ))}
                  </div>
                )}

                {validation.content.issues.length === 0 && validation.content.suggestions.length === 0 && (
                  <div className="flex items-center space-x-2 text-green-600">
                    <CheckCircle className="h-4 w-4" />
                    <span className="text-sm">{tx("Content follows Netflix standards")}</span>
                  </div>
                )}
              </div>
            </TabsContent>

            <TabsContent value="timing" className="space-y-3">
              <div className="space-y-3">
                <h4 className="font-semibold">{tx("Timing Analysis")}</h4>
                
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div className="space-y-1">
                    <div className="font-medium">{tx("Characters")}</div>
                    <div>{validation.timing.charCount} {tx("of")} {validation.timing.maxChars}</div>
                  </div>
                  <div className="space-y-1">
                    <div className="font-medium">{tx("Estimated Duration")}</div>
                    <div>{validation.timing.estimatedDuration.toFixed(1)}s</div>
                  </div>
                  <div className="space-y-1">
                    <div className="font-medium">{tx("Available Duration")}</div>
                    <div>{validation.timing.availableDuration.toFixed(1)}s</div>
                  </div>
                  <div className="space-y-1">
                    <div className="font-medium">{tx("Speaking Rate")}</div>
                    <div>{AD_TIMING.CHARS_PER_SECOND} {tx("characters/sec")}</div>
                  </div>
                </div>

                <div className="p-3 bg-gray-50 dark:bg-gray-800 rounded">
                  <div className="font-medium text-sm mb-1">{tx("Recommendation:")}</div>
                  <div className="text-sm">{validation.timing.recommendation}</div>
                </div>
              </div>
            </TabsContent>

            <TabsContent value="recommendations" className="space-y-3">
              <div className="space-y-3">
                <h4 className="font-semibold">{tx("Action Items")}</h4>
                
                {validation.recommendations.length > 0 ? (
                  <div className="space-y-2">
                    {validation.recommendations.map((rec, index) => (
                      <div key={index} className="flex items-start space-x-2 p-2 rounded border">
                        {getRecommendationIcon(rec.type)}
                        <div className="flex-1">
                          <div className="text-sm">{rec.message}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="flex items-center space-x-2 text-green-600">
                    <CheckCircle className="h-4 w-4" />
                    <span className="text-sm">{tx("No action items - description is Netflix compliant!")}</span>
                  </div>
                )}
              </div>
            </TabsContent>
          </Tabs>
        )}

        {!validation && !isValidating && (
          <div className="text-center py-8 text-gray-500">
            <Zap className="h-12 w-12 mx-auto mb-2 opacity-50" />
            <div>{tx("Click \"Validate Compliance\" to check Netflix standards")}</div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}