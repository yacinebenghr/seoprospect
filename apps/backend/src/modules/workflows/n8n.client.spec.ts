import { ConfigService } from '@nestjs/config';
import fetch from 'node-fetch';
import { N8nClient } from './n8n.client';
import { WorkflowType } from '@/database/entities/enums';
import { AppConfig } from '@/config/configuration';

// `node-fetch` est importé en export par défaut (esModuleInterop) : la factory
// doit exposer `default`, sinon le module mocké résout sur undefined.
jest.mock('node-fetch', () => ({ __esModule: true, default: jest.fn() }));

const mockedFetch = fetch as unknown as jest.Mock;

/**
 * Deuxième ligne de défense derrière `N8N_DELEGABLE_TYPES` (workflows.scheduler.ts) :
 * même si un futur appelant demandait explicitement l'envoi d'une relance à n8n,
 * aucun webhook n'est déclaré pour FOLLOWUP et l'appel doit échouer bruyamment
 * plutôt que partir vers un workflow incapable d'envoyer la relance et qui ne
 * rend jamais la main (relance bloquée SCHEDULED → ré-enqueue toutes les 15 min).
 */
describe('N8nClient.dispatch', () => {
  let client: N8nClient;

  beforeEach(() => {
    jest.clearAllMocks();
    const config = {
      get: jest.fn().mockReturnValue({
        baseUrl: 'http://n8n:5678',
        webhookSecret: 'secret',
        user: 'admin',
        password: 'pw',
      }),
    } as unknown as ConfigService<AppConfig>;
    client = new N8nClient(config);
  });

  it("refuse de déléguer une relance à n8n et n'émet aucune requête", async () => {
    await expect(client.dispatch(WorkflowType.FOLLOWUP, { followUpId: 'fu-1' })).rejects.toThrow(
      /pas délégable à n8n/,
    );
    expect(mockedFetch).not.toHaveBeenCalled();
  });

  it.each([
    [WorkflowType.AUDIT, '/webhook/audit-agent'],
    [WorkflowType.MESSAGE, '/webhook/message-agent'],
  ])('dispatche %s sur %s', async (type, path) => {
    mockedFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ executionId: 'exec-1' }),
    });

    await expect(client.dispatch(type, { leadId: 'lead-1' })).resolves.toBe('exec-1');
    expect(mockedFetch).toHaveBeenCalledWith(
      `http://n8n:5678${path}`,
      expect.objectContaining({ method: 'POST' }),
    );
  });

  // Garde d'exhaustivité : un nouveau WorkflowType doit être tranché
  // explicitement — soit on lui déclare un webhook, soit on l'ajoute ici comme
  // délibérément non délégable. Sans ce test, un type ajouté sans chemin de
  // webhook ne se manifesterait qu'au premier dispatch en production.
  it('tranche explicitement le sort de chaque WorkflowType', () => {
    const NON_DELEGABLE: readonly WorkflowType[] = [WorkflowType.FOLLOWUP];
    const DELEGABLE: readonly WorkflowType[] = [WorkflowType.AUDIT, WorkflowType.MESSAGE];

    expect([...NON_DELEGABLE, ...DELEGABLE].sort()).toEqual(
      Object.values(WorkflowType).sort(),
    );
  });
});
