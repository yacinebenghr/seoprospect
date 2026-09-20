import { ConfigService } from '@nestjs/config';
import { AppConfig } from '@/config/configuration';
import { PUBLIC_ROUTES, buildPublicUrl, frontendBaseUrl } from './public-url.util';

/**
 * Cet utilitaire compose des URLs qui partent dans des emails — un lien de
 * réinitialisation de mot de passe, un rapport d'audit partagé, une
 * désinscription. Une fois l'email parti, le lien n'est plus corrigeable : il
 * est dans une boîte qu'on ne contrôle pas. D'où des tests sur une fonction
 * qui tient en trois lignes.
 */
describe('public-url.util', () => {
  const withConfig = (frontendUrl?: string): ConfigService<AppConfig> =>
    ({ get: jest.fn(() => frontendUrl) }) as unknown as ConfigService<AppConfig>;

  describe('frontendBaseUrl', () => {
    it('rend la base configurée telle quelle', () => {
      expect(frontendBaseUrl(withConfig('https://app.seoprospect.fr'))).toBe(
        'https://app.seoprospect.fr',
      );
    });

    it('retire le slash final', () => {
      expect(frontendBaseUrl(withConfig('https://app.seoprospect.fr/'))).toBe(
        'https://app.seoprospect.fr',
      );
    });

    it('retire plusieurs slashs finaux', () => {
      expect(frontendBaseUrl(withConfig('https://app.seoprospect.fr///'))).toBe(
        'https://app.seoprospect.fr',
      );
    });

    it('retombe sur localhost quand la configuration est absente', () => {
      // Repli de développement : sans lui, un `.env` incomplet produirait des
      // liens `undefined/unsubscribe/...` au lieu d'échouer bruyamment.
      expect(frontendBaseUrl(withConfig(undefined))).toBe('http://localhost:3000');
    });

    it('conserve un préfixe de chemin (déploiement sous sous-répertoire)', () => {
      expect(frontendBaseUrl(withConfig('https://agence-x.fr/prospection'))).toBe(
        'https://agence-x.fr/prospection',
      );
    });
  });

  describe('buildPublicUrl', () => {
    const config = withConfig('https://app.seoprospect.fr');

    it('concatène base et chemin', () => {
      expect(buildPublicUrl(config, '/confidentialite')).toBe(
        'https://app.seoprospect.fr/confidentialite',
      );
    });

    it('tolère un chemin sans slash initial', () => {
      expect(buildPublicUrl(config, 'confidentialite')).toBe(
        'https://app.seoprospect.fr/confidentialite',
      );
    });

    it('ne produit jamais de double slash, quelle que soit la combinaison', () => {
      for (const base of ['https://app.seoprospect.fr', 'https://app.seoprospect.fr/']) {
        for (const path of ['/cgv', 'cgv']) {
          expect(buildPublicUrl(withConfig(base), path)).toBe('https://app.seoprospect.fr/cgv');
        }
      }
    });

    it('préserve une chaîne de requête', () => {
      expect(buildPublicUrl(config, '/reset-password?token=abc')).toBe(
        'https://app.seoprospect.fr/reset-password?token=abc',
      );
    });
  });

  describe('PUBLIC_ROUTES', () => {
    it('pointe sur les routes réellement servies par le frontend', () => {
      // Ces deux chemins doivent exister sous `app/(legal)/` côté frontend.
      // Le test ne peut pas le vérifier depuis le backend ; il fige au moins
      // les valeurs, pour qu'un renommage à l'aveugle fasse du bruit ici.
      expect(PUBLIC_ROUTES.privacyPolicy).toBe('/confidentialite');
      expect(PUBLIC_ROUTES.terms).toBe('/cgv');
    });

    it('commence chaque route par un slash', () => {
      for (const route of Object.values(PUBLIC_ROUTES)) {
        expect(route.startsWith('/')).toBe(true);
      }
    });
  });
});
