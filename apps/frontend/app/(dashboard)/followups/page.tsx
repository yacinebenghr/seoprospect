'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type Dispatch, type SetStateAction } from 'react';
import Link from 'next/link';
import axios from 'axios';
import api from '@/lib/api';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/use-toast';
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Send, X, Clock, CheckCircle, Info, ExternalLink, AlertCircle, RefreshCw, CalendarClock, Loader2, History } from 'lucide-react';

interface FollowUp {
  id: string;
  leadId: string;
  type: string;
  scheduledAt: string;
  executedAt?: string | null;
  status: string;
  skipReason?: string | null;
  lead?: { id: string; companyName: string; website?: string };
}

/** Badge de statut pour l'historique des relances. */
const HISTORY_STATUS: Record<string, { label: string; color: string }> = {
  SENT: { label: 'Envoyée', color: 'bg-green-100 text-green-700' },
  CANCELLED: { label: 'Annulée', color: 'bg-gray-100 text-gray-600' },
  SKIPPED: { label: 'Ignorée', color: 'bg-amber-100 text-amber-700' },
};

/** Anciens skipReason anglais encore présents en base (écrits avant le 15/07). */
const LEGACY_SKIP_REASONS: Record<string, string> = {
  'Lead in terminal status': 'Le lead a répondu ou le dossier est clos',
  'Manually cancelled': 'Annulée manuellement',
  'Cancelled by user': 'Annulée par vous',
  'Lead replied': 'Le lead a répondu',
  'No contact email': 'Aucun email de contact sur le lead',
  'No message linked': 'Aucun message lié à cette relance',
  'Message not found': 'Message introuvable',
};

/** Extrait le message d'erreur français renvoyé par le backend (sinon fallback). */
function serverMessage(err: unknown, fallback: string): string {
  if (axios.isAxiosError(err)) {
    const msg = (err.response?.data as { message?: string | string[] })?.message;
    if (Array.isArray(msg)) return msg[0] ?? fallback;
    if (typeof msg === 'string' && msg.length > 0) return msg;
  }
  return fallback;
}

const TYPE_LABELS: Record<string, { label: string; color: string }> = {
  FOLLOWUP_1: { label: 'Relance 1', color: 'bg-violet-100 text-violet-700' },
  FOLLOWUP_2: { label: 'Relance 2', color: 'bg-orange-100 text-orange-700' },
  FINAL: { label: 'Relance finale', color: 'bg-red-100 text-red-700' },
};

function groupByDate(followUps: FollowUp[]) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const nextWeek = new Date(today);
  nextWeek.setDate(nextWeek.getDate() + 7);

  const groups: Record<string, FollowUp[]> = { "Aujourd'hui": [], 'Cette semaine': [], 'Plus tard': [] };

  for (const fu of followUps) {
    const date = new Date(fu.scheduledAt);
    date.setHours(0, 0, 0, 0);
    if (date <= today) {
      groups["Aujourd'hui"].push(fu);
    } else if (date <= nextWeek) {
      groups['Cette semaine'].push(fu);
    } else {
      groups['Plus tard'].push(fu);
    }
  }

  return groups;
}

export default function FollowUpsPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [cancelId, setCancelId] = useState<string | null>(null);
  // Set (pas un simple id) : deux lignes différentes envoyées/reportées en
  // parallèle (clic sur A, puis sur B avant que la requête de A ne réponde)
  // ne doivent pas se marcher dessus. Avec un seul id partagé, cliquer sur B
  // pendant que A est en vol réactivait silencieusement le bouton de A (plus
  // égal à sendingId) — un second clic sur A pouvait alors déclencher un
  // VRAI double-envoi de relance au même prospect avant que la première
  // requête n'ait eu le temps de committer (même famille de course que le
  // double envoi d'email initial corrigé le 29/07, ici côté UI plutôt que
  // DB — voir aussi idx_workflow_queue_unique_live_followup, V24, le rempart
  // ajouté côté backend pour le même scénario). Même pattern que
  // `pendingAuditIds` dans leads/page.tsx.
  const [sendingIds, setSendingIds] = useState<Set<string>>(new Set());
  const [reschedulingIds, setReschedulingIds] = useState<Set<string>>(new Set());

  const { data: followUps, isLoading, isError } = useQuery({
    queryKey: ['followups'],
    queryFn: async (): Promise<FollowUp[]> => {
      const { data } = await api.get('/followups', { params: { status: 'SCHEDULED' } });
      return Array.isArray(data) ? data : [];
    },
  });

  // Historique : relances envoyées / annulées / ignorées. Avant, elles
  // disparaissaient sans laisser de trace — impossible de vérifier qu'une
  // relance était bien partie ou pourquoi elle avait été ignorée.
  // Filtrage, tri (plus récent d'abord) et plafond (200) désormais côté
  // backend — voir FollowupsService.HISTORY_LIMIT — un compte actif de
  // longue date ne télécharge plus la totalité de son historique à chaque
  // ouverture de l'onglet.
  const { data: historyData, isLoading: historyLoading, isError: historyError } = useQuery({
    queryKey: ['followups-history'],
    queryFn: async (): Promise<FollowUp[]> => {
      const { data } = await api.get('/followups', { params: { history: true } });
      return Array.isArray(data) ? data : [];
    },
  });
  const history = historyData ?? [];

  const { mutate: cancel, isPending: cancelling } = useMutation({
    mutationFn: (id: string) => api.patch(`/followups/${id}/cancel`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['followups'] });
      // Le dashboard a son propre cache du compteur de relances dues
      queryClient.invalidateQueries({ queryKey: ['followups-due'] });
      // Une relance annulée apparaît dans l'onglet Historique
      queryClient.invalidateQueries({ queryKey: ['followups-history'] });
      setCancelId(null);
      toast({ title: 'Relance annulée' });
    },
    onError: (err) => {
      setCancelId(null);
      toast({
        title: 'Erreur',
        description: serverMessage(err, 'Impossible d\'annuler la relance'),
        variant: 'destructive',
      });
    },
  });

  const addId = (setter: Dispatch<SetStateAction<Set<string>>>, id: string) =>
    setter((prev) => new Set(prev).add(id));
  const removeId = (setter: Dispatch<SetStateAction<Set<string>>>, id: string) =>
    setter((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });

  const { mutate: sendNow } = useMutation({
    mutationFn: (id: string) => api.post(`/followups/${id}/send-now`),
    onSuccess: (_, id) => {
      // L'envoi est asynchrone (file de traitement, ~30 s) : la relance reste
      // SCHEDULED en base quelques instants. On retire la carte du cache tout
      // de suite — un refetch immédiat la ferait réapparaître et inviterait
      // à re-cliquer. La prochaine synchro naturelle réconciliera l'état.
      queryClient.setQueryData<FollowUp[]>(['followups'], (old) =>
        old ? old.filter((f) => f.id !== id) : old,
      );
      // Compteur dashboard + quota email consommé par l'envoi
      queryClient.invalidateQueries({ queryKey: ['followups-due'] });
      queryClient.invalidateQueries({ queryKey: ['daily-usage'] });
      // L'envoi étant asynchrone (~30 s), l'historique sera resynchronisé
      // naturellement — on l'invalide quand même pour le prochain focus.
      queryClient.invalidateQueries({ queryKey: ['followups-history'] });
      removeId(setSendingIds, id);
      toast({
        title: 'Relance en file d\'envoi',
        description: 'Elle partira dans quelques instants.',
      });
    },
    onError: (err, id) => {
      removeId(setSendingIds, id);
      toast({
        title: 'Erreur lors de l\'envoi',
        description: serverMessage(err, 'La relance n\'a pas pu être envoyée. Réessayez.'),
        variant: 'destructive',
      });
    },
  });

  const { mutate: reschedule } = useMutation({
    mutationFn: async ({ id, days }: { id: string; days: number }) => {
      const { data } = await api.patch(`/followups/${id}/reschedule`, { days });
      return data as { scheduledAt: string };
    },
    onSuccess: (updated, { id, days }) => {
      queryClient.invalidateQueries({ queryKey: ['followups'] });
      // Une relance due reportée n'est plus "due" → compteur dashboard
      queryClient.invalidateQueries({ queryKey: ['followups-due'] });
      removeId(setReschedulingIds, id);
      // Le backend calcule la nouvelle date depuis max(scheduledAt, maintenant) :
      // on affiche la date réelle plutôt qu'un "+N jours" ambigu pour une relance en retard.
      const newDate = updated?.scheduledAt
        ? new Date(updated.scheduledAt).toLocaleDateString('fr-FR', {
            weekday: 'long', day: 'numeric', month: 'long',
          })
        : null;
      toast({
        title: `Relance reportée de ${days} jour${days > 1 ? 's' : ''}`,
        description: newDate ? `Nouvel envoi prévu le ${newDate}.` : undefined,
      });
    },
    onError: (err, { id }) => {
      removeId(setReschedulingIds, id);
      toast({
        title: 'Erreur',
        description: serverMessage(err, 'Impossible de reporter la relance'),
        variant: 'destructive',
      });
    },
  });

  if (isLoading) {
    return (
      <div>
        <h1 className="text-2xl font-bold mb-6">Centre de relances</h1>
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-20 mb-3" />
        ))}
      </div>
    );
  }

  if (isError) {
    return (
      <div>
        <h1 className="text-2xl font-bold mb-6">Centre de relances</h1>
        <Card>
          <CardContent className="py-16 text-center space-y-4">
            <AlertCircle className="h-10 w-10 text-red-400 mx-auto" />
            <div>
              <p className="font-semibold text-gray-700">Impossible de charger les relances</p>
              <p className="text-sm text-muted-foreground mt-1">Vérifiez votre connexion et réessayez.</p>
            </div>
            <Button variant="outline" size="sm" onClick={() => queryClient.invalidateQueries({ queryKey: ['followups'] })}>
              <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
              Réessayer
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const groups = groupByDate(followUps ?? []);
  const total = (followUps ?? []).length;
  const overdueCount = (followUps ?? []).filter((fu) => new Date(fu.scheduledAt) < new Date()).length;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold">Centre de relances</h1>
          <div className="flex items-center gap-2 mt-0.5">
            {total > 0 && (
              <p className="text-sm text-muted-foreground">
                {total} relance{total > 1 ? 's' : ''} planifiée{total > 1 ? 's' : ''}
              </p>
            )}
            {overdueCount > 0 && (
              <span className="text-xs font-medium bg-orange-100 text-orange-700 px-2 py-0.5 rounded-full">
                {overdueCount} en retard
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Explainer */}
      <Card className="mb-6 border-blue-100 bg-blue-50/30">
        <CardContent className="py-3">
          <div className="flex items-start gap-3 text-sm">
            <Info className="h-4 w-4 text-blue-500 mt-0.5 shrink-0" />
            <div className="text-blue-800">
              <span className="font-medium">Relances automatiques : </span>
              Après l'envoi de l'email initial, les relances sont planifiées à J+3, J+7 et J+14.
              Elles sont envoyées automatiquement, sauf si le lead répond ou est marqué comme gagné/perdu.
              Vous pouvez également les envoyer manuellement ou les annuler.
            </div>
          </div>
        </CardContent>
      </Card>

      <Tabs defaultValue="upcoming">
        <TabsList className="mb-4">
          <TabsTrigger value="upcoming" className="gap-1.5">
            <Clock className="h-3.5 w-3.5" />
            À venir{total > 0 ? ` (${total})` : ''}
          </TabsTrigger>
          <TabsTrigger value="history" className="gap-1.5">
            <History className="h-3.5 w-3.5" />
            Historique{history.length > 0 ? ` (${history.length})` : ''}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="upcoming">
      {Object.entries(groups).map(([group, items]) =>
        items.length > 0 ? (
          <div key={group} className="mb-8">
            <h2 className="text-sm font-semibold text-muted-foreground mb-3 uppercase tracking-wide flex items-center gap-2">
              <Clock className="h-3.5 w-3.5" />
              {group}
              <Badge variant="secondary" className="text-xs normal-case font-normal">{items.length}</Badge>
            </h2>
            <div className="space-y-2">
              {items.map((fu) => {
                const typeInfo = TYPE_LABELS[fu.type] ?? { label: fu.type, color: 'bg-gray-100 text-gray-600' };
                const isOverdue = new Date(fu.scheduledAt) < new Date();
                // Envoi et report agissent tous les deux sur la MÊME relance
                // en base — sans ce garde combiné, rien n'empêchait de cliquer
                // "Reporter" sur une ligne pendant que son "Envoyer" est encore
                // en vol (l'envoi est asynchrone, ~30 s, cf. commentaire de
                // sendNow ci-dessus) : le PATCH /reschedule pouvait alors
                // réussir et changer scheduledAt, mais le job d'envoi déjà en
                // file partait quand même juste après — la relance était
                // envoyée immédiatement malgré le report, sans aucun signal à
                // l'utilisateur que son report n'avait servi à rien. Et
                // symétriquement, "Envoyer" restait cliquable pendant qu'un
                // report était en vol. On désactive donc les deux actions dès
                // que L'UNE OU L'AUTRE est en cours pour cette ligne.
                const rowBusy = sendingIds.has(fu.id) || reschedulingIds.has(fu.id);
                return (
                  <Card
                    key={fu.id}
                    className={`transition-all ${isOverdue ? 'border-orange-200 bg-orange-50/20' : ''}`}
                  >
                    {/* flex-wrap : à 375px les 3 boutons passent sous les infos
                        du lead au lieu d'écraser le nom de l'entreprise */}
                    <CardContent className="flex flex-wrap items-center justify-between gap-y-2 py-3 px-4">
                      <div className="flex items-center gap-4 min-w-0">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 mb-0.5 flex-wrap">
                            {fu.lead ? (
                              <Link
                                href={`/leads/${fu.lead.id}`}
                                className="text-sm font-medium hover:text-primary flex items-center gap-1"
                              >
                                {fu.lead.companyName}
                                <ExternalLink className="h-3 w-3 opacity-50" />
                              </Link>
                            ) : (
                              <p className="text-sm font-medium">{fu.leadId}</p>
                            )}
                            <span className={`text-xs px-2 py-0.5 rounded-full ${typeInfo.color}`}>
                              {typeInfo.label}
                            </span>
                            {isOverdue && (
                              <span className="text-xs px-2 py-0.5 rounded-full bg-orange-100 text-orange-700 font-medium">
                                En retard
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 text-xs text-muted-foreground flex-wrap">
                            <Clock className="h-3 w-3 shrink-0" />
                            <span>
                              {new Date(fu.scheduledAt).toLocaleDateString('fr-FR', {
                                weekday: 'short', day: 'numeric', month: 'short',
                              })}
                            </span>
                            {!isOverdue && (() => {
                              const daysUntil = Math.ceil((new Date(fu.scheduledAt).getTime() - Date.now()) / 86_400_000);
                              return daysUntil > 1 ? (
                                <span className="text-muted-foreground/70">dans {daysUntil} jour{daysUntil > 1 ? 's' : ''}</span>
                              ) : null;
                            })()}
                            {fu.lead?.website && (
                              <span className="text-muted-foreground/60 hidden sm:inline">
                                — {fu.lead.website.replace(/^https?:\/\//, '')}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="flex gap-2 shrink-0">
                        <Button
                          size="sm"
                          onClick={() => { addId(setSendingIds, fu.id); sendNow(fu.id); }}
                          disabled={rowBusy}
                          className={isOverdue ? 'bg-orange-600 hover:bg-orange-700' : ''}
                        >
                          {sendingIds.has(fu.id) ? (
                            <><span className="h-3.5 w-3.5 mr-1.5 animate-spin inline-block border-2 border-white border-t-transparent rounded-full" />Envoi...</>
                          ) : (
                            <><Send className="h-3.5 w-3.5 mr-1.5" />Envoyer</>
                          )}
                        </Button>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              size="sm"
                              variant="outline"
                              className="px-2"
                              disabled={rowBusy}
                              title="Reporter cette relance"
                            >
                              {reschedulingIds.has(fu.id) ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin sm:mr-1" />
                              ) : (
                                <CalendarClock className="h-3.5 w-3.5 sm:mr-1" />
                              )}
                              <span className="hidden sm:inline text-xs">Reporter</span>
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            {[1, 3, 7].map((days) => (
                              <DropdownMenuItem
                                key={days}
                                onClick={() => { addId(setReschedulingIds, fu.id); reschedule({ id: fu.id, days }); }}
                              >
                                Reporter de {days} jour{days > 1 ? 's' : ''}
                              </DropdownMenuItem>
                            ))}
                          </DropdownMenuContent>
                        </DropdownMenu>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-muted-foreground hover:text-red-600 px-2"
                          onClick={() => setCancelId(fu.id)}
                          title="Annuler cette relance"
                        >
                          <X className="h-3.5 w-3.5 sm:mr-1" />
                          <span className="hidden sm:inline text-xs">Annuler</span>
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </div>
        ) : null,
      )}

      {total === 0 && (
        <Card>
          <CardContent className="py-16 text-center space-y-3">
            <CheckCircle className="h-12 w-12 text-green-400 mx-auto opacity-60" />
            <div>
              <p className="font-semibold text-gray-700">Aucune relance planifiée</p>
              <p className="text-sm text-muted-foreground mt-1">
                Les relances apparaissent ici automatiquement après l'envoi de vos emails.
              </p>
            </div>
            <Link href="/leads">
              <Button variant="outline" size="sm">
                Voir les leads
              </Button>
            </Link>
          </CardContent>
        </Card>
      )}
        </TabsContent>

        <TabsContent value="history">
          {historyLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-16" />
              ))}
            </div>
          ) : historyError ? (
            <Card>
              <CardContent className="py-12 text-center space-y-3">
                <AlertCircle className="h-8 w-8 text-red-400 mx-auto" />
                <p className="text-sm text-muted-foreground">Impossible de charger l'historique.</p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => queryClient.invalidateQueries({ queryKey: ['followups-history'] })}
                >
                  <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
                  Réessayer
                </Button>
              </CardContent>
            </Card>
          ) : history.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center space-y-2">
                <History className="h-8 w-8 text-muted-foreground mx-auto opacity-30" />
                <p className="font-medium text-gray-700">Aucune relance passée</p>
                <p className="text-sm text-muted-foreground">
                  Les relances envoyées, annulées ou ignorées apparaîtront ici.
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-2">
              {history.map((fu) => {
                const typeInfo = TYPE_LABELS[fu.type] ?? { label: fu.type, color: 'bg-gray-100 text-gray-600' };
                const statusInfo = HISTORY_STATUS[fu.status] ?? { label: fu.status, color: 'bg-gray-100 text-gray-600' };
                const when = fu.executedAt ?? fu.scheduledAt;
                return (
                  <Card key={fu.id}>
                    <CardContent className="flex flex-wrap items-center justify-between gap-y-2 py-3 px-4">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 mb-0.5 flex-wrap">
                          {fu.lead ? (
                            <Link
                              href={`/leads/${fu.lead.id}`}
                              className="text-sm font-medium hover:text-primary flex items-center gap-1"
                            >
                              {fu.lead.companyName}
                              <ExternalLink className="h-3 w-3 opacity-50" />
                            </Link>
                          ) : (
                            <p className="text-sm font-medium">{fu.leadId}</p>
                          )}
                          <span className={`text-xs px-2 py-0.5 rounded-full ${typeInfo.color}`}>
                            {typeInfo.label}
                          </span>
                          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${statusInfo.color}`}>
                            {statusInfo.label}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-xs text-muted-foreground flex-wrap">
                          <Clock className="h-3 w-3 shrink-0" />
                          <span>
                            {new Date(when).toLocaleDateString('fr-FR', {
                              day: 'numeric', month: 'short', year: 'numeric',
                            })}
                          </span>
                          {fu.status !== 'SENT' && fu.skipReason && (
                            <span className="text-muted-foreground/70">
                              — {LEGACY_SKIP_REASONS[fu.skipReason] ?? fu.skipReason}
                            </span>
                          )}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>
      </Tabs>

      <AlertDialog open={!!cancelId} onOpenChange={(o) => { if (!o) setCancelId(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Annuler cette relance ?</AlertDialogTitle>
            <AlertDialogDescription>
              Cette relance ne sera plus envoyée automatiquement. Le lead ne recevra pas ce suivi.
              Vous pouvez toujours relancer manuellement depuis la fiche du lead.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={cancelling}>Garder la relance</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 hover:bg-red-700"
              onClick={() => cancelId && cancel(cancelId)}
              disabled={cancelling}
            >
              {cancelling ? 'Annulation...' : 'Annuler la relance'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
