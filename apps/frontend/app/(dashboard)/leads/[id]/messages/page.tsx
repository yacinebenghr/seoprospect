'use client';

import { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';
import { Lead, Message, Tone } from '@seoprospect/shared';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/components/ui/use-toast';
import { Copy, Send, Save, ArrowLeft, Info, Loader2, BarChart2, AlertTriangle, Pencil, BookTemplate, Trash2, ChevronDown, AlertCircle, RefreshCw, CheckCircle2 } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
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
import { Input } from '@/components/ui/input';

const TONES: { value: Tone; label: string; desc: string }[] = [
  { value: Tone.PROFESSIONAL, label: 'Professionnel', desc: 'Ton formel et expert' },
  { value: Tone.CASUAL, label: 'Décontracté', desc: 'Ton amical et naturel' },
  { value: Tone.DIRECT, label: 'Direct', desc: 'Aller droit au but' },
  { value: Tone.CONSULTATIVE, label: 'Consultatif', desc: 'Approche conseil' },
];

const TONE_LABELS: Record<string, string> = {
  PROFESSIONAL: 'Professionnel',
  CASUAL: 'Décontracté',
  DIRECT: 'Direct',
  CONSULTATIVE: 'Consultatif',
};

const SEQUENCE_INFO = [
  { label: 'Email 1', day: 'Envoyé immédiatement', color: 'bg-blue-100 text-blue-700' },
  { label: 'Relance 1', day: 'J+3 automatique', color: 'bg-violet-100 text-violet-700' },
  { label: 'Relance 2', day: 'J+7 automatique', color: 'bg-orange-100 text-orange-700' },
  { label: 'Final', day: 'J+14 automatique', color: 'bg-gray-100 text-gray-600' },
];

type MessageKey = 'subject' | 'firstMessage' | 'followUp1' | 'followUp2' | 'finalFollowUp';

interface MessageTemplate {
  id: string;
  name: string;
  tone: string | null;
  subject: string | null;
  firstMessage: string | null;
  followUp1: string | null;
  followUp2: string | null;
  finalFollowUp: string | null;
}

interface OutreachEmailRow {
  id: string;
  messageId: string | null;
  type: string | null; // null = email initial ; FOLLOWUP_1/FOLLOWUP_2/FINAL = relances
  sentAt: string | null;
  subject: string;
  deliveryStatus: 'PENDING' | 'SENT' | 'BOUNCED' | 'OPENED' | 'REPLIED' | 'FAILED';
}

const OUTREACH_TYPE_BADGES: Record<string, { label: string; color: string }> = {
  FOLLOWUP_1: { label: 'Relance 1', color: 'bg-violet-100 text-violet-700' },
  FOLLOWUP_2: { label: 'Relance 2', color: 'bg-orange-100 text-orange-700' },
  FINAL: { label: 'Relance finale', color: 'bg-gray-100 text-gray-600' },
};

const TAB_CONFIG: { value: string; label: string; key: MessageKey; seqIdx: number }[] = [
  { value: 'first', label: 'Email 1', key: 'firstMessage', seqIdx: 0 },
  { value: 'followup1', label: 'Relance 1', key: 'followUp1', seqIdx: 1 },
  { value: 'followup2', label: 'Relance 2', key: 'followUp2', seqIdx: 2 },
  { value: 'final', label: 'Final', key: 'finalFollowUp', seqIdx: 3 },
];

function extractErrorMessage(err: unknown): string {
  const e = err as { response?: { data?: { message?: string } }; message?: string };
  return e?.response?.data?.message ?? e?.message ?? 'Une erreur est survenue';
}

export default function MessagesPage() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [tone, setTone] = useState<Tone>(Tone.PROFESSIONAL);
  const [edits, setEdits] = useState<Partial<Record<MessageKey, string>>>({});
  const [isDirty, setIsDirty] = useState(false);
  const [templateName, setTemplateName] = useState('');
  const [showSaveTemplate, setShowSaveTemplate] = useState(false);
  const [showRegenConfirm, setShowRegenConfirm] = useState(false);
  const [deleteTemplateId, setDeleteTemplateId] = useState<string | null>(null);

  // Fetch lead to check contactEmail
  const { data: lead } = useQuery({
    queryKey: ['lead', id],
    queryFn: async (): Promise<Lead> => (await api.get(`/leads/${id}`)).data,
    enabled: !!id,
  });

  const { data: messages, isLoading: loadingMessages, isError: messagesError } = useQuery({
    queryKey: ['messages', id],
    queryFn: async (): Promise<Message[]> => {
      const { data } = await api.get('/messages', { params: { leadId: id } });
      return Array.isArray(data) ? data : [];
    },
    enabled: !!id,
    refetchInterval: (query) => {
      const latest = (query.state.data as Message[] | undefined)?.[0];
      return latest?.status === 'PENDING' ? 3000 : false;
    },
  });

  const latestMessage = messages?.[0] ?? null;
  const isPending = latestMessage?.status === 'PENDING';
  const isFailed = latestMessage?.status === 'FAILED';
  // Chaque "Régénérer" crée une NOUVELLE ligne Message (nouvel id) au lieu
  // d'écraser l'ancienne — si cette tentative échoue, `messages[0]` est la
  // ligne FAILED (sans contenu) alors que la séquence générée avec succès la
  // fois précédente existe toujours en base. Afficher `messages[0]` seul
  // rendait cette séquence invisible et injoignable (y compris si elle avait
  // déjà été envoyée). On affiche donc la dernière version DONE, avec la
  // bannière d'échec au-dessus si la dernière tentative en date a échoué.
  const message = messages?.find((m) => m.status === 'DONE') ?? null;
  const isDone = !!message;

  // Emails déjà envoyés pour ce lead — pour afficher l'état "Envoyé" et
  // empêcher un double envoi depuis l'UI (le backend le bloque aussi).
  const { data: outreachEmails } = useQuery({
    queryKey: ['outreach', id],
    queryFn: async (): Promise<OutreachEmailRow[]> => {
      const { data } = await api.get('/outreach', { params: { leadId: id } });
      return Array.isArray(data) ? data : [];
    },
    enabled: !!id,
  });
  // L'email initial est rattaché au lead, pas à une révision de message
  // précise : `type` est null uniquement pour l'email 1. Chercher par
  // messageId le masquait après une régénération (nouvel id) et laissait
  // croire qu'aucun email n'était encore parti — le bouton "Envoyer" aurait
  // réapparu pour un lead déjà contacté.
  // Exclut FAILED : une réservation dont l'envoi SMTP/SendGrid a concrètement
  // échoué n'est jamais partie chez le prospect — le bouton "Envoyer" doit
  // rester disponible pour réessayer (voir outreach.service.ts, migration V27).
  const sentEmail = outreachEmails?.find((o) => !o.type && o.deliveryStatus !== 'FAILED') ?? null;

  useEffect(() => {
    setEdits({});
    setIsDirty(false);
  }, [message?.id]);

  const { mutate: generateMessage, isPending: generating } = useMutation({
    mutationFn: async () => (await api.post('/messages/generate', { leadId: id, tone })).data,
    onSuccess: () => {
      toast({ title: 'Génération en cours…', description: 'Vos messages arrivent dans quelques secondes.' });
      queryClient.invalidateQueries({ queryKey: ['messages', id] });
      // La fiche lead affiche sa propre carte message (['latest-message-detail']) —
      // l'invalider déclenche son polling « génération en cours ».
      queryClient.invalidateQueries({ queryKey: ['latest-message-detail', id] });
    },
    onError: (err) => toast({ title: 'Erreur', description: extractErrorMessage(err), variant: 'destructive' }),
  });

  const { mutate: saveEdits, isPending: saving } = useMutation({
    mutationFn: async () => {
      if (!message?.id) throw new Error('No message');
      // Miroir du guard backend : un objet vide ferait échouer l'envoi plus
      // tard — soit immédiatement (email 1, bloqué par outreach.service.ts),
      // soit bien pire pour les relances : `processFollowUp` les envoie
      // automatiquement des jours plus tard sans repasser par cet écran, un
      // corps vide partirait donc silencieusement chez le prospect.
      if (edits.subject !== undefined && edits.subject.trim().length === 0) {
        throw new Error("L'objet de l'email ne peut pas être vide.");
      }
      const bodyFieldLabels: Record<string, string> = {
        firstMessage: "Le contenu de l'email 1",
        followUp1: 'Le contenu de la relance 1',
        followUp2: 'Le contenu de la relance 2',
        finalFollowUp: 'Le contenu de la relance finale',
      };
      for (const [field, label] of Object.entries(bodyFieldLabels)) {
        const value = edits[field as MessageKey];
        if (value !== undefined && value.trim().length === 0) {
          throw new Error(`${label} ne peut pas être vide.`);
        }
      }
      return (await api.patch(`/messages/${message.id}`, edits)).data;
    },
    onSuccess: (updated: Message) => {
      // Remplacer uniquement le message édité dans le cache — écraser tout le
      // tableau ferait disparaître l'historique éventuel des autres messages.
      queryClient.setQueryData(['messages', id], (prev: Message[] | undefined) =>
        prev?.length ? prev.map((m) => (m.id === updated.id ? updated : m)) : [updated],
      );
      setEdits({});
      setIsDirty(false);
      queryClient.invalidateQueries({ queryKey: ['latest-message-detail', id] });
      toast({ title: 'Messages sauvegardés' });
    },
    onError: (err) => toast({ title: 'Erreur', description: extractErrorMessage(err), variant: 'destructive' }),
  });

  const { mutate: sendEmail, isPending: sending } = useMutation({
    mutationFn: async () => {
      if (!message?.id) throw new Error('No message selected');
      return (await api.post('/outreach/send', { leadId: id, messageId: message.id })).data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['lead', id] });
      // L'envoi a créé un OutreachEmail (état "Envoyé" de cette page), consommé
      // du quota email (sidebar + banner dashboard), planifié 3 relances
      // (page relances + compteur dashboard) et fait avancer le pipeline.
      queryClient.invalidateQueries({ queryKey: ['outreach', id] });
      queryClient.invalidateQueries({ queryKey: ['daily-usage'] });
      queryClient.invalidateQueries({ queryKey: ['followups'] });
      queryClient.invalidateQueries({ queryKey: ['followups-due'] });
      queryClient.invalidateQueries({ queryKey: ['kanban'] });
      toast({ title: '✓ Email envoyé !', description: 'Les relances J+3, J+7 et J+14 sont planifiées automatiquement.' });
    },
    onError: (err) => {
      // Si le backend signale que l'email est déjà parti (double clic, onglet
      // resté ouvert), on resynchronise l'état "Envoyé" de la page.
      queryClient.invalidateQueries({ queryKey: ['outreach', id] });
      toast({ title: 'Erreur envoi', description: extractErrorMessage(err), variant: 'destructive' });
    },
  });

  const { data: templates } = useQuery({
    queryKey: ['message-templates'],
    queryFn: async (): Promise<MessageTemplate[]> => {
      const { data } = await api.get('/messages/templates/list').catch(() => ({ data: [] }));
      return Array.isArray(data) ? data : [];
    },
  });

  const { mutate: saveAsTemplate, isPending: savingTemplate } = useMutation({
    mutationFn: async (name: string) => {
      if (!message) throw new Error('No message');
      return api.post('/messages/templates', {
        name,
        tone: message.tone,
        subject: getContent('subject'),
        firstMessage: getContent('firstMessage'),
        followUp1: getContent('followUp1'),
        followUp2: getContent('followUp2'),
        finalFollowUp: getContent('finalFollowUp'),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['message-templates'] });
      setShowSaveTemplate(false);
      setTemplateName('');
      toast({ title: '✓ Template sauvegardé' });
    },
    onError: (err) => toast({ title: 'Erreur', description: extractErrorMessage(err), variant: 'destructive' }),
  });

  const { mutate: deleteTemplate } = useMutation({
    mutationFn: (templateId: string) => api.delete(`/messages/templates/${templateId}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['message-templates'] });
      toast({ title: 'Template supprimé' });
    },
    onError: (err) => toast({ title: 'Erreur', description: extractErrorMessage(err), variant: 'destructive' }),
  });

  const applyTemplate = (t: MessageTemplate) => {
    const newEdits: Partial<Record<MessageKey, string>> = {};
    if (t.subject !== null) newEdits.subject = t.subject;
    if (t.firstMessage !== null) newEdits.firstMessage = t.firstMessage;
    if (t.followUp1 !== null) newEdits.followUp1 = t.followUp1;
    if (t.followUp2 !== null) newEdits.followUp2 = t.followUp2;
    if (t.finalFollowUp !== null) newEdits.finalFollowUp = t.finalFollowUp;
    setEdits(newEdits);
    setIsDirty(Object.keys(newEdits).length > 0);
    toast({ title: `Template "${t.name}" appliqué`, description: 'Sauvegardez pour persister les modifications.' });
  };

  // Presse-papiers indisponible (permissions, contexte non sécurisé) ou refus :
  // ne jamais afficher un faux "Copié !" — l'utilisateur collerait du vide.
  const copyToClipboard = (text: string, successToast?: { title: string; description?: string }) => {
    if (!navigator.clipboard?.writeText) {
      toast({
        title: 'Copie impossible',
        description: 'Votre navigateur bloque le presse-papiers. Sélectionnez le texte et copiez-le manuellement.',
        variant: 'destructive',
      });
      return;
    }
    navigator.clipboard
      .writeText(text)
      .then(() => toast(successToast ?? { title: 'Copié !' }))
      .catch(() =>
        toast({
          title: 'Copie impossible',
          description: 'Votre navigateur a bloqué l\'accès au presse-papiers. Sélectionnez le texte et copiez-le manuellement.',
          variant: 'destructive',
        }),
      );
  };

  const copyAllMessages = () => {
    const subject = getContent('subject');
    const parts = [
      `Objet : ${subject}`,
      `\n— Email 1 (envoyé immédiatement) —\n${getContent('firstMessage')}`,
      `\n— Relance 1 (J+3) —\n${getContent('followUp1')}`,
      `\n— Relance 2 (J+7) —\n${getContent('followUp2')}`,
      `\n— Relance finale (J+14) —\n${getContent('finalFollowUp')}`,
    ];
    copyToClipboard(parts.join('\n'), {
      title: '✓ Tous les messages copiés',
      description: 'Séquence complète dans le presse-papier.',
    });
  };

  const getContent = (key: MessageKey) => edits[key] ?? message?.[key] ?? '';

  const handleEdit = (key: MessageKey, value: string) => {
    setEdits((prev) => ({ ...prev, [key]: value }));
    setIsDirty(true);
  };

  const hasEmail = !!(lead?.contactEmail);
  // isGenerating: true when actively generating (mutation pending) or when message is in PENDING state from server
  const isGenerating = generating || isPending;

  // Loading skeleton for initial page load
  if (loadingMessages && !messages) {
    return (
      <div className="space-y-6 max-w-3xl">
        <div className="flex items-center gap-3">
          <Link href={`/leads/${id}`}>
            <Button variant="ghost" size="sm"><ArrowLeft className="h-4 w-4" /></Button>
          </Link>
          <div className="space-y-1">
            <Skeleton className="h-7 w-56" />
            <Skeleton className="h-4 w-72" />
          </div>
        </div>
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  // Error state
  if (messagesError) {
    return (
      <div className="space-y-6 max-w-3xl">
        <div className="flex items-center gap-3">
          <Link href={`/leads/${id}`}>
            <Button variant="ghost" size="sm"><ArrowLeft className="h-4 w-4" /></Button>
          </Link>
          <h1 className="text-2xl font-bold">Générateur de messages</h1>
        </div>
        <Card>
          <CardContent className="py-16 text-center space-y-4">
            <AlertCircle className="h-10 w-10 text-red-400 mx-auto" />
            <div>
              <p className="font-semibold text-gray-700">Impossible de charger les messages</p>
              <p className="text-sm text-muted-foreground mt-1">Vérifiez votre connexion et réessayez.</p>
            </div>
            <Button variant="outline" size="sm" onClick={() => queryClient.invalidateQueries({ queryKey: ['messages', id] })}>
              <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
              Réessayer
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-3xl">
      {/* Header */}
      <div className="flex items-center gap-3">
        <Link href={`/leads/${id}`}>
          <Button variant="ghost" size="sm"><ArrowLeft className="h-4 w-4" /></Button>
        </Link>
        <div>
          <h1 className="text-2xl font-bold">Générateur de messages</h1>
          <p className="text-sm text-muted-foreground">
            {lead?.companyName ?? '…'} — Messages personnalisés basés sur l'audit SEO
          </p>
        </div>
      </div>

      {/* Missing email warning */}
      {lead && !hasEmail && (
        <div className="flex items-start gap-3 p-4 rounded-lg border border-amber-200 bg-amber-50">
          <AlertTriangle className="h-4 w-4 text-amber-600 mt-0.5 shrink-0" />
          <div className="flex-1">
            <p className="text-sm font-medium text-amber-900">Email de contact manquant</p>
            <p className="text-xs text-amber-700 mt-0.5">
              Vous pouvez générer et modifier les messages, mais l'envoi nécessite un email de contact.
            </p>
          </div>
          <Link href={`/leads/${id}`}>
            <Button size="sm" variant="outline" className="border-amber-300 text-amber-800 hover:bg-amber-100 shrink-0">
              <Pencil className="h-3 w-3 mr-1.5" />
              Ajouter l'email
            </Button>
          </Link>
        </div>
      )}

      {/* Sequence timing */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {SEQUENCE_INFO.map((s) => (
          <div key={s.label} className={`flex-shrink-0 rounded-lg px-3 py-2 ${s.color} text-xs`}>
            <p className="font-semibold">{s.label}</p>
            <p className="opacity-75">{s.day}</p>
          </div>
        ))}
      </div>

      {/* Generate card */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Générer des messages</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <p className="text-xs text-muted-foreground font-medium">Ton de communication</p>
              <Select value={tone} onValueChange={(v) => setTone(v as Tone)}>
                <SelectTrigger className="w-52">
                  <SelectValue placeholder="Choisir un ton" />
                </SelectTrigger>
                <SelectContent>
                  {TONES.map((t) => (
                    <SelectItem key={t.value} value={t.value}>
                      <div>
                        <span className="font-medium">{t.label}</span>
                        <span className="text-muted-foreground text-xs ml-2">— {t.desc}</span>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button
              onClick={() => {
                if (isDirty) {
                  setShowRegenConfirm(true);
                } else {
                  generateMessage();
                }
              }}
              disabled={isGenerating}
              title={isDirty ? 'Attention : régénérer écrasera vos modifications non sauvegardées' : undefined}
            >
              {isGenerating ? (
                <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Génération…</>
              ) : (
                <><BarChart2 className="h-4 w-4 mr-2" />{message ? 'Régénérer les messages' : 'Générer les 4 messages'}</>
              )}
            </Button>
          </div>

          <div className="flex items-start gap-2 p-3 bg-blue-50 rounded-lg text-xs text-blue-700">
            <Info className="h-3.5 w-3.5 mt-0.5 shrink-0" />
            <span>
              Les messages utilisent les données de l'audit SEO du lead pour maximiser la personnalisation.
              {!message && ' Lancez d\'abord un audit SEO pour un meilleur résultat.'}
            </span>
          </div>
        </CardContent>
      </Card>

      {/* Polling indicator */}
      {isGenerating && !generating && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground py-2">
          <Loader2 className="h-4 w-4 animate-spin" />
          Génération en cours — les messages apparaîtront automatiquement…
        </div>
      )}

      {/* Generation failed */}
      {isFailed && (
        <Card className="border-red-200">
          <CardContent className="py-8 text-center space-y-3">
            <AlertTriangle className="h-8 w-8 text-red-400 mx-auto" />
            <div>
              <p className="font-semibold text-gray-900">
                {message ? 'La régénération a échoué' : 'Génération échouée'}
              </p>
              <p className="text-sm text-muted-foreground mt-1 max-w-md mx-auto">
                {latestMessage?.lastError ?? "Une erreur est survenue pendant la génération."}
              </p>
              {message && (
                <p className="text-xs text-muted-foreground mt-2">
                  La séquence générée précédemment reste disponible ci-dessous et n&apos;a pas été affectée.
                </p>
              )}
            </div>
            <Button size="sm" variant="outline" onClick={() => generateMessage()} disabled={generating}>
              {generating ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : null}
              Réessayer
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Messages */}
      {isDone && message && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <CardTitle className="text-sm">Messages générés</CardTitle>
              <Badge variant="outline" className="text-xs">{TONE_LABELS[message.tone] ?? message.tone}</Badge>
              {/* `createdAt` n'existe pas sur Message (l'entité n'a qu'un
                  `@CreateDateColumn` nommé generatedAt) : la condition était
                  donc toujours fausse et cette date n'a jamais été affichée. */}
              {message.generatedAt && (
                <span className="text-[10px] text-muted-foreground">
                  Générés le {new Date(message.generatedAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                </span>
              )}
            </div>
            <div className="flex gap-2 flex-wrap">
              {/* Copy all */}
              <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => copyAllMessages()}>
                <Copy className="h-3.5 w-3.5 mr-1.5" />
                Tout copier
              </Button>

              {/* Template picker */}
              {templates && templates.length > 0 && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button size="sm" variant="outline">
                      <BookTemplate className="h-3.5 w-3.5 mr-1.5" />
                      Templates
                      <ChevronDown className="h-3 w-3 ml-1" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-56">
                    <DropdownMenuLabel className="text-xs">Mes templates</DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    {templates.map((t) => (
                      <DropdownMenuItem key={t.id} className="flex items-center justify-between group">
                        <button className="flex-1 text-left text-sm" onClick={() => applyTemplate(t)}>
                          {t.name}
                          {t.tone && <span className="ml-1.5 text-xs text-muted-foreground">({TONE_LABELS[t.tone] ?? t.tone})</span>}
                        </button>
                        {/* Toujours visible < lg : sur tactile (pas de hover), le
                            hover-reveal rendait la suppression inaccessible. */}
                        <button
                          className="opacity-100 lg:opacity-0 lg:group-hover:opacity-100 focus-visible:opacity-100 text-muted-foreground hover:text-red-600 ml-2"
                          onClick={(e) => { e.stopPropagation(); setDeleteTemplateId(t.id); }}
                          title="Supprimer ce template"
                          aria-label={`Supprimer le template ${t.name}`}
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}

              {/* Save as template */}
              {showSaveTemplate ? (
                <div className="flex items-center gap-1.5">
                  <Input
                    className="h-8 text-xs w-36"
                    placeholder="Nom du template…"
                    value={templateName}
                    onChange={(e) => setTemplateName(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter' && templateName.trim() && !savingTemplate) saveAsTemplate(templateName.trim()); }}
                    autoFocus
                  />
                  <Button
                    size="sm"
                    className="h-8 text-xs"
                    disabled={!templateName.trim() || savingTemplate}
                    onClick={() => saveAsTemplate(templateName.trim())}
                  >
                    {savingTemplate ? <Loader2 className="h-3 w-3 animate-spin" /> : 'OK'}
                  </Button>
                  <Button size="sm" variant="ghost" className="h-8 text-xs" onClick={() => setShowSaveTemplate(false)}>
                    Annuler
                  </Button>
                </div>
              ) : (
                <Button size="sm" variant="outline" onClick={() => setShowSaveTemplate(true)}>
                  <Save className="h-3.5 w-3.5 mr-1.5" />
                  Enregistrer comme template
                </Button>
              )}

              {isDirty && (
                <Button size="sm" variant="outline" onClick={() => saveEdits()} disabled={saving}>
                  {saving ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <Save className="h-3.5 w-3.5 mr-1.5" />}
                  Sauvegarder
                </Button>
              )}
              {sentEmail ? (
                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1.5 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-2.5 py-1.5 font-medium">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Envoyé{sentEmail.sentAt
                      ? ` le ${new Date(sentEmail.sentAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}`
                      : ''}
                  </div>
                  <Link href="/followups">
                    <Button size="sm" variant="ghost" className="text-xs text-muted-foreground">
                      Voir les relances
                    </Button>
                  </Link>
                </div>
              ) : hasEmail ? (
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    onClick={() => sendEmail()}
                    disabled={sending || isDirty}
                    title={isDirty ? 'Sauvegardez vos modifications avant d\'envoyer.' : undefined}
                  >
                    {sending ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <Send className="h-3.5 w-3.5 mr-1.5" />}
                    {sending ? 'Envoi…' : 'Envoyer l\'email 1'}
                  </Button>
                  {isDirty && (
                    // Sans ce garde, cliquer "Envoyer" enverrait le contenu encore
                    // SAUVEGARDÉ en base (le backend relit `message.subject`/
                    // `firstMessage` depuis la DB, pas le brouillon à l'écran) —
                    // le prospect recevrait l'ancienne version alors que l'écran
                    // affiche le brouillon édité. Même famille de bug que le
                    // test SMTP corrigé le 28/07 dans les Paramètres.
                    <p className="text-xs text-amber-700">
                      Sauvegardez vos modifications avant d&apos;envoyer.
                    </p>
                  )}
                </div>
              ) : lead ? (
                // Affiché seulement quand le lead est chargé ET sans email —
                // pendant le chargement, ce bouton serait mensonger.
                <Link href={`/leads/${id}`}>
                  <Button size="sm" variant="outline" className="border-amber-300 text-amber-800 hover:bg-amber-100">
                    <AlertTriangle className="h-3.5 w-3.5 mr-1.5 text-amber-500" />
                    Ajouter l'email de contact
                  </Button>
                </Link>
              ) : null}
            </div>
          </CardHeader>

          <CardContent>
            {/* Subject line */}
            <div className="mb-4 p-3 bg-gray-50 rounded-lg border border-gray-200 focus-within:border-primary/40 transition-colors">
              <div className="flex items-center justify-between mb-1">
                <p className="text-xs font-medium text-muted-foreground">Objet de l'email</p>
                <span className={`text-[10px] ${(getContent('subject').length > 60) ? 'text-orange-500 font-semibold' : 'text-muted-foreground'}`}>
                  {getContent('subject').length} / 60 car.
                </span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  className="flex-1 text-sm font-medium bg-transparent border-0 outline-none"
                  value={edits.subject ?? message.subject ?? ''}
                  onChange={(e) => handleEdit('subject', e.target.value)}
                  placeholder="Sujet de l'email…"
                />
                <Button
                  variant="ghost"
                  size="sm"
                  className="shrink-0 h-7 w-7 p-0"
                  onClick={() => copyToClipboard(getContent('subject'))}
                >
                  <Copy className="h-3 w-3" />
                </Button>
              </div>
              {getContent('subject').length > 60 && (
                <p className="text-[10px] text-orange-600 mt-1">
                  Objet trop long — les clients email tronquent après ~60 caractères.
                </p>
              )}
            </div>

            <Tabs defaultValue="first">
              <TabsList className="mb-4 w-full">
                {TAB_CONFIG.map((t) => (
                  <TabsTrigger key={t.value} value={t.value} className="flex-1 text-xs">
                    <span>{t.label}</span>
                    <span className="hidden sm:inline ml-1 opacity-60">{SEQUENCE_INFO[t.seqIdx].day.split(' ')[0]}</span>
                  </TabsTrigger>
                ))}
              </TabsList>

              {TAB_CONFIG.map(({ value, key, seqIdx }) => {
                const content = getContent(key);
                const wordCount = content.trim() ? content.trim().split(/\s+/).length : 0;
                const isLong = wordCount > 200;
                return (
                  <TabsContent key={value} value={value}>
                    <div className="space-y-2">
                      <div className="flex items-center justify-between mb-2">
                        <span className={`text-xs px-2 py-0.5 rounded-full ${SEQUENCE_INFO[seqIdx].color}`}>
                          {SEQUENCE_INFO[seqIdx].day}
                        </span>
                        <div className="flex items-center gap-3">
                          <span className={`text-[10px] ${isLong ? 'text-orange-500 font-semibold' : 'text-muted-foreground'}`}>
                            {wordCount} mots{isLong ? ' — email trop long' : ''}
                          </span>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 text-xs"
                            onClick={() => copyToClipboard(content)}
                          >
                            <Copy className="h-3 w-3 mr-1" />
                            Copier
                          </Button>
                        </div>
                      </div>
                      <Textarea
                        value={content}
                        onChange={(e) => handleEdit(key, e.target.value)}
                        className="min-h-[240px] font-mono text-sm resize-y"
                        placeholder="(Message non encore généré)"
                      />
                      {isLong && (
                        <p className="text-[10px] text-orange-600">
                          Les emails courts (&lt;150 mots) ont un meilleur taux de réponse en cold outreach B2B.
                        </p>
                      )}
                      {edits[key] !== undefined && edits[key] !== message?.[key] && (
                        <p className="text-xs text-amber-600 flex items-center gap-1">
                          <Save className="h-3 w-3" />
                          Modifications non sauvegardées
                        </p>
                      )}
                    </div>
                  </TabsContent>
                );
              })}
            </Tabs>
          </CardContent>
        </Card>
      )}

      {/* Masqué si une génération vient d'échouer : la carte d'échec ci-dessus
          a déjà son propre bouton "Réessayer" pour la même action — afficher
          les deux revient à proposer deux CTA empilés et redondants pour un
          lead qui n'a encore jamais eu de génération réussie. */}
      {!isGenerating && !isFailed && !message && (
        <Card>
          <CardContent className="py-12 text-center space-y-3">
            <p className="font-medium text-gray-700">Aucun message généré</p>
            <p className="text-sm text-muted-foreground max-w-md mx-auto">
              Générez une séquence complète de 4 emails personnalisés (email initial + 3 relances)
              à partir des données de l'audit SEO.
            </p>
            <Button onClick={() => generateMessage()} disabled={generating}>
              {generating ? (
                <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Génération…</>
              ) : (
                <><BarChart2 className="h-4 w-4 mr-2" />Générer les 4 messages</>
              )}
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Historique d'envoi — tous les emails réellement partis pour ce lead
          (email initial + relances automatiques/manuelles), y compris ceux de
          messages regénérés depuis. Données déjà fetchées par ['outreach', id]. */}
      {outreachEmails && outreachEmails.length > 0 && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between flex-wrap gap-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <Send className="h-3.5 w-3.5 text-muted-foreground" />
              Historique d'envoi
              <Badge variant="secondary" className="text-xs font-normal">{outreachEmails.length}</Badge>
            </CardTitle>
            <Link href="/followups">
              <Button size="sm" variant="ghost" className="text-xs text-muted-foreground">
                Gérer les relances →
              </Button>
            </Link>
          </CardHeader>
          <CardContent className="divide-y">
            {outreachEmails.map((o) => {
              const badge = o.type ? OUTREACH_TYPE_BADGES[o.type] : null;
              return (
                <div key={o.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`text-xs px-2 py-0.5 rounded-full shrink-0 ${badge ? badge.color : 'bg-blue-100 text-blue-700'}`}>
                      {badge ? badge.label : 'Email 1'}
                    </span>
                    <p className="text-sm text-gray-700 truncate">{o.subject}</p>
                  </div>
                  <span className="text-xs text-muted-foreground shrink-0">
                    {o.sentAt
                      ? new Date(o.sentAt).toLocaleDateString('fr-FR', {
                          day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
                        })
                      : '—'}
                  </span>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      {/* Template delete confirmation */}
      <AlertDialog open={!!deleteTemplateId} onOpenChange={(o) => { if (!o) setDeleteTemplateId(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer ce template ?</AlertDialogTitle>
            <AlertDialogDescription>
              Ce template sera supprimé définitivement. Les messages déjà générés ne sont pas affectés.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 hover:bg-red-700"
              onClick={() => { if (deleteTemplateId) { deleteTemplate(deleteTemplateId); setDeleteTemplateId(null); } }}
            >
              Supprimer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Regenerate confirmation — replaces window.confirm */}
      <AlertDialog open={showRegenConfirm} onOpenChange={setShowRegenConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Régénérer les messages ?</AlertDialogTitle>
            <AlertDialogDescription>
              Vous avez des modifications non sauvegardées. Régénérer écrasera tous vos changements de manière irréversible.
              Sauvegardez d'abord si vous souhaitez conserver vos modifications.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => { setShowRegenConfirm(false); generateMessage(); }}
            >
              Régénérer quand même
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
