'use client';

import { useState, useEffect } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useToast } from '@/components/ui/use-toast';
import {
  Search,
  Zap,
  Globe,
  AlertCircle,
  CheckCircle2,
  Plus,
  Loader2,
  TrendingDown,
  RotateCcw,
  Clock,
  Link as LinkIcon,
  MapPin,
} from 'lucide-react';

interface DiscoveredProspect {
  domain: string;
  companyName: string;
  niche: string;
  location: string | null;
  seoScore: number | null;
  issues: string[];
  loadTimeMs: number | null;
  alreadyAdded: boolean;
}

interface DiscoverySession {
  niche: string;
  location: string;
  results: DiscoveredProspect[];
  addedDomains: string[];
  timestamp: number;
}

/** Extrait le message d'erreur français renvoyé par le backend (sinon fallback). */
function serverMessage(err: unknown, fallback: string): string {
  const msg = (err as { response?: { data?: { message?: string | string[] } } })?.response?.data
    ?.message;
  if (Array.isArray(msg)) return msg[0] ?? fallback;
  if (typeof msg === 'string' && msg.length > 0) return msg;
  return fallback;
}

const SESSION_KEY = 'seoprospect:discovery';
const SCANNER_SESSION_KEY = 'seoprospect:scanner';
const PLACES_SESSION_KEY = 'seoprospect:places';
const ACTIVE_TAB_KEY = 'seoprospect:discover-tab';

/** Tri opportunité : pire score SEO en premier (score null = 100, en dernier). */
function byOpportunity(a: DiscoveredProspect, b: DiscoveredProspect): number {
  return (a.seoScore ?? 100) - (b.seoScore ?? 100);
}

interface ScannerSession {
  urlInput: string;
  scanNiche: string;
  results: DiscoveredProspect[];
  addedDomains: string[];
  timestamp: number;
}

function loadScannerSession(): ScannerSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(SCANNER_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ScannerSession;
    if (Date.now() - parsed.timestamp > 2 * 60 * 60 * 1000) {
      sessionStorage.removeItem(SCANNER_SESSION_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function saveScannerSession(session: ScannerSession) {
  if (typeof window === 'undefined') return;
  try { sessionStorage.setItem(SCANNER_SESSION_KEY, JSON.stringify(session)); } catch { /* non-fatal */ }
}

interface PlacesSession {
  query: string;
  location: string;
  results: DiscoveredProspect[];
  addedDomains: string[];
  timestamp: number;
}

function loadPlacesSession(): PlacesSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(PLACES_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PlacesSession;
    if (Date.now() - parsed.timestamp > 2 * 60 * 60 * 1000) {
      sessionStorage.removeItem(PLACES_SESSION_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function savePlacesSession(session: PlacesSession) {
  if (typeof window === 'undefined') return;
  try { sessionStorage.setItem(PLACES_SESSION_KEY, JSON.stringify(session)); } catch { /* non-fatal */ }
}

function loadSession(): DiscoverySession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DiscoverySession;
    // Expire after 2 hours
    if (Date.now() - parsed.timestamp > 2 * 60 * 60 * 1000) {
      sessionStorage.removeItem(SESSION_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function saveSession(session: DiscoverySession) {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // sessionStorage full — non-fatal
  }
}

function clearSession() {
  if (typeof window === 'undefined') return;
  sessionStorage.removeItem(SESSION_KEY);
}

function ScoreRing({ score }: { score: number | null }) {
  // `score === null` ici ne veut jamais dire "en cours de chargement" — ces
  // cartes ne s'affichent qu'une fois la recherche terminée (le skeleton
  // animate-pulse est un tableau de Card séparé, affiché seulement pendant
  // `discovering`/`scanning`). Un score null signifie que le domaine était
  // injoignable ou que PageSpeed a échoué (voir `enrichWithPageSpeed`, backend).
  // Réutiliser une animation de chargement ici donnait l'impression d'un score
  // qui n'arrivait jamais, même des heures après le scan — trompeur, on affiche
  // désormais un état "non disponible" explicite et statique.
  if (score === null) {
    return (
      <div
        className="w-14 h-14 rounded-full bg-gray-100 flex flex-col items-center justify-center shrink-0"
        title="Score SEO non disponible — domaine injoignable ou analyse échouée"
      >
        <span className="text-base font-bold text-gray-400 leading-none">—</span>
        <span className="text-[9px] text-gray-400 leading-none mt-0.5">N/A</span>
      </div>
    );
  }
  const color = score < 50 ? 'text-red-500' : score < 70 ? 'text-yellow-500' : 'text-green-500';
  const bg = score < 50 ? 'bg-red-50' : score < 70 ? 'bg-yellow-50' : 'bg-green-50';
  return (
    <div className={`w-14 h-14 rounded-full ${bg} flex flex-col items-center justify-center shrink-0`}>
      <span className={`text-base font-bold ${color} leading-none`}>{score}</span>
      <span className="text-[9px] text-gray-400 leading-none mt-0.5">SEO</span>
    </div>
  );
}

export default function DiscoverPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Restore from sessionStorage on mount
  const [niche, setNiche] = useState('');
  const [location, setLocation] = useState('');
  const [results, setResults] = useState<DiscoveredProspect[]>([]);
  const [addedDomains, setAddedDomains] = useState<Set<string>>(new Set());
  const [pendingDomains, setPendingDomains] = useState<Set<string>>(new Set());
  const [sessionAge, setSessionAge] = useState<number | null>(null);

  const [sortByOpportunity, setSortByOpportunity] = useState(true);
  const [activeTab, setActiveTab] = useState('discover');

  // URL Scanner state
  const [urlInput, setUrlInput] = useState('');
  const [scanNiche, setScanNiche] = useState('');
  const [scanResults, setScanResults] = useState<DiscoveredProspect[]>([]);
  const [scanAddedDomains, setScanAddedDomains] = useState<Set<string>>(new Set());
  const [scanPendingDomains, setScanPendingDomains] = useState<Set<string>>(new Set());

  // Google Places state
  const [placesQuery, setPlacesQuery] = useState('');
  const [placesLocation, setPlacesLocation] = useState('');
  const [placesResults, setPlacesResults] = useState<DiscoveredProspect[]>([]);
  const [placesAddedDomains, setPlacesAddedDomains] = useState<Set<string>>(new Set());
  const [placesPendingDomains, setPlacesPendingDomains] = useState<Set<string>>(new Set());

  useEffect(() => {
    const session = loadSession();
    if (session) {
      setNiche(session.niche);
      setLocation(session.location);
      setResults(session.results);
      setAddedDomains(new Set(session.addedDomains));
      setSessionAge(session.timestamp);
    }
    const scanSession = loadScannerSession();
    if (scanSession) {
      setUrlInput(scanSession.urlInput);
      setScanNiche(scanSession.scanNiche);
      setScanResults(scanSession.results);
      setScanAddedDomains(new Set(scanSession.addedDomains));
    }
    const placesSession = loadPlacesSession();
    if (placesSession) {
      setPlacesQuery(placesSession.query);
      setPlacesLocation(placesSession.location);
      setPlacesResults(placesSession.results);
      setPlacesAddedDomains(new Set(placesSession.addedDomains));
    }
    // Restaurer l'onglet actif : un utilisateur qui travaillait dans Google
    // Places ne doit pas retomber sur les domaines générés à chaque retour.
    try {
      const tab = sessionStorage.getItem(ACTIVE_TAB_KEY);
      if (tab === 'discover' || tab === 'scanner' || tab === 'places') setActiveTab(tab);
    } catch { /* non-fatal */ }
  }, []);

  // Persistance des sessions après ajout de leads. Les onSuccess des mutations
  // d'ajout utilisent des mises à jour fonctionnelles (bulk add concurrent) et
  // n'ont donc plus accès aux valeurs à jour — on synchronise ici, où les
  // states sont toujours frais. Réécrire des données identiques est inoffensif.
  useEffect(() => {
    if (results.length === 0) return;
    saveSession({
      niche, location, results,
      addedDomains: Array.from(addedDomains),
      timestamp: sessionAge ?? Date.now(),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [results, addedDomains]);

  useEffect(() => {
    if (scanResults.length === 0) return;
    saveScannerSession({
      urlInput, scanNiche, results: scanResults,
      addedDomains: Array.from(scanAddedDomains),
      timestamp: Date.now(),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scanResults, scanAddedDomains]);

  useEffect(() => {
    if (placesResults.length === 0) return;
    savePlacesSession({
      query: placesQuery, location: placesLocation, results: placesResults,
      addedDomains: Array.from(placesAddedDomains),
      timestamp: Date.now(),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placesResults, placesAddedDomains]);

  const persistSession = (
    newNiche: string,
    newLocation: string,
    newResults: DiscoveredProspect[],
    newAdded: Set<string>,
  ) => {
    const session: DiscoverySession = {
      niche: newNiche,
      location: newLocation,
      results: newResults,
      addedDomains: Array.from(newAdded),
      timestamp: Date.now(),
    };
    saveSession(session);
    setSessionAge(session.timestamp);
  };

  const { mutate: discover, isPending: discovering } = useMutation({
    mutationFn: async () => {
      const { data } = await api.post('/leads/discover', {
        niche: niche.trim(),
        location: location.trim() || undefined,
        limit: 12,
      });
      return data as DiscoveredProspect[];
    },
    onSuccess: (data) => {
      setResults(data);
      const newAdded = new Set<string>();
      setAddedDomains(newAdded);
      persistSession(niche, location, data, newAdded);
      if (data.length === 0) {
        toast({ title: 'Aucun résultat', description: 'Essayez une autre niche ou localisation' });
      }
    },
    onError: (err) => {
      toast({
        title: 'Recherche échouée',
        description: serverMessage(err, 'Veuillez réessayer'),
        variant: 'destructive',
      });
    },
  });

  const { mutate: addLead } = useMutation({
    mutationFn: async (prospect: DiscoveredProspect) => {
      const { data } = await api.post('/leads', {
        companyName: prospect.companyName,
        website: `https://${prospect.domain}`,
        niche: prospect.niche,
        city: prospect.location ?? undefined,
        source: 'DISCOVERY',
      });
      return data;
    },
    onMutate: (prospect) => {
      setPendingDomains((prev) => new Set(prev).add(prospect.domain));
    },
    onSuccess: (_data, prospect) => {
      // Mises à jour fonctionnelles : « Ajouter les 5 » déclenche 5 mutations
      // concurrentes — lire addedDomains/results depuis la closure écraserait
      // les succès précédents (seul le dernier « Ajouté » survivrait).
      setAddedDomains((prev) => new Set(prev).add(prospect.domain));
      setResults((prev) =>
        prev.map((r) => (r.domain === prospect.domain ? { ...r, alreadyAdded: true } : r)),
      );
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      // Le lead créé apparaît dans la colonne « Nouveau » du Kanban.
      queryClient.invalidateQueries({ queryKey: ['kanban'] });
      toast({ title: `✓ ${prospect.companyName} ajouté`, description: 'Lead ajouté au pipeline' });
    },
    onError: (err, prospect) => {
      toast({
        title: `Échec de l'ajout — ${prospect.companyName}`,
        description: serverMessage(err, 'Veuillez réessayer'),
        variant: 'destructive',
      });
    },
    onSettled: (_data, _err, prospect) => {
      setPendingDomains((prev) => {
        const next = new Set(prev);
        next.delete(prospect.domain);
        return next;
      });
    },
  });

  const adding = pendingDomains.size > 0;

  // URL Scanner mutation
  const { mutate: scanUrls, isPending: scanning } = useMutation({
    mutationFn: async () => {
      const urls = urlInput.split('\n').map((u) => u.trim()).filter(Boolean);
      if (urls.length === 0) throw new Error('Liste vide');
      if (urls.length > 20) throw new Error('Maximum 20 domaines par scan');
      const { data } = await api.post('/leads/scan-urls', {
        urls,
        niche: scanNiche.trim() || undefined,
      });
      return data as DiscoveredProspect[];
    },
    onSuccess: (data) => {
      setScanResults(data);
      setScanAddedDomains(new Set());
      saveScannerSession({ urlInput, scanNiche, results: data, addedDomains: [], timestamp: Date.now() });
      if (data.length === 0) {
        toast({ title: 'Aucun résultat', description: 'Aucun domaine n\'a pu être analysé', variant: 'destructive' });
      } else {
        toast({ title: `${data.length} domaine${data.length > 1 ? 's' : ''} analysé${data.length > 1 ? 's' : ''}` });
      }
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } }; message?: string })?.response?.data?.message ?? (err as { message?: string })?.message ?? 'Échec du scan';
      toast({ title: 'Erreur', description: msg, variant: 'destructive' });
    },
  });

  const { mutate: addScanLead } = useMutation({
    mutationFn: async (prospect: DiscoveredProspect) => {
      const { data } = await api.post('/leads', {
        companyName: prospect.companyName,
        website: `https://${prospect.domain}`,
        niche: prospect.niche !== 'Inconnu' ? prospect.niche : undefined,
        source: 'DISCOVERY',
      });
      return data;
    },
    onMutate: (prospect) => {
      setScanPendingDomains((prev) => new Set(prev).add(prospect.domain));
    },
    onSuccess: (_data, prospect) => {
      // Fonctionnel — voir addLead : 5 mutations concurrentes sur le bulk add.
      setScanAddedDomains((prev) => new Set(prev).add(prospect.domain));
      setScanResults((prev) => prev.map((r) => r.domain === prospect.domain ? { ...r, alreadyAdded: true } : r));
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      queryClient.invalidateQueries({ queryKey: ['kanban'] });
      toast({ title: `✓ ${prospect.companyName} ajouté`, description: 'Lead ajouté au pipeline' });
    },
    onError: (err, prospect) => {
      toast({
        title: `Échec de l'ajout — ${prospect.companyName}`,
        description: serverMessage(err, 'Veuillez réessayer'),
        variant: 'destructive',
      });
    },
    onSettled: (_data, _err, prospect) => {
      setScanPendingDomains((prev) => { const next = new Set(prev); next.delete(prospect.domain); return next; });
    },
  });

  // Google Places mutations
  const { mutate: discoverPlaces, isPending: discoveringPlaces } = useMutation({
    mutationFn: async () => {
      const { data } = await api.post('/leads/discover-places', {
        query: placesQuery.trim(),
        location: placesLocation.trim() || undefined,
        limit: 12,
      });
      return data as DiscoveredProspect[];
    },
    onSuccess: (data) => {
      setPlacesResults(data);
      const newAdded = new Set<string>();
      setPlacesAddedDomains(newAdded);
      savePlacesSession({ query: placesQuery, location: placesLocation, results: data, addedDomains: [], timestamp: Date.now() });
      if (data.length === 0) {
        toast({ title: 'Aucun résultat', description: 'Essayez un autre mot-clé ou une autre ville', variant: 'destructive' });
      } else {
        toast({ title: `${data.length} établissement${data.length > 1 ? 's' : ''} trouvé${data.length > 1 ? 's' : ''}` });
      }
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message ?? 'Erreur lors de la recherche';
      toast({ title: 'Recherche échouée', description: msg, variant: 'destructive' });
    },
  });

  const { mutate: addPlacesLead } = useMutation({
    mutationFn: async (prospect: DiscoveredProspect) => {
      const { data } = await api.post('/leads', {
        companyName: prospect.companyName,
        website: `https://${prospect.domain}`,
        niche: prospect.niche !== 'Inconnu' ? prospect.niche : undefined,
        city: prospect.location ?? undefined,
        source: 'DISCOVERY',
      });
      return data;
    },
    onMutate: (prospect) => {
      setPlacesPendingDomains((prev) => new Set(prev).add(prospect.domain));
    },
    onSuccess: (_data, prospect) => {
      // Fonctionnel — voir addLead : 5 mutations concurrentes sur le bulk add.
      setPlacesAddedDomains((prev) => new Set(prev).add(prospect.domain));
      setPlacesResults((prev) => prev.map((r) => r.domain === prospect.domain ? { ...r, alreadyAdded: true } : r));
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      queryClient.invalidateQueries({ queryKey: ['kanban'] });
      toast({ title: `✓ ${prospect.companyName} ajouté`, description: 'Lead ajouté au pipeline' });
    },
    onError: (err, prospect) => {
      toast({
        title: `Échec de l'ajout — ${prospect.companyName}`,
        description: serverMessage(err, 'Veuillez réessayer'),
        variant: 'destructive',
      });
    },
    onSettled: (_data, _err, prospect) => {
      setPlacesPendingDomains((prev) => { const next = new Set(prev); next.delete(prospect.domain); return next; });
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!niche.trim()) return;
    discover();
  };

  const handleReset = () => {
    clearSession();
    setResults([]);
    setAddedDomains(new Set());
    setNiche('');
    setLocation('');
    setSessionAge(null);
  };

  // Sort results: by SEO score ASC (worst = highest opportunity) when toggle is ON
  const sortedResults = sortByOpportunity ? [...results].sort(byOpportunity) : results;

  const urlCount = urlInput.split('\n').filter((l) => l.trim()).length;

  const newProspects = sortedResults.filter((r) => !r.alreadyAdded && !addedDomains.has(r.domain));

  const sessionAgeLabel = sessionAge
    ? (() => {
        const mins = Math.round((Date.now() - sessionAge) / 60_000);
        if (mins < 1) return "à l'instant";
        if (mins < 60) return `il y a ${mins} min`;
        return `il y a ${Math.round(mins / 60)}h`;
      })()
    : null;

  return (
    <div className="max-w-5xl">
      {/* Header */}
      <div className="mb-6">
        <div className="flex items-center gap-3 mb-2">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-500 to-violet-600 flex items-center justify-center">
            <Search className="h-4 w-4 text-white" />
          </div>
          <h1 className="text-2xl font-bold">Découverte de prospects</h1>
        </div>
        <p className="text-muted-foreground text-sm">
          Trouvez des sites web avec des problèmes SEO — vos clients idéaux.
        </p>
      </div>

      <Tabs
        value={activeTab}
        onValueChange={(v) => {
          setActiveTab(v);
          try { sessionStorage.setItem(ACTIVE_TAB_KEY, v); } catch { /* non-fatal */ }
        }}
        className="mb-8"
      >
        <TabsList className="mb-6">
          <TabsTrigger value="discover" className="gap-2">
            <Zap className="h-3.5 w-3.5" />
            Découverte par niche
          </TabsTrigger>
          <TabsTrigger value="scanner" className="gap-2">
            <LinkIcon className="h-3.5 w-3.5" />
            Scanner des URLs
          </TabsTrigger>
          <TabsTrigger value="places" className="gap-2">
            <MapPin className="h-3.5 w-3.5" />
            Google Places
          </TabsTrigger>
        </TabsList>

        {/* ── Tab 1: Discovery by niche ── */}
        <TabsContent value="discover">
          {/* Search form */}
          <Card className="mb-8">
            <CardContent className="pt-6">
              <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3">
                <div className="flex-1 space-y-1">
                  <Label htmlFor="niche" className="text-xs text-muted-foreground">
                    Niche / mot-clé *
                  </Label>
                  <Input
                    id="niche"
                    placeholder="ex : dentiste, plombier, cabinet juridique, salle de sport..."
                    value={niche}
                    onChange={(e) => setNiche(e.target.value)}
                    required
                  />
                </div>
                <div className="flex-1 space-y-1">
                  <Label htmlFor="location" className="text-xs text-muted-foreground">
                    Localisation (optionnel)
                  </Label>
                  <Input
                    id="location"
                    placeholder="ex : Paris, Lyon, Marseille..."
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                  />
                </div>
                <div className="flex items-end gap-2">
                  <Button type="submit" disabled={discovering || !niche.trim()} className="sm:w-auto">
                    {discovering ? (
                      <>
                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        Scan en cours...
                      </>
                    ) : (
                      <>
                        <Zap className="h-4 w-4 mr-2" />
                        Découvrir
                      </>
                    )}
                  </Button>
                  {results.length > 0 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleReset}
                      title="Effacer les résultats"
                      className="shrink-0 text-muted-foreground"
                    >
                      <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
                      Effacer
                    </Button>
                  )}
                </div>
              </form>
            </CardContent>
          </Card>

      {/* Loading skeleton */}
      {discovering && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-sm text-muted-foreground mb-4">
            <Loader2 className="h-4 w-4 animate-spin" />
            Analyse des domaines et scores SEO en cours...
          </div>
          {Array.from({ length: 6 }).map((_, i) => (
            <Card key={i} className="animate-pulse">
              <CardContent className="py-4 flex items-center gap-4">
                <div className="w-14 h-14 rounded-full bg-gray-100 shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 bg-gray-100 rounded w-1/3" />
                  <div className="h-3 bg-gray-100 rounded w-1/2" />
                  <div className="h-3 bg-gray-100 rounded w-2/3" />
                </div>
                <div className="w-24 h-8 bg-gray-100 rounded" />
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Results */}
      {!discovering && results.length > 0 && (
        <>
          <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
            <div className="flex items-center gap-3 flex-wrap">
              <p className="text-sm font-medium">{results.length} prospects trouvés</p>
              {newProspects.length > 0 && (
                <Badge variant="secondary">{newProspects.length} non ajoutés</Badge>
              )}
              {sessionAgeLabel && (
                <span className="text-xs text-muted-foreground flex items-center gap-1">
                  <Clock className="h-3 w-3" />
                  Sauvegardé {sessionAgeLabel}
                </span>
              )}
              <button
                className={`text-xs px-2.5 py-1 rounded-full border transition-colors ${
                  sortByOpportunity
                    ? 'bg-red-50 border-red-200 text-red-700 font-medium'
                    : 'border-muted-foreground/20 text-muted-foreground hover:border-primary/30'
                }`}
                onClick={() => setSortByOpportunity((v) => !v)}
                title="Trier par plus grande opportunité (pire score SEO en premier)"
              >
                {sortByOpportunity ? '↑ Meilleures opportunités' : 'Tri par défaut'}
              </button>
            </div>
            {newProspects.length > 1 && (
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  // Toujours trier par opportunité : le libellé promet les
                  // « meilleures opportunités » même si le toggle de tri est OFF.
                  [...newProspects].sort(byOpportunity).slice(0, 5).forEach((p) => addLead(p))
                }
                disabled={adding}
              >
                {adding ? (
                  <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                ) : (
                  <Plus className="h-3.5 w-3.5 mr-1.5" />
                )}
                {adding
                  ? `Ajout de ${pendingDomains.size}...`
                  : `Ajouter les ${Math.min(5, newProspects.length)} meilleures opportunités`}
              </Button>
            )}
          </div>

          {/* Disclaimer: generated domain notice */}
          <div className="flex items-start gap-2 mb-4 p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800">
            <AlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
            <span>
              Ces résultats sont générés à partir de patterns de noms de domaines et analysés via PageSpeed.
              Certains domaines peuvent ne pas correspondre à de vraies entreprises.
              Utilisez l'onglet <strong>Google Places</strong> pour trouver de vrais établissements,
              ou <strong>Scanner des URLs</strong> pour analyser vos propres listes de prospects.
            </span>
          </div>

          <div className="space-y-3">
            {sortedResults.map((prospect) => {
              const isAdded = prospect.alreadyAdded || addedDomains.has(prospect.domain);
              const hasBadScore = (prospect.seoScore ?? 100) < 65;

              return (
                <Card
                  key={prospect.domain}
                  className={`transition-all duration-200 ${isAdded ? 'opacity-60' : 'hover:shadow-md'}`}
                >
                  <CardContent className="py-4">
                    <div className="flex items-center gap-4">
                      <ScoreRing score={prospect.seoScore} />

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1 flex-wrap">
                          <Globe className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                          <a
                            href={`https://${prospect.domain}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-sm font-semibold truncate hover:text-primary hover:underline"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {prospect.domain}
                          </a>
                          {prospect.location && (
                            <Badge variant="outline" className="text-xs shrink-0">
                              {prospect.location}
                            </Badge>
                          )}
                          {hasBadScore && !isAdded && (
                            <Badge className="text-xs bg-red-100 text-red-700 border-red-200 shrink-0">
                              <TrendingDown className="h-3 w-3 mr-1" />
                              Opportunité haute
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground mb-2">{prospect.companyName}</p>

                        {prospect.issues.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {prospect.issues.slice(0, 4).map((issue) => (
                              <span
                                key={issue}
                                className="inline-flex items-center gap-1 text-xs text-orange-700 bg-orange-50 border border-orange-100 px-2 py-0.5 rounded-full"
                              >
                                <AlertCircle className="h-2.5 w-2.5" />
                                {issue}
                              </span>
                            ))}
                            {prospect.issues.length > 4 && (
                              <span className="text-xs text-muted-foreground px-2 py-0.5">
                                +{prospect.issues.length - 4} problèmes
                              </span>
                            )}
                          </div>
                        )}

                        {prospect.loadTimeMs && (
                          <p className={`text-xs mt-1 ${
                            prospect.loadTimeMs > 5000 ? 'text-red-600 font-medium' :
                            prospect.loadTimeMs > 3000 ? 'text-orange-500' :
                            'text-muted-foreground'
                          }`}>
                            Chargement : {(prospect.loadTimeMs / 1000).toFixed(1)}s
                            {prospect.loadTimeMs > 5000 && ' — très lent'}
                            {prospect.loadTimeMs > 3000 && prospect.loadTimeMs <= 5000 && ' — lent'}
                          </p>
                        )}
                      </div>

                      <div className="shrink-0">
                        {isAdded ? (
                          <div className="flex items-center gap-1.5 text-xs text-emerald-600 font-medium">
                            <CheckCircle2 className="h-4 w-4" />
                            Ajouté
                          </div>
                        ) : pendingDomains.has(prospect.domain) ? (
                          <Button size="sm" variant="outline" disabled>
                            <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                            Ajout...
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => addLead(prospect)}
                          >
                            <Plus className="h-3.5 w-3.5 mr-1.5" />
                            Ajouter
                          </Button>
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </>
      )}

      {/* Empty state */}
      {!discovering && results.length === 0 && (
        <Card>
          <CardContent className="py-12 text-center">
            <Search className="h-12 w-12 text-muted-foreground mx-auto mb-4 opacity-30" />
            <p className="text-muted-foreground font-medium mb-1">Trouvez vos prochains clients</p>
            <p className="text-sm text-muted-foreground max-w-sm mx-auto mb-5">
              Entrez une niche pour trouver des sites avec des problèmes SEO — vos opportunités idéales.
            </p>
            {/* Quick-start niche chips */}
            <div className="flex flex-wrap justify-center gap-2 max-w-md mx-auto mb-5">
              {['Plombier', 'Dentiste', 'Restaurant', 'Avocat', 'Électricien', 'Coach sportif', 'Photographe', 'Comptable'].map((n) => (
                <button
                  key={n}
                  className="text-xs px-3 py-1.5 rounded-full border border-muted-foreground/20 text-muted-foreground hover:border-primary/40 hover:text-primary transition-colors"
                  onClick={() => setNiche(n)}
                >
                  {n}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-muted-foreground/60 max-w-xs mx-auto">
              💡 Conseil : l'onglet &ldquo;Google Places&rdquo; trouve de vrais établissements,
              &ldquo;Scanner des URLs&rdquo; analyse vos propres listes
            </p>
          </CardContent>
        </Card>
      )}
        </TabsContent>

        {/* ── Tab 2: URL Scanner ── */}
        <TabsContent value="scanner">
          <Card className="mb-6">
            <CardContent className="pt-6 space-y-4">
              <div>
                <Label htmlFor="urlInput" className="text-xs text-muted-foreground">
                  Domaines à analyser — un par ligne (max 20)
                </Label>
                <Textarea
                  id="urlInput"
                  placeholder={"exemple.com\nmonplombier-paris.fr\ncabinetdentaire-lyon.com"}
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  className="mt-1.5 min-h-[140px] font-mono text-sm"
                />
                <p className={`text-xs mt-1 ${urlCount > 20 ? 'text-red-600 font-medium' : 'text-muted-foreground'}`}>
                  {urlCount} / 20 domaines
                  {urlCount > 20 && ' — maximum dépassé, retirez des lignes pour lancer l\'analyse'}
                </p>
              </div>
              <div className="flex gap-3 items-end flex-wrap">
                <div className="flex-1 min-w-48 space-y-1">
                  <Label htmlFor="scanNiche" className="text-xs text-muted-foreground">
                    Niche (optionnel — pour personnaliser l'analyse)
                  </Label>
                  <Input
                    id="scanNiche"
                    placeholder="ex : plombier, dentiste..."
                    value={scanNiche}
                    onChange={(e) => setScanNiche(e.target.value)}
                  />
                </div>
                <Button
                  onClick={() => scanUrls()}
                  disabled={scanning || !urlInput.trim() || urlCount > 20}
                >
                  {scanning ? (
                    <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Analyse en cours...</>
                  ) : (
                    <><Zap className="h-4 w-4 mr-2" />Analyser les URLs</>
                  )}
                </Button>
                {scanResults.length > 0 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => { setScanResults([]); setScanAddedDomains(new Set()); sessionStorage.removeItem(SCANNER_SESSION_KEY); }}
                    className="text-muted-foreground"
                  >
                    <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
                    Effacer
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Scanner loading */}
          {scanning && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm text-muted-foreground mb-4">
                <Loader2 className="h-4 w-4 animate-spin" />
                Analyse PageSpeed en cours pour chaque domaine...
              </div>
              {Array.from({ length: 4 }).map((_, i) => (
                <Card key={i} className="animate-pulse">
                  <CardContent className="py-4 flex items-center gap-4">
                    <div className="w-14 h-14 rounded-full bg-gray-100 shrink-0" />
                    <div className="flex-1 space-y-2">
                      <div className="h-4 bg-gray-100 rounded w-1/3" />
                      <div className="h-3 bg-gray-100 rounded w-2/3" />
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}

          {/* Scanner results */}
          {!scanning && scanResults.length > 0 && (
            <>
              <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
                <p className="text-sm font-medium">{scanResults.length} domaine{scanResults.length > 1 ? 's' : ''} analysé{scanResults.length > 1 ? 's' : ''}</p>
                {(() => {
                  const newScanProspects = scanResults.filter((r) => !r.alreadyAdded && !scanAddedDomains.has(r.domain));
                  return newScanProspects.length > 1 ? (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={scanPendingDomains.size > 0}
                      // « les 5 meilleurs » : trier par score avant de couper —
                      // l'ordre brut du scanner est l'ordre de saisie, pas le mérite.
                      onClick={() => [...newScanProspects].sort(byOpportunity).slice(0, 5).forEach((p) => addScanLead(p))}
                    >
                      {scanPendingDomains.size > 0 ? (
                        <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                      ) : (
                        <Plus className="h-3.5 w-3.5 mr-1.5" />
                      )}
                      Ajouter les {Math.min(5, newScanProspects.length)} meilleurs
                    </Button>
                  ) : null;
                })()}
              </div>
              <div className="space-y-3">
                {scanResults.map((prospect) => {
                  const isAdded = prospect.alreadyAdded || scanAddedDomains.has(prospect.domain);
                  const isPending = scanPendingDomains.has(prospect.domain);
                  const hasBadScore = (prospect.seoScore ?? 100) < 65;
                  return (
                    <Card
                      key={prospect.domain}
                      className={`transition-all duration-200 ${isAdded ? 'opacity-60' : 'hover:shadow-md'}`}
                    >
                      <CardContent className="py-4">
                        <div className="flex items-center gap-4">
                          <ScoreRing score={prospect.seoScore} />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-1 flex-wrap">
                              <Globe className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                              <a
                                href={`https://${prospect.domain}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-sm font-semibold truncate hover:text-primary"
                              >
                                {prospect.domain}
                              </a>
                              {hasBadScore && !isAdded && (
                                <Badge className="text-xs bg-red-100 text-red-700 border-red-200 shrink-0">
                                  <TrendingDown className="h-3 w-3 mr-1" />
                                  Opportunité haute
                                </Badge>
                              )}
                            </div>
                            {prospect.issues.length > 0 && (
                              <div className="flex flex-wrap gap-1.5 mt-1">
                                {prospect.issues.slice(0, 4).map((issue) => (
                                  <span
                                    key={issue}
                                    className="inline-flex items-center gap-1 text-xs text-orange-700 bg-orange-50 border border-orange-100 px-2 py-0.5 rounded-full"
                                  >
                                    <AlertCircle className="h-2.5 w-2.5" />
                                    {issue}
                                  </span>
                                ))}
                                {prospect.issues.length > 4 && (
                                  <span className="text-xs text-muted-foreground px-2 py-0.5">
                                    +{prospect.issues.length - 4} problèmes
                                  </span>
                                )}
                              </div>
                            )}
                            {prospect.loadTimeMs && (
                              <p className={`text-xs mt-1 ${
                                prospect.loadTimeMs > 5000 ? 'text-red-600 font-medium' :
                                prospect.loadTimeMs > 3000 ? 'text-orange-500' :
                                'text-muted-foreground'
                              }`}>
                                Chargement : {(prospect.loadTimeMs / 1000).toFixed(1)}s
                                {prospect.loadTimeMs > 5000 && ' — très lent'}
                                {prospect.loadTimeMs > 3000 && prospect.loadTimeMs <= 5000 && ' — lent'}
                              </p>
                            )}
                          </div>
                          <div className="shrink-0">
                            {isAdded ? (
                              <div className="flex items-center gap-1.5 text-xs text-emerald-600 font-medium">
                                <CheckCircle2 className="h-4 w-4" />
                                Ajouté
                              </div>
                            ) : isPending ? (
                              <Button size="sm" variant="outline" disabled>
                                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                                Ajout...
                              </Button>
                            ) : (
                              <Button size="sm" variant="outline" onClick={() => addScanLead(prospect)}>
                                <Plus className="h-3.5 w-3.5 mr-1.5" />
                                Ajouter
                              </Button>
                            )}
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </>
          )}

          {!scanning && scanResults.length === 0 && (
            <Card>
              <CardContent className="py-10 text-center">
                <LinkIcon className="h-10 w-10 text-muted-foreground mx-auto mb-3 opacity-30" />
                <p className="text-muted-foreground font-medium mb-1">Scanner vos propres domaines</p>
                <p className="text-sm text-muted-foreground max-w-sm mx-auto mb-4">
                  Collez une liste de domaines (un par ligne) pour obtenir leur score SEO.
                  Idéal si vous avez déjà des prospects trouvés sur LinkedIn, annuaires, etc.
                </p>
                <button
                  className="text-xs text-primary hover:underline"
                  onClick={() => setUrlInput('plombier-paris.fr\ncabinetdentaire-lyon.com\nelectricien-marseille.fr')}
                >
                  Insérer des exemples
                </button>
              </CardContent>
            </Card>
          )}
        </TabsContent>
        {/* ── Tab 3: Google Places ── */}
        <TabsContent value="places">
          <Card className="mb-6">
            <CardContent className="pt-6">
              <div className="flex items-start gap-2 mb-4 p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-800">
                <MapPin className="h-3.5 w-3.5 mt-0.5 shrink-0 text-blue-500" />
                <span>
                  Recherche de <strong>vrais établissements</strong> via Google Places API.
                  Seuls les résultats avec un site web sont analysés (score SEO via PageSpeed).
                  Nécessite la clé <code>GOOGLE_PLACES_API_KEY</code> côté serveur.
                </span>
              </div>
              <form
                onSubmit={(e) => { e.preventDefault(); if (placesQuery.trim()) discoverPlaces(); }}
                className="flex flex-col sm:flex-row gap-3"
              >
                <div className="flex-1 space-y-1">
                  <Label htmlFor="placesQuery" className="text-xs text-muted-foreground">
                    Type d'établissement *
                  </Label>
                  <Input
                    id="placesQuery"
                    placeholder="ex : dentiste, restaurant japonais, cabinet d'avocat..."
                    value={placesQuery}
                    onChange={(e) => setPlacesQuery(e.target.value)}
                    required
                  />
                </div>
                <div className="flex-1 space-y-1">
                  <Label htmlFor="placesLocation" className="text-xs text-muted-foreground">
                    Ville / zone géographique (recommandé)
                  </Label>
                  <Input
                    id="placesLocation"
                    placeholder="ex : Paris, Lyon 6e, Bordeaux centre..."
                    value={placesLocation}
                    onChange={(e) => setPlacesLocation(e.target.value)}
                  />
                </div>
                <div className="flex items-end gap-2">
                  <Button type="submit" disabled={discoveringPlaces || !placesQuery.trim()}>
                    {discoveringPlaces ? (
                      <>
                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        Recherche...
                      </>
                    ) : (
                      <>
                        <MapPin className="h-4 w-4 mr-2" />
                        Rechercher
                      </>
                    )}
                  </Button>
                  {placesResults.length > 0 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setPlacesResults([]);
                        setPlacesAddedDomains(new Set());
                        sessionStorage.removeItem(PLACES_SESSION_KEY);
                      }}
                      className="shrink-0 text-muted-foreground"
                    >
                      <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
                      Effacer
                    </Button>
                  )}
                </div>
              </form>
            </CardContent>
          </Card>

          {/* Loading skeleton */}
          {discoveringPlaces && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm text-muted-foreground mb-4">
                <Loader2 className="h-4 w-4 animate-spin" />
                Recherche des établissements et analyse SEO...
              </div>
              {Array.from({ length: 6 }).map((_, i) => (
                <Card key={i} className="animate-pulse">
                  <CardContent className="py-4 flex items-center gap-4">
                    <div className="w-14 h-14 rounded-full bg-gray-100 shrink-0" />
                    <div className="flex-1 space-y-2">
                      <div className="h-4 bg-gray-100 rounded w-1/3" />
                      <div className="h-3 bg-gray-100 rounded w-1/2" />
                      <div className="h-3 bg-gray-100 rounded w-2/3" />
                    </div>
                    <div className="w-24 h-8 bg-gray-100 rounded" />
                  </CardContent>
                </Card>
              ))}
            </div>
          )}

          {/* Results */}
          {!discoveringPlaces && placesResults.length > 0 && (
            <>
              <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
                <div className="flex items-center gap-3 flex-wrap">
                  <p className="text-sm font-medium">{placesResults.length} établissement{placesResults.length > 1 ? 's' : ''} trouvé{placesResults.length > 1 ? 's' : ''}</p>
                  {(() => {
                    const n = placesResults.filter((r) => !r.alreadyAdded && !placesAddedDomains.has(r.domain)).length;
                    return n > 0 ? <Badge variant="secondary">{n} non ajoutés</Badge> : null;
                  })()}
                </div>
                {(() => {
                  const newPlaces = placesResults.filter((r) => !r.alreadyAdded && !placesAddedDomains.has(r.domain));
                  return newPlaces.length > 1 ? (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={placesPendingDomains.size > 0}
                      onClick={() => [...newPlaces].sort(byOpportunity).slice(0, 5).forEach((p) => addPlacesLead(p))}
                    >
                      {placesPendingDomains.size > 0 ? (
                        <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                      ) : (
                        <Plus className="h-3.5 w-3.5 mr-1.5" />
                      )}
                      Ajouter les {Math.min(5, newPlaces.length)} meilleurs
                    </Button>
                  ) : null;
                })()}
              </div>

              <div className="space-y-3">
                {placesResults.map((prospect) => {
                  const isAdded = prospect.alreadyAdded || placesAddedDomains.has(prospect.domain);
                  const isPending = placesPendingDomains.has(prospect.domain);
                  const hasBadScore = (prospect.seoScore ?? 100) < 65;
                  return (
                    <Card
                      key={prospect.domain}
                      className={`transition-all duration-200 ${isAdded ? 'opacity-60' : 'hover:shadow-md'}`}
                    >
                      <CardContent className="py-4">
                        <div className="flex items-center gap-4">
                          <ScoreRing score={prospect.seoScore} />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-1 flex-wrap">
                              <Globe className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                              <a
                                href={`https://${prospect.domain}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-sm font-semibold truncate hover:text-primary hover:underline"
                                onClick={(e) => e.stopPropagation()}
                              >
                                {prospect.domain}
                              </a>
                              {prospect.location && (
                                <Badge variant="outline" className="text-xs shrink-0">
                                  <MapPin className="h-2.5 w-2.5 mr-1" />
                                  {prospect.location}
                                </Badge>
                              )}
                              {hasBadScore && !isAdded && (
                                <Badge className="text-xs bg-red-100 text-red-700 border-red-200 shrink-0">
                                  <TrendingDown className="h-3 w-3 mr-1" />
                                  Opportunité haute
                                </Badge>
                              )}
                            </div>
                            <p className="text-xs text-muted-foreground mb-2 font-medium">{prospect.companyName}</p>
                            {prospect.issues.length > 0 && (
                              <div className="flex flex-wrap gap-1.5">
                                {prospect.issues.slice(0, 4).map((issue) => (
                                  <span
                                    key={issue}
                                    className="inline-flex items-center gap-1 text-xs text-orange-700 bg-orange-50 border border-orange-100 px-2 py-0.5 rounded-full"
                                  >
                                    <AlertCircle className="h-2.5 w-2.5" />
                                    {issue}
                                  </span>
                                ))}
                                {prospect.issues.length > 4 && (
                                  <span className="text-xs text-muted-foreground px-2 py-0.5">
                                    +{prospect.issues.length - 4} problèmes
                                  </span>
                                )}
                              </div>
                            )}
                            {prospect.loadTimeMs && (
                              <p className={`text-xs mt-1 ${
                                prospect.loadTimeMs > 5000 ? 'text-red-600 font-medium' :
                                prospect.loadTimeMs > 3000 ? 'text-orange-500' :
                                'text-muted-foreground'
                              }`}>
                                Chargement : {(prospect.loadTimeMs / 1000).toFixed(1)}s
                                {prospect.loadTimeMs > 5000 && ' — très lent'}
                                {prospect.loadTimeMs > 3000 && prospect.loadTimeMs <= 5000 && ' — lent'}
                              </p>
                            )}
                          </div>
                          <div className="shrink-0">
                            {isAdded ? (
                              <div className="flex items-center gap-1.5 text-xs text-emerald-600 font-medium">
                                <CheckCircle2 className="h-4 w-4" />
                                Ajouté
                              </div>
                            ) : isPending ? (
                              <Button size="sm" variant="outline" disabled>
                                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                                Ajout...
                              </Button>
                            ) : (
                              <Button size="sm" variant="outline" onClick={() => addPlacesLead(prospect)}>
                                <Plus className="h-3.5 w-3.5 mr-1.5" />
                                Ajouter
                              </Button>
                            )}
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </>
          )}

          {/* Empty state */}
          {!discoveringPlaces && placesResults.length === 0 && (
            <Card>
              <CardContent className="py-12 text-center">
                <MapPin className="h-12 w-12 text-muted-foreground mx-auto mb-4 opacity-30" />
                <p className="text-muted-foreground font-medium mb-1">Découvrez de vrais établissements</p>
                <p className="text-sm text-muted-foreground max-w-sm mx-auto mb-5">
                  Google Places retourne de vraies entreprises avec leur adresse, numéro et site web —
                  analysés ensuite via PageSpeed pour identifier leurs problèmes SEO.
                </p>
                <div className="flex flex-wrap justify-center gap-2 max-w-md mx-auto">
                  {['Dentiste Paris', 'Plombier Lyon', 'Restaurant Bordeaux', 'Avocat Marseille', 'Coiffeur Toulouse'].map((q) => (
                    <button
                      key={q}
                      className="text-xs px-3 py-1.5 rounded-full border border-muted-foreground/20 text-muted-foreground hover:border-primary/40 hover:text-primary transition-colors"
                      onClick={() => {
                        const parts = q.split(' ');
                        setPlacesQuery(parts[0]);
                        setPlacesLocation(parts.slice(1).join(' '));
                      }}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
