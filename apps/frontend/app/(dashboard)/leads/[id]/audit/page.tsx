'use client';

import { useParams } from 'next/navigation';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import api from '@/lib/api';
import { Audit, AuditIssue, QuickWin } from '@seoprospect/shared';
import { useAuditRealtime } from '@/hooks/useAudit';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ScoreGauge } from '@/components/shared/ScoreGauge';
import { AlertCircle, CheckCircle, Info, Zap, MessageSquare, Printer, ArrowLeft, Clock, Share2, Copy, Check, RefreshCw, Link2Off, Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useToast } from '@/components/ui/use-toast';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

const severityIcon = {
  critical: <AlertCircle className="h-4 w-4 text-red-500" />,
  warning: <AlertCircle className="h-4 w-4 text-yellow-500" />,
  info: <Info className="h-4 w-4 text-blue-500" />,
};

const severityBg = {
  critical: 'border-red-100 bg-red-50/30',
  warning: 'border-yellow-100 bg-yellow-50/30',
  info: 'border-blue-100 bg-blue-50/30',
};

const impactColor = {
  high: 'bg-red-100 text-red-700',
  medium: 'bg-yellow-100 text-yellow-700',
  low: 'bg-green-100 text-green-700',
};

const effortColor = {
  easy: 'bg-green-50 text-green-700',
  moderate: 'bg-yellow-50 text-yellow-700',
  hard: 'bg-red-50 text-red-700',
};

function AuditLoading() {
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const interval = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(interval);
  }, []);

  const steps = [
    { label: 'Chargement de la page web', done: seconds >= 3 },
    { label: 'Analyse PageSpeed (Google)', done: seconds >= 8 },
    { label: "Analyse SEO par l'IA Claude", done: seconds >= 18 },
    { label: 'Génération des recommandations', done: seconds >= 25 },
  ];

  const progress = Math.min(95, (seconds / 30) * 100);

  return (
    <Card className="max-w-lg mx-auto mt-12">
      <CardContent className="py-10 text-center space-y-6">
        <div className="w-14 h-14 rounded-full bg-violet-100 flex items-center justify-center mx-auto">
          <Zap className="h-7 w-7 text-violet-600 animate-pulse" />
        </div>
        <div>
          <p className="font-semibold text-gray-900 mb-1">Audit SEO en cours...</p>
          <p className="text-sm text-muted-foreground">Environ 30–60 secondes</p>
        </div>

        <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-blue-500 to-violet-600 rounded-full transition-all duration-1000"
            style={{ width: `${progress}%` }}
          />
        </div>

        <div className="space-y-2 text-left">
          {steps.map((step, i) => (
            <div key={i} className="flex items-center gap-3 text-sm">
              <div className={`w-4 h-4 rounded-full shrink-0 flex items-center justify-center ${step.done ? 'bg-green-500' : 'bg-gray-200'}`}>
                {step.done && <CheckCircle className="h-3 w-3 text-white" />}
              </div>
              <span className={step.done ? 'text-gray-700' : 'text-muted-foreground'}>{step.label}</span>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
          <Clock className="h-3.5 w-3.5" />
          {seconds}s écoulées
        </div>
      </CardContent>
    </Card>
  );
}

function ShareControls({ auditId, leadId, hasShareToken }: { auditId: string; leadId: string; hasShareToken: boolean }) {
  const [copied, setCopied] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { mutate: share, isPending } = useMutation({
    mutationFn: async () => {
      const { data } = await api.post(`/audits/${auditId}/share`);
      return data as { shareUrl: string };
    },
    onSuccess: async ({ shareUrl }) => {
      // Le shareToken vient d'être (re)créé → resynchronise la liste d'audits
      // pour que l'état "lien actif" (bouton Révoquer) apparaisse.
      queryClient.invalidateQueries({ queryKey: ['lead-audits', leadId] });
      try {
        await navigator.clipboard.writeText(shareUrl);
        setCopied(true);
        setTimeout(() => setCopied(false), 3000);
        toast({
          title: '✓ Lien de partage copié',
          description: 'Envoyez-le à votre prospect — le rapport est consultable sans compte.',
        });
      } catch {
        // Presse-papiers indisponible (permissions, contexte non sécurisé) :
        // on affiche le lien pour que l'utilisateur puisse le copier manuellement.
        toast({
          title: 'Lien de partage généré',
          description: shareUrl,
          duration: 15000,
        });
      }
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast({
        title: 'Erreur',
        description: msg ?? 'Impossible de générer le lien de partage. Réessayez.',
        variant: 'destructive',
      });
    },
  });

  const { mutate: revoke, isPending: revoking } = useMutation({
    mutationFn: () => api.delete(`/audits/${auditId}/share`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['lead-audits', leadId] });
      setConfirmRevoke(false);
      toast({
        title: 'Lien de partage révoqué',
        description: 'Le rapport public n\'est plus accessible. Vous pouvez générer un nouveau lien à tout moment.',
      });
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setConfirmRevoke(false);
      queryClient.invalidateQueries({ queryKey: ['lead-audits', leadId] });
      toast({
        title: 'Erreur',
        description: msg ?? 'Impossible de révoquer le lien. Réessayez.',
        variant: 'destructive',
      });
    },
  });

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => share()} disabled={isPending}>
        {copied ? (
          <><Check className="h-4 w-4 mr-2 text-green-600" />Lien copié !</>
        ) : hasShareToken ? (
          <><Share2 className="h-4 w-4 mr-2" />Copier le lien</>
        ) : (
          <><Share2 className="h-4 w-4 mr-2" />Partager</>
        )}
      </Button>
      {hasShareToken && (
        <Button
          variant="ghost"
          size="sm"
          className="text-muted-foreground hover:text-red-600"
          onClick={() => setConfirmRevoke(true)}
          title="Révoquer le lien de partage"
        >
          <Link2Off className="h-4 w-4" />
        </Button>
      )}

      <AlertDialog open={confirmRevoke} onOpenChange={setConfirmRevoke}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Révoquer le lien de partage ?</AlertDialogTitle>
            <AlertDialogDescription>
              Le rapport public deviendra immédiatement inaccessible pour toute personne
              disposant du lien actuel. Vous pourrez générer un nouveau lien (différent) à tout moment.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={revoking}>Garder le lien</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 hover:bg-red-700"
              onClick={() => revoke()}
              disabled={revoking}
            >
              {revoking ? <><Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />Révocation…</> : 'Révoquer le lien'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export default function AuditPage() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  useAuditRealtime(id);

  const { mutate: retryAudit, isPending: retrying } = useMutation({
    mutationFn: async () => {
      const { data } = await api.post('/audits/run', { leadId: id });
      return data;
    },
    onSuccess: () => {
      toast({ title: 'Audit relancé', description: 'L\'analyse SEO est en cours (30–60s)' });
      queryClient.invalidateQueries({ queryKey: ['lead-audits', id] });
      queryClient.invalidateQueries({ queryKey: ['latest-audit', id] });
      // Un audit lancé consomme du quota → widget sidebar + QuotaBanner dashboard.
      queryClient.invalidateQueries({ queryKey: ['daily-usage'] });
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast({ title: 'Erreur', description: msg ?? 'Impossible de relancer l\'audit', variant: 'destructive' });
    },
  });

  const { data: audits, isLoading, isError: auditsError } = useQuery({
    queryKey: ['lead-audits', id],
    queryFn: async (): Promise<Audit[]> => {
      const { data } = await api.get(`/audits`, { params: { leadId: id } });
      return Array.isArray(data) ? data : [];
    },
    enabled: !!id,
    refetchInterval: (query) => {
      const list = query.state.data as Audit[] | undefined;
      const latest = list?.[0];
      if (latest?.status === 'PENDING' || latest?.status === 'IN_PROGRESS') return 3000;
      return false;
    },
  });

  const [selectedAuditIdx, setSelectedAuditIdx] = useState(0);
  const [copiedAngle, setCopiedAngle] = useState(false);

  // Si la liste change (nouvel audit lancé, audit supprimé), l'index sélectionné
  // peut pointer hors de la liste → retour au dernier audit plutôt qu'un écran vide.
  useEffect(() => {
    if (audits && selectedAuditIdx >= audits.length) {
      setSelectedAuditIdx(0);
    }
  }, [audits, selectedAuditIdx]);

  const selectedAudit = audits?.[selectedAuditIdx] ?? audits?.[0] ?? null;
  const runningAudit = audits?.find((a) => a.status === 'PENDING' || a.status === 'IN_PROGRESS') ?? null;
  const latestDoneAudit = audits?.find((a) => a.status === 'DONE') ?? null;
  // Un nouvel audit en cours ne doit pas confisquer la page : tant qu'un rapport
  // terminé existe, on continue de l'afficher (avec un bandeau de progression)
  // au lieu de remplacer tout l'écran par le loader — l'utilisateur garde accès
  // à l'historique, au partage et à l'angle de vente pendant les ~60 s d'analyse.
  const audit =
    selectedAudit && (selectedAudit.status === 'PENDING' || selectedAudit.status === 'IN_PROGRESS')
      ? latestDoneAudit ?? selectedAudit
      : selectedAudit;

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Skeleton className="h-48" />
          <Skeleton className="h-48 md:col-span-2" />
        </div>
      </div>
    );
  }

  if (auditsError) {
    return (
      <Card className="max-w-lg mx-auto mt-12">
        <CardContent className="py-12 text-center space-y-4">
          <AlertCircle className="h-10 w-10 text-red-400 mx-auto" />
          <div>
            <p className="font-semibold text-gray-900">Impossible de charger l'audit</p>
            <p className="text-sm text-muted-foreground mt-1">Vérifiez votre connexion et réessayez.</p>
          </div>
          <Button variant="outline" size="sm" onClick={() => queryClient.invalidateQueries({ queryKey: ['lead-audits', id] })}>
            <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
            Réessayer
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (!audit) {
    return (
      <Card className="max-w-lg mx-auto mt-12">
        <CardContent className="py-12 text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-gray-100 flex items-center justify-center mx-auto">
            <Zap className="h-6 w-6 text-gray-400" />
          </div>
          <div>
            <p className="font-semibold text-gray-900">Aucun audit disponible</p>
            <p className="text-sm text-muted-foreground mt-1">Lancez un audit SEO pour obtenir une analyse complète des problèmes SEO de ce site.</p>
          </div>
          <div className="flex items-center justify-center gap-2">
            <Button size="sm" onClick={() => retryAudit()} disabled={retrying}>
              {retrying ? (
                <><RefreshCw className="h-3.5 w-3.5 mr-1.5 animate-spin" />Lancement...</>
              ) : (
                <><Zap className="h-3.5 w-3.5 mr-1.5" />Lancer un audit</>
              )}
            </Button>
            <Link href={`/leads/${id}`}>
              <Button variant="outline" size="sm">
                <ArrowLeft className="h-3.5 w-3.5 mr-1.5" />
                Retour au lead
              </Button>
            </Link>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (audit.status === 'PENDING' || audit.status === 'IN_PROGRESS') {
    return <AuditLoading />;
  }

  if (audit.status === 'FAILED') {
    return (
      <Card className="max-w-lg mx-auto mt-12">
        <CardContent className="py-12 text-center space-y-4">
          <AlertCircle className="h-10 w-10 text-red-400 mx-auto" />
          <div>
            <p className="font-semibold text-gray-900">Audit échoué</p>
            <p className="text-sm text-muted-foreground mt-1 max-w-sm mx-auto">
              {audit.lastError ?? "Le site n'était pas accessible ou une erreur est survenue."}
            </p>
          </div>
          <div className="flex items-center justify-center gap-2">
            <Button
              variant="default"
              size="sm"
              onClick={() => retryAudit()}
              disabled={retrying}
            >
              {retrying ? (
                <><RefreshCw className="h-3.5 w-3.5 mr-1.5 animate-spin" />Lancement...</>
              ) : (
                <><RefreshCw className="h-3.5 w-3.5 mr-1.5" />Relancer l'audit</>
              )}
            </Button>
            <Link href={`/leads/${id}`}>
              <Button variant="outline" size="sm">
                <ArrowLeft className="h-3.5 w-3.5 mr-1.5" />
                Retour au lead
              </Button>
            </Link>
          </div>
        </CardContent>
      </Card>
    );
  }

  const issuesBySeverity = {
    critical: (audit.issues ?? []).filter((i) => i.severity === 'critical'),
    warning: (audit.issues ?? []).filter((i) => i.severity === 'warning'),
    info: (audit.issues ?? []).filter((i) => i.severity === 'info'),
  };

  return (
    <div className="space-y-6 print:space-y-4">
      {/* Nouvel audit en cours — le rapport affiché reste le dernier terminé */}
      {runningAudit && (
        <div className="flex items-center gap-3 p-3 rounded-lg border border-violet-200 bg-violet-50 print:hidden">
          <Loader2 className="h-4 w-4 text-violet-600 animate-spin shrink-0" />
          <p className="text-sm text-violet-800">
            <span className="font-medium">Nouvel audit en cours (30–60 s)</span> — le rapport ci-dessous
            est le dernier terminé. Cette page se mettra à jour automatiquement.
          </p>
        </div>
      )}

      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3 print:hidden">
        <div className="flex items-center gap-3 flex-wrap">
          <Link href={`/leads/${id}`}>
            <Button variant="ghost" size="sm">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <h1 className="text-2xl font-bold">Rapport Audit SEO</h1>
          {audits && audits.length > 1 && (
            <Select
              value={String(selectedAuditIdx)}
              onValueChange={(v) => setSelectedAuditIdx(Number(v))}
            >
              <SelectTrigger className="h-7 text-xs w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {audits.map((a, i) => (
                  <SelectItem key={a.id} value={String(i)} className="text-xs">
                    {i === 0 ? 'Dernier audit' : `Audit du ${new Date(a.createdAt).toLocaleDateString('fr-FR')}`}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>

        <div className="flex gap-2 flex-wrap items-center">
          <span className="text-xs text-muted-foreground">
            {new Date(audit.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
          </span>
          <Link href={`/leads/${id}/messages`}>
            <Button size="sm">
              <MessageSquare className="h-4 w-4 mr-2" />
              Générer un message
            </Button>
          </Link>
          <ShareControls auditId={audit.id} leadId={id} hasShareToken={!!audit.shareToken} />
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="h-4 w-4 mr-2" />
            Exporter
          </Button>
        </div>
      </div>

      {/* Print header */}
      <div className="hidden print:block">
        <h1 className="text-3xl font-bold mb-1">Rapport Audit SEO</h1>
        <p className="text-muted-foreground text-sm">Généré le {new Date().toLocaleDateString('fr-FR')}</p>
      </div>

      {/* Score + Summary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm text-muted-foreground">Score SEO Global</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col items-center gap-3">
            {audit.seoScore !== null ? (
              <>
                <ScoreGauge score={audit.seoScore} />
                <div className="text-center">
                  <p className="text-xs text-muted-foreground">
                    {audit.seoScore < 50
                      ? 'Problèmes critiques à corriger'
                      : audit.seoScore < 70
                      ? 'Améliorations nécessaires'
                      : 'Bonne performance SEO'}
                  </p>
                </div>
              </>
            ) : (
              <div className="text-center py-4">
                <p className="text-3xl font-black text-muted-foreground">—</p>
                <p className="text-xs text-muted-foreground mt-1">Score non disponible</p>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="md:col-span-2">
          <CardHeader>
            <CardTitle className="text-sm text-muted-foreground">Résumé de l'analyse</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm leading-relaxed">{audit.summary ?? 'Aucun résumé disponible.'}</p>
            <div className="flex gap-4 pt-2 border-t text-center">
              <div>
                <p className="text-xl font-bold text-red-600">{issuesBySeverity.critical.length}</p>
                <p className="text-xs text-muted-foreground">Critiques</p>
              </div>
              <div>
                <p className="text-xl font-bold text-yellow-600">{issuesBySeverity.warning.length}</p>
                <p className="text-xs text-muted-foreground">Avertissements</p>
              </div>
              <div>
                <p className="text-xl font-bold text-blue-600">{issuesBySeverity.info.length}</p>
                <p className="text-xs text-muted-foreground">Infos</p>
              </div>
              <div>
                <p className="text-xl font-bold text-green-600">{(audit.quickWins ?? []).length}</p>
                <p className="text-xs text-muted-foreground">Quick wins</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Sales angle */}
      {audit.salesAngle && (
        <Card className="border-blue-200 bg-gradient-to-r from-blue-50 to-violet-50">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-sm text-blue-700 flex items-center gap-2">
              <MessageSquare className="h-4 w-4" />
              Angle de vente — utilisez ceci dans votre email
            </CardTitle>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 text-xs text-blue-600 hover:text-blue-800 hover:bg-blue-100 print:hidden"
              onClick={() => {
                // Ne jamais afficher un faux "Copié !" : presse-papiers absent
                // (contexte non sécurisé) ou refus → toast d'échec explicite.
                if (!navigator.clipboard?.writeText) {
                  toast({
                    title: 'Copie impossible',
                    description: 'Votre navigateur bloque le presse-papiers. Sélectionnez le texte et copiez-le manuellement.',
                    variant: 'destructive',
                  });
                  return;
                }
                navigator.clipboard.writeText(audit.salesAngle ?? '').then(
                  () => {
                    setCopiedAngle(true);
                    setTimeout(() => setCopiedAngle(false), 2000);
                  },
                  () =>
                    toast({
                      title: 'Copie impossible',
                      description: 'Votre navigateur a bloqué l\'accès au presse-papiers. Sélectionnez le texte et copiez-le manuellement.',
                      variant: 'destructive',
                    }),
                );
              }}
            >
              {copiedAngle ? <Check className="h-3.5 w-3.5 mr-1" /> : <Copy className="h-3.5 w-3.5 mr-1" />}
              {copiedAngle ? 'Copié !' : 'Copier'}
            </Button>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-blue-800 leading-relaxed italic">"{audit.salesAngle}"</p>
            <div className="mt-3 print:hidden">
              <Link href={`/leads/${id}/messages`}>
                <Button size="sm" className="bg-blue-600 hover:bg-blue-700">
                  <MessageSquare className="h-3.5 w-3.5 mr-1.5" />
                  Créer un email basé sur cet audit
                </Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Quick wins */}
      {(audit.quickWins ?? []).length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm flex items-center gap-2">
              <Zap className="h-4 w-4 text-amber-500" />
              Quick Wins — gains rapides
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {[...(audit.quickWins ?? [])].sort((a, b) => {
                const order = { high: 0, medium: 1, low: 2 };
                return (order[a.impact] ?? 1) - (order[b.impact] ?? 1);
              }).map((qw: QuickWin, i) => (
                <div key={i} className="flex items-start gap-3 p-3 bg-gray-50 border rounded-lg">
                  <CheckCircle className="h-4 w-4 text-green-500 mt-0.5 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                      <p className="text-sm font-medium">{qw.title}</p>
                      <span className={`text-xs px-2 py-0.5 rounded-full ${impactColor[qw.impact]}`}>
                        {qw.impact === 'high' ? '↑ Haut impact' : qw.impact === 'medium' ? '→ Impact moyen' : '↓ Faible impact'}
                      </span>
                      <span className={`text-xs px-2 py-0.5 rounded-full ${effortColor[qw.effort]}`}>
                        {qw.effort === 'easy' ? 'Facile' : qw.effort === 'moderate' ? 'Modéré' : 'Difficile'}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">{qw.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Issues by severity */}
      {(['critical', 'warning', 'info'] as const).map((severity) =>
        issuesBySeverity[severity].length > 0 ? (
          <Card key={severity} className={severityBg[severity]}>
            <CardHeader>
              <CardTitle className="text-sm flex items-center gap-2">
                {severityIcon[severity]}
                {severity === 'critical' ? 'Problèmes critiques' : severity === 'warning' ? 'Avertissements' : 'Informations'}{' '}
                <Badge variant="outline" className="ml-1 text-xs">
                  {issuesBySeverity[severity].length}
                </Badge>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {issuesBySeverity[severity].map((issue: AuditIssue, i) => (
                  <div key={i} className="border bg-white rounded-lg p-3">
                    <div className="flex items-start gap-2 mb-1">
                      <Badge variant="outline" className="text-xs shrink-0 mt-0.5">{issue.category}</Badge>
                      <p className="text-sm font-medium">{issue.title}</p>
                    </div>
                    <p className="text-xs text-muted-foreground ml-0 mb-2">{issue.description}</p>
                    {issue.recommendation && (
                      <div className="flex items-start gap-1.5 text-xs text-primary bg-primary/5 rounded px-2 py-1.5">
                        <span className="font-medium shrink-0">→</span>
                        <span>{issue.recommendation}</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        ) : null,
      )}

      {/* Footer CTA */}
      <Card className="print:hidden border-dashed">
        <CardContent className="py-5 flex items-center justify-between flex-wrap gap-3">
          <div>
            <p className="font-medium text-sm">Prêt à contacter ce prospect ?</p>
            <p className="text-xs text-muted-foreground">Générez un email personnalisé basé sur cet audit SEO</p>
          </div>
          <Link href={`/leads/${id}/messages`}>
            <Button>
              <MessageSquare className="h-4 w-4 mr-2" />
              Générer un message
            </Button>
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
