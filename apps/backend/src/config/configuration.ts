export interface AppConfig {
  port: number;
  frontendUrl: string;
  database: {
    url: string;
  };
  jwt: {
    secret: string;
    expiresIn: string;
  };
  n8n: {
    baseUrl: string;
    webhookSecret: string;
    user: string;
    password: string;
  };
  claude: {
    apiKey: string;
  };
  pagespeed: {
    apiKey: string;
  };
  googlePlaces: {
    apiKey: string;
  };
  sendgrid: {
    apiKey: string;
    fromEmail: string;
    webhookPublicKey: string;
    inboundDomain: string;
  };
  mailgun: {
    webhookSigningKey: string;
  };
  stripe: {
    secretKey: string;
    webhookSecret: string;
    prices: {
      STARTER: string;
      PRO: string;
      AGENCY: string;
    };
  };
  supabase: {
    url: string;
    serviceRoleKey: string;
  };
  cors: {
    origin: string;
  };
  adminEmails: string[];
}

export default (): AppConfig => ({
  port: parseInt(process.env['PORT'] ?? '4000', 10),
  frontendUrl: process.env['FRONTEND_URL'] ?? process.env['CORS_ORIGIN'] ?? 'http://localhost:3000',
  database: {
    url: process.env['DATABASE_URL'] ?? 'postgresql://seoprospect:secret@localhost:5432/seoprospect',
  },
  jwt: {
    secret: process.env['JWT_SECRET'] ?? 'change-me-in-production',
    expiresIn: process.env['JWT_EXPIRES_IN'] ?? '7d',
  },
  n8n: {
    baseUrl: process.env['N8N_BASE_URL'] ?? 'http://localhost:5678',
    webhookSecret: process.env['N8N_WEBHOOK_SECRET'] ?? '',
    user: process.env['N8N_USER'] ?? 'admin',
    password: process.env['N8N_PASSWORD'] ?? '',
  },
  claude: {
    apiKey: process.env['CLAUDE_API_KEY'] ?? '',
  },
  pagespeed: {
    apiKey: process.env['PAGESPEED_API_KEY'] ?? '',
  },
  googlePlaces: {
    apiKey: process.env['GOOGLE_PLACES_API_KEY'] ?? '',
  },
  sendgrid: {
    apiKey: process.env['SENDGRID_API_KEY'] ?? '',
    fromEmail: process.env['SENDGRID_FROM_EMAIL'] ?? '',
    webhookPublicKey: process.env['SENDGRID_WEBHOOK_PUBLIC_KEY'] ?? '',
    inboundDomain: process.env['SENDGRID_INBOUND_DOMAIN'] ?? '',
  },
  mailgun: {
    webhookSigningKey: process.env['MAILGUN_WEBHOOK_SIGNING_KEY'] ?? '',
  },
  stripe: {
    secretKey: process.env['STRIPE_SECRET_KEY'] ?? '',
    webhookSecret: process.env['STRIPE_WEBHOOK_SECRET'] ?? '',
    prices: {
      STARTER: process.env['STRIPE_PRICE_STARTER'] ?? '',
      PRO: process.env['STRIPE_PRICE_PRO'] ?? '',
      AGENCY: process.env['STRIPE_PRICE_AGENCY'] ?? '',
    },
  },
  supabase: {
    url: process.env['NEXT_PUBLIC_SUPABASE_URL'] ?? '',
    serviceRoleKey: process.env['SUPABASE_SERVICE_ROLE_KEY'] ?? '',
  },
  cors: {
    origin: process.env['CORS_ORIGIN'] ?? 'http://localhost:3000',
  },
  adminEmails: (process.env['ADMIN_EMAILS'] ?? '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean),
});
