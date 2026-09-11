import { Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import fetch from 'node-fetch';
import { WorkflowType } from '@/database/entities/enums';
import { AppConfig } from '@/config/configuration';

interface N8nResponse {
  executionId?: string;
}

@Injectable()
export class N8nClient {
  private readonly logger = new Logger(N8nClient.name);

  constructor(private readonly config: ConfigService<AppConfig>) {}

  /**
   * Chemin du webhook n8n pour ce type de workflow, ou `undefined` si son
   * exécution n'est pas délégable à n8n.
   *
   * FOLLOWUP n'y figure PAS, délibérément (voir `N8N_DELEGABLE_TYPES` dans
   * workflows.scheduler.ts pour le raisonnement complet). L'absence d'entrée
   * ici est la garantie de bas niveau : même un futur appel direct à
   * `dispatch(WorkflowType.FOLLOWUP, ...)` échouera bruyamment au lieu de
   * partir vers un workflow n8n incapable d'envoyer la relance et qui ne rend
   * jamais la main.
   */
  private getWebhookPath(type: WorkflowType): string | undefined {
    const paths: Partial<Record<WorkflowType, string>> = {
      [WorkflowType.AUDIT]: '/webhook/audit-agent',
      [WorkflowType.MESSAGE]: '/webhook/message-agent',
      [WorkflowType.SEND]: '/webhook/send-agent',
    };
    return paths[type];
  }

  async dispatch(
    type: WorkflowType,
    payload: Record<string, unknown>,
  ): Promise<string> {
    const n8n = this.config.get('n8n', { infer: true });
    if (!n8n?.baseUrl) {
      throw new InternalServerErrorException('n8n not configured');
    }

    const path = this.getWebhookPath(type);
    if (!path) {
      throw new InternalServerErrorException(
        `Workflow ${type} n'est pas délégable à n8n (aucun webhook déclaré).`,
      );
    }

    const url = `${n8n.baseUrl}${path}`;

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Webhook-Secret': n8n.webhookSecret,
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const text = await response.text().catch(() => 'unknown');
      this.logger.error(`n8n webhook failed: ${response.status} ${text}`);
      throw new InternalServerErrorException('n8n workflow dispatch failed');
    }

    const result = await response.json() as N8nResponse;
    return result.executionId ?? 'unknown';
  }
}
