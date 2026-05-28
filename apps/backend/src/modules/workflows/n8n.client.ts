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

  private getWebhookPath(type: WorkflowType): string {
    const paths: Record<WorkflowType, string> = {
      [WorkflowType.AUDIT]: '/webhook/audit-agent',
      [WorkflowType.MESSAGE]: '/webhook/message-agent',
      [WorkflowType.FOLLOWUP]: '/webhook/followup-agent',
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

    const url = `${n8n.baseUrl}${this.getWebhookPath(type)}`;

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
