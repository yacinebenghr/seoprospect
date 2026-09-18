'use client';

import { useState, useRef, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLead, useUpdateLead } from '@/hooks/useLeads';
import { useRunAudit } from '@/hooks/useAudit';
import { useUpdatePipelineStatus } from '@/hooks/usePipeline';
import api from '@/lib/api';
import { Audit, LeadSource, Message, PipelineEvent } from '@seoprospect/shared';

interface ActivityLog {
  id: string;
  type: 'NOTE' | 'CALL' | 'MEETING' | 'EMAIL' | 'OTHER';
  content: string;
  createdAt: string;
}

interface LeadTag {
  id: string;
  name: string;
  color: string;
}

/** Un site stocké sans protocole donnerait un lien relatif cassé. */
const externalUrl = (url: string) => (/^https?:\/\//i.test(url) ? url : `https://${url}`);

const PIPELINE_STATUS_OPTIONS: { value: string; label: string }[] = [
  { value: 'NEW', label: 'Nouveau' },
  { value: 'AUDIT_READY', label: 'Audit prêt' },
  { value: 'MESSAGE_READY', label: 'Message prêt' },
  { value: 'SENT', label: 'Envoyé' },
  { value: 'FOLLOWUP_1', label: 'Relance 1' },
  { value: 'FOLLOWUP_2', label: 'Relance 2' },
  { value: 'REPLIED', label: 'Répondu' },
  { value: 'CALL_BOOKED', label: 'Appel réservé' },
  { value: 'PROPOSAL_SENT', label: 'Proposition' },
  { value: 'WON', label: 'Gagné ✓' },
  { value: 'LOST', label: 'Perdu ✗' },
];

/**
 * Libellés FR des sources de lead. Typé `Record<LeadSource, string>` à dessein :
 * la carte précédente était un objet littéral anonyme avec des clés qui
 * n'existaient pas dans l'enum (`DISCOVERY` avant V29, et `CSV` au lieu de
 * `CSV_IMPORT`), si bien qu'un lead importé par CSV affichait la chaîne brute
 * « CSV_IMPORT » — masqué par le `?? lead.source`. Avec ce typage, oublier une
 * valeur d'enum devient une erreur de compilation, pas un libellé cru en prod.
 */
const SOURCE_LABELS: Record<LeadSource, string> = {
  [LeadSource.MANUAL]: 'Manuel',
  [LeadSource.CSV_IMPORT]: 'Import CSV',
  [LeadSource.EXTENSION]: 'Extension',
  [LeadSource.API]: 'API',
  [LeadSource.DISCOVERY]: 'Découverte',
};

const TAG_COLORS: { value: string; label: string; className: string }[] = [
  { value: 'gray',   label: 'gris',   className: 'bg-gray-100 text-gray-700' },
  { value: 'blue',   label: 'bleu',   className: 'bg-blue-100 text-blue-700' },
  { value: 'green',  label: 'vert',   className: 'bg-green-100 text-green-700' },
  { value: 'red',    label: 'rouge',  className: 'bg-red-100 text-red-700' },
  { value: 'violet', label: 'violet', className: 'bg-violet-100 text-violet-700' },
  { value: 'orange', label: 'orange', className: 'bg-orange-100 text-orange-700' },
  { value: 'teal',   label: 'sarcelle', className: 'bg-teal-100 text-teal-700' },
];

interface OutreachEmail {
  id: string;
  subject: string;
  sentAt: string | null;
  deliveryStatus: 'PENDING' | 'SENT' | 'BOUNCED' | 'OPENED' | 'REPLIED' | 'FAILED';
  type: string | null;
  createdAt: string;
}

const DELIVERY_CONFIG: Record<OutreachEmail['deliveryStatus'], { label: string; className: string; Icon: React.ElementType }> = {
  PENDING: { label: 'En attente',  className: 'bg-gray-100 text-gray-600',        Icon: Mail },
  SENT:    { label: 'Envoyé',      className: 'bg-blue-100 text-blue-700',         Icon: Send },
  OPENED:  { label: 'Ouvert',      className: 'bg-green-100 text-green-700',       Icon: MailOpen },
  BOUNCED: { label: 'Bounce',      className: 'bg-red-100 text-red-700',           Icon: MailX },
  REPLIED: { label: 'Répondu',     className: 'bg-violet-100 text-violet-700',     Icon: CornerUpLeft },
  // Réservation dont l'envoi SMTP/SendGrid a concrètement échoué — jamais
  // parti chez le prospect (contrairement à BOUNCED). Voir migration V27.
  FAILED:  { label: 'Échec envoi', className: 'bg-red-100 text-red-700',           Icon: AlertCircle },
};
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusBadge, statusLabel } from '@/components/shared/StatusBadge';
import { LeadForm } from '@/components/leads/LeadForm';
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
  ArrowLeft,
  BarChart2,
  MessageSquare,
  Trash2,
  Globe,
  Mail,
  Phone,
  MapPin,
  User,
  Tag,
  Zap,
  StickyNote,
  Save,
  MailOpen,
  MailX,
  CornerUpLeft,
  Send,
  PlusCircle,
  Clock,
  AlertCircle,
  RefreshCw,
  Loader2,
} from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea as TextareaInput } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/use-toast';

/** Extract the French server message (class-validator returns string | string[]). */
function serverMessage(err: unknown, fallback: string): string {
  const msg = (err as { response?: { data?: { message?: string | string[] } } })
    ?.response?.data?.message;
  if (Array.isArray(msg)) return msg[0] ?? fallback;
  return msg ?? fallback;
}

export default function LeadDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [notes, setNotes] = useState<string | undefined>(undefined);
  const [editingNotes, setEditingNotes] = useState(false);
  const [activityContent, setActivityContent] = useState('');
  const [activityType, setActivityType] = useState<'NOTE' | 'CALL' | 'MEETING' | 'EMAIL' | 'OTHER'>('NOTE');
  const [tagInput, setTagInput] = useState('');
  const [tagColor, setTagColor] = useState('gray');
  const [showTagInput, setShowTagInput] = useState(false);
  const [activityPage, setActivityPage] = useState(10);
  const [confirmDeleteActivityId, setConfirmDeleteActivityId] = useState<string | null>(null);
  const [timelineExpanded, setTimelineExpanded] = useState(false);
  const tagInputRef = useRef<HTMLInputElement>(null);

  const { data: lead, isLoading, isError } = useLead(id);
  const { mutate: runAudit, isPending: auditPending } = useRunAudit();
  const { mutate: updateStatus, isPending: updatingStatus } = useUpdatePipelineStatus();

  // Sync notes state with lead data once loaded
  const currentNotes = notes ?? lead?.notes ?? '';

  const { data: latestAudit } = useQuery({
    queryKey: ['latest-audit', id],
    queryFn: async (): Promise<Audit | null> => {
      const { data } = await api.get(`/audits`, { params: { leadId: id } }).catch(() => ({ data: [] }));
      return Array.isArray(data) ? (data[0] ?? null) : null;
    },
    enabled: !!id,
    // The "Audit en cours" card promises the page updates itself — keep that
    // promise by polling while an audit is running (same cadence as the audit page).
    refetchInterval: (query) => {
      const status = (query.state.data as Audit | null | undefined)?.status;
      return status === 'PENDING' || status === 'IN_PROGRESS' ? 3000 : false;
    },
  });

  // Un audit PENDING/IN_PROGRESS interdit d'en lancer un second (garde serveur
  // + idx_audits_unique_active_per_lead, V26). Un audit FAILED, lui, ne bloque
  // rien : l'index est partiel sur PENDING/IN_PROGRESS, donc la relance est un
  // simple POST /audits/run de plus. D'où un seul état "occupé" partagé par
  // tous les points de lancement de la page.
  const auditRunning = latestAudit?.status === 'PENDING' || latestAudit?.status === 'IN_PROGRESS';
  const auditBusy = auditPending || auditRunning;

  // Point de lancement unique : le bouton d'action et le bouton "Relancer" de
  // la carte d'échec doivent se comporter à l'identique (mêmes toasts, mêmes
  // invalidations de cache). Deux copies divergeraient à la première retouche.
  const launchAudit = () =>
    runAudit(
      { leadId: id },
      {
        onSuccess: () => toast({ title: 'Audit lancé', description: 'L\'analyse SEO est en cours (30–60s)' }),
        onError: (err: unknown) => {
          toast({ title: 'Erreur', description: serverMessage(err, 'Impossible de lancer l\'audit. Réessayez.'), variant: 'destructive' });
        },
      },
    );

  const { data: messagesForDetail } = useQuery({
    queryKey: ['latest-message-detail', id],
    queryFn: async (): Promise<Message[]> => {
      const { data } = await api.get('/messages', { params: { leadId: id } }).catch(() => ({ data: [] }));
      return Array.isArray(data) ? data : [];
    },
    enabled: !!id,
    // Poll while a message is being generated so the "Dernier message" card flips
    // to DONE/FAILED without a manual refresh.
    refetchInterval: (query) => {
      const latest = (query.state.data as Message[] | undefined)?.[0];
      return latest?.status === 'PENDING' ? 3000 : false;
    },
  });
  // La carte "Dernier message" doit refléter la tentative la plus récente
  // (PENDING/FAILED inclus). Mais le nudge "Prêt à envoyer" ci-dessous doit
  // rester gated sur une séquence réellement envoyable — si une régénération
  // échoue, `latestMessage` devient FAILED alors qu'une séquence DONE plus
  // ancienne peut toujours exister et être envoyée. Même bug que celui corrigé
  // le 25/07 dans messages/page.tsx (`messages.find(m => m.status === 'DONE')`),
  // qui avait sa propre requête séparée non alignée avec celle-ci.
  const latestMessage = messagesForDetail?.[0] ?? null;
  const latestDoneMessage = messagesForDetail?.find((m) => m.status === 'DONE') ?? null;

  const { data: timeline } = useQuery({
    queryKey: ['timeline', id],
    queryFn: async (): Promise<PipelineEvent[]> => {
      const { data } = await api.get(`/pipeline/${id}/timeline`).catch(() => ({ data: [] }));
      return Array.isArray(data) ? data : [];
    },
    enabled: !!id,
  });

  const { data: outreachEmails } = useQuery({
    queryKey: ['outreach', id],
    queryFn: async (): Promise<OutreachEmail[]> => {
      const { data } = await api.get('/outreach', { params: { leadId: id } }).catch(() => ({ data: [] }));
      return Array.isArray(data) ? data : [];
    },
    enabled: !!id,
  });

  const { mutate: deleteLead, isPending: deleting } = useMutation({
    mutationFn: () => api.delete(`/leads/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      // Deleting a lead cascades to its audits, messages and follow-ups:
      // refresh the Kanban and the follow-up centre + dashboard counter.
      queryClient.invalidateQueries({ queryKey: ['kanban'] });
      queryClient.invalidateQueries({ queryKey: ['followups'] });
      queryClient.invalidateQueries({ queryKey: ['followups-due'] });
      toast({ title: 'Lead supprimé' });
      router.push('/leads');
    },
    onError: (err) => toast({ title: 'Erreur', description: serverMessage(err, 'Impossible de supprimer le lead. Réessayez.'), variant: 'destructive' }),
  });

  const { mutate: saveNotes, isPending: savingNotes } = useMutation({
    mutationFn: () => api.patch(`/leads/${id}`, { notes: currentNotes }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['lead', id] });
      setEditingNotes(false);
      // Après sauvegarde, on désépingle la copie locale : l'affichage suit à
      // nouveau la valeur serveur (source de vérité) au prochain refetch.
      setNotes(undefined);
      toast({ title: 'Notes sauvegardées' });
    },
    onError: (err) => toast({ title: 'Erreur', description: serverMessage(err, 'Impossible de sauvegarder les notes. Réessayez.'), variant: 'destructive' }),
  });

  const { data: activityLogs } = useQuery({
    queryKey: ['activity', id],
    queryFn: async (): Promise<ActivityLog[]> => {
      const { data } = await api.get(`/leads/${id}/activity`).catch(() => ({ data: [] }));
      return Array.isArray(data) ? data : [];
    },
    enabled: !!id,
  });

  const { mutate: addActivity, isPending: addingActivity } = useMutation({
    mutationFn: () => api.post(`/leads/${id}/activity`, { type: activityType, content: activityContent }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['activity', id] });
      setActivityContent('');
      toast({ title: '✓ Activité enregistrée' });
    },
    onError: (err) => toast({ title: 'Erreur', description: serverMessage(err, 'Impossible d\'enregistrer l\'activité. Réessayez.'), variant: 'destructive' }),
  });

  const { mutate: deleteActivity, isPending: deletingActivity } = useMutation({
    mutationFn: (logId: string) => api.delete(`/leads/${id}/activity/${logId}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['activity', id] });
      setConfirmDeleteActivityId(null);
      toast({ title: 'Entrée supprimée' });
    },
    onError: (err) => toast({ title: 'Erreur', description: serverMessage(err, 'Impossible de supprimer l\'entrée. Réessayez.'), variant: 'destructive' }),
  });

  // ── Tags ─────────────────────────────────────────────────────────────────────
  const { data: tags } = useQuery({
    queryKey: ['tags', id],
    queryFn: async (): Promise<LeadTag[]> => {
      const { data } = await api.get(`/leads/${id}/tags`).catch(() => ({ data: [] }));
      return Array.isArray(data) ? data : [];
    },
    enabled: !!id,
  });

  // Autocomplete — distinct tag names already used by this user
  const { data: allUserTags } = useQuery({
    queryKey: ['tags-list'],
    queryFn: async (): Promise<{ name: string; color: string }[]> => {
      const { data } = await api.get('/leads/tags/list').catch(() => ({ data: [] }));
      return Array.isArray(data) ? data : [];
    },
  });

  const tagSuggestions = (allUserTags ?? []).filter(
    (t) =>
      tagInput.length > 0 &&
      t.name.toLowerCase().includes(tagInput.toLowerCase()) &&
      !(tags ?? []).some((existing) => existing.name.toLowerCase() === t.name.toLowerCase()),
  );

  const { mutate: addTag, isPending: addingTag } = useMutation({
    mutationFn: () => api.post(`/leads/${id}/tags`, { name: tagInput.trim(), color: tagColor }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tags', id] });
      // Also refresh the global tags-list so the filter dropdown stays up to date
      queryClient.invalidateQueries({ queryKey: ['tags-list'] });
      setTagInput('');
      setShowTagInput(false);
    },
    onError: (err) => toast({ title: 'Erreur', description: serverMessage(err, 'Impossible d\'ajouter le tag. Réessayez.'), variant: 'destructive' }),
  });

  const { mutate: removeTag, isPending: removingTag } = useMutation({
    mutationFn: (tagId: string) => api.delete(`/leads/${id}/tags/${tagId}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tags', id] });
      // Refresh global tags-list in case this was the last lead with that tag
      queryClient.invalidateQueries({ queryKey: ['tags-list'] });
    },
    onError: (err) => toast({ title: 'Erreur', description: serverMessage(err, 'Impossible de supprimer le tag. Réessayez.'), variant: 'destructive' }),
  });

  useEffect(() => {
    if (showTagInput) tagInputRef.current?.focus();
  }, [showTagInput]);

  if (isLoading) {
    return (
      <div>
        <Skeleton className="h-8 w-48 mb-4" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Skeleton className="h-64" />
          <Skeleton className="h-64" />
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div>
        <Button variant="ghost" size="sm" onClick={() => router.back()} className="mb-4">
          <ArrowLeft className="h-4 w-4 mr-1" />
          Retour
        </Button>
        <Card>
          <CardContent className="py-16 text-center space-y-4">
            <AlertCircle className="h-10 w-10 text-red-400 mx-auto" />
            <div>
              <p className="font-semibold text-gray-700">Impossible de charger ce lead</p>
              <p className="text-sm text-muted-foreground mt-1">Vérifiez votre connexion et réessayez.</p>
            </div>
            <Button variant="outline" size="sm" onClick={() => queryClient.invalidateQueries({ queryKey: ['lead', id] })}>
              <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
              Réessayer
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!lead) {
    return (
      <div>
        <Button variant="ghost" size="sm" onClick={() => router.back()} className="mb-4">
          <ArrowLeft className="h-4 w-4 mr-1" />
          Retour
        </Button>
        <Card>
          <CardContent className="py-16 text-center space-y-4">
            <AlertCircle className="h-10 w-10 text-muted-foreground mx-auto opacity-40" />
            <div>
              <p className="font-semibold text-gray-700">Lead introuvable</p>
              <p className="text-sm text-muted-foreground mt-1">Ce lead n'existe pas ou a été supprimé.</p>
            </div>
            <Button variant="outline" size="sm" onClick={() => router.push('/leads')}>
              Retour aux leads
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const scoreColor =
    lead.leadScore >= 70 ? 'text-green-600' : lead.leadScore >= 40 ? 'text-yellow-600' : lead.leadScore > 0 ? 'text-red-600' : 'text-muted-foreground';

  return (
    <div>
      {/* Header */}
      <div className="flex items-center gap-3 mb-6 flex-wrap">
        <Button variant="ghost" size="sm" onClick={() => router.back()}>
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-2xl font-bold">{lead.companyName}</h1>
            {lead.leadScore > 0 && (
              <span className={`text-sm font-semibold ${scoreColor}`}>Score {lead.leadScore}/100</span>
            )}
          </div>
          <div className="flex items-center gap-3 mt-1 flex-wrap">
            {/* Inline pipeline status changer — no need to go to Kanban */}
            <Select
              value={lead.pipelineStatus}
              disabled={updatingStatus}
              onValueChange={(newStatus) =>
                updateStatus(
                  { leadId: id, status: newStatus as typeof lead.pipelineStatus },
                  {
                    onSuccess: () => {
                      queryClient.invalidateQueries({ queryKey: ['lead', id] });
                      queryClient.invalidateQueries({ queryKey: ['leads'] });
                      toast({ title: '✓ Statut mis à jour' });
                    },
                    onError: (err: unknown) =>
                      toast({ title: 'Erreur', description: serverMessage(err, 'Impossible de changer le statut. Réessayez.'), variant: 'destructive' }),
                  },
                )
              }
            >
              <SelectTrigger className="h-7 text-xs w-auto min-w-[130px] border-muted-foreground/30">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PIPELINE_STATUS_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value} className="text-xs">
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {lead.website && (
              <a href={externalUrl(lead.website)} target="_blank" rel="noopener noreferrer" className="text-sm text-muted-foreground hover:text-primary flex items-center gap-1">
                <Globe className="h-3 w-3" />
                {lead.website.replace(/^https?:\/\//, '')}
              </a>
            )}
            <span className="text-xs text-muted-foreground">
              Ajouté le {new Date(lead.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })}
            </span>
            {lead.updatedAt !== lead.createdAt && (() => {
              const daysSince = Math.floor((Date.now() - new Date(lead.updatedAt).getTime()) / 86_400_000);
              const isStale = daysSince >= 14;
              return (
                <span className={`text-xs flex items-center gap-1 ${isStale ? 'text-orange-500' : 'text-muted-foreground'}`}>
                  <Clock className="h-3 w-3" />
                  {isStale ? `Inactif depuis ${daysSince}j` : daysSince === 0 ? 'Mis à jour aujourd\'hui' : `Mis à jour il y a ${daysSince}j`}
                </span>
              );
            })()}
          </div>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            className="text-red-600 hover:text-red-700 hover:bg-red-50"
            onClick={() => setConfirmDelete(true)}
          >
            <Trash2 className="h-3.5 w-3.5 mr-1.5" />
            Supprimer
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-4">
          {/* Edit / Info card */}
          {editing ? (
            <Card>
              <CardHeader>
                <CardTitle>Modifier le lead</CardTitle>
              </CardHeader>
              <CardContent>
                <LeadForm lead={lead} onSuccess={() => setEditing(false)} />
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle>Informations</CardTitle>
                <Button variant="outline" size="sm" onClick={() => setEditing(true)}>Modifier</Button>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                  {lead.contactName && (
                    <div className="flex items-start gap-2">
                      <User className="h-3.5 w-3.5 text-muted-foreground mt-0.5 shrink-0" />
                      <div>
                        <p className="text-muted-foreground text-xs">Contact</p>
                        <p className="font-medium">{lead.contactName}</p>
                      </div>
                    </div>
                  )}
                  {lead.contactEmail && (
                    <div className="flex items-start gap-2">
                      <Mail className="h-3.5 w-3.5 text-muted-foreground mt-0.5 shrink-0" />
                      <div>
                        <p className="text-muted-foreground text-xs">Email</p>
                        <a href={`mailto:${lead.contactEmail}`} className="font-medium text-primary hover:underline">
                          {lead.contactEmail}
                        </a>
                      </div>
                    </div>
                  )}
                  {lead.phone && (
                    <div className="flex items-start gap-2">
                      <Phone className="h-3.5 w-3.5 text-muted-foreground mt-0.5 shrink-0" />
                      <div>
                        <p className="text-muted-foreground text-xs">Téléphone</p>
                        <p className="font-medium">{lead.phone}</p>
                      </div>
                    </div>
                  )}
                  {(lead.city || lead.country) && (
                    <div className="flex items-start gap-2">
                      <MapPin className="h-3.5 w-3.5 text-muted-foreground mt-0.5 shrink-0" />
                      <div>
                        <p className="text-muted-foreground text-xs">Localisation</p>
                        <p className="font-medium">{[lead.city, lead.country].filter(Boolean).join(', ')}</p>
                      </div>
                    </div>
                  )}
                  {lead.niche && (
                    <div className="flex items-start gap-2">
                      <Tag className="h-3.5 w-3.5 text-muted-foreground mt-0.5 shrink-0" />
                      <div>
                        <p className="text-muted-foreground text-xs">Niche</p>
                        <p className="font-medium">{lead.niche}</p>
                      </div>
                    </div>
                  )}
                  <div className="flex items-start gap-2">
                    <Zap className="h-3.5 w-3.5 text-muted-foreground mt-0.5 shrink-0" />
                    <div>
                      <p className="text-muted-foreground text-xs">Source</p>
                      <p className="font-medium">{SOURCE_LABELS[lead.source] ?? lead.source}</p>
                    </div>
                  </div>
                </div>

                {/* Tags row */}
                <div className="mt-3 pt-3 border-t">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Tag className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                    {(tags ?? []).map((tag) => {
                      const colorDef = TAG_COLORS.find((c) => c.value === tag.color) ?? TAG_COLORS[0];
                      return (
                        <span
                          key={tag.id}
                          className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-medium ${colorDef.className} group cursor-default`}
                        >
                          {tag.name}
                          {/* Toujours visible < lg : un bouton hover-only est
                              inatteignable au tactile (mobile/tablette). */}
                          <button
                            className="lg:opacity-0 lg:group-hover:opacity-100 focus-visible:opacity-100 ml-0.5 hover:text-red-600 disabled:opacity-40 transition-opacity"
                            onClick={() => removeTag(tag.id)}
                            disabled={removingTag}
                            title="Supprimer le tag"
                            aria-label={`Supprimer le tag ${tag.name}`}
                          >
                            ×
                          </button>
                        </span>
                      );
                    })}
                    {showTagInput ? (
                      <div className="flex items-center gap-1.5">
                        {/* Color picker */}
                        <div className="flex gap-1">
                          {TAG_COLORS.map((c) => (
                            <button
                              key={c.value}
                              onClick={() => setTagColor(c.value)}
                              className={`w-4 h-4 rounded-full ${c.className} border-2 ${tagColor === c.value ? 'border-gray-700' : 'border-transparent'}`}
                              title={c.label}
                              aria-label={`Couleur ${c.label}`}
                              aria-pressed={tagColor === c.value}
                            />
                          ))}
                        </div>
                        <div className="relative">
                          <Input
                            ref={tagInputRef}
                            className="h-7 text-xs w-28"
                            placeholder="Nom du tag..."
                            value={tagInput}
                            onChange={(e) => setTagInput(e.target.value)}
                            onKeyDown={(e) => {
                              // Guard !addingTag : Entrée maintenue/répétée pendant la
                              // requête créerait le même tag en double.
                              if (e.key === 'Enter' && tagInput.trim() && !addingTag) addTag();
                              if (e.key === 'Escape') { setShowTagInput(false); setTagInput(''); }
                            }}
                          />
                          {tagSuggestions.length > 0 && (
                            <div className="absolute top-full left-0 mt-1 bg-white border rounded-md shadow-md z-10 w-40 max-h-32 overflow-y-auto">
                              {tagSuggestions.map((s) => (
                                <button
                                  key={s.name}
                                  className="w-full text-left px-2 py-1 text-xs hover:bg-gray-50 flex items-center gap-1.5"
                                  onMouseDown={(e) => {
                                    e.preventDefault();
                                    setTagInput(s.name);
                                    setTagColor(s.color);
                                  }}
                                >
                                  <span className={`w-2 h-2 rounded-full shrink-0 ${TAG_COLORS.find((c) => c.value === s.color)?.className?.split(' ')[0] ?? 'bg-gray-400'}`} />
                                  {s.name}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                        <Button
                          size="sm"
                          className="h-7 text-xs"
                          disabled={!tagInput.trim() || addingTag}
                          onClick={() => addTag()}
                        >
                          OK
                        </Button>
                        <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => { setShowTagInput(false); setTagInput(''); }}>
                          Annuler
                        </Button>
                      </div>
                    ) : (
                      <button
                        className="text-xs text-muted-foreground hover:text-primary flex items-center gap-1 border border-dashed border-muted-foreground/30 px-2 py-0.5 rounded-full hover:border-primary/50 transition-colors"
                        onClick={() => setShowTagInput(true)}
                      >
                        + Tag
                      </button>
                    )}
                  </div>
                </div>

                {!lead.contactEmail && !editing && (
                  <div className="mt-3 pt-3 border-t flex items-center justify-between">
                    <p className="text-xs text-amber-700 flex items-center gap-1.5">
                      <Mail className="h-3 w-3 text-amber-500" />
                      Email de contact manquant — nécessaire pour envoyer
                    </p>
                    <Button size="sm" variant="outline" className="h-7 text-xs border-amber-200 text-amber-800 hover:bg-amber-50" onClick={() => setEditing(true)}>
                      Ajouter l'email
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* Actions */}
          <div className="flex gap-3 flex-wrap">
            <Button onClick={launchAudit} disabled={auditBusy} variant="outline">
              <BarChart2 className="h-4 w-4 mr-2" />
              {auditBusy
                ? 'Audit en cours...'
                : latestAudit?.status === 'FAILED'
                  ? 'Relancer l\'audit SEO'
                  : 'Lancer un audit SEO'}
            </Button>
            <Link href={`/leads/${id}/messages`}>
              <Button variant="outline">
                <MessageSquare className="h-4 w-4 mr-2" />
                Générer un message
              </Button>
            </Link>
            {latestAudit?.status === 'DONE' && (
              <Link href={`/leads/${id}/audit`}>
                <Button variant="outline">
                  <BarChart2 className="h-4 w-4 mr-2" />
                  Voir l'audit
                </Button>
              </Link>
            )}
          </div>


          {/* Notes + Activity Log */}
          <Card>
            <CardContent className="pt-4 pb-4">
              <Tabs defaultValue="notes">
                <TabsList className="mb-4">
                  <TabsTrigger value="notes" className="text-xs gap-1.5">
                    <StickyNote className="h-3.5 w-3.5" />
                    Notes
                  </TabsTrigger>
                  <TabsTrigger value="activity" className="text-xs gap-1.5">
                    <Clock className="h-3.5 w-3.5" />
                    Activité
                    {(activityLogs?.length ?? 0) > 0 && (
                      <span className="ml-1 text-[10px] bg-primary/10 text-primary px-1.5 py-0.5 rounded-full font-semibold">
                        {activityLogs?.length}
                      </span>
                    )}
                  </TabsTrigger>
                </TabsList>

                {/* Notes tab */}
                <TabsContent value="notes">
                  <div className="flex items-center justify-between mb-3">
                    <p className="text-sm font-medium text-gray-700">Notes</p>
                    {!editingNotes ? (
                      <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setEditingNotes(true)}>
                        Modifier
                      </Button>
                    ) : (
                      <div className="flex gap-1">
                        {/* setNotes(undefined) : currentNotes retombe sur lead.notes —
                            toujours la valeur serveur fraîche, même après un refetch,
                            au lieu d'épingler une copie locale potentiellement périmée. */}
                        <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => { setNotes(undefined); setEditingNotes(false); }}>
                          Annuler
                        </Button>
                        <Button size="sm" className="h-7 text-xs" onClick={() => saveNotes()} disabled={savingNotes}>
                          {savingNotes ? (
                            <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                          ) : (
                            <Save className="h-3 w-3 mr-1" />
                          )}
                          {savingNotes ? 'Sauvegarde…' : 'Sauvegarder'}
                        </Button>
                      </div>
                    )}
                  </div>
                  {editingNotes ? (
                    <TextareaInput
                      value={currentNotes}
                      onChange={(e) => setNotes(e.target.value)}
                      className="min-h-[120px] text-sm"
                      placeholder="Ajoutez des notes sur ce lead, contexte de la conversation, points importants..."
                      autoFocus
                    />
                  ) : (
                    <p className="text-sm text-muted-foreground whitespace-pre-wrap">
                      {lead.notes || <span className="italic">Aucune note. Cliquez sur "Modifier" pour en ajouter.</span>}
                    </p>
                  )}
                </TabsContent>

                {/* Activity log tab */}
                <TabsContent value="activity">
                  {/* Add activity form */}
                  <div className="space-y-2 mb-4 p-3 bg-gray-50 rounded-lg border">
                    <div className="flex gap-2">
                      <Select value={activityType} onValueChange={(v) => setActivityType(v as typeof activityType)}>
                        <SelectTrigger className="w-36 h-8 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="NOTE">📝 Note</SelectItem>
                          <SelectItem value="CALL">📞 Appel</SelectItem>
                          <SelectItem value="MEETING">🤝 Réunion</SelectItem>
                          <SelectItem value="EMAIL">✉️ Email</SelectItem>
                          <SelectItem value="OTHER">💬 Autre</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <TextareaInput
                      value={activityContent}
                      onChange={(e) => setActivityContent(e.target.value)}
                      className="min-h-[80px] text-sm"
                      placeholder="Décrivez l'activité : contenu d'un appel, résultat d'une réunion, note importante..."
                    />
                    <Button
                      size="sm"
                      className="w-full h-8 text-xs"
                      onClick={() => addActivity()}
                      disabled={addingActivity || !activityContent.trim()}
                    >
                      <PlusCircle className="h-3.5 w-3.5 mr-1.5" />
                      {addingActivity ? 'Enregistrement...' : 'Enregistrer l\'activité'}
                    </Button>
                  </div>

                  {/* Activity list */}
                  {(activityLogs ?? []).length === 0 ? (
                    <p className="text-xs text-muted-foreground text-center py-4 italic">
                      Aucune activité enregistrée. Ajoutez des appels, réunions ou notes ci-dessus.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {(activityLogs ?? []).slice(0, activityPage).map((log) => {
                        const typeConfig: Record<string, { icon: string; color: string }> = {
                          NOTE: { icon: '📝', color: 'bg-gray-100 text-gray-700' },
                          CALL: { icon: '📞', color: 'bg-blue-50 text-blue-700' },
                          MEETING: { icon: '🤝', color: 'bg-violet-50 text-violet-700' },
                          EMAIL: { icon: '✉️', color: 'bg-teal-50 text-teal-700' },
                          OTHER: { icon: '💬', color: 'bg-orange-50 text-orange-700' },
                        };
                        const cfg = typeConfig[log.type] ?? typeConfig.NOTE;
                        return (
                          <div key={log.id} className="flex items-start gap-2.5 text-xs group">
                            <span className={`shrink-0 w-6 h-6 flex items-center justify-center rounded-full text-[11px] ${cfg.color}`}>
                              {cfg.icon}
                            </span>
                            <div className="flex-1 min-w-0">
                              <p className="text-gray-800 whitespace-pre-wrap">{log.content}</p>
                              <p className="text-muted-foreground mt-0.5">
                                {new Date(log.createdAt).toLocaleDateString('fr-FR', {
                                  day: 'numeric', month: 'short', year: 'numeric',
                                  hour: '2-digit', minute: '2-digit',
                                })}
                              </p>
                            </div>
                            {/* Toujours visible < lg : un bouton hover-only est
                                inatteignable au tactile (mobile/tablette). */}
                            <button
                              className="shrink-0 lg:opacity-0 lg:group-hover:opacity-100 focus-visible:opacity-100 text-muted-foreground hover:text-red-500 transition-opacity"
                              onClick={() => setConfirmDeleteActivityId(log.id)}
                              title="Supprimer"
                              aria-label="Supprimer cette entrée d'activité"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        );
                      })}
                      {(activityLogs ?? []).length > activityPage && (
                        <button
                          className="w-full text-xs text-muted-foreground hover:text-primary py-1 border border-dashed border-muted-foreground/30 rounded-md hover:border-primary/40 transition-colors"
                          onClick={() => setActivityPage((p) => p + 10)}
                        >
                          {(() => {
                            const remaining = Math.min(10, (activityLogs ?? []).length - activityPage);
                            const s = remaining > 1 ? 's' : '';
                            return `Voir ${remaining} entrée${s} précédente${s}`;
                          })()}
                        </button>
                      )}
                    </div>
                  )}
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>
        </div>

        {/* Right column */}
        <div className="space-y-4">
          {/* Audit in progress indicator */}
          {latestAudit && (latestAudit.status === 'PENDING' || latestAudit.status === 'IN_PROGRESS') && (
            <Card className="border-yellow-200 bg-yellow-50/40">
              <CardContent className="py-4">
                <div className="flex items-center gap-3">
                  <div className="h-4 w-4 border-2 border-yellow-500 border-t-transparent rounded-full animate-spin shrink-0" />
                  <div>
                    <p className="text-sm font-semibold text-yellow-900">Audit en cours…</p>
                    <p className="text-xs text-yellow-700 mt-0.5">L'analyse SEO prend 30–60 secondes. Cette page se mettra à jour automatiquement.</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Latest audit */}
          {latestAudit && latestAudit.status !== 'PENDING' && latestAudit.status !== 'IN_PROGRESS' && (
            <Card className={latestAudit.status === 'FAILED' ? 'border-red-200' : ''}>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm">Dernier audit</CardTitle>
                <Badge
                  variant="outline"
                  className={
                    latestAudit.status === 'DONE'
                      ? 'text-green-700 border-green-200'
                      : 'text-red-700 border-red-200'
                  }
                >
                  {latestAudit.status === 'DONE' ? 'Terminé' : 'Échoué'}
                </Badge>
              </CardHeader>
              <CardContent>
                {latestAudit.status === 'DONE' && latestAudit.seoScore !== null && (
                  <div className="flex items-baseline gap-1 mb-2">
                    <span className="text-3xl font-black">{latestAudit.seoScore}</span>
                    <span className="text-sm text-muted-foreground">/100</span>
                  </div>
                )}
                {latestAudit.status === 'FAILED' && (
                  <>
                    {/* La cause exacte (site injoignable, domaine expiré, quota
                        PageSpeed…) décide si relancer a la moindre chance
                        d'aboutir : la masquer derrière un "L'audit a échoué"
                        générique oblige l'utilisateur à retenter à l'aveugle,
                        en consommant son quota journalier à chaque essai. Même
                        traitement que la carte "Dernier message". */}
                    <p className="text-xs text-red-700 mb-3 line-clamp-3" title={latestAudit.lastError ?? undefined}>
                      {latestAudit.lastError ?? "Le site n'était pas accessible ou une erreur est survenue."}
                    </p>
                    <Button
                      size="sm"
                      className="w-full text-xs"
                      onClick={launchAudit}
                      disabled={auditBusy}
                    >
                      <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${auditBusy ? 'animate-spin' : ''}`} />
                      {auditBusy ? 'Lancement…' : 'Relancer l\'audit'}
                    </Button>
                  </>
                )}
                {latestAudit.status === 'DONE' && latestAudit.summary && (
                  <p className="text-xs text-muted-foreground line-clamp-3 mb-3">{latestAudit.summary}</p>
                )}
                {latestAudit.status === 'DONE' && (
                  <Link href={`/leads/${id}/audit`}>
                    <Button variant="outline" size="sm" className="w-full text-xs">
                      Voir le rapport complet →
                    </Button>
                  </Link>
                )}
              </CardContent>
            </Card>
          )}

          {/* Latest message */}
          {latestMessage && (() => {
            const TONE_LABELS: Record<string, string> = {
              PROFESSIONAL: 'Professionnel',
              CASUAL: 'Décontracté',
              DIRECT: 'Direct',
              CONSULTATIVE: 'Consultatif',
            };
            const toneLabel = TONE_LABELS[latestMessage.tone] ?? latestMessage.tone;
            const msgStatus = latestMessage.status;
            return (
              <Card className={msgStatus === 'FAILED' ? 'border-red-200' : ''}>
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <CardTitle className="text-sm">Dernier message</CardTitle>
                  <div className="flex items-center gap-1.5">
                    {msgStatus === 'PENDING' && (
                      <Badge variant="outline" className="text-xs text-yellow-700 border-yellow-200">En cours…</Badge>
                    )}
                    {msgStatus === 'FAILED' && (
                      <Badge variant="outline" className="text-xs text-red-700 border-red-200">Échoué</Badge>
                    )}
                    {msgStatus === 'DONE' && (
                      <Badge variant="outline" className="text-xs">{toneLabel}</Badge>
                    )}
                  </div>
                </CardHeader>
                <CardContent>
                  {msgStatus === 'DONE' && (
                    <>
                      <p className="text-xs text-muted-foreground font-medium mb-1">Objet :</p>
                      <p className="text-sm font-medium mb-3 line-clamp-2">{latestMessage.subject}</p>
                    </>
                  )}
                  {msgStatus === 'PENDING' && (
                    <p className="text-xs text-muted-foreground mb-3">Génération en cours — cette carte se mettra à jour automatiquement.</p>
                  )}
                  {msgStatus === 'FAILED' && (
                    <p className="text-xs text-red-700 mb-3">
                      {latestMessage.lastError ?? 'La génération a échoué.'}
                    </p>
                  )}
                  <Link href={`/leads/${id}/messages`}>
                    <Button variant="outline" size="sm" className="w-full text-xs">
                      {msgStatus === 'DONE' ? 'Voir / modifier les messages →' : 'Aller aux messages →'}
                    </Button>
                  </Link>
                </CardContent>
              </Card>
            );
          })()}

          {/* Nudge: audit done but no message generated yet */}
          {!latestMessage && latestAudit?.status === 'DONE' && (
            <Card className="border-violet-200 bg-violet-50/40">
              <CardContent className="py-4">
                <div className="flex items-start gap-3">
                  <MessageSquare className="h-4 w-4 text-violet-600 mt-0.5 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-violet-900">Prêt pour la prospection</p>
                    <p className="text-xs text-violet-700 mt-0.5">L'audit SEO est terminé. Générez maintenant un email personnalisé basé sur les résultats.</p>
                  </div>
                  <Link href={`/leads/${id}/messages`} className="shrink-0">
                    <Button size="sm" className="h-7 text-xs bg-violet-600 hover:bg-violet-700">
                      Générer
                    </Button>
                  </Link>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Nudge: message ready — gated on latestDoneMessage (not latestMessage) so a
              FAILED regeneration attempt doesn't hide a still-sendable earlier sequence.
              On exclut aussi les OutreachEmail en FAILED du calcul : un envoi dont le
              SMTP/SendGrid a concrètement échoué n'est jamais parti chez le prospect
              (voir migration V27) — le lead reste "prêt à envoyer", pas juste "déjà tenté". */}
          {latestDoneMessage
            && outreachEmails
            && outreachEmails.filter((e) => e.deliveryStatus !== 'FAILED').length === 0
            && lead.contactEmail && (
            <Card className="border-blue-200 bg-blue-50/40">
              <CardContent className="py-4">
                <div className="flex items-start gap-3">
                  <Send className="h-4 w-4 text-blue-600 mt-0.5 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-blue-900">Prêt à envoyer</p>
                    <p className="text-xs text-blue-700 mt-0.5">Un message est généré mais l'email n'a pas encore été envoyé.</p>
                  </div>
                  <Link href={`/leads/${id}/messages`} className="shrink-0">
                    <Button size="sm" className="h-7 text-xs bg-blue-600 hover:bg-blue-700">
                      Envoyer
                    </Button>
                  </Link>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Outreach history */}
          {outreachEmails && outreachEmails.length > 0 && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Mail className="h-4 w-4" />
                  Emails envoyés
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {outreachEmails.map((email) => {
                    const cfg = DELIVERY_CONFIG[email.deliveryStatus] ?? DELIVERY_CONFIG.SENT;
                    const { Icon } = cfg;
                    return (
                      <div key={email.id} className="flex items-start gap-2.5 text-xs">
                        <div className={`shrink-0 flex items-center gap-1 px-2 py-0.5 rounded-full ${cfg.className}`}>
                          <Icon className="h-3 w-3" />
                          <span className="font-medium">{cfg.label}</span>
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="font-medium text-gray-800 truncate">{email.subject}</p>
                          {email.sentAt && (
                            <p className="text-muted-foreground">
                              {new Date(email.sentAt).toLocaleDateString('fr-FR', {
                                day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
                              })}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Timeline */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Historique pipeline</CardTitle>
            </CardHeader>
            <CardContent>
              {timeline && timeline.length > 0 ? (() => {
                const visibleEvents = timelineExpanded ? timeline : timeline.slice(0, 6);
                const hasMore = timeline.length > 6;
                return (
                  <div className="space-y-3">
                    {visibleEvents.map((event) => (
                      <div key={event.id} className="flex items-start gap-2.5 text-xs">
                        <div className="w-1.5 h-1.5 rounded-full bg-primary mt-1.5 shrink-0" />
                        <div>
                          <p className="font-medium">{statusLabel(event.toStatus)}</p>
                          <p className="text-muted-foreground">
                            {new Date(event.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                            {/* Both SYSTEM (follow-ups, outreach...) and WORKFLOW (audit/message
                                generation) events are automated — only USER events are manual. */}
                            {event.triggeredBy !== 'USER' && <span className="ml-1 text-blue-500">(auto)</span>}
                          </p>
                        </div>
                      </div>
                    ))}
                    {hasMore && (
                      <button
                        className="w-full text-xs text-muted-foreground hover:text-primary py-1 border border-dashed border-muted-foreground/30 rounded-md hover:border-primary/40 transition-colors"
                        onClick={() => setTimelineExpanded((v) => !v)}
                      >
                        {timelineExpanded
                          ? 'Réduire l\'historique'
                          : `Voir ${timeline.length - 6} événement${timeline.length - 6 > 1 ? 's' : ''} précédent${timeline.length - 6 > 1 ? 's' : ''}`
                        }
                      </button>
                    )}
                  </div>
                );
              })() : (
                <p className="text-xs text-muted-foreground">Aucune activité enregistrée</p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Activity entry delete confirmation */}
      <AlertDialog
        open={confirmDeleteActivityId !== null}
        onOpenChange={(open) => !open && setConfirmDeleteActivityId(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer cette entrée d'activité ?</AlertDialogTitle>
            <AlertDialogDescription>
              Cette note d'activité (appel, réunion…) sera supprimée définitivement.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setConfirmDeleteActivityId(null)} disabled={deletingActivity}>Annuler</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 hover:bg-red-700"
              onClick={() => confirmDeleteActivityId && deleteActivity(confirmDeleteActivityId)}
              disabled={deletingActivity}
            >
              {deletingActivity ? 'Suppression...' : 'Supprimer'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete confirmation dialog */}
      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer ce lead ?</AlertDialogTitle>
            <AlertDialogDescription>
              Cette action est irréversible. Toutes les données associées (audits, messages, relances) seront supprimées définitivement.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setConfirmDelete(false)} disabled={deleting}>Annuler</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 hover:bg-red-700"
              onClick={() => deleteLead()}
              disabled={deleting}
            >
              {deleting ? 'Suppression...' : 'Supprimer définitivement'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
