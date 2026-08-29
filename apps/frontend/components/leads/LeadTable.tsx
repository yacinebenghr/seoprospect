'use client';

import { Lead } from '@seoprospect/shared';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Zap, MessageSquare, Trash2, ExternalLink, Tag, Loader2 } from 'lucide-react';

/** Un site stocké sans protocole donnerait un lien relatif cassé. */
const externalUrl = (url: string) => (/^https?:\/\//i.test(url) ? url : `https://${url}`);

const TAG_COLOR_DOT: Record<string, string> = {
  gray: 'bg-gray-400',
  blue: 'bg-blue-400',
  green: 'bg-green-400',
  red: 'bg-red-400',
  violet: 'bg-violet-400',
  orange: 'bg-orange-400',
  teal: 'bg-teal-400',
};

const TAG_COLOR_CHIP: Record<string, string> = {
  gray: 'bg-gray-100 text-gray-700',
  blue: 'bg-blue-100 text-blue-700',
  green: 'bg-green-100 text-green-700',
  red: 'bg-red-100 text-red-700',
  violet: 'bg-violet-100 text-violet-700',
  orange: 'bg-orange-100 text-orange-700',
  teal: 'bg-teal-100 text-teal-700',
};

interface LeadTableProps {
  leads: Lead[];
  isLoading: boolean;
  onRowClick: (id: string) => void;
  selectedIds?: Set<string>;
  onToggleSelect?: (id: string) => void;
  onToggleAll?: () => void;
  onAudit?: (id: string) => void;
  onMessage?: (id: string) => void;
  onDelete?: (id: string) => void;
  pendingAuditIds?: Set<string>;
}

export function LeadTable({
  leads,
  isLoading,
  onRowClick,
  selectedIds,
  onToggleSelect,
  onToggleAll,
  onAudit,
  onMessage,
  onDelete,
  pendingAuditIds,
}: LeadTableProps) {
  const selectable = !!selectedIds && !!onToggleSelect && !!onToggleAll;
  const hasActions = !!(onAudit || onMessage || onDelete);
  const allSelected = selectable && leads.length > 0 && leads.every((l) => selectedIds.has(l.id));
  const someSelected = selectable && leads.some((l) => selectedIds.has(l.id));

  if (isLoading) {
    return (
      <div className="space-y-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    );
  }

  return (
    // overflow-x-auto : à 375px le tableau (8 colonnes) doit défiler
    // horizontalement au lieu d'être écrasé/clippé.
    <div className="border rounded-lg overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            {selectable && (
              <TableHead className="w-10">
                {/* Radix Checkbox est un <button>, pas un <input> : la propriété
                    DOM `indeterminate` n'a aucun effet — il faut passer par la
                    valeur `checked="indeterminate"` supportée nativement. */}
                <Checkbox
                  checked={allSelected ? true : someSelected ? 'indeterminate' : false}
                  onCheckedChange={onToggleAll}
                  aria-label="Sélectionner tout"
                />
              </TableHead>
            )}
            <TableHead>Entreprise</TableHead>
            <TableHead>Site web</TableHead>
            <TableHead>Niche</TableHead>
            <TableHead>Tags</TableHead>
            <TableHead>Statut</TableHead>
            <TableHead className="text-center" title="Score SEO (0=très mauvais, 100=excellent). Un score bas = fort potentiel.">
              Score ℹ
            </TableHead>
            <TableHead>Ajouté</TableHead>
            {hasActions && <TableHead className="w-28 text-center">Actions</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {leads.length === 0 ? (
            <TableRow>
              <TableCell
                colSpan={(selectable ? 1 : 0) + 7 + (hasActions ? 1 : 0)}
                className="text-center text-muted-foreground py-12"
              >
                <div className="flex flex-col items-center gap-2">
                  <p className="font-medium">Aucun lead trouvé</p>
                  <p className="text-xs">Modifiez vos filtres ou découvrez de nouveaux prospects</p>
                </div>
              </TableCell>
            </TableRow>
          ) : (
            leads.map((lead) => (
              <TableRow
                key={lead.id}
                className={`cursor-pointer hover:bg-muted/50 transition-colors ${
                  selectable && selectedIds.has(lead.id) ? 'bg-blue-50/50' : ''
                }`}
                onClick={() => onRowClick(lead.id)}
              >
                {selectable && (
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    <Checkbox
                      checked={selectedIds.has(lead.id)}
                      onCheckedChange={() => onToggleSelect(lead.id)}
                      aria-label={`Sélectionner ${lead.companyName}`}
                    />
                  </TableCell>
                )}
                <TableCell className="font-medium">{lead.companyName}</TableCell>
                <TableCell onClick={(e) => e.stopPropagation()}>
                  <a
                    href={externalUrl(lead.website)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 text-primary hover:underline text-sm"
                  >
                    <span className="truncate max-w-[140px]">
                      {lead.website.replace(/^https?:\/\//, '')}
                    </span>
                    <ExternalLink className="h-3 w-3 shrink-0 opacity-50" />
                  </a>
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">{lead.niche ?? '—'}</TableCell>
                <TableCell>
                  {lead.tags && lead.tags.length > 0 ? (
                    <div className="flex items-center gap-1 flex-wrap max-w-[160px]">
                      {lead.tags.slice(0, 3).map((tag) => (
                        <span
                          key={tag.id}
                          className={`inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full font-medium whitespace-nowrap ${TAG_COLOR_CHIP[tag.color] ?? 'bg-gray-100 text-gray-700'}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${TAG_COLOR_DOT[tag.color] ?? 'bg-gray-400'}`} />
                          {tag.name}
                        </span>
                      ))}
                      {lead.tags.length > 3 && (
                        <span className="text-[10px] text-muted-foreground">+{lead.tags.length - 3}</span>
                      )}
                    </div>
                  ) : (
                    <span className="text-muted-foreground/40 text-xs">—</span>
                  )}
                </TableCell>
                <TableCell>
                  <StatusBadge status={lead.pipelineStatus} />
                </TableCell>
                <TableCell className="text-center">
                  <span
                    className={`text-sm font-semibold px-2 py-0.5 rounded-full ${
                      lead.leadScore >= 70
                        ? 'bg-green-50 text-green-600'
                        : lead.leadScore >= 40
                        ? 'bg-yellow-50 text-yellow-600'
                        : lead.leadScore > 0
                        ? 'bg-red-50 text-red-600'
                        : 'text-muted-foreground'
                    }`}
                  >
                    {lead.leadScore > 0 ? lead.leadScore : '—'}
                  </span>
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">
                  {new Date(lead.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}
                </TableCell>
                {hasActions && (
                  <TableCell onClick={(e) => e.stopPropagation()} className="text-center">
                    <div className="flex items-center justify-center gap-1">
                      {onAudit && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 w-7 p-0 text-violet-600 hover:bg-violet-50"
                          title={pendingAuditIds?.has(lead.id) ? 'Audit en cours…' : 'Lancer un audit SEO'}
                          aria-label={pendingAuditIds?.has(lead.id) ? `Audit en cours pour ${lead.companyName}` : `Lancer un audit SEO pour ${lead.companyName}`}
                          disabled={pendingAuditIds?.has(lead.id)}
                          onClick={() => onAudit(lead.id)}
                        >
                          {pendingAuditIds?.has(lead.id)
                            ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            : <Zap className="h-3.5 w-3.5" />
                          }
                        </Button>
                      )}
                      {onMessage && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 w-7 p-0 text-blue-600 hover:bg-blue-50"
                          title="Générer un message"
                          aria-label={`Générer un message pour ${lead.companyName}`}
                          onClick={() => onMessage(lead.id)}
                        >
                          <MessageSquare className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      {onDelete && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 w-7 p-0 text-red-500 hover:bg-red-50"
                          title="Supprimer ce lead"
                          aria-label={`Supprimer ${lead.companyName}`}
                          onClick={() => onDelete(lead.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                )}
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  );
}
