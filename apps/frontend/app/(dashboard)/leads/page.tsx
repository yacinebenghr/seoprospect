'use client';

import { Suspense, useState, useCallback, useEffect, useMemo } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLeads } from '@/hooks/useLeads';
import { PipelineStatus } from '@seoprospect/shared';
import { LeadTable } from '@/components/leads/LeadTable';
import { CsvImport } from '@/components/leads/CsvImport';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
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
import { Plus, Upload, Zap, X, Search, Trash2, Download, ArrowUpDown, FilterX, Users } from 'lucide-react';
import { LeadForm } from '@/components/leads/LeadForm';
import { useToast } from '@/components/ui/use-toast';
import api from '@/lib/api';
import Link from 'next/link';

async function downloadLeadsCsv(params?: Record<string, string>) {
  const response = await api.get('/leads/export', { responseType: 'blob', params });
  const url = URL.createObjectURL(new Blob([response.data], { type: 'text/csv' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `leads-${new Date().toISOString().split('T')[0]}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

const STATUS_LABELS: Record<string, string> = {
  NEW: 'Nouveau',
  AUDIT_READY: 'Audit prêt',
  MESSAGE_READY: 'Message prêt',
  SENT: 'Envoyé',
  FOLLOWUP_1: 'Relance 1',
  FOLLOWUP_2: 'Relance 2',
  REPLIED: 'Répondu',
  CALL_BOOKED: 'Appel réservé',
  PROPOSAL_SENT: 'Proposition',
  WON: 'Gagné ✓',
  LOST: 'Perdu ✗',
};

const STATUS_OPTIONS = Object.values(PipelineStatus);

const TAG_COLOR_DOT: Record<string, string> = {
  gray: 'bg-gray-400',
  blue: 'bg-blue-400',
  green: 'bg-green-400',
  red: 'bg-red-400',
  violet: 'bg-violet-400',
  orange: 'bg-orange-400',
  teal: 'bg-teal-400',
};

function LeadsPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  // Pre-populate status from URL param (e.g. coming from analytics funnel click)
  const [status, setStatus] = useState<PipelineStatus | 'all'>(
    (searchParams.get('status') as PipelineStatus) || 'all',
  );
  // Pre-populate niche from URL param (e.g. coming from analytics niche breakdown click)
  const [nicheFilter, setNicheFilter] = useState<string>(searchParams.get('niche') ?? '');
  const [tagFilter, setTagFilter] = useState<string>('all');
  // Vue "leads bloqués" : ?stale=14 (venant de la card analytics) → inactifs depuis N jours
  const initialStale = (() => {
    const raw = parseInt(searchParams.get('stale') ?? '', 10);
    return Number.isFinite(raw) && raw > 0 ? Math.min(raw, 365) : 0;
  })();
  const [staleFilter, setStaleFilter] = useState<number>(initialStale);
  // En vue "bloqués", trier par inactivité (les plus anciens en premier) est le tri le plus utile
  const [sortBy, setSortBy] = useState<'createdAt' | 'leadScore' | 'companyName' | 'updatedAt'>(initialStale ? 'updatedAt' : 'createdAt');
  const [sortOrder, setSortOrder] = useState<'ASC' | 'DESC'>(initialStale ? 'ASC' : 'DESC');

  // Debounce search to avoid firing a query on every keystroke
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(t);
  }, [search]);

  // Les filtres deeplink (status/niche/stale) doivent réagir aux navigations
  // APRÈS le mount : cliquer "leads bloqués" sur le dashboard alors qu'on est
  // déjà sur /leads ne changeait rien (les useState ne lisent l'URL qu'une fois).
  useEffect(() => {
    const urlStatus = searchParams.get('status') as PipelineStatus | null;
    setStatus(urlStatus ?? 'all');
    setNicheFilter(searchParams.get('niche') ?? '');
    const rawStale = parseInt(searchParams.get('stale') ?? '', 10);
    const stale = Number.isFinite(rawStale) && rawStale > 0 ? Math.min(rawStale, 365) : 0;
    setStaleFilter(stale);
    if (stale > 0) {
      setSortBy('updatedAt');
      setSortOrder('ASC');
    }
    // Deeplink « ?new=1 » (CTA « Ajouter un lead » du dashboard) : ouvrir
    // directement le formulaire de création au lieu de laisser l'utilisateur
    // chercher le bouton une seconde fois.
    if (searchParams.get('new') === '1') {
      setCreateOpen(true);
    }
    setPage(1);
  }, [searchParams]);
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [pendingAuditIds, setPendingAuditIds] = useState<Set<string>>(new Set());
  const [exporting, setExporting] = useState(false);

  // Une sélection ne survit pas à un changement de page ou de filtres : la barre
  // d'actions groupées ("Supprimer (3)") agirait sinon sur des leads devenus
  // invisibles — suppression en masse de lignes que l'utilisateur ne voit plus.
  useEffect(() => {
    setSelectedIds(new Set());
  }, [page, debouncedSearch, status, tagFilter, nicheFilter, staleFilter]);

  // Fetch the user's distinct tag names for the filter dropdown
  const { data: userTags } = useQuery({
    queryKey: ['tags-list'],
    queryFn: async (): Promise<{ name: string; color: string }[]> => {
      const { data } = await api.get('/leads/tags/list').catch(() => ({ data: [] }));
      return Array.isArray(data) ? data : [];
    },
  });

  // Même cache que la Sidebar (clé partagée ['daily-usage']) : lu ici sans
  // requête réseau supplémentaire tant qu'il est frais (staleTime 30s). Sert
  // à éviter un audit groupé qui spamme N requêtes vouées à échouer en 400
  // dès que le quota journalier est dépassé (l'utilisateur ne verrait qu'un
  // toast générique "X lancés, Y échecs" sans comprendre pourquoi).
  const { data: usage } = useQuery({
    queryKey: ['daily-usage'],
    queryFn: async () => {
      const { data } = await api.get('/analytics/usage');
      return data as { auditsToday: number; auditQuotaDaily: number };
    },
    staleTime: 30_000,
  });

  const { data, isLoading, isError } = useLeads({
    search: debouncedSearch || undefined,
    status: status !== 'all' ? status : undefined,
    tag: tagFilter !== 'all' ? tagFilter : undefined,
    niche: nicheFilter || undefined,
    staleDays: staleFilter || undefined,
    page,
    limit: 20,
    sortBy,
    sortOrder,
  });

  // Supprimer le dernier lead d'une page (suppression simple ou groupée) rendait
  // la page courante vide alors que des leads existent toujours sur les pages
  // précédentes — l'utilisateur retombait sur un faux "Aucun lead ne correspond
  // à ces filtres". On recale sur la dernière page valide dès que le total connu
  // ne la couvre plus.
  useEffect(() => {
    if (data && data.totalPages > 0 && page > data.totalPages) {
      setPage(data.totalPages);
    }
  }, [data, page]);

  const leads = useMemo(() => data?.data ?? [], [data]);

  const toggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const toggleAll = useCallback(() => {
    if (leads.every((l) => selectedIds.has(l.id))) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(leads.map((l) => l.id)));
    }
  }, [leads, selectedIds]);

  const clearSelection = () => setSelectedIds(new Set());

  const { mutate: bulkAudit, isPending: bulkAuditing } = useMutation({
    mutationFn: async (ids: string[]) => {
      // Lancements séquentiels ; on compte les échecs et on garde le dernier
      // message serveur (ex : quota d'audits épuisé) au lieu de les avaler.
      let failed = 0;
      let lastError: string | null = null;
      for (const leadId of ids) {
        await api.post('/audits/run', { leadId }).catch((err) => {
          failed++;
          const msg = err?.response?.data?.message;
          if (typeof msg === 'string' && msg.length > 0) lastError = msg;
        });
      }
      return { total: ids.length, failed, lastError };
    },
    onSuccess: ({ total, failed, lastError }) => {
      clearSelection();
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      queryClient.invalidateQueries({ queryKey: ['daily-usage'] });
      const launched = total - failed;
      if (failed === 0) {
        toast({ title: `${launched} audit${launched > 1 ? 's' : ''} lancé${launched > 1 ? 's' : ''}`, description: 'Les audits sont en cours de traitement' });
      } else if (launched > 0) {
        toast({
          title: `${launched} lancé${launched > 1 ? 's' : ''}, ${failed} échec${failed > 1 ? 's' : ''}`,
          description: lastError ?? 'Certains audits n\'ont pas pu être lancés.',
          variant: 'destructive',
        });
      } else {
        toast({
          title: 'Aucun audit lancé',
          description: lastError ?? 'Le lancement des audits a échoué. Réessayez.',
          variant: 'destructive',
        });
      }
    },
    onError: () => toast({ title: 'Erreur lors du lancement des audits', variant: 'destructive' }),
  });

  // La suppression cascade sur les audits, messages et relances du lead :
  // Kanban, centre de relances et compteur dashboard doivent suivre.
  const invalidateAfterDelete = () => {
    queryClient.invalidateQueries({ queryKey: ['leads'] });
    queryClient.invalidateQueries({ queryKey: ['kanban'] });
    queryClient.invalidateQueries({ queryKey: ['followups'] });
    queryClient.invalidateQueries({ queryKey: ['followups-due'] });
  };

  const { mutate: deleteLead, isPending: deleting } = useMutation({
    mutationFn: (id: string) => api.delete(`/leads/${id}`),
    onSuccess: () => {
      invalidateAfterDelete();
      setDeleteId(null);
      toast({ title: 'Lead supprimé' });
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast({ title: 'Erreur', description: typeof msg === 'string' ? msg : 'Impossible de supprimer le lead', variant: 'destructive' });
    },
  });

  const { mutate: bulkDelete, isPending: bulkDeleting } = useMutation({
    mutationFn: async (ids: string[]) => {
      let failed = 0;
      for (const id of ids) {
        await api.delete(`/leads/${id}`).catch(() => { failed++; });
      }
      return { total: ids.length, failed };
    },
    onSuccess: ({ total, failed }) => {
      invalidateAfterDelete();
      clearSelection();
      if (failed > 0) {
        toast({
          title: `${total - failed} lead${total - failed > 1 ? 's' : ''} supprimé${total - failed > 1 ? 's' : ''}, ${failed} échec${failed > 1 ? 's' : ''}`,
          description: 'Certains leads n\'ont pas pu être supprimés.',
          variant: 'destructive',
        });
      } else {
        toast({ title: `${total} lead${total > 1 ? 's' : ''} supprimé${total > 1 ? 's' : ''}` });
      }
    },
    onError: () => toast({ title: 'Erreur', description: 'La suppression a échoué', variant: 'destructive' }),
  });

  if (isError) {
    return (
      <div>
        <div className="flex items-center justify-between mb-6">
          <h1 className="text-2xl font-bold">Leads</h1>
        </div>
        <Card>
          <CardContent className="py-16 text-center space-y-4">
            <AlertCircle className="h-10 w-10 text-red-400 mx-auto" />
            <div>
              <p className="font-semibold text-gray-700">Impossible de charger les leads</p>
              <p className="text-sm text-muted-foreground mt-1">Vérifiez votre connexion et réessayez.</p>
            </div>
            <Button variant="outline" size="sm" onClick={() => queryClient.invalidateQueries({ queryKey: ['leads'] })}>
              <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
              Réessayer
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div>
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-bold">Leads</h1>
          {data && (
            <p className="text-sm text-muted-foreground mt-0.5">{data.total} lead{data.total > 1 ? 's' : ''} au total</p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={exporting}
            onClick={async () => {
              const params: Record<string, string> = {};
              if (status !== 'all') params['status'] = status;
              if (debouncedSearch) params['search'] = debouncedSearch;
              if (nicheFilter) params['niche'] = nicheFilter;
              if (tagFilter !== 'all') params['tag'] = tagFilter;
              if (staleFilter > 0) params['staleDays'] = String(staleFilter);
              setExporting(true);
              try {
                await downloadLeadsCsv(Object.keys(params).length ? params : undefined);
              } catch {
                toast({ title: 'Erreur', description: "L'export CSV a échoué. Réessayez.", variant: 'destructive' });
              } finally {
                setExporting(false);
              }
            }}
          >
            <Download className={`h-4 w-4 mr-2 ${exporting ? 'animate-pulse' : ''}`} />
            {exporting ? 'Export…' : 'Exporter CSV'}
          </Button>

          <Link href="/discover">
            <Button variant="outline" size="sm">
              <Search className="h-4 w-4 mr-2 text-blue-500" />
              Découvrir
            </Button>
          </Link>

          <Dialog open={importOpen} onOpenChange={setImportOpen}>
            <DialogTrigger asChild>
              <Button variant="outline" size="sm">
                <Upload className="h-4 w-4 mr-2" />
                Import CSV
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Importer des leads depuis un CSV</DialogTitle>
              </DialogHeader>
              <CsvImport onSuccess={() => setImportOpen(false)} />
            </DialogContent>
          </Dialog>

          <Dialog open={createOpen} onOpenChange={setCreateOpen}>
            <DialogTrigger asChild>
              <Button size="sm">
                <Plus className="h-4 w-4 mr-2" />
                Ajouter un lead
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Nouveau lead</DialogTitle>
              </DialogHeader>
              <LeadForm onSuccess={() => setCreateOpen(false)} />
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3 mb-4">
        <Input
          placeholder="Rechercher par entreprise, site ou email..."
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          className="max-w-xs"
        />
        <Select value={status} onValueChange={(v) => { setStatus(v as PipelineStatus | 'all'); setPage(1); }}>
          <SelectTrigger className="w-48">
            <SelectValue placeholder="Tous les statuts" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tous les statuts</SelectItem>
            {STATUS_OPTIONS.map((s) => (
              <SelectItem key={s} value={s}>{STATUS_LABELS[s] ?? s.replace(/_/g, ' ')}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        {userTags && userTags.length > 0 && (
          <Select value={tagFilter} onValueChange={(v) => { setTagFilter(v); setPage(1); }}>
            <SelectTrigger className="w-44">
              <SelectValue placeholder="Tous les tags" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tous les tags</SelectItem>
              {userTags.map((t) => (
                <SelectItem key={t.name} value={t.name}>
                  <span className="flex items-center gap-1.5">
                    <span className={`w-2 h-2 rounded-full inline-block ${TAG_COLOR_DOT[t.color] ?? 'bg-gray-400'}`} />
                    {t.name}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {/* Sort control */}
        <Select
          value={`${sortBy}:${sortOrder}`}
          onValueChange={(v) => {
            const [col, dir] = v.split(':') as [typeof sortBy, typeof sortOrder];
            setSortBy(col);
            setSortOrder(dir);
            setPage(1);
          }}
        >
          <SelectTrigger className="w-48">
            <ArrowUpDown className="h-3.5 w-3.5 mr-1.5 text-muted-foreground" />
            <SelectValue placeholder="Trier par…" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="createdAt:DESC">Ajoutés récemment</SelectItem>
            <SelectItem value="createdAt:ASC">Ajoutés anciennement</SelectItem>
            <SelectItem value="leadScore:DESC">Meilleur score SEO</SelectItem>
            <SelectItem value="leadScore:ASC">Pire score SEO (opportunité)</SelectItem>
            <SelectItem value="companyName:ASC">Entreprise A → Z</SelectItem>
            <SelectItem value="companyName:DESC">Entreprise Z → A</SelectItem>
            <SelectItem value="updatedAt:DESC">Modifiés récemment</SelectItem>
            <SelectItem value="updatedAt:ASC">Inactifs depuis le plus longtemps</SelectItem>
          </SelectContent>
        </Select>

        {nicheFilter && (
          <div className="flex items-center gap-1.5 bg-violet-50 border border-violet-200 text-violet-700 text-xs px-3 py-1.5 rounded-lg font-medium">
            Niche : {nicheFilter}
            <button
              className="ml-1 hover:text-red-600 transition-colors"
              onClick={() => { setNicheFilter(''); setPage(1); }}
              title="Effacer le filtre niche"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}
        {staleFilter > 0 && (
          <div className="flex items-center gap-1.5 bg-orange-50 border border-orange-200 text-orange-700 text-xs px-3 py-1.5 rounded-lg font-medium">
            Bloqués depuis {staleFilter}+ jours
            <button
              className="ml-1 hover:text-red-600 transition-colors"
              onClick={() => { setStaleFilter(0); setSortBy('createdAt'); setSortOrder('DESC'); setPage(1); }}
              title="Effacer le filtre leads bloqués"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}
        {(search || status !== 'all' || tagFilter !== 'all' || nicheFilter || staleFilter > 0) && (
          <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => { setSearch(''); setDebouncedSearch(''); setStatus('all'); setTagFilter('all'); setNicheFilter(''); setStaleFilter(0); setSortBy('createdAt'); setSortOrder('DESC'); setPage(1); }}>
            <X className="h-3.5 w-3.5 mr-1" />
            Réinitialiser
          </Button>
        )}
      </div>

      {/* Bulk action bar */}
      {selectedIds.size > 0 && (
        <div className="flex items-center gap-3 mb-4 px-4 py-2.5 bg-blue-50 border border-blue-200 rounded-lg">
          <Badge variant="secondary" className="bg-blue-100 text-blue-700">
            {selectedIds.size} sélectionné{selectedIds.size > 1 ? 's' : ''}
          </Badge>
          <Button
            size="sm"
            onClick={() => {
              const ids = Array.from(selectedIds);
              if (usage) {
                const remaining = Math.max(0, usage.auditQuotaDaily - usage.auditsToday);
                if (remaining <= 0) {
                  toast({
                    title: 'Quota journalier d\'audits atteint',
                    description: `Vous avez déjà utilisé ${usage.auditsToday}/${usage.auditQuotaDaily} audits aujourd'hui. Passez à un plan supérieur pour continuer.`,
                    variant: 'destructive',
                  });
                  return;
                }
                if (ids.length > remaining) {
                  toast({
                    title: `Seuls ${remaining} audit${remaining > 1 ? 's' : ''} seront lancés`,
                    description: `Votre quota journalier ne permet plus que ${remaining} audit${remaining > 1 ? 's' : ''} (${usage.auditsToday}/${usage.auditQuotaDaily} déjà utilisés).`,
                  });
                  bulkAudit(ids.slice(0, remaining));
                  return;
                }
              }
              bulkAudit(ids);
            }}
            disabled={bulkAuditing}
          >
            <Zap className="h-3.5 w-3.5 mr-1.5" />
            {bulkAuditing ? 'En cours...' : `Auditer (${selectedIds.size})`}
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="text-red-600 hover:text-red-700 hover:bg-red-50 border-red-200"
            onClick={() => setBulkDeleteOpen(true)}
            disabled={bulkDeleting}
          >
            <Trash2 className="h-3.5 w-3.5 mr-1.5" />
            {bulkDeleting ? 'Suppression...' : `Supprimer (${selectedIds.size})`}
          </Button>
          <Button variant="ghost" size="sm" onClick={clearSelection} className="ml-auto">
            <X className="h-3.5 w-3.5 mr-1" />
            Annuler
          </Button>
        </div>
      )}

      {/* Contextual empty state when filters return zero results */}
      {!isLoading && leads.length === 0 && (
        (() => {
          const hasActiveFilters = !!(debouncedSearch || status !== 'all' || tagFilter !== 'all' || nicheFilter || staleFilter > 0);
          return (
            <Card className="mb-4">
              <CardContent className="py-14 text-center">
                {hasActiveFilters ? (
                  <>
                    <FilterX className="h-10 w-10 text-muted-foreground mx-auto mb-3 opacity-40" />
                    <p className="font-medium text-gray-700 mb-1">Aucun lead ne correspond à ces filtres</p>
                    <p className="text-sm text-muted-foreground mb-4">
                      Essayez d'élargir votre recherche ou de réinitialiser les filtres.
                    </p>
                    <Button variant="outline" size="sm" onClick={() => { setSearch(''); setDebouncedSearch(''); setStatus('all'); setTagFilter('all'); setNicheFilter(''); setStaleFilter(0); setSortBy('createdAt'); setSortOrder('DESC'); setPage(1); }}>
                      <X className="h-3.5 w-3.5 mr-1.5" />
                      Réinitialiser les filtres
                    </Button>
                  </>
                ) : (
                  <>
                    <Users className="h-10 w-10 text-muted-foreground mx-auto mb-3 opacity-40" />
                    <p className="font-medium text-gray-700 mb-1">Aucun lead pour l'instant</p>
                    <p className="text-sm text-muted-foreground mb-4 max-w-xs mx-auto">
                      Commencez par découvrir des prospects ou importez votre liste existante.
                    </p>
                    <div className="flex gap-2 justify-center">
                      <Link href="/discover">
                        <Button size="sm">
                          <Search className="h-3.5 w-3.5 mr-1.5" />
                          Découvrir des prospects
                        </Button>
                      </Link>
                      <Button variant="outline" size="sm" onClick={() => setImportOpen(true)}>
                        <Upload className="h-3.5 w-3.5 mr-1.5" />
                        Importer un CSV
                      </Button>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          );
        })()
      )}

      {/* La card empty state ci-dessus suffit : ne pas empiler le tableau
          avec sa propre ligne "Aucun lead trouvé" en dessous. */}
      {(isLoading || leads.length > 0) && (
      <LeadTable
        leads={leads}
        isLoading={isLoading}
        onRowClick={(id) => router.push(`/leads/${id}`)}
        selectedIds={selectedIds}
        onToggleSelect={toggleSelect}
        onToggleAll={toggleAll}
        pendingAuditIds={pendingAuditIds}
        onAudit={(id) => {
          setPendingAuditIds((prev) => new Set(prev).add(id));
          api.post('/audits/run', { leadId: id })
            .then(() => {
              toast({ title: 'Audit lancé', description: 'L\'analyse SEO est en cours.' });
              queryClient.invalidateQueries({ queryKey: ['leads'] });
              // Un audit lancé consomme du quota → widget sidebar + QuotaBanner
              queryClient.invalidateQueries({ queryKey: ['daily-usage'] });
            })
            .catch((err) => {
              const msg = err?.response?.data?.message;
              toast({ title: 'Erreur', description: msg ?? 'Impossible de lancer l\'audit', variant: 'destructive' });
            })
            .finally(() => {
              setPendingAuditIds((prev) => { const s = new Set(prev); s.delete(id); return s; });
            });
        }}
        onMessage={(id) => router.push(`/leads/${id}/messages`)}
        onDelete={(id) => setDeleteId(id)}
      />
      )}

      {/* Pagination */}
      {data && data.totalPages > 1 && (
        <div className="flex justify-center gap-2 mt-4">
          <Button variant="outline" size="sm" disabled={page === 1} onClick={() => setPage((p) => p - 1)}>
            Précédent
          </Button>
          <span className="flex items-center text-sm text-muted-foreground">
            Page {data.page} / {data.totalPages}
          </span>
          <Button variant="outline" size="sm" disabled={page >= data.totalPages} onClick={() => setPage((p) => p + 1)}>
            Suivant
          </Button>
        </div>
      )}

      {/* Bulk delete confirm */}
      <AlertDialog open={bulkDeleteOpen} onOpenChange={setBulkDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer {selectedIds.size} lead{selectedIds.size > 1 ? 's' : ''} ?</AlertDialogTitle>
            <AlertDialogDescription>
              Cette action est irréversible. Tous les audits, messages et relances associés à ces leads seront supprimés.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={bulkDeleting}>Annuler</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 hover:bg-red-700"
              disabled={bulkDeleting}
              onClick={() => { setBulkDeleteOpen(false); bulkDelete(Array.from(selectedIds)); }}
            >
              {bulkDeleting ? 'Suppression...' : 'Supprimer définitivement'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Single delete confirm */}
      <AlertDialog open={!!deleteId} onOpenChange={(o) => { if (!o) setDeleteId(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer ce lead ?</AlertDialogTitle>
            <AlertDialogDescription>
              Cette action est irréversible. Tous les audits, messages et relances associés seront supprimés.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting} onClick={() => setDeleteId(null)}>Annuler</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 hover:bg-red-700"
              disabled={deleting}
              onClick={() => deleteId && deleteLead(deleteId)}
            >
              {deleting ? 'Suppression...' : 'Supprimer définitivement'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// useSearchParams (deeplinks ?status/?niche/?stale/?new=1) exige une frontière
// Suspense au build (prerender statique) — même pattern que /login et /signup.
// Sans elle, `next build` échoue avec missing-suspense-with-csr-bailout.
export default function LeadsPage() {
  return (
    <Suspense fallback={null}>
      <LeadsPageContent />
    </Suspense>
  );
}
