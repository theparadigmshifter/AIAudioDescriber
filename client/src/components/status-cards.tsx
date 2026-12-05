import { useQuery } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Database, Brain } from "lucide-react";
import { FaAws } from "react-icons/fa";

import { t as tx } from "@/i18n";
interface HealthStatus {
  connected: boolean;
  service: string;
  error?: string;
}

interface StorageUsage {
  used: string;
  total: string;
  percentage: number;
}

export function StatusCards() {
  const { data: s3Status } = useQuery<HealthStatus>({
    queryKey: ["/api/health/s3"],
    refetchInterval: 30000, // Check every 30 seconds
  });

  const { data: openaiStatus } = useQuery<HealthStatus>({
    queryKey: ["/api/health/openai"],
    refetchInterval: 30000,
  });

  const { data: storageUsage } = useQuery<StorageUsage>({
    queryKey: ["/api/storage/usage"],
    refetchInterval: 60000, // Check every minute
  });

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      <Card className="p-4 shadow-sm border border-gray-200">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-gray-600">{tx("AWS S3")}</p>
            <p className={`text-xs ${s3Status?.connected ? 'text-success' : 'text-error'}`}>
              {s3Status?.connected ? tx("Connected") : tx("Disconnected")}
            </p>
          </div>
          <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${s3Status?.connected ? 'bg-success/10' : 'bg-error/10'}`}>
            <FaAws className={`${s3Status?.connected ? 'text-success' : 'text-error'}`} />
          </div>
        </div>
      </Card>

      <Card className="p-4 shadow-sm border border-gray-200">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-gray-600">{tx("OpenAI API")}</p>
            <p className={`text-xs ${openaiStatus?.connected ? 'text-success' : 'text-error'}`}>
              {openaiStatus?.connected ? tx("Active") : tx("Inactive")}
            </p>
          </div>
          <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${openaiStatus?.connected ? 'bg-success/10' : 'bg-error/10'}`}>
            <Brain className={`w-4 h-4 ${openaiStatus?.connected ? 'text-success' : 'text-error'}`} />
          </div>
        </div>
      </Card>

      <Card className="p-4 shadow-sm border border-gray-200">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-gray-600">{tx("Storage Used")}</p>
            <p className="text-xs text-gray-500">
              {storageUsage ? `${storageUsage.used} / ${storageUsage.total}` : tx("0GB / 5GB")}
            </p>
          </div>
          <div className="w-8 h-8 bg-primary/10 rounded-lg flex items-center justify-center">
            <Database className="w-4 h-4 text-brand-blue-strong" />
          </div>
        </div>
      </Card>
    </div>
  );
}
