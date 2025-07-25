import { useState, useEffect } from "react";
import { useMutation } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Loader2, Users, Edit2, Check, X } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";

interface Speaker {
  speaker: string;
  confidence: number;
  start: number;
  end: number;
}

interface SpeakerDetectionResult {
  speakers: Speaker[];
  thumbnails: Record<string, string>;
  speakerCount: number;
  message: string;
}

interface SpeakerDetectionDialogProps {
  isOpen: boolean;
  onClose: () => void;
  fileId: number | null;
  onComplete: () => void;
}

export function SpeakerDetectionDialog({
  isOpen,
  onClose,
  fileId,
  onComplete
}: SpeakerDetectionDialogProps) {
  const { toast } = useToast();
  const [detectionResult, setDetectionResult] = useState<SpeakerDetectionResult | null>(null);
  const [speakerNames, setSpeakerNames] = useState<Record<string, string>>({});
  const [editingSpeaker, setEditingSpeaker] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  // Reset state when dialog opens
  useEffect(() => {
    if (isOpen && fileId) {
      setDetectionResult(null);
      setSpeakerNames({});
      setEditingSpeaker(null);
      // Auto-trigger speaker detection
      detectSpeakers();
    }
  }, [isOpen, fileId]);

  const detectSpeakers = async () => {
    if (!fileId) return;
    
    setIsProcessing(true);
    try {
      const response = await apiRequest('POST', `/api/files/${fileId}/detect-speakers`);
      const result = await response.json();
      
      if (result.success) {
        setDetectionResult(result);
        
        // Initialize speaker names with default values
        const initialNames: Record<string, string> = {};
        Object.keys(result.thumbnails).forEach((speaker, index) => {
          initialNames[speaker] = `Speaker ${index + 1}`;
        });
        setSpeakerNames(initialNames);
        
        toast({
          title: "Speakers Detected",
          description: `Found ${result.speakerCount} speakers with thumbnails`,
        });
      } else {
        throw new Error(result.message || 'Detection failed');
      }
    } catch (error) {
      toast({
        title: "Detection Failed",
        description: error instanceof Error ? error.message : 'Unknown error occurred',
        variant: "destructive",
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSpeakerNameChange = (speaker: string, newName: string) => {
    setSpeakerNames(prev => ({
      ...prev,
      [speaker]: newName
    }));
  };

  const startEditingSpeaker = (speaker: string) => {
    setEditingSpeaker(speaker);
  };

  const confirmSpeakerName = (speaker: string) => {
    setEditingSpeaker(null);
  };

  const cancelSpeakerEdit = (speaker: string) => {
    // Reset to original name
    if (detectionResult) {
      const index = Object.keys(detectionResult.thumbnails).indexOf(speaker);
      setSpeakerNames(prev => ({
        ...prev,
        [speaker]: `Speaker ${index + 1}`
      }));
    }
    setEditingSpeaker(null);
  };

  const handleConfirmAndClose = () => {
    onComplete();
    onClose();
    toast({
      title: "Speaker Detection Complete",
      description: "Speakers have been detected and configured",
    });
  };

  if (!isOpen) return null;

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-4xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center space-x-2">
            <Users className="w-5 h-5" />
            <span>Interactive Speaker Detection</span>
          </DialogTitle>
          <DialogDescription>
            Identifying speakers in your media file. You can customize speaker names below.
          </DialogDescription>
        </DialogHeader>

        {isProcessing && (
          <div className="flex items-center justify-center py-12">
            <div className="text-center space-y-4">
              <Loader2 className="w-8 h-8 animate-spin mx-auto text-blue-500" />
              <div>
                <h3 className="font-medium">Analyzing Audio...</h3>
                <p className="text-sm text-gray-500 mt-1">
                  Detecting speakers and extracting thumbnails
                </p>
              </div>
            </div>
          </div>
        )}

        {detectionResult && !isProcessing && (
          <div className="space-y-6">
            <div className="bg-green-50 border border-green-200 rounded-lg p-4">
              <div className="flex items-center space-x-2">
                <div className="w-2 h-2 bg-green-500 rounded-full"></div>
                <span className="font-medium text-green-800">Detection Complete</span>
              </div>
              <p className="text-sm text-green-700 mt-1">
                {detectionResult.message}
              </p>
            </div>

            <div>
              <h3 className="font-medium mb-4">Detected Speakers</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {Object.entries(detectionResult.thumbnails).map(([speaker, thumbnail], index) => {
                  const speakerData = detectionResult.speakers.find(s => s.speaker === speaker);
                  
                  return (
                    <Card key={speaker} className="overflow-hidden">
                      <CardContent className="p-4">
                        <div className="space-y-3">
                          {/* Speaker Thumbnail */}
                          <div className="flex justify-center">
                            <img
                              src={`/${thumbnail}`}
                              alt={`${speaker} thumbnail`}
                              className="w-24 h-24 rounded-full object-cover border-2 border-gray-200"
                              onError={(e) => {
                                console.log('Thumbnail error:', e.currentTarget.src);
                                e.currentTarget.style.display = 'none';
                              }}
                            />
                          </div>

                          {/* Speaker Info */}
                          <div className="text-center space-y-2">
                            <Badge variant="outline" className="text-xs">
                              {speaker}
                            </Badge>
                            
                            {speakerData && (
                              <div className="text-xs text-gray-500">
                                Confidence: {Math.round(speakerData.confidence * 100)}%
                              </div>
                            )}

                            {/* Editable Speaker Name */}
                            <div className="space-y-2">
                              {editingSpeaker === speaker ? (
                                <div className="flex items-center space-x-1">
                                  <Input
                                    value={speakerNames[speaker] || ''}
                                    onChange={(e) => handleSpeakerNameChange(speaker, e.target.value)}
                                    className="text-sm h-8"
                                    placeholder="Speaker name"
                                  />
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => confirmSpeakerName(speaker)}
                                    className="h-8 w-8 p-0 text-green-600"
                                  >
                                    <Check className="w-4 h-4" />
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => cancelSpeakerEdit(speaker)}
                                    className="h-8 w-8 p-0 text-gray-400"
                                  >
                                    <X className="w-4 h-4" />
                                  </Button>
                                </div>
                              ) : (
                                <div className="flex items-center justify-center space-x-2">
                                  <span className="font-medium">
                                    {speakerNames[speaker] || `Speaker ${index + 1}`}
                                  </span>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => startEditingSpeaker(speaker)}
                                    className="h-6 w-6 p-0 text-gray-400 hover:text-blue-600"
                                  >
                                    <Edit2 className="w-3 h-3" />
                                  </Button>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex justify-between pt-4 border-t">
              <Button variant="outline" onClick={detectSpeakers}>
                Re-detect Speakers
              </Button>
              
              <div className="space-x-2">
                <Button variant="outline" onClick={onClose}>
                  Cancel
                </Button>
                <Button onClick={handleConfirmAndClose}>
                  Confirm & Continue
                </Button>
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}