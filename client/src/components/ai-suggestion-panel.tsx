import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { RefreshCw, Lightbulb, CheckCircle, AlertTriangle, Wand2 } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { checkFit, estimateSpeakingSeconds, maxCharsForGap } from "@shared/timing";

import { t as tx } from "@/i18n";
interface AISuggestion {
  id: string;
  description: string;
  confidence: number;
  reasoning: string;
  category: 'action' | 'setting' | 'emotion' | 'character' | 'atmosphere';
  wordCount: number;
  estimatedDuration: number;
  alternatives: string[];
}

interface SuggestionAnalysis {
  suggestions: AISuggestion[];
  bestMatch: AISuggestion;
  sceneContext: string;
  recommendedStyle: string;
  timingAnalysis: {
    availableTime: number;
    maxChars: number;
    charsPerSecond: number;
  };
}

interface AISuggestionPanelProps {
  segmentId: string | number;
  currentDescription?: string;
  availableTime: number;
  gapStart: number;
  gapEnd: number;
  previousSegment?: {
    text: string;
    emotion: string;
    speaker?: string;
  };
  nextSegment?: {
    text: string;
    emotion: string;
    speaker?: string;
  };
  onSuggestionSelect: (description: string) => void;
  onClose: () => void;
}

export function AISuggestionPanel({
  segmentId,
  currentDescription,
  availableTime,
  gapStart,
  gapEnd,
  previousSegment,
  nextSegment,
  onSuggestionSelect,
  onClose
}: AISuggestionPanelProps) {
  const [analysis, setAnalysis] = useState<SuggestionAnalysis | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [selectedSuggestion, setSelectedSuggestion] = useState<string | null>(null);
  const [customDescription, setCustomDescription] = useState(currentDescription || "");
  const { toast } = useToast();

  const generateSuggestions = async () => {
    setIsLoading(true);
    try {
      const response = await apiRequest('POST', '/api/suggestions/generate', {
        fileId: 1, // TODO: Get actual file ID from context
        gapStart,
        gapEnd,
        previousSegment,
        nextSegment,
        style: 'detailed'
      });

      const data = await response.json();
      if (data.success) {
        setAnalysis(data.analysis);
        setSelectedSuggestion(data.analysis.bestMatch.id);
        setCustomDescription(data.analysis.bestMatch.description);
      } else {
        throw new Error(data.error || 'Failed to generate suggestions');
      }
    } catch (error) {
      console.error('Error generating suggestions:', error);
      toast({
        title: tx("Generation Failed"),
        description: tx("Could not generate AI suggestions. Please try again."),
        variant: "destructive"
      });
    } finally {
      setIsLoading(false);
    }
  };

  const improveCurrent = async () => {
    if (!currentDescription) return;
    
    setIsLoading(true);
    try {
      const response = await apiRequest('POST', '/api/suggestions/improve', {
        currentDescription,
        availableTime,
        context: analysis?.sceneContext || 'General scene',
        targetStyle: 'detailed'
      });

      const data = await response.json();
      if (data.success) {
        setCustomDescription(data.improved);
        toast({
          title: tx("Description Improved"),
          description: tx("Enhanced with {{length}} improvements", { length: data.changes.length }),
        });
      }
    } catch (error) {
      console.error('Error improving description:', error);
      toast({
        title: tx("Improvement Failed"),
        description: tx("Could not improve description. Please try again."),
        variant: "destructive"
      });
    } finally {
      setIsLoading(false);
    }
  };

  const getCategoryIcon = (category: string) => {
    switch (category) {
      case 'action': return '🎬';
      case 'setting': return '🏞️';
      case 'emotion': return '😊';
      case 'character': return '👤';
      case 'atmosphere': return '🌅';
      default: return '📝';
    }
  };

  const getCategoryColor = (category: string) => {
    switch (category) {
      case 'action': return 'bg-red-100 text-red-800';
      case 'setting': return 'bg-green-100 text-green-800';
      case 'emotion': return 'bg-yellow-100 text-yellow-800';
      case 'character': return 'bg-blue-100 text-blue-800';
      case 'atmosphere': return 'bg-purple-100 text-purple-800';
      default: return 'bg-gray-100 text-gray-800';
    }
  };

  const getConfidenceColor = (confidence: number) => {
    if (confidence >= 80) return 'text-green-600';
    if (confidence >= 60) return 'text-yellow-600';
    return 'text-red-600';
  };

  const handleApply = () => {
    onSuggestionSelect(customDescription);
    onClose();
  };

  useEffect(() => {
    generateSuggestions();
  }, []);

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg max-w-4xl w-full mx-4 max-h-[90vh] overflow-y-auto">
        <div className="p-6">
          {/* Header */}
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center space-x-3">
              <Wand2 className="w-6 h-6 text-purple-600" />
              <h2 className="text-xl font-semibold">{tx("AI Audio Description Suggestions")}</h2>
            </div>
            <Button variant="ghost" onClick={onClose}>×</Button>
          </div>

          {/* Gap Information */}
          <div className="bg-gray-50 p-4 rounded-lg mb-6">
            <div className="grid grid-cols-3 gap-4 text-sm">
              <div>
                <span className="font-medium">{tx("Gap Duration:")}</span>
                <span className="ml-2">{availableTime.toFixed(1)}s</span>
              </div>
              <div>
                <span className="font-medium">{tx("Max Characters:")}</span>
                <span className="ml-2">{maxCharsForGap(availableTime)}</span>
              </div>
              <div>
                <span className="font-medium">{tx("Time Range:")}</span>
                <span className="ml-2">{gapStart}s - {gapEnd}s</span>
              </div>
            </div>
          </div>

          {isLoading ? (
            <div className="flex items-center justify-center py-12">
              <RefreshCw className="w-8 h-8 animate-spin text-purple-600 mr-3" />
              <span className="text-lg">{tx("Generating AI suggestions...")}</span>
            </div>
          ) : analysis ? (
            <div className="space-y-6">
              {/* Scene Context */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-lg flex items-center">
                    <Lightbulb className="w-5 h-5 mr-2 text-yellow-500" />
                    {tx("Scene Analysis")}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-gray-700 mb-4">{analysis.sceneContext}</p>
                  <div className="flex space-x-4 text-sm">
                    <Badge variant="outline">{tx("Style:")} {analysis.recommendedStyle}</Badge>
                    <Badge variant="outline">{tx("Available:")} {analysis.timingAnalysis.availableTime}s</Badge>
                  </div>
                </CardContent>
              </Card>

              {/* AI Suggestions */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {analysis.suggestions.map((suggestion) => (
                  <Card 
                    key={suggestion.id}
                    className={`cursor-pointer border-2 transition-all ${
                      selectedSuggestion === suggestion.id 
                        ? 'border-purple-500 bg-purple-50' 
                        : 'border-gray-200 hover:border-gray-300'
                    }`}
                    onClick={() => {
                      setSelectedSuggestion(suggestion.id);
                      setCustomDescription(suggestion.description);
                    }}
                  >
                    <CardHeader className="pb-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-2">
                          <span className="text-lg">{getCategoryIcon(suggestion.category)}</span>
                          <Badge className={getCategoryColor(suggestion.category)}>
                            {suggestion.category}
                          </Badge>
                        </div>
                        <div className="flex items-center space-x-2">
                          <span className={`text-sm font-medium ${getConfidenceColor(suggestion.confidence)}`}>
                            {suggestion.confidence}%
                          </span>
                          {suggestion.estimatedDuration <= availableTime ? (
                            <CheckCircle className="w-4 h-4 text-green-500" />
                          ) : (
                            <AlertTriangle className="w-4 h-4 text-yellow-500" />
                          )}
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent>
                      <p className="text-sm text-gray-700 mb-3">{suggestion.description}</p>
                      <div className="flex justify-between text-xs text-gray-500">
                        <span>{suggestion.wordCount} {tx("words")}</span>
                        <span>{suggestion.estimatedDuration.toFixed(1)}s</span>
                      </div>
                      <p className="text-xs text-gray-600 mt-2 italic">{suggestion.reasoning}</p>
                    </CardContent>
                  </Card>
                ))}
              </div>

              {/* Custom Editor */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-lg flex items-center justify-between">
                    <span>{tx("Edit & Customize")}</span>
                    <div className="flex space-x-2">
                      <Button 
                        size="sm" 
                        variant="outline"
                        onClick={improveCurrent}
                        disabled={!currentDescription || isLoading}
                      >
                        <Wand2 className="w-4 h-4 mr-1" />
                        {tx("Improve Current")}
                      </Button>
                      <Button size="sm" onClick={generateSuggestions} disabled={isLoading}>
                        <RefreshCw className="w-4 h-4 mr-1" />
                        {tx("Regenerate")}
                      </Button>
                    </div>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <Textarea
                    value={customDescription}
                    onChange={(e) => setCustomDescription(e.target.value)}
                    className="min-h-[100px] mb-4"
                    placeholder={tx("Edit the selected description or write your own...")}
                  />
                  
                  {/* Timing Analysis */}
                  <div className="bg-gray-50 p-3 rounded mb-4">
                    <div className="grid grid-cols-3 gap-4 text-sm">
                      <div>
                        <span className="font-medium">{tx("Words:")}</span>
                        <span className="ml-2">
                          {customDescription.trim().split(/\s+/).filter(w => w.length > 0).length}
                        </span>
                      </div>
                      <div>
                        <span className="font-medium">{tx("Est. Duration:")}</span>
                        <span className="ml-2">
                          {estimateSpeakingSeconds(customDescription).toFixed(1)}s
                        </span>
                      </div>
                      <div>
                        <span className="font-medium">{tx("Timing:")}</span>
                        <span className={`ml-2 ${
                          checkFit(customDescription, availableTime).fits
                            ? 'text-green-600' 
                            : 'text-red-600'
                        }`}>
                          {checkFit(customDescription, availableTime).fits
                            ? tx("Good") 
                            : tx("Too Long")
                          }
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex justify-end space-x-3">
                    <Button variant="outline" onClick={onClose}>
                      {tx("Cancel")}
                    </Button>
                    <Button 
                      onClick={handleApply}
                      disabled={!customDescription.trim()}
                      className="bg-purple-600 hover:bg-purple-700"
                    >
                      {tx("Apply Description")}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </div>
          ) : (
            <div className="text-center py-8">
              <p className="text-gray-500">{tx("No suggestions available. Please try again.")}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}