import { IsBoolean, IsEnum, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { FollowUpStatus } from '@/database/entities/enums';

export class FilterFollowUpsDto {
  @IsEnum(FollowUpStatus)
  @IsOptional()
  status?: FollowUpStatus;

  @IsUUID()
  @IsOptional()
  leadId?: string;

  /**
   * Si vrai, ne retourne que les relances arrivées à échéance
   * (scheduledAt <= maintenant). Évite au dashboard de télécharger toutes les
   * relances planifiées juste pour compter celles qui sont dues.
   * NB : `Type(() => Boolean)` transformerait "false" en true — d'où Transform.
   */
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  @IsOptional()
  due?: boolean;

  /**
   * Si vrai, retourne les relances terminées (SENT/SKIPPED/CANCELLED),
   * triées par date d'exécution décroissante et bornées à
   * FollowupsService.HISTORY_LIMIT — l'onglet Historique n'avait jamais de
   * limite et grossissait indéfiniment sur un compte actif de longue date
   * (même famille de dette que le Kanban avant son plafond, voir
   * pipeline.service.ts::KANBAN_LEAD_LIMIT).
   */
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  @IsOptional()
  history?: boolean;
}

export class RescheduleFollowUpDto {
  /** Nombre de jours de report (depuis la date planifiée, ou depuis maintenant si en retard). */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(30)
  days!: number;
}
