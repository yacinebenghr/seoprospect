import {
  DEFAULT_MESSAGE_SUBJECT,
  InvalidClaudeOutputError,
  MAX_TOKEN_BUDGET,
  extractJsonObject,
  normalizeAuditResult,
  normalizeMessageResult,
  retryTokenBudget,
} from './claude-output.parser';

/**
 * Ces tests couvrent la logique métier critique de l'audit : ce que Claude
 * renvoie est du texte libre non garanti, et c'est la seule barrière entre le
 * modèle et ce qui est persisté puis montré au prospect dans le rapport public.
 */
describe('extractJsonObject', () => {
  it('parse un objet JSON nu', () => {
    expect(extractJsonObject('{"seoScore": 72}')).toEqual({ seoScore: 72 });
  });

  it('tolère les fences markdown ```json que Claude ajoute souvent', () => {
    expect(extractJsonObject('```json\n{"seoScore": 72}\n```')).toEqual({ seoScore: 72 });
  });

  it('tolère du texte parasite avant et après l’objet', () => {
    const raw = 'Voici votre audit :\n{"seoScore": 41}\nBonne journée !';
    expect(extractJsonObject(raw)).toEqual({ seoScore: 41 });
  });

  it('extrait correctement un objet contenant des accolades imbriquées', () => {
    const raw = 'blabla {"a": {"b": 1}, "c": [{"d": 2}]} fin';
    expect(extractJsonObject(raw)).toEqual({ a: { b: 1 }, c: [{ d: 2 }] });
  });

  it('renvoie null sur une réponse vide, non-JSON, ou non-objet', () => {
    expect(extractJsonObject('')).toBeNull();
    expect(extractJsonObject('   ')).toBeNull();
    expect(extractJsonObject('Je ne peux pas analyser ce site.')).toBeNull();
    expect(extractJsonObject('[1, 2, 3]')).toBeNull();
    expect(extractJsonObject('"une chaîne"')).toBeNull();
    expect(extractJsonObject(null as unknown as string)).toBeNull();
  });
});

describe('retryTokenBudget', () => {
  it('utilise le budget de base à la première tentative', () => {
    expect(retryTokenBudget(4000, 0)).toBe(4000);
  });

  it('double le budget à chaque nouvelle tentative — sinon un retry après troncature échoue à l’identique', () => {
    expect(retryTokenBudget(3000, 1)).toBe(6000);
    expect(retryTokenBudget(1000, 2)).toBe(4000);
  });

  it('ne dépasse jamais le plafond dur', () => {
    expect(retryTokenBudget(4000, 5)).toBe(MAX_TOKEN_BUDGET);
    expect(retryTokenBudget(MAX_TOKEN_BUDGET + 1000, 0)).toBe(MAX_TOKEN_BUDGET);
  });

  it('traite un compteur de tentatives absurde comme une première tentative', () => {
    expect(retryTokenBudget(4000, -3)).toBe(4000);
    expect(retryTokenBudget(4000, NaN)).toBe(4000);
    expect(retryTokenBudget(4000, 1.9)).toBe(8000);
  });
});

describe('normalizeAuditResult', () => {
  const validPayload = {
    seoScore: 64,
    issues: [
      {
        category: 'Performance',
        severity: 'critical',
        title: 'LCP trop lent',
        description: 'Le rendu principal dépasse 4s.',
        recommendation: 'Optimiser les images.',
      },
    ],
    quickWins: [
      { title: 'Compresser les images', impact: 'high', effort: 'easy', description: 'WebP.' },
    ],
    salesAngle: 'Votre site perd des visiteurs.',
    summary: 'Résumé exécutif.',
  };

  it('normalise une réponse conforme sans la dénaturer', () => {
    const result = normalizeAuditResult(validPayload, 50);
    expect(result.seoScore).toBe(64);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0].severity).toBe('critical');
    expect(result.quickWins[0].impact).toBe('high');
    expect(result.salesAngle).toBe('Votre site perd des visiteurs.');
    expect(result.summary).toBe('Résumé exécutif.');
  });

  describe('score', () => {
    it('accepte un score renvoyé sous forme de chaîne', () => {
      expect(normalizeAuditResult({ ...validPayload, seoScore: '72' }, 0).seoScore).toBe(72);
    });

    it('arrondit un score décimal', () => {
      expect(normalizeAuditResult({ ...validPayload, seoScore: 72.6 }, 0).seoScore).toBe(73);
    });

    it('borne un score hors limites (contrainte CHECK seo_score 0..100)', () => {
      expect(normalizeAuditResult({ ...validPayload, seoScore: 105 }, 0).seoScore).toBe(100);
      expect(normalizeAuditResult({ ...validPayload, seoScore: -10 }, 0).seoScore).toBe(0);
    });

    it('retombe sur le score PageSpeed quand Claude n’en fournit pas', () => {
      expect(normalizeAuditResult({ ...validPayload, seoScore: null }, 55).seoScore).toBe(55);
      expect(normalizeAuditResult({ ...validPayload, seoScore: 'N/A' }, 55).seoScore).toBe(55);
    });

    it('ne prend pas un PageSpeed à 0 pour une mesure (API en échec)', () => {
      expect(normalizeAuditResult({ ...validPayload, seoScore: undefined }, 0).seoScore).toBeNull();
    });

    it('conserve un vrai 0 renvoyé par Claude', () => {
      expect(normalizeAuditResult({ ...validPayload, seoScore: 0 }, 40).seoScore).toBe(0);
    });
  });

  describe('issues et quickWins', () => {
    it('ignore les entrées non-objet ou sans titre', () => {
      const result = normalizeAuditResult(
        { ...validPayload, issues: ['texte', null, {}, { title: '  ' }, { title: 'Valide' }] },
        0,
      );
      expect(result.issues).toHaveLength(1);
      expect(result.issues[0].title).toBe('Valide');
    });

    it('remplace une severity/category inconnue par une valeur sûre', () => {
      const result = normalizeAuditResult(
        { ...validPayload, issues: [{ title: 'X', severity: 'catastrophique', category: 'SEO' }] },
        0,
      );
      expect(result.issues[0].severity).toBe('info');
      expect(result.issues[0].category).toBe('Technical');
      expect(result.issues[0].description).toBe('');
    });

    it('accepte les enums avec une casse différente', () => {
      const result = normalizeAuditResult(
        {
          ...validPayload,
          issues: [{ title: 'X', severity: 'CRITICAL', category: 'performance' }],
          quickWins: [{ title: 'Y', impact: 'High', effort: 'EASY' }],
        },
        0,
      );
      expect(result.issues[0].severity).toBe('critical');
      expect(result.issues[0].category).toBe('Performance');
      expect(result.quickWins[0].impact).toBe('high');
      expect(result.quickWins[0].effort).toBe('easy');
    });

    it('borne le nombre d’entrées persistées en JSONB', () => {
      const many = Array.from({ length: 60 }, (_, i) => ({ title: `Issue ${i}` }));
      expect(normalizeAuditResult({ ...validPayload, issues: many }, 0).issues).toHaveLength(25);
    });

    it('traite une liste absente ou non-tableau comme vide', () => {
      const result = normalizeAuditResult(
        { ...validPayload, issues: 'aucun', quickWins: undefined },
        0,
      );
      expect(result.issues).toEqual([]);
      expect(result.quickWins).toEqual([]);
    });
  });

  describe('réponses inexploitables', () => {
    it('lève si aucun objet JSON n’a pu être extrait', () => {
      expect(() => normalizeAuditResult(null, 50)).toThrow(InvalidClaudeOutputError);
    });

    it('lève plutôt que de persister un audit vide marqué DONE', () => {
      expect(() => normalizeAuditResult({}, 0)).toThrow(InvalidClaudeOutputError);
    });

    it('n’est pas considérée vide s’il reste un score PageSpeed exploitable', () => {
      expect(normalizeAuditResult({}, 62).seoScore).toBe(62);
    });

    it('n’est pas considérée vide s’il reste un résumé', () => {
      expect(normalizeAuditResult({ summary: 'Résumé.' }, 0).summary).toBe('Résumé.');
    });
  });

  it('normalise les champs texte vides en null (colonnes nullable)', () => {
    const result = normalizeAuditResult({ ...validPayload, salesAngle: '   ', summary: 42 }, 0);
    expect(result.salesAngle).toBeNull();
    expect(result.summary).toBeNull();
  });
});

describe('normalizeMessageResult', () => {
  const validPayload = {
    subject: 'Audit SEO de votre site',
    firstMessage: 'Bonjour, j’ai analysé votre site...',
    followUp1: 'Relance 1',
    followUp2: 'Relance 2',
    finalFollowUp: 'Dernière relance',
  };

  it('normalise une séquence conforme', () => {
    expect(normalizeMessageResult(validPayload)).toEqual({
      subject: 'Audit SEO de votre site',
      firstMessage: 'Bonjour, j’ai analysé votre site...',
      followUp1: 'Relance 1',
      followUp2: 'Relance 2',
      finalFollowUp: 'Dernière relance',
    });
  });

  it('applique un objet par défaut si le sujet manque', () => {
    const result = normalizeMessageResult({ ...validPayload, subject: '  ' });
    expect(result.subject).toBe(DEFAULT_MESSAGE_SUBJECT);
  });

  it('tolère des relances manquantes (processFollowUp saute les corps vides)', () => {
    const result = normalizeMessageResult({ firstMessage: 'Bonjour' });
    expect(result.followUp1).toBe('');
    expect(result.followUp2).toBe('');
    expect(result.finalFollowUp).toBe('');
  });

  it('lève si le premier email est vide — jamais d’envoi au prospect sans contenu', () => {
    expect(() => normalizeMessageResult({ ...validPayload, firstMessage: '' })).toThrow(
      InvalidClaudeOutputError,
    );
    expect(() => normalizeMessageResult({ ...validPayload, firstMessage: '   ' })).toThrow(
      InvalidClaudeOutputError,
    );
    expect(() => normalizeMessageResult({ ...validPayload, firstMessage: 123 })).toThrow(
      InvalidClaudeOutputError,
    );
  });

  it('lève si aucun objet JSON n’a pu être extrait', () => {
    expect(() => normalizeMessageResult(null)).toThrow(InvalidClaudeOutputError);
  });
});
