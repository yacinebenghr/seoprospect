import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import fetch from 'node-fetch';
import { Audit } from '@/database/entities/audit.entity';
import { Message } from '@/database/entities/message.entity';
import { Lead } from '@/database/entities/lead.entity';
import {
  AuditStatusEntity,
  PipelineStatusEntity,
  ToneEntity,
  TriggeredByEntity,
} from '@/database/entities/enums';
import { PipelineService } from '@/modules/pipeline/pipeline.service';
import { AppConfig } from '@/config/configuration';
import { AuditIssue, QuickWin } from '@seoprospect/shared';
import { WorkflowQueue } from '@/database/entities/workflow-queue.entity';

interface ClaudeMessage {
  content: Array<{ type: string; text: string }>;
}

@Injectable()
export class DirectProcessorService {
  private readonly logger = new Logger(DirectProcessorService.name);

  constructor(
    @InjectRepository(Audit) private readonly auditRepo: Repository<Audit>,
    @InjectRepository(Message) private readonly messageRepo: Repository<Message>,
    @InjectRepository(Lead) private readonly leadRepo: Repository<Lead>,
    private readonly pipelineService: PipelineService,
    private readonly config: ConfigService<AppConfig>,
  ) {}

  private async callClaude(prompt: string): Promise<string> {
    const claudeApiKey = this.config.get<AppConfig['claude']>('claude' as keyof AppConfig)?.apiKey;
    if (!claudeApiKey) throw new Error('CLAUDE_API_KEY not configured');

    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': claudeApiKey,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 2000,
        messages: [{ role: 'user', content: prompt }],
      }),
    });

    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`Claude API error ${res.status}: ${txt}`);
    }

    const data = (await res.json()) as ClaudeMessage;
    return data.content?.[0]?.text ?? '';
  }

  private parseJsonSafe(text: string): Record<string, unknown> {
    try {
      return JSON.parse(text) as Record<string, unknown>;
    } catch {
      const match = text.match(/\{[\s\S]*\}/);
      if (match) {
        try {
          return JSON.parse(match[0]) as Record<string, unknown>;
        } catch {
          return {};
        }
      }
      return {};
    }
  }

  async processAudit(item: WorkflowQueue): Promise<void> {
    const { auditId, leadId, website } = item.payload as {
      auditId: string;
      leadId: string;
      website: string;
    };

    const audit = await this.auditRepo.findOne({ where: { id: auditId } });
    if (!audit) throw new Error(`Audit ${auditId} not found`);

    audit.status = AuditStatusEntity.IN_PROGRESS;
    await this.auditRepo.save(audit);

    // 1. Fetch homepage HTML (best-effort)
    let textContent = '';
    try {
      const pageRes = await fetch(website, { timeout: 15000 } as Parameters<typeof fetch>[1]);
      const html = await pageRes.text();
      textContent = html
        .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
        .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .substring(0, 3000);
    } catch (e) {
      this.logger.warn(`Could not fetch ${website}: ${String(e)}`);
    }

    // 2. PageSpeed API (best-effort, works without API key for ~daily limit)
    let pagespeedScore = 0;
    let lcp = 'N/A';
    let tbt = 'N/A';
    let cls = 'N/A';
    try {
      const pagespeedApiKey = this.config.get<AppConfig['pagespeed']>('pagespeed' as keyof AppConfig)?.apiKey ?? '';
      const psUrl = `https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=${encodeURIComponent(website)}&strategy=mobile${pagespeedApiKey ? `&key=${pagespeedApiKey}` : ''}`;
      const psRes = await fetch(psUrl, { timeout: 30000 } as Parameters<typeof fetch>[1]);
      if (psRes.ok) {
        const ps = (await psRes.json()) as Record<string, unknown>;
        const lr = (ps.lighthouseResult as Record<string, unknown>) ?? {};
        const psAudits = (lr.audits as Record<string, Record<string, unknown>>) ?? {};
        const cats = (lr.categories as Record<string, Record<string, unknown>>) ?? {};
        pagespeedScore = Math.round(((cats.performance?.score as number) ?? 0) * 100);
        lcp = (psAudits['largest-contentful-paint']?.displayValue as string) ?? 'N/A';
        tbt = (psAudits['total-blocking-time']?.displayValue as string) ?? 'N/A';
        cls = (psAudits['cumulative-layout-shift']?.displayValue as string) ?? 'N/A';
      }
    } catch (e) {
      this.logger.warn(`PageSpeed API failed: ${String(e)}`);
    }

    // 3. Call Claude
    const prompt = `Analyze this website for SEO issues and opportunities.

Website: ${website}
PageSpeed Score: ${pagespeedScore}/100
LCP: ${lcp}, TBT: ${tbt}, CLS: ${cls}

Page content snippet:
${textContent || '(could not fetch page content)'}

Return a JSON object with this exact structure (no markdown, pure JSON):
{"seoScore": <number 0-100>,"issues": [{"category": "Performance|Content|Technical|UX","severity": "critical|warning|info","title": "string","description": "string","recommendation": "string"}],"quickWins": [{"title": "string","impact": "high|medium|low","effort": "easy|moderate|hard","description": "string"}],"salesAngle": "string - one compelling sentence for an outreach email","summary": "string - 2-3 sentence executive summary"}`;

    const raw = await this.callClaude(prompt);
    const parsed = this.parseJsonSafe(raw);

    audit.status = AuditStatusEntity.DONE;
    audit.seoScore = (parsed.seoScore as number) ?? pagespeedScore;
    audit.issues = ((parsed.issues as AuditIssue[]) ?? []);
    audit.quickWins = ((parsed.quickWins as QuickWin[]) ?? []);
    audit.salesAngle = (parsed.salesAngle as string) ?? null;
    audit.summary = (parsed.summary as string) ?? null;
    audit.generatedAt = new Date();
    await this.auditRepo.save(audit);

    await this.pipelineService.updateStatus(
      leadId,
      PipelineStatusEntity.AUDIT_READY,
      TriggeredByEntity.WORKFLOW,
      'Audit completed',
    );

    this.logger.log(`Audit ${auditId} completed, SEO score: ${audit.seoScore}`);
  }

  async processMessage(item: WorkflowQueue): Promise<void> {
    const { leadId, auditId, tone } = item.payload as {
      leadId: string;
      auditId?: string;
      tone?: string;
    };

    // Get lead data
    const lead = await this.leadRepo.findOne({ where: { id: leadId } });
    const companyName = lead?.companyName ?? 'the company';
    const website = lead?.website ?? '';
    const niche = lead?.niche ?? 'digital business';
    const contactName = lead?.contactName ?? 'the team';

    // Get latest audit for sales angle
    const audit = auditId
      ? await this.auditRepo.findOne({ where: { id: auditId } })
      : await this.auditRepo.findOne({
          where: { leadId, status: AuditStatusEntity.DONE },
          order: { createdAt: 'DESC' },
        });

    const salesAngle = audit?.salesAngle ?? '';
    const seoScore = audit?.seoScore ?? null;

    const prompt = `Generate a 4-part email outreach sequence for an SEO agency contacting ${companyName}.

Company: ${companyName}
Website: ${website}
Niche: ${niche}
Contact: ${contactName}
Tone: ${tone ?? 'PROFESSIONAL'}
${salesAngle ? `SEO Sales Angle: ${salesAngle}` : ''}
${seoScore !== null ? `SEO Score: ${seoScore}/100` : ''}

Return JSON only (no markdown):
{"subject": "string","firstMessage": "string - personalized cold email (150-200 words)","followUp1": "string - follow-up after 3 days (80-100 words)","followUp2": "string - follow-up after 7 days (60-80 words)","finalFollowUp": "string - final follow-up after 14 days (50-70 words)"}`;

    const raw = await this.callClaude(prompt);
    const parsed = this.parseJsonSafe(raw);

    const message = this.messageRepo.create({
      leadId,
      tone: (tone as ToneEntity) ?? ToneEntity.PROFESSIONAL,
      subject: (parsed.subject as string) ?? 'SEO Opportunities for Your Business',
      firstMessage: (parsed.firstMessage as string) ?? '',
      followUp1: (parsed.followUp1 as string) ?? '',
      followUp2: (parsed.followUp2 as string) ?? '',
      finalFollowUp: (parsed.finalFollowUp as string) ?? '',
    });
    await this.messageRepo.save(message);

    await this.pipelineService.updateStatus(
      leadId,
      PipelineStatusEntity.MESSAGE_READY,
      TriggeredByEntity.WORKFLOW,
      'Message generated',
    );

    this.logger.log(`Message generated for lead ${leadId}, company: ${companyName}`);
  }
}
