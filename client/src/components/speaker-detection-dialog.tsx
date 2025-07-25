import { useState, useEffect } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { 
  Users, 
  Camera, 
  CheckCircle, 
  AlertCircle, 
  Loader2, 
  User, 
  Edit3,
  Save,
  X
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";

interface SpeakerSegment {
  start: number;
  end: number;
  speaker: string;
  confidence: number;
}

interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
  speaker?: string;
}

interface SpeakerDetectionResult {
  success: boolean;
  speakers: SpeakerSegment[];
  thumbnails: { [speakerId: string]: string };
  speakerCount: number;
  message: string;
}

interface SpeakerDetectionDialogProps {
  fileId: number;
  isOpen: boolean;
  onClose: () => void;
  onComplete: () => void;
}

export function SpeakerDetectionDialog({
  fileId,
  isOpen,
  onClose,
  onComplete
}: SpeakerDetectionDialogProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  
  const [stage, setStage] = useState<'detecting' | 'validating' | 'completed' | 'error'>('detecting');
  const [progress, setProgress] = useState(0);
  const [detectionResult, setDetectionResult] = useState<SpeakerDetectionResult | null>(null);
  const [speakerLabels, setSpeakerLabels] = useState<{ [speakerId: string]: string }>({});
  const [editingSpeaker, setEditingSpeaker] = useState<string | null>(null);

  const detectSpeakersMutation = useMutation({
    mutationFn: async () => {
      const response = await apiRequest('POST', `/api/files/${fileId}/detect-speakers`);
      return response.json();
    },
    onSuccess: (data: SpeakerDetectionResult) => {
      console.log('Speaker detection completed:', data);
      setDetectionResult(data);
      setStage('validating');
      
      // Initialize speaker labels
      const initialLabels: { [speakerId: string]: string } = {};
      Object.keys(data.thumbnails).forEach((speakerId, index) => {
        initialLabels[speakerId] = `Speaker ${index + 1}`;
      });
      setSpeakerLabels(initialLabels);
      
      toast({
        title: "Speaker Detection Complete",
        description: `Found ${data.speakerCount} speakers with thumbnails`,
      });
    },
    onError: (error: any) => {
      console.error('Speaker detection failed:', error);
      setStage('error');
      toast({
        title: "Speaker Detection Failed",
        description: error.message || "Unknown error occurred",
        variant: "destructive",
      });
    }
  });

  const validateSpeakersMutation = useMutation({
    mutationFn: async (corrections: { [timestamp: string]: string }) => {
      const response = await apiRequest('POST', `/api/files/${fileId}/validate-speakers`, {
        speakerCorrections: corrections
      });
      return response.json();
    },
    onSuccess: () => {
      setStage('completed');
      toast({
        title: "Speaker Validation Complete",
        description: "Speaker assignments have been updated",
      });
      
      // Refresh file data
      queryClient.invalidateQueries({ queryKey: ["/api/files"] });
      
      setTimeout(() => {
        onComplete();
        onClose();
      }, 1500);
    },
    onError: (error: any) => {
      toast({
        title: "Validation Failed",
        description: error.message || "Unknown error occurred",
        variant: "destructive",
      });
    }
  });

  // Start detection when dialog opens
  useEffect(() => {
    if (isOpen && stage === 'detecting') {
      detectSpeakersMutation.mutate();
      
      // Simulate progress updates
      const interval = setInterval(() => {
        setProgress(prev => {
          const next = prev + 10;
          if (next >= 100) {
            clearInterval(interval);
            return 100;
          }
          return next;
        });
      }, 500);

      return () => clearInterval(interval);
    }
  }, [isOpen, stage]);

  const handleSpeakerLabelChange = (speakerId: string, newLabel: string) => {
    setSpeakerLabels(prev => ({
      ...prev,
      [speakerId]: newLabel
    }));
  };

  const handleValidateAndSave = () => {
    // For now, we'll save without specific corrections
    // In a full implementation, you'd track which segments need correction
    validateSpeakersMutation.mutate({});
  };

  const renderDetectionStage = () => (
    <div className="space-y-6">
      <div className="text-center">
        <Loader2 className="w-12 h-12 animate-spin text-blue-500 mx-auto mb-4" />
        <h3 className="text-lg font-semibold mb-2">Detecting Speakers</h3>
        <p className="text-gray-600 mb-4">
          Analyzing audio patterns and generating thumbnails...
        </p>
      </div>
      
      <div className="space-y-2">
        <div className="flex justify-between text-sm">
          <span>Processing...</span>
          <span>{progress}%</span>
        </div>
        <Progress value={progress} className="h-2" />
      </div>

      <div className="bg-blue-50 p-4 rounded-lg">
        <div className="flex items-center space-x-2 text-blue-700">
          <Camera className="w-5 h-5" />
          <span className="font-medium">What's happening:</span>
        </div>
        <ul className="mt-2 text-sm text-blue-600 space-y-1">
          <li>• Analyzing speech gaps and vocal patterns</li>
          <li>• Capturing video thumbnails for each speaker</li>
          <li>• Assigning speakers to transcript segments</li>
        </ul>
      </div>
    </div>
  );

  const renderValidationStage = () => (
    <div className="space-y-6">
      <div className="text-center">
        <CheckCircle className="w-12 h-12 text-green-500 mx-auto mb-4" />
        <h3 className="text-lg font-semibold mb-2">Speaker Detection Complete</h3>
        <p className="text-gray-600 mb-4">
          Review and label the detected speakers below
        </p>
      </div>

      {detectionResult && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <Users className="w-5 h-5 text-blue-500" />
              <span className="font-medium">
                Found {detectionResult.speakerCount} speakers
              </span>
            </div>
            <Badge variant="secondary">
              {Object.keys(detectionResult.thumbnails).length} thumbnails
            </Badge>
          </div>

          <div className="grid gap-4">
            {Object.entries(detectionResult.thumbnails).map(([speakerId, thumbnailPath]) => (
              <Card key={speakerId} className="overflow-hidden">
                <CardContent className="p-4">
                  <div className="flex items-center space-x-4">
                    {/* Speaker Thumbnail */}
                    <div className="flex-shrink-0">
                      <img
                        src={`/${thumbnailPath}`}
                        alt={`${speakerId} thumbnail`}
                        className="w-16 h-16 rounded-lg object-cover border-2 border-gray-200"
                        onError={(e) => {
                          // Fallback to icon if thumbnail fails to load
                          const target = e.target as HTMLImageElement;
                          target.style.display = 'none';
                        }}
                      />
                      <div className="w-16 h-16 rounded-lg bg-gray-100 flex items-center justify-center">
                        <User className="w-8 h-8 text-gray-400" />
                      </div>
                    </div>

                    {/* Speaker Info */}
                    <div className="flex-1">
                      <div className="flex items-center space-x-2 mb-2">
                        <Badge variant="outline">{speakerId}</Badge>
                        <span className="text-sm text-gray-500">
                          {detectionResult.speakers.filter(s => s.speaker === speakerId).length} segments
                        </span>
                      </div>

                      {/* Editable Label */}
                      <div className="flex items-center space-x-2">
                        {editingSpeaker === speakerId ? (
                          <div className="flex items-center space-x-2 flex-1">
                            <Input
                              value={speakerLabels[speakerId] || ''}
                              onChange={(e) => handleSpeakerLabelChange(speakerId, e.target.value)}
                              placeholder="Enter speaker name"
                              className="flex-1"
                            />
                            <Button
                              size="sm"
                              onClick={() => setEditingSpeaker(null)}
                              className="px-2"
                            >
                              <Save className="w-4 h-4" />
                            </Button>
                          </div>
                        ) : (
                          <div className="flex items-center space-x-2 flex-1">
                            <span className="font-medium">
                              {speakerLabels[speakerId] || speakerId}
                            </span>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setEditingSpeaker(speakerId)}
                              className="px-2"
                            >
                              <Edit3 className="w-4 h-4" />
                            </Button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          <div className="flex justify-end space-x-2">
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button 
              onClick={handleValidateAndSave}
              disabled={validateSpeakersMutation.isPending}
            >
              {validateSpeakersMutation.isPending ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin mr-2" />
                  Saving...
                </>
              ) : (
                'Confirm & Save'
              )}
            </Button>
          </div>
        </div>
      )}
    </div>
  );

  const renderCompletedStage = () => (
    <div className="text-center space-y-4">
      <CheckCircle className="w-16 h-16 text-green-500 mx-auto" />
      <h3 className="text-xl font-semibold text-green-700">
        Speaker Detection Complete!
      </h3>
      <p className="text-gray-600">
        Speakers have been detected and assigned to transcript segments.
      </p>
    </div>
  );

  const renderErrorStage = () => (
    <div className="text-center space-y-4">
      <AlertCircle className="w-16 h-16 text-red-500 mx-auto" />
      <h3 className="text-xl font-semibold text-red-700">
        Detection Failed
      </h3>
      <p className="text-gray-600">
        Speaker detection could not be completed. Please try again.
      </p>
      <Button onClick={() => {
        setStage('detecting');
        setProgress(0);
        detectSpeakersMutation.mutate();
      }}>
        Retry Detection
      </Button>
    </div>
  );

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center space-x-2">
            <Users className="w-5 h-5" />
            <span>Speaker Detection & Thumbnails</span>
          </DialogTitle>
        </DialogHeader>

        <div className="py-4">
          {stage === 'detecting' && renderDetectionStage()}
          {stage === 'validating' && renderValidationStage()}
          {stage === 'completed' && renderCompletedStage()}
          {stage === 'error' && renderErrorStage()}
        </div>
      </DialogContent>
    </Dialog>
  );
}