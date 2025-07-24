import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { FileVideo, FileAudio, Play, Download, Trash2, RefreshCw, Eye, FolderOpen, Edit3 } from "lucide-react";
import { Link } from "wouter";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { File } from "@shared/schema";

export function FileList() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: files = [], isLoading, refetch } = useQuery<File[]>({
    queryKey: ["/api/files"],
    refetchInterval: 5000, // Refresh every 5 seconds to update processing status
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest('DELETE', `/api/files/${id}`);
    },
    onSuccess: () => {
      toast({
        title: "File deleted",
        description: "File has been deleted successfully.",
      });
      queryClient.invalidateQueries({ queryKey: ["/api/files"] });
      queryClient.invalidateQueries({ queryKey: ["/api/storage/usage"] });
    },
    onError: (error: Error) => {
      toast({
        title: "Delete failed",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const processMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest('POST', `/api/files/${id}/process`);
    },
    onSuccess: () => {
      toast({
        title: "Processing started",
        description: "AI processing has begun for your file.",
      });
      queryClient.invalidateQueries({ queryKey: ["/api/files"] });
    },
    onError: (error: Error) => {
      toast({
        title: "Processing failed",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const formatFileSize = (bytes: number) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  };

  const formatTimeAgo = (date: string | Date) => {
    const now = new Date();
    const fileDate = new Date(date);
    const diffInMinutes = Math.floor((now.getTime() - fileDate.getTime()) / (1000 * 60));
    
    if (diffInMinutes < 1) return 'Just now';
    if (diffInMinutes < 60) return `${diffInMinutes} minute${diffInMinutes > 1 ? 's' : ''} ago`;
    
    const diffInHours = Math.floor(diffInMinutes / 60);
    if (diffInHours < 24) return `${diffInHours} hour${diffInHours > 1 ? 's' : ''} ago`;
    
    const diffInDays = Math.floor(diffInHours / 24);
    return `${diffInDays} day${diffInDays > 1 ? 's' : ''} ago`;
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'completed': return 'text-success';
      case 'processing': return 'text-warning';
      case 'failed': return 'text-error';
      default: return 'text-success';
    }
  };

  const getStatusDot = (status: string) => {
    switch (status) {
      case 'completed': return 'bg-success';
      case 'processing': return 'bg-warning';
      case 'failed': return 'bg-error';
      default: return 'bg-success';
    }
  };

  const getFileIcon = (mimeType: string) => {
    if (mimeType.startsWith('video/')) {
      return <FileVideo className="text-blue-600" />;
    } else if (mimeType.startsWith('audio/')) {
      return <FileAudio className="text-green-600" />;
    }
    return <FileVideo className="text-purple-600" />;
  };

  const getIconBackground = (mimeType: string) => {
    if (mimeType.startsWith('video/')) {
      return 'bg-blue-100';
    } else if (mimeType.startsWith('audio/')) {
      return 'bg-green-100';
    }
    return 'bg-purple-100';
  };

  if (isLoading) {
    return (
      <Card className="shadow-sm border border-gray-200">
        <CardContent className="p-12 text-center">
          <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <RefreshCw className="w-6 h-6 text-gray-400 animate-spin" />
          </div>
          <p className="text-gray-500">Loading files...</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="shadow-sm border border-gray-200 overflow-hidden">
      <CardHeader className="border-b border-gray-100">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-gray-900">Recent Files</h2>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => refetch()}
            className="text-primary hover:text-blue-600 font-medium"
          >
            <RefreshCw className="w-4 h-4 mr-1" />
            Refresh
          </Button>
        </div>
      </CardHeader>

      {files.length === 0 ? (
        <CardContent className="p-12 text-center">
          <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <FolderOpen className="w-6 h-6 text-gray-400" />
          </div>
          <h3 className="text-lg font-medium text-gray-900 mb-2">No files uploaded yet</h3>
          <p className="text-gray-500">Upload your first audio or video file to get started</p>
        </CardContent>
      ) : (
        <div className="divide-y divide-gray-100">
          {files.map((file) => (
            <div key={file.id} className="p-6 hover:bg-gray-50 transition-colors">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-4">
                  <div className={`w-12 h-12 ${getIconBackground(file.mimeType)} rounded-lg flex items-center justify-center`}>
                    {getFileIcon(file.mimeType)}
                  </div>
                  <div>
                    <h3 className="font-medium text-gray-900">{file.originalName}</h3>
                    <div className="flex items-center space-x-4 text-sm text-gray-500 mt-1">
                      <span>{formatFileSize(file.size)}</span>
                      <span>{formatTimeAgo(file.createdAt)}</span>
                      <span className="flex items-center">
                        <div className={`w-2 h-2 ${getStatusDot(file.status)} rounded-full mr-1`}></div>
                        <span className={getStatusColor(file.status)}>{file.status.charAt(0).toUpperCase() + file.status.slice(1)}</span>
                      </span>
                    </div>
                    {file.status === 'processing' && (
                      <div className="mt-2">
                        <Progress value={file.processingProgress || 0} className="w-32 h-1" />
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex items-center space-x-2">
                  {file.status === 'uploaded' && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => processMutation.mutate(file.id)}
                      disabled={processMutation.isPending}
                      className="p-2 text-gray-400 hover:text-blue-600 transition-colors"
                    >
                      <Play className="w-4 h-4" />
                    </Button>
                  )}
                  {file.status === 'processing' && (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled
                      className="p-2 text-gray-400"
                    >
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    </Button>
                  )}
                  {file.status === 'completed' && (
                    <>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="p-2 text-gray-400 hover:text-blue-600 transition-colors"
                      >
                        <Eye className="w-4 h-4" />
                      </Button>
                      <Link href={`/script/${file.id}`}>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="p-2 text-gray-400 hover:text-green-600 transition-colors"
                          title="Edit Script"
                        >
                          <Edit3 className="w-4 h-4" />
                        </Button>
                      </Link>
                    </>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    className="p-2 text-gray-400 hover:text-gray-600 transition-colors"
                  >
                    <Download className="w-4 h-4" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => deleteMutation.mutate(file.id)}
                    disabled={deleteMutation.isPending}
                    className="p-2 text-gray-400 hover:text-red-600 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
