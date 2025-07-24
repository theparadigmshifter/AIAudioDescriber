import { useState, useEffect } from "react";
import { Link, useRoute } from "wouter";
import { ArrowLeft, Save, Play, Pause, Download, RefreshCw } from "lucide-react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { useToast } from "@/hooks/use-toast";

interface ScriptSegment {
  id: number;
  startTime: number;
  endTime: number;
  text: string;
  emotion: string;
  description: string;
  isEditing: boolean;
}

interface ScriptData {
  fileId: number;
  fileName: string;
  segments: ScriptSegment[];
  totalDuration: number;
}

export default function ScriptEditor() {
  const [, params] = useRoute("/script/:fileId");
  const fileId = parseInt(params?.fileId || "0");
  const [editingSegment, setEditingSegment] = useState<number | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const { toast } = useToast();

  // Fetch script data
  const { data: scriptData, isLoading } = useQuery<ScriptData>({
    queryKey: ["/api/script", fileId],
    enabled: !!fileId,
  });

  // Save script changes
  const saveScriptMutation = useMutation({
    mutationFn: async (updatedScript: ScriptData) => {
      const response = await fetch(`/api/script/${fileId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updatedScript),
      });
      if (!response.ok) throw new Error("Failed to save script");
      return response.json();
    },
    onSuccess: () => {
      toast({ title: "Script saved successfully" });
      queryClient.invalidateQueries({ queryKey: ["/api/script", fileId] });
    },
    onError: () => {
      toast({ title: "Failed to save script", variant: "destructive" });
    },
  });

  // Generate new description for segment
  const regenerateDescriptionMutation = useMutation({
    mutationFn: async (segmentId: number) => {
      const response = await fetch(`/api/script/${fileId}/regenerate/${segmentId}`, {
        method: "POST",
      });
      if (!response.ok) throw new Error("Failed to regenerate description");
      return response.json();
    },
    onSuccess: () => {
      toast({ title: "Description regenerated" });
      queryClient.invalidateQueries({ queryKey: ["/api/script", fileId] });
    },
  });

  const handleSaveSegment = (segmentId: number, newText: string) => {
    if (!scriptData) return;
    
    const updatedSegments = scriptData.segments.map(segment =>
      segment.id === segmentId
        ? { ...segment, description: newText, isEditing: false }
        : segment
    );
    
    const updatedScript = { ...scriptData, segments: updatedSegments };
    saveScriptMutation.mutate(updatedScript);
    setEditingSegment(null);
  };

  const handleCancelEdit = () => {
    setEditingSegment(null);
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const exportScript = () => {
    if (!scriptData) return;
    
    const scriptText = scriptData.segments
      .map(segment => 
        `[${formatTime(segment.startTime)} - ${formatTime(segment.endTime)}]\n` +
        `Dialogue: "${segment.text}" (${segment.emotion})\n` +
        `Description: ${segment.description}\n\n`
      )
      .join('');
    
    const blob = new Blob([scriptText], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${scriptData.fileName}-script.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-lg">Loading script editor...</div>
      </div>
    );
  }

  if (!scriptData) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <h2 className="text-xl font-semibold mb-2">Script not found</h2>
          <p className="text-muted-foreground mb-4">The requested script could not be loaded.</p>
          <Link href="/">
            <Button>Return Home</Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto p-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center space-x-4">
          <Link href="/">
            <Button variant="ghost" size="sm">
              <ArrowLeft className="w-4 h-4 mr-2" />
              Back to Files
            </Button>
          </Link>
          <div>
            <h1 className="text-2xl font-bold">{scriptData.fileName}</h1>
            <p className="text-muted-foreground">
              {scriptData.segments.length} segments • {formatTime(scriptData.totalDuration)}
            </p>
          </div>
        </div>
        
        <div className="flex items-center space-x-2">
          <Button onClick={exportScript} variant="outline" size="sm">
            <Download className="w-4 h-4 mr-2" />
            Export Script
          </Button>
          <Button
            onClick={() => saveScriptMutation.mutate(scriptData)}
            disabled={saveScriptMutation.isPending}
            size="sm"
          >
            <Save className="w-4 h-4 mr-2" />
            {saveScriptMutation.isPending ? "Saving..." : "Save All"}
          </Button>
        </div>
      </div>

      {/* Playback Controls */}
      <Card className="mb-6">
        <CardContent className="pt-6">
          <div className="flex items-center space-x-4">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsPlaying(!isPlaying)}
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            </Button>
            <div className="flex-1">
              <div className="text-sm text-muted-foreground mb-1">
                Playback Position: {formatTime(currentTime)}
              </div>
              <div className="w-full bg-gray-200 rounded-full h-2">
                <div
                  className="bg-blue-500 h-2 rounded-full transition-all"
                  style={{
                    width: `${(currentTime / scriptData.totalDuration) * 100}%`,
                  }}
                />
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Script Segments */}
      <div className="space-y-4">
        {scriptData.segments.map((segment) => (
          <Card key={segment.id} className="border-l-4 border-l-blue-500">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-3">
                  <div className="text-sm font-mono text-muted-foreground">
                    {formatTime(segment.startTime)} - {formatTime(segment.endTime)}
                  </div>
                  <Badge variant="secondary">{segment.emotion}</Badge>
                </div>
                <div className="flex items-center space-x-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => regenerateDescriptionMutation.mutate(segment.id)}
                    disabled={regenerateDescriptionMutation.isPending}
                  >
                    <RefreshCw className="w-3 h-3 mr-1" />
                    Regenerate
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setEditingSegment(segment.id)}
                  >
                    Edit
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                <div>
                  <div className="text-sm font-medium text-muted-foreground mb-1">
                    Original Dialogue:
                  </div>
                  <p className="text-sm italic">"{segment.text}"</p>
                </div>
                
                <Separator />
                
                <div>
                  <div className="text-sm font-medium text-muted-foreground mb-2">
                    Audio Description:
                  </div>
                  {editingSegment === segment.id ? (
                    <div className="space-y-2">
                      <Textarea
                        defaultValue={segment.description}
                        placeholder="Enter audio description..."
                        rows={3}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                            const target = e.target as HTMLTextAreaElement;
                            handleSaveSegment(segment.id, target.value);
                          }
                        }}
                      />
                      <div className="flex items-center space-x-2">
                        <Button
                          size="sm"
                          onClick={(e) => {
                            const textarea = e.currentTarget
                              .closest('.space-y-2')
                              ?.querySelector('textarea') as HTMLTextAreaElement;
                            if (textarea) {
                              handleSaveSegment(segment.id, textarea.value);
                            }
                          }}
                        >
                          Save
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={handleCancelEdit}
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-sm leading-relaxed">{segment.description}</p>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}