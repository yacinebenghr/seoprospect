'use client';

/**
 * Error boundary global (App Router) — dernier filet : attrape les erreurs du
 * layout racine lui-même. Doit rendre ses propres <html>/<body> (le layout
 * racine est hors-jeu à ce stade) et ne dépendre d'aucun composant du design
 * system. Styles inline volontairement (globals.css peut ne pas être chargé).
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="fr">
      <body style={{ margin: 0, fontFamily: 'system-ui, sans-serif', background: '#f9fafb' }}>
        <div
          style={{
            minHeight: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
          }}
        >
          <div
            style={{
              maxWidth: '28rem',
              width: '100%',
              background: '#fff',
              border: '1px solid #fecaca',
              borderRadius: '12px',
              padding: '32px',
              textAlign: 'center',
            }}
          >
            <p style={{ fontWeight: 600, color: '#111827', margin: 0 }}>
              Une erreur inattendue est survenue
            </p>
            <p style={{ fontSize: '14px', color: '#6b7280', marginTop: '8px' }}>
              L'application n'a pas pu se charger. Réessayez ou rechargez la page.
            </p>
            {error?.digest && (
              <p style={{ fontSize: '10px', color: '#9ca3af', marginTop: '8px' }}>
                Réf. erreur : {error.digest}
              </p>
            )}
            <button
              type="button"
              onClick={() => reset()}
              style={{
                marginTop: '20px',
                padding: '8px 16px',
                fontSize: '14px',
                fontWeight: 500,
                color: '#fff',
                background: '#2563eb',
                border: 'none',
                borderRadius: '6px',
                cursor: 'pointer',
              }}
            >
              Réessayer
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
