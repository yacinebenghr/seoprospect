import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import fetch from 'node-fetch';
import { parse } from 'csv-parse/sync';
import { ConfigService } from '@nestjs/config';
import { Lead } from '@/database/entities/lead.entity';
import { LeadActivityLog, ActivityType } from '@/database/entities/lead-activity-log.entity';
import { LeadTag } from '@/database/entities/lead-tag.entity';
import { LeadSourceEntity } from '@/database/entities/enums';
import { LeadsRepository, LeadFilterOptions } from './leads.repository';
import { CreateLeadDto, UpdateLeadDto, LeadFilterDto, CreateActivityLogDto } from './dto/lead.dto';
import { PagedResponse } from '@seoprospect/shared';
import { AppConfig } from '@/config/configuration';

export interface CsvImportResult {
  imported: number;
  skipped: number;
  errors: string[];
}

interface PlacesApiPlace {
  displayName?: { text?: string };
  websiteUri?: string;
  formattedAddress?: string;
  primaryTypeDisplayName?: { text?: string };
  nationalPhoneNumber?: string;
}

export interface DiscoveredProspect {
  domain: string;
  companyName: string;
  niche: string;
  location: string | null;
  seoScore: number | null;
  issues: string[];
  loadTimeMs: number | null;
  alreadyAdded: boolean;
}

@Injectable()
export class LeadsService {
  private readonly logger = new Logger(LeadsService.name);
  constructor(
    private readonly leadsRepo: LeadsRepository,
    @InjectRepository(LeadActivityLog)
    private readonly activityRepo: Repository<LeadActivityLog>,
    @InjectRepository(LeadTag)
    private readonly tagRepo: Repository<LeadTag>,
    private readonly config: ConfigService<AppConfig>,
  ) {}

  /** Normalise a URL to its bare domain for dedup comparison (must match normalizeDomain in repo) */
  private normaliseWebsite(url: string): string {
    return url.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/+$/, '');
  }

  async createLead(userId: string, dto: CreateLeadDto): Promise<Lead> {
    // Dedup: if lead with same website already exists for this user, return it
    const normalised = this.normaliseWebsite(dto.website);
    const existing = await this.leadsRepo.findByNormalizedDomain(userId, normalised);
    if (existing) {
      // Silently return the existing lead — no error, no duplicate
      return existing;
    }

    const lead = this.leadsRepo.create({
      ...dto,
      website: dto.website.startsWith('http') ? dto.website : `https://${dto.website}`,
      userId,
      source: dto.source ?? LeadSourceEntity.MANUAL,
      leadScore: dto.leadScore ?? 0,
    });
    return this.leadsRepo.save(lead);
  }

  async getLeadById(userId: string, id: string): Promise<Lead> {
    const lead = await this.leadsRepo.findByIdAndUserId(id, userId);
    if (!lead) {
      throw new NotFoundException('Lead introuvable.');
    }
    return lead;
  }

  async getLeads(userId: string, filter: LeadFilterDto): Promise<PagedResponse<Lead>> {
    const options: LeadFilterOptions = {
      search: filter.search,
      status: filter.status,
      niche: filter.niche,
      country: filter.country,
      source: filter.source,
      tag: filter.tag,
      staleDays: filter.staleDays,
      page: filter.page,
      limit: filter.limit,
      sortBy: filter.sortBy,
      sortOrder: filter.sortOrder,
    };
    return this.leadsRepo.findAllWithFilters(userId, options);
  }

  async updateLead(userId: string, id: string, dto: UpdateLeadDto): Promise<Lead> {
    const lead = await this.getLeadById(userId, id);
    // Un site web édité doit suivre les mêmes règles qu'à la création :
    // préfixe https:// (les liens externes et l'audit PageSpeed en dépendent)
    // et unicité par utilisateur — sinon on laisse l'index unique lever une
    // erreur 23505 générique au lieu d'un message actionnable.
    if (dto.website) {
      const normalised = this.normaliseWebsite(dto.website);
      if (normalised !== this.normaliseWebsite(lead.website)) {
        const existing = await this.leadsRepo.findByNormalizedDomain(userId, normalised);
        if (existing && existing.id !== id) {
          throw new BadRequestException(
            `Un autre lead (${existing.companyName}) utilise déjà ce site web.`,
          );
        }
      }
      dto.website = dto.website.startsWith('http') ? dto.website : `https://${dto.website}`;
    }
    Object.assign(lead, dto);
    return this.leadsRepo.save(lead);
  }

  async deleteLead(userId: string, id: string): Promise<void> {
    const deleted = await this.leadsRepo.deleteByIdAndUserId(id, userId);
    if (!deleted) {
      throw new NotFoundException('Lead introuvable.');
    }
  }

  async importFromCsv(userId: string, buffer: Buffer): Promise<CsvImportResult> {
    const result: CsvImportResult = { imported: 0, skipped: 0, errors: [] };

    let rows: Record<string, string>[];
    try {
      rows = parse(buffer, {
        columns: true,
        skip_empty_lines: true,
        trim: true,
      }) as Record<string, string>[];
    } catch {
      throw new BadRequestException('Format CSV invalide — vérifiez que le fichier est bien encodé en UTF-8.');
    }

    const leads: Lead[] = [];
    // Dedup WITHIN the file too: two rows with the same website would violate
    // the unique index (V13) at save time and fail the whole import.
    const seenInFile = new Set<string>();

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const companyName = row['company_name'] ?? row['companyName'] ?? row['Company'];
      const website = row['website'] ?? row['Website'];

      if (!companyName || !website) {
        result.skipped++;
        result.errors.push(`Ligne ${i + 2} : colonne company_name ou website manquante`);
        continue;
      }

      const normalised = this.normaliseWebsite(website);
      if (seenInFile.has(normalised)) {
        result.skipped++;
        result.errors.push(`Ligne ${i + 2} : doublon dans le fichier (${website})`);
        continue;
      }
      seenInFile.add(normalised);

      const lead = this.leadsRepo.create({
        userId,
        companyName,
        website,
        niche: row['niche'] ?? row['Niche'] ?? null,
        city: row['city'] ?? row['City'] ?? null,
        country: row['country'] ?? row['Country'] ?? null,
        contactName: row['contact_name'] ?? row['contactName'] ?? null,
        contactEmail: row['contact_email'] ?? row['contactEmail'] ?? null,
        phone: row['phone'] ?? row['Phone'] ?? null,
        notes: row['notes'] ?? row['Notes'] ?? null,
        source: LeadSourceEntity.CSV_IMPORT,
        leadScore: 0,
      });

      leads.push(lead);
    }

    if (leads.length > 0) {
      // Deduplicate against existing leads — skip, don't throw
      const existingWebsites = new Set(
        await this.leadsRepo.findWebsitesByUserId(userId).then((ws) =>
          ws.map((w) => this.normaliseWebsite(w)),
        ),
      );

      const newLeads: Lead[] = [];
      for (const l of leads) {
        if (existingWebsites.has(this.normaliseWebsite(l.website))) {
          // Avant ce correctif, ces lignes étaient comptées dans `skipped`
          // sans aucun message — contrairement aux deux autres causes de
          // rejet ci-dessus (colonne manquante, doublon dans le fichier),
          // qui expliquent chacune la ligne concernée. Une agence important
          // un CSV où la majorité des lignes existent déjà en base voyait un
          // simple `skipped: N` sans savoir lesquelles ni pourquoi.
          result.errors.push(`${l.companyName} (${l.website}) : lead déjà existant, ignoré`);
        } else {
          newLeads.push(l);
        }
      }
      result.skipped += leads.length - newLeads.length;

      if (newLeads.length > 0) {
        try {
          await this.leadsRepo.saveMany(newLeads);
          result.imported = newLeads.length;
        } catch {
          throw new BadRequestException("L'import CSV a échoué. Vérifiez le format du fichier et réessayez.");
        }
      }
    }

    return result;
  }

  /**
   * Scan a user-provided list of URLs/domains with PageSpeed and return SEO scores.
   * Solves the "real data" problem by letting users paste their own prospect lists.
   * Max 20 domains per call to avoid timeouts.
   */
  async scanUrls(
    userId: string,
    dto: { urls: string[]; niche?: string },
  ): Promise<DiscoveredProspect[]> {
    const { niche = 'Inconnu' } = dto;

    if (!dto.urls || dto.urls.length === 0) {
      throw new BadRequestException('La liste de domaines est vide');
    }
    const MAX = 20;
    const domains = dto.urls
      .slice(0, MAX)
      .map((u) =>
        u.trim().toLowerCase()
          .replace(/^https?:\/\//, '')
          .replace(/^www\./, '')
          .replace(/\/.*$/, ''),
      )
      .filter((d) => d.length > 0 && d.includes('.'));

    if (domains.length === 0) {
      throw new BadRequestException('Aucun domaine valide détecté dans la liste');
    }

    const settled = await Promise.allSettled(
      domains.map((d) => this.enrichWithPageSpeed(d, niche, null)),
    );

    const results: DiscoveredProspect[] = [];
    for (const r of settled) {
      if (r.status === 'fulfilled') results.push(r.value);
    }

    // Mark domains already in user leads
    const websites = await this.leadsRepo.findWebsitesByUserId(userId);
    const existingSet = new Set(
      websites.map((w) => this.normaliseWebsite(w)),
    );
    for (const p of results) {
      p.alreadyAdded = existingSet.has(this.normaliseWebsite(p.domain));
    }

    this.logger.log(`scanUrls: user=${userId} scanned ${results.length}/${domains.length} domains`);
    return results.sort((a, b) => (a.seoScore ?? 100) - (b.seoScore ?? 100));
  }

  /**
   * Discover prospect domains for a given niche + optional location.
   * Uses common business naming patterns to generate plausible domains,
   * then enriches each with a real PageSpeed Insights score.
   */
  async discoverProspects(
    userId: string,
    dto: { niche: string; location?: string; limit?: number },
  ): Promise<DiscoveredProspect[]> {
    const { niche, location, limit = 10 } = dto;
    const candidates = this.generateCandidateDomains(niche, location, limit * 2);

    // Fetch PageSpeed for each candidate in parallel (best-effort)
    const settled = await Promise.allSettled(
      candidates.slice(0, limit).map((c) => this.enrichWithPageSpeed(c, niche, location ?? null)),
    );

    const results: DiscoveredProspect[] = [];
    for (const r of settled) {
      if (r.status === 'fulfilled') results.push(r.value);
    }

    // Mark domains that are already in the user's leads. Doit utiliser la même
    // normalisation (minuscule + sans www.) que scanUrls/discoverWithPlaces —
    // une comparaison brute laissait passer un faux "non ajouté" pour un lead
    // existant stocké avec une casse différente ou un préfixe www., invitant
    // à re-cliquer "Ajouter" sur un prospect déjà dans le pipeline.
    const websites = await this.leadsRepo.findWebsitesByUserId(userId);
    const existingWebsites = new Set(websites.map((w) => this.normaliseWebsite(w)));

    for (const p of results) {
      p.alreadyAdded = existingWebsites.has(this.normaliseWebsite(p.domain));
    }

    return results.sort((a, b) => (a.seoScore ?? 100) - (b.seoScore ?? 100)); // worst SEO first = best prospects
  }

  /**
   * GAP-08 — Discover real businesses using Google Places API Text Search.
   * Returns real companies with their website, enriched with PageSpeed score.
   * Falls back to graceful error if GOOGLE_PLACES_API_KEY is not set.
   */
  async discoverWithPlaces(
    userId: string,
    dto: { query: string; location?: string; limit?: number },
  ): Promise<DiscoveredProspect[]> {
    const apiKey = this.config.get('googlePlaces', { infer: true })?.apiKey;
    if (!apiKey) {
      throw new BadRequestException(
        'La clé API Google Places n\'est pas configurée. Ajoutez GOOGLE_PLACES_API_KEY dans les variables d\'environnement.',
      );
    }

    const { query, location, limit = 10 } = dto;
    const searchQuery = location ? `${query} ${location}` : query;

    // Google Places API v1 — Text Search (New)
    const placesUrl = 'https://places.googleapis.com/v1/places:searchText';
    const placesBody = {
      textQuery: searchQuery,
      maxResultCount: Math.min(limit, 20),
      languageCode: 'fr',
    };

    let placesData: { places?: PlacesApiPlace[] };
    try {
      const res = await (fetch as unknown as typeof globalThis.fetch)(placesUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask': 'places.displayName,places.websiteUri,places.formattedAddress,places.primaryTypeDisplayName,places.nationalPhoneNumber',
        },
        body: JSON.stringify(placesBody),
        signal: AbortSignal.timeout(15_000),
      });

      if (!res.ok) {
        const body = await res.text().catch(() => '');
        this.logger.error(`Google Places API error ${res.status}: ${body}`);
        throw new BadRequestException(
          `L'API Google Places a retourné une erreur (${res.status}). Vérifiez la clé API.`,
        );
      }

      placesData = (await res.json()) as { places?: PlacesApiPlace[] };
    } catch (err) {
      if (err instanceof BadRequestException) throw err;
      throw new BadRequestException(
        `Impossible de contacter l'API Google Places : ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    const places = placesData.places ?? [];
    if (places.length === 0) {
      return [];
    }

    // Filter to places that have a website and enrich with PageSpeed
    const withWebsite = places.filter((p) => p.websiteUri);

    const settled = await Promise.allSettled(
      withWebsite.map(async (place) => {
        const domain = place.websiteUri!
          .replace(/^https?:\/\//, '')
          .replace(/^www\./, '')
          .replace(/\/.*$/, '')
          .toLowerCase();
        const niche = place.primaryTypeDisplayName?.text ?? query;
        const prospect = await this.enrichWithPageSpeed(domain, niche, location ?? null);
        // Override companyName with the real business name from Places
        prospect.companyName = place.displayName?.text ?? prospect.companyName;
        return prospect;
      }),
    );

    const results: DiscoveredProspect[] = [];
    for (const r of settled) {
      if (r.status === 'fulfilled') results.push(r.value);
    }

    // Mark already-added leads
    const websites = await this.leadsRepo.findWebsitesByUserId(userId);
    const existingSet = new Set(websites.map((w) => this.normaliseWebsite(w)));
    for (const p of results) {
      p.alreadyAdded = existingSet.has(this.normaliseWebsite(p.domain));
    }

    this.logger.log(`discoverWithPlaces: user=${userId} query="${searchQuery}" found ${results.length}/${places.length} places with websites`);
    return results.sort((a, b) => (a.seoScore ?? 100) - (b.seoScore ?? 100));
  }

  private generateCandidateDomains(niche: string, location: string | undefined, count: number): string[] {
    const nicheWords = niche.toLowerCase().replace(/[^a-z0-9 ]/g, '').split(' ').filter(Boolean);
    const loc = (location ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const primary = nicheWords.join('');
    const hyphenated = nicheWords.join('-');

    const patterns: string[] = [];
    const tlds = ['.com', '.net', '.co', '.io'];
    const prefixes = ['best', 'top', 'pro', 'local', 'the', 'expert', 'premier', 'reliable', 'affordable', 'trusted'];
    const suffixes = ['services', 'solutions', 'pros', 'experts', 'hub', 'team', 'group', 'co', 'agency', 'studio'];

    for (const tld of tlds) {
      if (loc) {
        patterns.push(`${loc}${primary}${tld}`);
        patterns.push(`${primary}${loc}${tld}`);
        patterns.push(`${hyphenated}-${loc}${tld}`);
        patterns.push(`${loc}-${hyphenated}${tld}`);
      }
      for (const pfx of prefixes.slice(0, 4)) {
        patterns.push(`${pfx}${primary}${tld}`);
        if (loc) patterns.push(`${pfx}-${hyphenated}-${loc}${tld}`);
      }
      for (const sfx of suffixes.slice(0, 4)) {
        patterns.push(`${primary}${sfx}${tld}`);
        if (loc) patterns.push(`${loc}-${primary}-${sfx}${tld}`);
      }
    }

    // Shuffle and deduplicate
    const unique = [...new Set(patterns)];
    for (let i = unique.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [unique[i], unique[j]] = [unique[j], unique[i]];
    }
    return unique.slice(0, count);
  }

  private async enrichWithPageSpeed(
    domain: string,
    niche: string,
    location: string | null,
  ): Promise<DiscoveredProspect> {
    const companyName = domain
      .replace(/\.(com|net|co|io|org)$/, '')
      .replace(/-/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());

    const base: DiscoveredProspect = {
      domain,
      companyName,
      niche,
      location,
      seoScore: null,
      issues: [],
      loadTimeMs: null,
      alreadyAdded: false,
    };

    try {
      const url = `https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=https://${domain}&strategy=mobile&category=performance&category=seo`;
      const res = await (fetch as unknown as typeof globalThis.fetch)(url, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) return base;

      const json = (await res.json()) as Record<string, unknown>;
      const cats = json['lighthouseResult'] as Record<string, unknown> | undefined;
      const categories = cats?.['categories'] as Record<string, unknown> | undefined;
      if (!categories) return base;

      const perfScore = ((categories['performance'] as Record<string, unknown>)?.['score'] as number ?? 0) * 100;
      const seoScore = ((categories['seo'] as Record<string, unknown>)?.['score'] as number ?? 0) * 100;
      const combined = Math.round((perfScore + seoScore) / 2);

      const audits = (cats?.['audits'] as Record<string, Record<string, unknown>>) ?? {};
      const issues: string[] = [];
      if ((audits['speed-index']?.['score'] as number) < 0.5) issues.push('Page trop lente');
      if ((audits['meta-description']?.['score'] as number) < 1) issues.push('Méta-description manquante');
      if ((audits['document-title']?.['score'] as number) < 1) issues.push('Balise title absente/pauvre');
      if ((audits['image-alt']?.['score'] as number) < 1) issues.push('Images sans texte alternatif');
      if ((audits['link-text']?.['score'] as number) < 1) issues.push('Liens non descriptifs');
      if ((audits['crawlable-anchors']?.['score'] as number) < 1) issues.push('Liens non crawlables');

      const fcp = (audits['first-contentful-paint']?.['numericValue'] as number) ?? null;

      return { ...base, seoScore: combined, issues: issues.slice(0, 4), loadTimeMs: fcp ? Math.round(fcp) : null };
    } catch {
      // Domain unreachable — return null score so the UI can show "unverified" state
      return { ...base, seoScore: null, issues: ['Domaine inaccessible'], loadTimeMs: null };
    }
  }

  async exportToCsv(userId: string, filter?: Partial<LeadFilterDto>): Promise<string> {
    const { data: leads } = await this.leadsRepo.findAllWithFilters(userId, { ...filter, limit: 10_000 });

    const headers = [
      'company_name',
      'website',
      'niche',
      'city',
      'country',
      'contact_name',
      'contact_email',
      'phone',
      'pipeline_status',
      'lead_score',
      'source',
      'notes',
      'created_at',
    ];

    // Neutralise l'injection de formule CSV (OWASP) : un lead importé ou saisi
    // dont un champ (nom, notes...) commence par =, +, -, @, tab ou retour
    // chariot est interprété comme une formule par Excel/Google Sheets à
    // l'ouverture du fichier exporté — vecteur classique d'exécution de
    // commande ou d'exfiltration via une formule externe. On préfixe d'une
    // apostrophe pour forcer une lecture en texte brut.
    const FORMULA_PREFIXES = ['=', '+', '-', '@', '\t', '\r'];
    const escape = (value: string | null | undefined): string => {
      if (value == null) return '';
      let str = String(value);
      if (FORMULA_PREFIXES.some((p) => str.startsWith(p))) {
        str = `'${str}`;
      }
      if (str.includes(',') || str.includes('"') || str.includes('\n')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const rows = leads.map((l) =>
      [
        escape(l.companyName),
        escape(l.website),
        escape(l.niche),
        escape(l.city),
        escape(l.country),
        escape(l.contactName),
        escape(l.contactEmail),
        escape(l.phone),
        escape(l.pipelineStatus),
        escape(String(l.leadScore)),
        escape(l.source),
        escape(l.notes),
        escape(new Date(l.createdAt).toISOString().split('T')[0]),
      ].join(','),
    );

    return [headers.join(','), ...rows].join('\n');
  }

  async validateLeadOwnership(userId: string, leadIds: string[]): Promise<string[]> {
    if (leadIds.length === 0) return [];
    // Single query instead of N individual lookups
    const leads = await this.leadsRepo.findByIdsAndUserId(leadIds, userId);
    return leads.map((l) => l.id);
  }

  // ─── Activity Log ───────────────────────────────────────────────────────────

  async addActivityLog(
    userId: string,
    leadId: string,
    dto: CreateActivityLogDto,
  ): Promise<LeadActivityLog> {
    // Verify lead ownership
    const lead = await this.leadsRepo.findByIdAndUserId(leadId, userId);
    if (!lead) throw new NotFoundException('Lead introuvable');

    const log = this.activityRepo.create({
      leadId,
      userId,
      type: dto.type ?? ActivityType.NOTE,
      content: dto.content,
    });
    const saved = await this.activityRepo.save(log);
    this.logger.log(`Activity log added for lead ${leadId} by user ${userId}: ${dto.type ?? ActivityType.NOTE}`);
    return saved;
  }

  async getActivityLogs(userId: string, leadId: string): Promise<LeadActivityLog[]> {
    // Verify lead ownership first
    const lead = await this.leadsRepo.findByIdAndUserId(leadId, userId);
    if (!lead) throw new NotFoundException('Lead introuvable');

    return this.activityRepo.find({
      where: { leadId },
      order: { createdAt: 'DESC' },
    });
  }

  async deleteActivityLog(userId: string, logId: string): Promise<void> {
    const result = await this.activityRepo.delete({ id: logId, userId });
    if (!result.affected) {
      throw new NotFoundException('Entrée introuvable');
    }
  }

  // ─── Tags ───────────────────────────────────────────────────────────────────

  async addTag(
    userId: string,
    leadId: string,
    dto: { name: string; color?: string },
  ): Promise<LeadTag> {
    const lead = await this.leadsRepo.findByIdAndUserId(leadId, userId);
    if (!lead) throw new NotFoundException('Lead introuvable');

    if (!dto.name?.trim()) {
      throw new BadRequestException('Le nom du tag est requis');
    }

    // Upsert-like: if tag already exists, return it silently
    const existing = await this.tagRepo.findOne({
      where: { leadId, userId, name: dto.name.trim().toLowerCase() },
    });
    if (existing) return existing;

    const tag = this.tagRepo.create({
      leadId,
      userId,
      name: dto.name.trim().slice(0, 64),
      color: dto.color ?? 'gray',
    });
    return this.tagRepo.save(tag);
  }

  async getTags(userId: string, leadId: string): Promise<LeadTag[]> {
    const lead = await this.leadsRepo.findByIdAndUserId(leadId, userId);
    if (!lead) throw new NotFoundException('Lead introuvable');

    return this.tagRepo.find({
      where: { leadId },
      order: { name: 'ASC' },
    });
  }

  async deleteTag(userId: string, tagId: string): Promise<void> {
    const result = await this.tagRepo.delete({ id: tagId, userId });
    if (!result.affected) {
      throw new NotFoundException('Tag introuvable');
    }
  }

  /** Get all distinct tag names (with color) used by a user, for autocomplete */
  async getUserTags(userId: string): Promise<{ name: string; color: string }[]> {
    // Pas de DISTINCT sur (name, color) : un même nom de tag peut avoir été créé
    // avec des couleurs différentes sur des leads différents (aucune contrainte
    // d'unicité sur lead_tags.name côté utilisateur) — DISTINCT porterait sur la
    // paire complète et renverrait plusieurs entrées pour un même nom.
    const tags = await this.tagRepo
      .createQueryBuilder('t')
      .select('t.name', 'name')
      .addSelect('t.color', 'color')
      .where('t.user_id = :userId', { userId })
      .orderBy('t.name', 'ASC')
      .addOrderBy('t.created_at', 'DESC')
      .getRawMany<{ name: string; color: string }>();

    // Déduplication en mémoire par nom, en gardant la couleur de l'occurrence
    // la plus récente (cohérent avec le tri addOrderBy ci-dessus).
    const byName = new Map<string, string>();
    for (const t of tags) {
      if (!byName.has(t.name)) byName.set(t.name, t.color);
    }
    return Array.from(byName.entries()).map(([name, color]) => ({ name, color }));
  }
}
