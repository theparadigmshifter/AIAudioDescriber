import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { Settings, Mic, Globe, Heart, Zap } from "lucide-react";

import { t as tx } from "@/i18n";
interface SettingsConfig {
  voiceModel: string;
  language: string;
  emotionStrategy: 'preserve' | 'neutralize';
  ocrEnabled: boolean;
  adTiming: 'conservative' | 'balanced' | 'aggressive';
}

interface SettingsPreviewPanelProps {
  isVisible: boolean;
  onSettingsChange?: (settings: SettingsConfig) => void;
}

export function SettingsPreviewPanel({ 
  isVisible, 
  onSettingsChange 
}: SettingsPreviewPanelProps) {
  const [settings, setSettings] = useState<SettingsConfig>({
    voiceModel: 'female-calm',
    language: 'en',
    emotionStrategy: 'preserve',
    ocrEnabled: true,
    adTiming: 'balanced'
  });

  const handleSettingChange = <K extends keyof SettingsConfig>(
    key: K, 
    value: SettingsConfig[K]
  ) => {
    const newSettings = { ...settings, [key]: value };
    setSettings(newSettings);
    onSettingsChange?.(newSettings);
  };

  if (!isVisible) return null;

  return (
    <Card className="mb-6 border-purple-200 bg-gradient-to-br from-purple-50 to-blue-50">
      <CardHeader className="pb-4">
        <CardTitle className="flex items-center space-x-2 text-lg">
          <Settings className="w-5 h-5 text-purple-600" />
          <span>{tx("Audio Description Settings")}</span>
          <Badge variant="secondary" className="text-xs">{tx("Preview")}</Badge>
        </CardTitle>
      </CardHeader>
      
      <CardContent className="space-y-6">
        {/* Voice Model Selection */}
        <div className="space-y-3">
          <div className="flex items-center space-x-2">
            <Mic className="w-4 h-4 text-blue-600" />
            <Label className="font-medium">{tx("Voice Model")}</Label>
          </div>
          
          <Select 
            value={settings.voiceModel} 
            onValueChange={(value) => handleSettingChange('voiceModel', value)}
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder={tx("Select voice model")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="female-calm">{tx("🎤 Female (Calm & Professional)")}</SelectItem>
              <SelectItem value="male-narrator">{tx("🎙️ Male (Documentary Narrator)")}</SelectItem>
              <SelectItem value="energetic-young">{tx("⚡ Energetic (Young Adult)")}</SelectItem>
              <SelectItem value="professional">{tx("💼 Professional (Neutral)")}</SelectItem>
              <SelectItem value="warm-friendly">{tx("😊 Warm & Friendly")}</SelectItem>
            </SelectContent>
          </Select>
          
          <p className="text-xs text-gray-500">
            {tx("Voice model determines the tone and style of generated audio descriptions")}
          </p>
        </div>

        <Separator />

        {/* Language Selection */}
        <div className="space-y-3">
          <div className="flex items-center space-x-2">
            <Globe className="w-4 h-4 text-green-600" />
            <Label className="font-medium">{tx("Language")}</Label>
          </div>
          
          <Select 
            value={settings.language} 
            onValueChange={(value) => handleSettingChange('language', value)}
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder={tx("Select language")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="en">{tx("🇺🇸 English")}</SelectItem>
              <SelectItem value="es">{tx("🇪🇸 Español")}</SelectItem>
              <SelectItem value="fr">{tx("🇫🇷 Français")}</SelectItem>
              <SelectItem value="de">{tx("🇩🇪 Deutsch")}</SelectItem>
              <SelectItem value="it">{tx("🇮🇹 Italiano")}</SelectItem>
              <SelectItem value="pt">{tx("🇧🇷 Português")}</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <Separator />

        {/* Emotion Strategy */}
        <div className="space-y-3">
          <div className="flex items-center space-x-2">
            <Heart className="w-4 h-4 text-red-500" />
            <Label className="font-medium">{tx("Emotion Strategy")}</Label>
          </div>
          
          <Select 
            value={settings.emotionStrategy} 
            onValueChange={(value: 'preserve' | 'neutralize') => 
              handleSettingChange('emotionStrategy', value)
            }
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder={tx("Select emotion handling")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="preserve">{tx("🎭 Preserve Original Emotions")}</SelectItem>
              <SelectItem value="neutralize">{tx("😐 Neutralize for Accessibility")}</SelectItem>
            </SelectContent>
          </Select>
          
          <p className="text-xs text-gray-500">
            {settings.emotionStrategy === 'preserve' 
              ? tx("Voice will reflect scene emotions (dramatic, tense, cheerful)")
              : tx("Voice remains neutral and professional throughout")
            }
          </p>
        </div>

        <Separator />

        {/* Advanced Options */}
        <div className="space-y-4">
          <Label className="font-medium">{tx("Advanced Options")}</Label>
          
          {/* OCR Text Detection */}
          <div className="flex items-center justify-between">
            <div className="space-y-1">
              <Label className="text-sm">{tx("OCR Text Detection")}</Label>
              <p className="text-xs text-gray-500">{tx("Extract on-screen text from video frames")}</p>
            </div>
            <Switch
              checked={settings.ocrEnabled}
              onCheckedChange={(checked) => handleSettingChange('ocrEnabled', checked)}
            />
          </div>

          {/* AD Timing */}
          <div className="space-y-3">
            <div className="flex items-center space-x-2">
              <Zap className="w-4 h-4 text-yellow-600" />
              <Label className="text-sm">{tx("Audio Description Timing")}</Label>
            </div>
            
            <Select 
              value={settings.adTiming} 
              onValueChange={(value: 'conservative' | 'balanced' | 'aggressive') => 
                handleSettingChange('adTiming', value)
              }
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder={tx("Select timing approach")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="conservative">{tx("🐌 Conservative (2+ sec gaps only)")}</SelectItem>
                <SelectItem value="balanced">{tx("⚖️ Balanced (1.5+ sec gaps)")}</SelectItem>
                <SelectItem value="aggressive">{tx("🚀 Aggressive (1+ sec gaps)")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <Separator />

        {/* Settings Summary */}
        <div className="bg-white rounded-lg p-4 border border-gray-200">
          <h4 className="font-medium text-sm mb-3">{tx("Current Configuration")}</h4>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <span className="text-gray-500">{tx("Voice:")}</span>
              <p className="font-medium">{settings.voiceModel.replace('-', ' ')}</p>
            </div>
            <div>
              <span className="text-gray-500">{tx("Language:")}</span>
              <p className="font-medium">{settings.language.toUpperCase()}</p>
            </div>
            <div>
              <span className="text-gray-500">{tx("Emotions:")}</span>
              <p className="font-medium capitalize">{settings.emotionStrategy}</p>
            </div>
            <div>
              <span className="text-gray-500">{tx("OCR:")}</span>
              <p className="font-medium">{settings.ocrEnabled ? tx("Enabled") : tx("Disabled")}</p>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex space-x-2 pt-2">
          <Button size="sm" className="flex-1">
            {tx("Apply Settings")}
          </Button>
          <Button size="sm" variant="outline" className="flex-1">
            {tx("Reset to Default")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}