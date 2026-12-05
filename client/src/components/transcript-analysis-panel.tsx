import React, { useState, useEffect } from 'react';
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge"; 
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { ScrollArea } from "@/components/ui/scroll-area";
import { 
  Brain, 
  Users, 
  FileText, 
  Lightbulb, 
  TrendingUp, 
  Clock, 
  MapPin, 
  Palette,
  X,
  RefreshCw,
  Edit,
  Save,
  Loader2
} from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

import { t as tx, formatLocale } from "@/i18n";
interface TranscriptAnalysisPanelProps {
  fileId: string;
  onClose: () => void;
  onAnalysisComplete?: (analysis: any) => void;
}

interface AnalysisResult {
  success: boolean;
  fileId: number;
  analysis: {
    sceneAnalysis: {
      genre: string;
      mood: string;
      setting: string;
      timeOfDay: string;
      visualStyle: string;
      overallTone: string;
    };
    speakerInsights: {
      speakerCount: number;
      suggestedNames: Array<{
        speakerId: string;
        suggestedName: string;
        confidence: number;
        reasoning: string;
        characteristics: string[];
      }>;
      relationships: string[];
    };
    contentNotes: {
      keyThemes: string[];
      emotionalBeats: Array<{
        timestamp: number;
        emotion: string;
        intensity: number;
        description: string;
      }>;
      narrativeStructure: string;
      pacing: string;
    };
    adGuidance: {
      visualPriorities: string[];
      descriptionStyle: 'concise' | 'detailed' | 'dramatic' | 'technical';
      avoidList: string[];
      contextualCues: Array<{
        timeRange: { start: number; end: number };
        visualContext: string;
        adSuggestion: string;
      }>;
    };
    processedAt: string;
    userNotes?: string;
    customThemes?: string[];
    adPriorities?: string[];
  };
  summary: {
    speakerSuggestions: number;
    keyThemes: number;
    emotionalBeats: number;
    contextualCues: number;
  };
  processedAt?: string;
}

export function TranscriptAnalysisPanel({ fileId, onClose, onAnalysisComplete }: TranscriptAnalysisPanelProps) {
  const [userNotes, setUserNotes] = useState('');
  const [customThemes, setCustomThemes] = useState<string[]>([]);
  const [isEditingNotes, setIsEditingNotes] = useState(false);
  
  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Get existing analysis
  const { data: existingAnalysis, isLoading: isLoadingExisting } = useQuery<AnalysisResult>({
    queryKey: [`/api/analysis/${fileId}`],
    enabled: !!fileId,
    retry: false
  });

  // Generate new analysis
  const analysisMutation = useMutation({
    mutationFn: () => apiRequest(`/api/analysis/transcript/${fileId}`, { method: 'POST' }),
    onSuccess: (data: AnalysisResult) => {
      queryClient.invalidateQueries({ queryKey: [`/api/analysis/${fileId}`] });
      toast({
        title: tx("Analysis Complete"),
        description: tx("Generated {{speakerSuggestions}} speaker suggestions and {{keyThemes}} themes.", { speakerSuggestions: data.summary.speakerSuggestions, keyThemes: data.summary.keyThemes }),
      });
      onAnalysisComplete?.(data.analysis);
    },
    onError: (error: any) => {
      toast({
        title: tx("Analysis Failed"),
        description: error.message || tx("Could not analyze transcript"),
        variant: "destructive",
      });
    }
  });

  // Update user notes
  const updateNotesMutation = useMutation({
    mutationFn: (updates: { userNotes?: string; customThemes?: string[]; adPriorities?: string[] }) =>
      apiRequest(`/api/analysis/${fileId}/notes`, { 
        method: 'PATCH',
        body: JSON.stringify(updates)
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/analysis/${fileId}`] });
      setIsEditingNotes(false);
      toast({
        title: tx("Notes Updated"),
        description: tx("Your analysis notes have been saved."),
      });
    }
  });

  useEffect(() => {
    if (existingAnalysis?.analysis) {
      setUserNotes(existingAnalysis.analysis.userNotes || '');
      setCustomThemes(existingAnalysis.analysis.customThemes || []);
    }
  }, [existingAnalysis]);

  const formatTime = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const getEmotionColor = (emotion: string): string => {
    const colors: Record<string, string> = {
      'happy': 'bg-yellow-100 text-yellow-800',
      'sad': 'bg-blue-100 text-blue-800', 
      'angry': 'bg-red-100 text-red-800',
      'excited': 'bg-orange-100 text-orange-800',
      'calm': 'bg-green-100 text-green-800',
      'tense': 'bg-purple-100 text-purple-800',
      'dramatic': 'bg-indigo-100 text-indigo-800',
      'neutral': 'bg-gray-100 text-gray-800'
    };
    return colors[emotion.toLowerCase()] || colors.neutral;
  };

  const handleSaveNotes = () => {
    updateNotesMutation.mutate({
      userNotes,
      customThemes,
    });
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <Card className="w-full max-w-5xl max-h-[90vh] overflow-hidden">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-4">
          <div className="flex items-center space-x-2">
            <Brain className="w-5 h-5 text-blue-600" />
            <div>
              <CardTitle className="text-lg">{tx("AI Transcript Analysis")}</CardTitle>
              <p className="text-sm text-gray-500">{tx("Scene insights & speaker detection guidance")}</p>
            </div>
          </div>
          <div className="flex items-center space-x-2">
            {!existingAnalysis && !analysisMutation.isPending && (
              <Button
                onClick={() => analysisMutation.mutate()}
                className="flex items-center space-x-2"
                disabled={analysisMutation.isPending}
              >
                <Brain className="w-4 h-4" />
                <span>{tx("Run Analysis")}</span>
              </Button>
            )}
            {existingAnalysis && (
              <Button
                variant="outline"
                onClick={() => analysisMutation.mutate()}
                disabled={analysisMutation.isPending}
              >
                <RefreshCw className="w-4 h-4 mr-2" />
                {tx("Re-analyze")}
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={onClose}>
              <X className="w-4 h-4" />
            </Button>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <ScrollArea className="h-[70vh]">
            <div className="p-6">
              {/* Loading State */}
              {analysisMutation.isPending && (
                <div className="text-center py-12">
                  <Loader2 className="w-8 h-8 animate-spin mx-auto mb-4 text-blue-600" />
                  <h3 className="text-lg font-medium mb-2">{tx("Analyzing Transcript...")}</h3>
                  <p className="text-gray-500">{tx("AI is processing dialogue for scene context and speaker insights")}</p>
                  <Progress value={60} className="w-64 mx-auto mt-4" />
                </div>
              )}

              {/* No Analysis State */}
              {!existingAnalysis && !analysisMutation.isPending && !isLoadingExisting && (
                <div className="text-center py-12">
                  <Brain className="w-16 h-16 mx-auto mb-4 text-gray-400" />
                  <h3 className="text-lg font-medium mb-2">{tx("No Analysis Available")}</h3>
                  <p className="text-gray-500 mb-4">
                    {tx("Run AI analysis to get speaker suggestions and scene context for better audio descriptions.")}
                  </p>
                  <Button onClick={() => analysisMutation.mutate()}>
                    <Brain className="w-4 h-4 mr-2" />
                    {tx("Start Analysis")}
                  </Button>
                </div>
              )}

              {/* Analysis Results */}
              {existingAnalysis?.analysis && (
                <Tabs defaultValue="scene" className="w-full">
                  <TabsList className="grid w-full grid-cols-4">
                    <TabsTrigger value="scene" className="flex items-center space-x-1">
                      <MapPin className="w-4 h-4" />
                      <span>{tx("Scene")}</span>
                    </TabsTrigger>
                    <TabsTrigger value="speakers" className="flex items-center space-x-1">
                      <Users className="w-4 h-4" />
                      <span>{tx("Speakers")}</span>
                    </TabsTrigger>
                    <TabsTrigger value="content" className="flex items-center space-x-1">
                      <FileText className="w-4 h-4" />
                      <span>{tx("Content")}</span>
                    </TabsTrigger>
                    <TabsTrigger value="guidance" className="flex items-center space-x-1">
                      <Lightbulb className="w-4 h-4" />
                      <span>{tx("AD Guide")}</span>
                    </TabsTrigger>
                  </TabsList>

                  {/* Scene Analysis Tab */}
                  <TabsContent value="scene" className="space-y-4">
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                      <div className="bg-blue-50 p-3 rounded-lg">
                        <div className="flex items-center space-x-2 mb-1">
                          <Palette className="w-4 h-4 text-blue-600" />
                          <span className="text-sm font-medium">{tx("Genre")}</span>
                        </div>
                        <Badge className="bg-blue-100 text-blue-800">
                          {existingAnalysis.analysis.sceneAnalysis.genre}
                        </Badge>
                      </div>
                      <div className="bg-green-50 p-3 rounded-lg">
                        <div className="flex items-center space-x-2 mb-1">
                          <TrendingUp className="w-4 h-4 text-green-600" />
                          <span className="text-sm font-medium">{tx("Mood")}</span>
                        </div>
                        <Badge className="bg-green-100 text-green-800">
                          {existingAnalysis.analysis.sceneAnalysis.mood}
                        </Badge>
                      </div>
                      <div className="bg-purple-50 p-3 rounded-lg">
                        <div className="flex items-center space-x-2 mb-1">
                          <MapPin className="w-4 h-4 text-purple-600" />
                          <span className="text-sm font-medium">{tx("Setting")}</span>
                        </div>
                        <Badge className="bg-purple-100 text-purple-800">
                          {existingAnalysis.analysis.sceneAnalysis.setting}
                        </Badge>
                      </div>
                      <div className="bg-orange-50 p-3 rounded-lg">
                        <div className="flex items-center space-x-2 mb-1">
                          <Clock className="w-4 h-4 text-orange-600" />
                          <span className="text-sm font-medium">{tx("Time")}</span>
                        </div>
                        <Badge className="bg-orange-100 text-orange-800">
                          {existingAnalysis.analysis.sceneAnalysis.timeOfDay}
                        </Badge>
                      </div>
                      <div className="bg-indigo-50 p-3 rounded-lg">
                        <div className="flex items-center space-x-2 mb-1">
                          <Palette className="w-4 h-4 text-indigo-600" />
                          <span className="text-sm font-medium">{tx("Visual Style")}</span>
                        </div>
                        <Badge className="bg-indigo-100 text-indigo-800">
                          {existingAnalysis.analysis.sceneAnalysis.visualStyle}
                        </Badge>
                      </div>
                      <div className="bg-gray-50 p-3 rounded-lg">
                        <div className="flex items-center space-x-2 mb-1">
                          <TrendingUp className="w-4 h-4 text-gray-600" />
                          <span className="text-sm font-medium">{tx("Tone")}</span>
                        </div>
                        <Badge className="bg-gray-100 text-gray-800">
                          {existingAnalysis.analysis.sceneAnalysis.overallTone}
                        </Badge>
                      </div>
                    </div>
                  </TabsContent>

                  {/* Speaker Insights Tab */}
                  <TabsContent value="speakers" className="space-y-4">
                    <div className="text-sm text-gray-600 mb-4">
                      {tx("Detected")} {existingAnalysis.analysis.speakerInsights.speakerCount} {tx("speakers with")} {existingAnalysis.analysis.speakerInsights.suggestedNames.length} {tx("name suggestions")}
                    </div>
                    
                    <div className="space-y-3">
                      {existingAnalysis.analysis.speakerInsights.suggestedNames.map((suggestion, index) => (
                        <Card key={index} className="p-4">
                          <div className="flex items-center justify-between mb-2">
                            <div className="flex items-center space-x-2">
                              <Badge variant="outline">{suggestion.speakerId}</Badge>
                              <Badge className="bg-blue-100 text-blue-800">
                                {suggestion.suggestedName}
                              </Badge>
                            </div>
                            <Badge variant="secondary">
                              {suggestion.confidence}{tx("% confidence")}
                            </Badge>
                          </div>
                          <p className="text-sm text-gray-600 mb-2">
                            {suggestion.reasoning}
                          </p>
                          {suggestion.characteristics.length > 0 && (
                            <div className="flex flex-wrap gap-1">
                              {suggestion.characteristics.map((char, charIndex) => (
                                <Badge key={charIndex} variant="outline" className="text-xs">
                                  {char}
                                </Badge>
                              ))}
                            </div>
                          )}
                        </Card>
                      ))}
                    </div>

                    {existingAnalysis.analysis.speakerInsights.relationships.length > 0 && (
                      <div className="mt-6">
                        <h4 className="font-medium mb-2">{tx("Character Relationships")}</h4>
                        <div className="bg-gray-50 p-3 rounded">
                          {existingAnalysis.analysis.speakerInsights.relationships.map((rel, index) => (
                            <div key={index} className="text-sm text-gray-700 mb-1">
                              • {rel}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </TabsContent>

                  {/* Content Notes Tab */}
                  <TabsContent value="content" className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      {/* Key Themes */}
                      <div>
                        <h4 className="font-medium mb-3 flex items-center space-x-2">
                          <FileText className="w-4 h-4" />
                          <span>{tx("Key Themes")}</span>
                        </h4>
                        <div className="space-y-2">
                          {existingAnalysis.analysis.contentNotes.keyThemes.map((theme, index) => (
                            <Badge key={index} variant="outline" className="mr-2 mb-2">
                              {theme}
                            </Badge>
                          ))}
                        </div>
                      </div>

                      {/* Narrative Structure */}
                      <div>
                        <h4 className="font-medium mb-3">{tx("Narrative & Pacing")}</h4>
                        <div className="bg-gray-50 p-3 rounded space-y-2">
                          <div>
                            <span className="text-sm font-medium">{tx("Structure:")}</span>
                            <span className="text-sm text-gray-600 ml-2">
                              {existingAnalysis.analysis.contentNotes.narrativeStructure}
                            </span>
                          </div>
                          <div>
                            <span className="text-sm font-medium">{tx("Pacing:")}</span>
                            <span className="text-sm text-gray-600 ml-2">
                              {existingAnalysis.analysis.contentNotes.pacing}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Emotional Beats */}
                    {existingAnalysis.analysis.contentNotes.emotionalBeats.length > 0 && (
                      <div className="mt-6">
                        <h4 className="font-medium mb-3">{tx("Emotional Timeline")}</h4>
                        <div className="space-y-2">
                          {existingAnalysis.analysis.contentNotes.emotionalBeats.map((beat, index) => (
                            <div key={index} className="flex items-center space-x-3 p-2 bg-gray-50 rounded">
                              <span className="text-sm font-mono text-gray-500">
                                {formatTime(beat.timestamp)}
                              </span>
                              <Badge className={getEmotionColor(beat.emotion)}>
                                {beat.emotion}
                              </Badge>
                              <div className="flex-1 text-sm text-gray-700">
                                {beat.description}
                              </div>
                              <Badge variant="outline" className="text-xs">
                                {tx("Intensity:")} {beat.intensity}/10
                              </Badge>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </TabsContent>

                  {/* AD Guidance Tab */}
                  <TabsContent value="guidance" className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      {/* Visual Priorities */}
                      <div>
                        <h4 className="font-medium mb-3">{tx("Visual Priorities")}</h4>
                        <div className="space-y-2">
                          {existingAnalysis.analysis.adGuidance.visualPriorities.map((priority, index) => (
                            <div key={index} className="flex items-center space-x-2 text-sm">
                              <span className="font-medium text-blue-600">•</span>
                              <span>{priority}</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Description Style & Avoid List */}
                      <div className="space-y-4">
                        <div>
                          <h4 className="font-medium mb-2">{tx("Recommended Style")}</h4>
                          <Badge className="bg-green-100 text-green-800">
                            {existingAnalysis.analysis.adGuidance.descriptionStyle}
                          </Badge>
                        </div>
                        
                        <div>
                          <h4 className="font-medium mb-2">{tx("Avoid")}</h4>
                          <div className="space-y-1">
                            {existingAnalysis.analysis.adGuidance.avoidList.map((avoid, index) => (
                              <div key={index} className="text-sm text-red-600">
                                × {avoid}
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Contextual Cues */}
                    {existingAnalysis.analysis.adGuidance.contextualCues.length > 0 && (
                      <div className="mt-6">
                        <h4 className="font-medium mb-3">{tx("Scene-Specific Guidance")}</h4>
                        <div className="space-y-3">
                          {existingAnalysis.analysis.adGuidance.contextualCues.map((cue, index) => (
                            <Card key={index} className="p-3">
                              <div className="flex items-center space-x-2 mb-2">
                                <Clock className="w-4 h-4 text-gray-500" />
                                <span className="text-sm font-mono text-gray-600">
                                  {formatTime(cue.timeRange.start)} - {formatTime(cue.timeRange.end)}
                                </span>
                              </div>
                              <div className="text-sm mb-2">
                                <span className="font-medium">{tx("Context:")}</span> {cue.visualContext}
                              </div>
                              <div className="text-sm text-blue-700 bg-blue-50 p-2 rounded">
                                <span className="font-medium">{tx("AD Suggestion:")}</span> {cue.adSuggestion}
                              </div>
                            </Card>
                          ))}
                        </div>
                      </div>
                    )}
                  </TabsContent>
                </Tabs>
              )}

              {/* User Notes Section */}
              {existingAnalysis?.analysis && (
                <div className="mt-6 pt-6 border-t">
                  <div className="flex items-center justify-between mb-3">
                    <h4 className="font-medium flex items-center space-x-2">
                      <Edit className="w-4 h-4" />
                      <span>{tx("Your Notes & Customizations")}</span>
                    </h4>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => isEditingNotes ? handleSaveNotes() : setIsEditingNotes(true)}
                      disabled={updateNotesMutation.isPending}
                    >
                      {isEditingNotes ? (
                        <>
                          <Save className="w-4 h-4 mr-1" />
                          {tx("Save")}
                        </>
                      ) : (
                        <>
                          <Edit className="w-4 h-4 mr-1" />
                          {tx("Edit")}
                        </>
                      )}
                    </Button>
                  </div>

                  <Textarea
                    value={userNotes}
                    onChange={(e) => setUserNotes(e.target.value)}
                    disabled={!isEditingNotes}
                    placeholder={tx("Add your own notes about characters, scene context, or AD priorities...")}
                    className="mb-4"
                    rows={4}
                  />

                  <div className="text-xs text-gray-500">
                    {tx("Analysis processed:")} {new Date(existingAnalysis.analysis.processedAt).toLocaleString(formatLocale())}
                    {existingAnalysis.analysis.userNotes && (
                      <span className="ml-4">
                        {tx("Last edited:")} {existingAnalysis.analysis.lastEditedAt ? 
                          new Date(existingAnalysis.analysis.lastEditedAt).toLocaleString(formatLocale()) : 
                          tx("Never")
                        }
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
          </ScrollArea>
        </CardContent>
      </Card>
    </div>
  );
}