import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { Eye, Edit, Check, X, RefreshCw, FileText, Trash2, Play } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

import { t as tx, formatLocale } from "@/i18n";
interface OCRDetection {
  id: string;
  timestamp: number;
  text: string;
  confidence: number;
  bbox: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  thumbnailPath: string;
  correctedText?: string;
  isVerified: boolean;
  textType: 'title' | 'subtitle' | 'caption' | 'graphic' | 'other';
  correctedAt?: string;
}

interface OCRDetectionPanelProps {
  fileId: number;
  onClose: () => void;
  onSegmentsGenerated: (segments: any[]) => void;
}

export function OCRDetectionPanel({ fileId, onClose, onSegmentsGenerated }: OCRDetectionPanelProps) {
  const [detections, setDetections] = useState<OCRDetection[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [processingProgress, setProcessingProgress] = useState(0);
  const [processingOptions, setProcessingOptions] = useState({
    intervalSeconds: 2,
    confidenceThreshold: 60,
    minTextLength: 5,
  });
  const { toast } = useToast();

  const loadDetections = async () => {
    setIsLoading(true);
    try {
      const response = await apiRequest('GET', `/api/ocr/${fileId}`);
      const data = await response.json();
      
      if (data.success) {
        setDetections(data.detections);
      } else {
        throw new Error(data.error || 'Failed to load OCR detections');
      }
    } catch (error) {
      console.error('Error loading OCR detections:', error);
      toast({
        title: tx("Load Failed"),
        description: tx("Could not load OCR detections. Please try again."),
        variant: "destructive"
      });
    } finally {
      setIsLoading(false);
    }
  };

  const processVideo = async () => {
    setIsProcessing(true);
    setProcessingProgress(0);
    
    try {
      const response = await apiRequest('POST', `/api/ocr/process/${fileId}`, processingOptions);
      const data = await response.json();
      
      if (data.success) {
        setDetections(data.detections);
        setProcessingProgress(100);
        
        toast({
          title: tx("OCR Processing Complete"),
          description: tx("Found {{detectionsCount}} text detections in the video.", { detectionsCount: data.detectionsCount }),
        });
      } else {
        throw new Error(data.error || 'OCR processing failed');
      }
    } catch (error) {
      console.error('Error processing video for OCR:', error);
      toast({
        title: tx("Processing Failed"),
        description: error instanceof Error ? error.message : tx("OCR processing failed"),
        variant: "destructive"
      });
    } finally {
      setIsProcessing(false);
      setProcessingProgress(0);
    }
  };

  const updateDetection = async (detectionId: string, updates: Partial<OCRDetection>) => {
    try {
      const response = await apiRequest('PATCH', `/api/ocr/${fileId}/${detectionId}`, updates);
      const data = await response.json();
      
      if (data.success) {
        setDetections(prev => prev.map(d => 
          d.id === detectionId ? { ...d, ...updates } : d
        ));
        
        toast({
          title: tx("Detection Updated"),
          description: tx("OCR detection has been successfully updated."),
        });
      } else {
        throw new Error(data.error || 'Failed to update detection');
      }
    } catch (error) {
      console.error('Error updating detection:', error);
      toast({
        title: tx("Update Failed"),
        description: tx("Could not update OCR detection. Please try again."),
        variant: "destructive"
      });
    }
  };

  const deleteDetection = async (detectionId: string) => {
    try {
      const response = await apiRequest('DELETE', `/api/ocr/${fileId}/${detectionId}`);
      const data = await response.json();
      
      if (data.success) {
        setDetections(prev => prev.filter(d => d.id !== detectionId));
        
        toast({
          title: tx("Detection Deleted"),
          description: tx("OCR detection has been removed."),
        });
      } else {
        throw new Error(data.error || 'Failed to delete detection');
      }
    } catch (error) {
      console.error('Error deleting detection:', error);
      toast({
        title: tx("Delete Failed"),
        description: tx("Could not delete OCR detection. Please try again."),
        variant: "destructive"
      });
    }
  };

  const generateScriptSegments = async () => {
    try {
      const response = await apiRequest('GET', `/api/ocr/${fileId}/segments`);
      const data = await response.json();
      
      if (data.success) {
        onSegmentsGenerated(data.segments);
        
        toast({
          title: tx("Script Segments Generated"),
          description: tx("Created {{segmentsCount}} OCR segments for the script editor.", { segmentsCount: data.segmentsCount }),
        });
      } else {
        throw new Error(data.error || 'Failed to generate segments');
      }
    } catch (error) {
      console.error('Error generating script segments:', error);
      toast({
        title: tx("Generation Failed"),
        description: tx("Could not generate script segments. Please try again."),
        variant: "destructive"
      });
    }
  };

  const getTypeColor = (textType: string) => {
    switch (textType) {
      case 'title': return 'bg-blue-100 text-blue-800';
      case 'subtitle': return 'bg-green-100 text-green-800';
      case 'caption': return 'bg-yellow-100 text-yellow-800';
      case 'graphic': return 'bg-purple-100 text-purple-800';
      default: return 'bg-gray-100 text-gray-800';
    }
  };

  const getConfidenceColor = (confidence: number) => {
    if (confidence >= 80) return 'text-green-600';
    if (confidence >= 60) return 'text-yellow-600';
    return 'text-red-600';
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  useEffect(() => {
    loadDetections();
    
    // Simulate processing progress if processing
    let interval: NodeJS.Timeout;
    if (isProcessing) {
      interval = setInterval(() => {
        setProcessingProgress(prev => {
          if (prev >= 90) return prev;
          return prev + Math.random() * 10;
        });
      }, 1000);
    }
    
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [fileId, isProcessing]);

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg max-w-6xl w-full mx-4 max-h-[90vh] overflow-y-auto">
        <div className="p-6">
          {/* Header */}
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center space-x-3">
              <FileText className="w-6 h-6 text-blue-600" />
              <h2 className="text-xl font-semibold">{tx("OCR Text Detection & Verification")}</h2>
            </div>
            <Button variant="ghost" onClick={onClose}>×</Button>
          </div>

          {/* Processing Options */}
          <Card className="mb-6">
            <CardHeader>
              <CardTitle className="text-lg">{tx("OCR Processing Settings")}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-3 gap-4 mb-4">
                <div>
                  <label className="block text-sm font-medium mb-2">{tx("Frame Interval (seconds)")}</label>
                  <Input
                    type="number"
                    min="1"
                    max="10"
                    value={processingOptions.intervalSeconds}
                    onChange={(e) => setProcessingOptions(prev => ({
                      ...prev,
                      intervalSeconds: parseInt(e.target.value) || 2
                    }))}
                    disabled={isProcessing}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-2">{tx("Confidence Threshold (%)")}</label>
                  <Input
                    type="number"
                    min="30"
                    max="100"
                    value={processingOptions.confidenceThreshold}
                    onChange={(e) => setProcessingOptions(prev => ({
                      ...prev,
                      confidenceThreshold: parseInt(e.target.value) || 60
                    }))}
                    disabled={isProcessing}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-2">{tx("Min Text Length")}</label>
                  <Input
                    type="number"
                    min="1"
                    max="20"
                    value={processingOptions.minTextLength}
                    onChange={(e) => setProcessingOptions(prev => ({
                      ...prev,
                      minTextLength: parseInt(e.target.value) || 5
                    }))}
                    disabled={isProcessing}
                  />
                </div>
              </div>
              
              <div className="flex space-x-3">
                <Button 
                  onClick={processVideo}
                  disabled={isProcessing}
                  className="bg-blue-600 hover:bg-blue-700"
                >
                  {isProcessing ? (
                    <>
                      <RefreshCw className="w-4 h-4 mr-2 animate-spin" />
                      {tx("Processing Video...")}
                    </>
                  ) : (
                    <>
                      <FileText className="w-4 h-4 mr-2" />
                      {tx("Process Video for OCR")}
                    </>
                  )}
                </Button>
                <Button variant="outline" onClick={loadDetections} disabled={isLoading}>
                  <RefreshCw className="w-4 h-4 mr-2" />
                  {tx("Refresh Detections")}
                </Button>
              </div>
              
              {isProcessing && (
                <div className="mt-4">
                  <Progress value={processingProgress} className="w-full" />
                  <p className="text-sm text-gray-600 mt-2">
                    {tx("Processing video frames for text detection...")} {Math.round(processingProgress)}%
                  </p>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Detection Results */}
          <Card className="mb-6">
            <CardHeader>
              <CardTitle className="text-lg flex items-center justify-between">
                <span>{tx("OCR Detections (")}{detections.length})</span>
                {detections.length > 0 && (
                  <Button
                    size="sm"
                    onClick={generateScriptSegments}
                    className="bg-green-600 hover:bg-green-700"
                  >
                    <Play className="w-4 h-4 mr-2" />
                    {tx("Generate Script Segments")}
                  </Button>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <div className="flex items-center justify-center py-8">
                  <RefreshCw className="w-6 h-6 animate-spin mr-3" />
                  <span>{tx("Loading OCR detections...")}</span>
                </div>
              ) : detections.length === 0 ? (
                <div className="text-center py-8 text-gray-500">
                  <FileText className="w-12 h-12 mx-auto mb-3 text-gray-300" />
                  <p>{tx("No OCR detections found. Process the video to detect text on screen.")}</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {detections.map((detection) => (
                    <Card key={detection.id} className="border-2 hover:border-blue-300 transition-colors">
                      <CardContent className="p-4">
                        {/* Thumbnail and Info Header */}
                        <div className="flex space-x-4 mb-3">
                          <div className="relative">
                            <img
                              src={`/api/ocr/thumbnail/${fileId}/${detection.thumbnailPath.split('/').pop()}`}
                              alt={tx("OCR detection at {{v0}}", { v0: formatTime(detection.timestamp) })}
                              className="w-24 h-16 object-cover rounded border"
                              onError={(e) => {
                                e.currentTarget.src = '/api/placeholder/96/64';
                              }}
                            />
                            <div className="absolute -top-1 -right-1 bg-blue-600 text-white text-xs px-2 py-1 rounded">
                              {formatTime(detection.timestamp)}
                            </div>
                          </div>
                          <div className="flex-1">
                            <div className="flex items-center space-x-2 mb-2">
                              <Badge className={getTypeColor(detection.textType)}>
                                {detection.textType}
                              </Badge>
                              <span className={`text-sm font-medium ${getConfidenceColor(detection.confidence)}`}>
                                {detection.confidence.toFixed(0)}%
                              </span>
                              {detection.isVerified && (
                                <Badge variant="outline" className="text-green-600 border-green-300">
                                  {tx("Verified")}
                                </Badge>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Text Display/Edit */}
                        {editingId === detection.id ? (
                          <div className="space-y-3">
                            <Textarea
                              defaultValue={detection.correctedText || detection.text}
                              className="min-h-[60px]"
                              onKeyDown={(e) => {
                                if (e.key === 'Escape') {
                                  setEditingId(null);
                                }
                              }}
                              ref={(el) => {
                                if (el) {
                                  el.focus();
                                  el.setSelectionRange(el.value.length, el.value.length);
                                }
                              }}
                            />
                            <div className="flex space-x-2">
                              <Select
                                defaultValue={detection.textType}
                                onValueChange={(value) => {
                                  updateDetection(detection.id, { textType: value as any });
                                }}
                              >
                                <SelectTrigger className="w-32">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="title">{tx("Title")}</SelectItem>
                                  <SelectItem value="subtitle">{tx("Subtitle")}</SelectItem>
                                  <SelectItem value="caption">{tx("Caption")}</SelectItem>
                                  <SelectItem value="graphic">{tx("Graphic")}</SelectItem>
                                  <SelectItem value="other">{tx("Other")}</SelectItem>
                                </SelectContent>
                              </Select>
                              <Button
                                size="sm"
                                onClick={() => {
                                  const textarea = document.querySelector(`textarea`) as HTMLTextAreaElement;
                                  if (textarea) {
                                    updateDetection(detection.id, {
                                      correctedText: textarea.value,
                                      isVerified: true
                                    });
                                  }
                                  setEditingId(null);
                                }}
                                className="bg-green-600 hover:bg-green-700"
                              >
                                <Check className="w-4 h-4 mr-1" />
                                {tx("Save")}
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setEditingId(null)}
                              >
                                <X className="w-4 h-4 mr-1" />
                                {tx("Cancel")}
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-2">
                            <p className="text-sm bg-gray-50 p-3 rounded border">
                              {detection.correctedText || detection.text}
                            </p>
                            <div className="flex justify-between items-center">
                              <div className="text-xs text-gray-500">
                                {detection.correctedAt ? tx("Corrected {{v0}}", { v0: new Date(detection.correctedAt).toLocaleString(formatLocale()) }) : tx("Original OCR result")}
                              </div>
                              <div className="flex space-x-2">
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => setEditingId(detection.id)}
                                  title={tx("Edit text")}
                                >
                                  <Edit className="w-4 h-4" />
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => deleteDetection(detection.id)}
                                  title={tx("Delete detection")}
                                  className="text-red-600 hover:text-red-700"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </Button>
                              </div>
                            </div>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Actions */}
          <div className="flex justify-end space-x-3">
            <Button variant="outline" onClick={onClose}>
              {tx("Close")}
            </Button>
            {detections.length > 0 && (
              <Button
                onClick={() => {
                  generateScriptSegments();
                  onClose();
                }}
                className="bg-blue-600 hover:bg-blue-700"
              >
                {tx("Apply to Script Editor")}
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}