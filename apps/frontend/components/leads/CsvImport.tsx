'use client';

import { useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';
import { Upload, CheckCircle, AlertCircle } from 'lucide-react';

interface ImportResult {
  imported: number;
  skipped: number;
  errors: string[];
}

interface CsvImportProps {
  onSuccess: () => void;
}

export function CsvImport({ onSuccess }: CsvImportProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [result, setResult] = useState<ImportResult | null>(null);

  const { mutate: importCsv, isPending } = useMutation({
    mutationFn: async (file: File): Promise<ImportResult> => {
      const formData = new FormData();
      formData.append('file', file);
      const { data } = await api.post('/leads/import', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      return data;
    },
    onSuccess: (data) => {
      setResult(data);
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      if (data.errors.length === 0) {
        toast({ title: `Imported ${data.imported} leads` });
      }
    },
    onError: () => toast({ title: 'Import failed', variant: 'destructive' }),
  });

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) importCsv(file);
  };

  return (
    <div className="space-y-4">
      <div
        className="border-2 border-dashed border-border rounded-lg p-8 text-center cursor-pointer hover:bg-muted/50 transition-colors"
        onClick={() => fileRef.current?.click()}
      >
        <Upload className="h-8 w-8 text-muted-foreground mx-auto mb-2" />
        <p className="text-sm font-medium">Click to upload CSV</p>
        <p className="text-xs text-muted-foreground mt-1">
          Required columns: company_name, website
        </p>
        <input
          ref={fileRef}
          type="file"
          accept=".csv"
          className="hidden"
          onChange={handleFile}
        />
      </div>

      {isPending && (
        <p className="text-sm text-center text-muted-foreground">Importing...</p>
      )}

      {result && (
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-sm text-green-600">
            <CheckCircle className="h-4 w-4" />
            {result.imported} leads imported
          </div>
          {result.skipped > 0 && (
            <p className="text-sm text-muted-foreground">{result.skipped} rows skipped</p>
          )}
          {result.errors.length > 0 && (
            <div className="space-y-1">
              {result.errors.map((err, i) => (
                <div key={i} className="flex items-start gap-2 text-xs text-destructive">
                  <AlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                  {err}
                </div>
              ))}
            </div>
          )}
          <Button size="sm" onClick={onSuccess} className="w-full">Done</Button>
        </div>
      )}
    </div>
  );
}
