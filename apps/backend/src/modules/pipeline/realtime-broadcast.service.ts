import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { AppConfig } from '@/config/configuration';

/**
 * Pushes realtime events to Supabase broadcast channels so the frontend gets
 * instant updates instead of waiting on polling. The app's own Postgres
 * (DATABASE_URL) is unrelated to the Supabase project — broadcast channels
 * need no tables/schema on the Supabase side, unlike postgres_changes.
 */
@Injectable()
export class RealtimeBroadcastService {
  private readonly logger = new Logger(RealtimeBroadcastService.name);
  private readonly client: SupabaseClient | null;

  constructor(config: ConfigService<AppConfig>) {
    const { url, serviceRoleKey } = config.get('supabase', { infer: true }) ?? {
      url: '',
      serviceRoleKey: '',
    };
    this.client = url && serviceRoleKey ? createClient(url, serviceRoleKey) : null;
  }

  /** Best-effort — never throws, never blocks the caller beyond a short timeout. */
  async broadcast(channelName: string, event: string, payload: Record<string, unknown>): Promise<void> {
    if (!this.client) return;

    // ack: true makes send() wait for the server's confirmation — without it,
    // the promise resolves as soon as the message is queued client-side, so
    // the immediate removeChannel() below could tear down the socket before
    // the broadcast actually reaches Supabase (silent message loss).
    const channel = this.client.channel(channelName, { config: { broadcast: { ack: true } } });
    try {
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('subscribe timeout')), 5000);
        channel.subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            clearTimeout(timeout);
            resolve();
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            clearTimeout(timeout);
            reject(new Error(status));
          }
        });
      });
      await channel.send({ type: 'broadcast', event, payload });
    } catch (err) {
      this.logger.warn(`Realtime broadcast failed on "${channelName}": ${String(err)}`);
    } finally {
      await this.client.removeChannel(channel);
    }
  }
}
