'use client';

import { useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';
import { Upload, CheckCircle, AlertCircle, Loader2, RotateCcw } from 'lucide-react';

interface ImportResult {
  imported: number;
  skipped: number;
  errors: string[];
}

interface CsvImportProps {
  onSuccess: () => void;
}

/** Extract the French server message (class-validator returns string | string[]). */
function serverMessage(err: unknown, fallback: string): string {
  const msg = (err as { response?: { data?: { message?: string | string[] } } })
    ?.response?.data?.message;
  if (Array.isArray(msg)) return msg[0] ?? fallback;
  return msg ?? fallback;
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
      if (data.imported > 0 && data.skipped === 0) {
        toast({ title: `✓ ${data.imported} lead${data.imported > 1 ? 's' : ''} importé${data.imported > 1 ? 's' : ''}` });
      } else if (data.imported > 0) {
        toast({
          title: `${data.imported} importé${data.imported > 1 ? 's' : ''}, ${data.skipped} ignoré${data.skipped > 1 ? 's' : ''}`,
          description: 'Les lignes ignorées sont des doublons ou des lignes incomplètes (détail ci-dessous).',
        });
      } else {
        toast({
          title: 'Aucun lead importé',
          description: 'Toutes les lignes étaient des doublons ou incomplètes.',
          variant: 'destructive',
        });
      }
    },
    onError: (err) =>
      toast({
        title: "Échec de l'import",
        description: serverMessage(err, 'Vérifiez le format du fichier et réessayez.'),
        variant: 'destructive',
      }),
  });

  // Doit rester alignée avec la limite Multer côté backend
  // (`FileInterceptor('file', { limits: { fileSize: ... } })` dans leads.controller.ts).
  const MAX_FILE_SIZE = 10 * 1024 * 1024;

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      // Rejet immédiat côté client : évite d'attendre la fin de l'upload
      // (potentiellement long sur mobile) pour découvrir que le fichier est
      // trop volumineux — le backend le rejetterait de toute façon.
      if (file.size > MAX_FILE_SIZE) {
        toast({
          title: 'Fichier trop volumineux',
          description: `"${file.name}" dépasse la limite de 10 Mo. Réduisez le fichier ou scindez-le en plusieurs imports.`,
          variant: 'destructive',
        });
        e.target.value = '';
        return;
      }
      importCsv(file);
    }
    // Reset so selecting the same file again re-triggers onChange
    e.target.value = '';
  };

  return (
    <div className="space-y-4">
      {!result && (
        <div
          className={`border-2 border-dashed border-border rounded-lg p-8 text-center transition-colors ${
            isPending ? 'opacity-60 cursor-wait' : 'cursor-pointer hover:bg-muted/50'
          }`}
          onClick={() => !isPending && fileRef.current?.click()}
        >
          {isPending ? (
            <>
              <Loader2 className="h-8 w-8 text-muted-foreground mx-auto mb-2 animate-spin" />
              <p className="text-sm font-medium">Import en cours…</p>
              <p className="text-xs text-muted-foreground mt-1">
                Vérification des doublons et création des leads
              </p>
            </>
          ) : (
            <>
              <Upload className="h-8 w-8 text-muted-foreground mx-auto mb-2" />
              <p className="text-sm font-medium">Cliquez pour choisir un fichier CSV</p>
              <p className="text-xs text-muted-foreground mt-1">
                Colonnes requises : <code className="font-mono">company_name</code>,{' '}
                <code className="font-mono">website</code> — 10 Mo max
              </p>
              <p className="text-xs text-muted-foreground/70 mt-0.5">
                Optionnelles : niche, city, country, contact_name, contact_email, phone, notes
              </p>
            </>
          )}
        </div>
      )}

      {/* Kept outside the conditional blocks so "Importer un autre fichier"
          can trigger it while the result panel is displayed. */}
      <input
        ref={fileRef}
        type="file"
        accept=".csv"
        className="hidden"
        disabled={isPending}
        onChange={handleFile}
      />


      {result && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-sm text-green-600">
            <CheckCircle className="h-4 w-4" />
            {result.imported > 0
              ? `${result.imported} lead${result.imported > 1 ? 's' : ''} importé${result.imported > 1 ? 's' : ''}`
              : 'Aucun nouveau lead importé'}
          </div>
          {result.skipped > 0 && (
            <p className="text-sm text-muted-foreground">
              {result.skipped} ligne{result.skipped > 1 ? 's' : ''} ignorée{result.skipped > 1 ? 's' : ''}{' '}
              (doublons ou colonnes manquantes)
            </p>
          )}
          {result.errors.length > 0 && (
            <div className="space-y-1 max-h-40 overflow-y-auto rounded-md border bg-red-50/40 p-2">
              {result.errors.map((err, i) => (
                <div key={i} className="flex items-start gap-2 text-xs text-destructive">
                  <AlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                  {err}
                </div>
              ))}
            </div>
          )}
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              className="flex-1"
              onClick={() => {
                setResult(null);
                fileRef.current?.click();
              }}
            >
              <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
              Importer un autre fichier
            </Button>
            <Button size="sm" className="flex-1" onClick={onSuccess}>
              Terminé
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
