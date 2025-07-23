import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { ProcessingConfig } from "@shared/schema";

export function ConfigurationPanel() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [config, setConfig] = useState({
    audioQuality: "high",
    processingMode: "balanced",
    descriptionStyle: "detailed",
    autoProcess: true,
  });

  const { data: serverConfig } = useQuery<ProcessingConfig>({
    queryKey: ["/api/config"],
  });

  useEffect(() => {
    if (serverConfig) {
      setConfig({
        audioQuality: serverConfig.audioQuality,
        processingMode: serverConfig.processingMode,
        descriptionStyle: serverConfig.descriptionStyle,
        autoProcess: serverConfig.autoProcess,
      });
    }
  }, [serverConfig]);

  const updateConfigMutation = useMutation({
    mutationFn: async (newConfig: typeof config) => {
      await apiRequest('POST', '/api/config', newConfig);
    },
    onSuccess: () => {
      toast({
        title: "Configuration updated",
        description: "Your processing settings have been saved.",
      });
      queryClient.invalidateQueries({ queryKey: ["/api/config"] });
    },
    onError: (error: Error) => {
      toast({
        title: "Update failed",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const handleConfigChange = (key: string, value: string | boolean) => {
    const newConfig = { ...config, [key]: value };
    setConfig(newConfig);
    updateConfigMutation.mutate(newConfig);
  };

  return (
    <Card className="shadow-sm border border-gray-200 overflow-hidden">
      <CardHeader className="border-b border-gray-100">
        <h2 className="text-lg font-semibold text-gray-900 mb-2">Processing Configuration</h2>
        <p className="text-sm text-gray-600">Configure AI processing settings and output preferences</p>
      </CardHeader>
      
      <CardContent className="p-6 space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <Label htmlFor="audioQuality" className="text-sm font-medium text-gray-700 mb-2 block">
              Audio Quality
            </Label>
            <Select 
              value={config.audioQuality} 
              onValueChange={(value) => handleConfigChange('audioQuality', value)}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="standard">Standard (16kHz)</SelectItem>
                <SelectItem value="high">High (44.1kHz)</SelectItem>
                <SelectItem value="premium">Premium (48kHz)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          
          <div>
            <Label htmlFor="processingMode" className="text-sm font-medium text-gray-700 mb-2 block">
              Processing Mode
            </Label>
            <Select 
              value={config.processingMode} 
              onValueChange={(value) => handleConfigChange('processingMode', value)}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="fast">Fast Processing</SelectItem>
                <SelectItem value="balanced">Balanced</SelectItem>
                <SelectItem value="quality">High Quality</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div>
          <Label className="text-sm font-medium text-gray-700 mb-2 block">
            Description Style
          </Label>
          <RadioGroup 
            value={config.descriptionStyle} 
            onValueChange={(value) => handleConfigChange('descriptionStyle', value)}
            className="grid grid-cols-1 sm:grid-cols-3 gap-3"
          >
            <div className="flex items-center space-x-2 p-3 border border-gray-300 rounded-lg cursor-pointer hover:bg-gray-50">
              <RadioGroupItem value="concise" id="concise" />
              <Label htmlFor="concise" className="text-sm text-gray-700 cursor-pointer">Concise</Label>
            </div>
            <div className={`flex items-center space-x-2 p-3 border rounded-lg cursor-pointer ${
              config.descriptionStyle === 'detailed' ? 'border-primary bg-primary/5' : 'border-gray-300 hover:bg-gray-50'
            }`}>
              <RadioGroupItem value="detailed" id="detailed" />
              <Label htmlFor="detailed" className="text-sm text-gray-700 cursor-pointer">Detailed</Label>
            </div>
            <div className="flex items-center space-x-2 p-3 border border-gray-300 rounded-lg cursor-pointer hover:bg-gray-50">
              <RadioGroupItem value="narrative" id="narrative" />
              <Label htmlFor="narrative" className="text-sm text-gray-700 cursor-pointer">Narrative</Label>
            </div>
          </RadioGroup>
        </div>

        <div className="flex items-center justify-between p-4 bg-gray-50 rounded-lg">
          <div>
            <h4 className="text-sm font-medium text-gray-900">Auto-process uploads</h4>
            <p className="text-xs text-gray-500">Start processing immediately after upload</p>
          </div>
          <Switch
            checked={config.autoProcess}
            onCheckedChange={(checked) => handleConfigChange('autoProcess', checked)}
          />
        </div>
      </CardContent>
    </Card>
  );
}
