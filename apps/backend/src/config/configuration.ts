export interface AppConfig {
  port: number;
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
  sendgrid: {
    apiKey: string;
    fromEmail: string;
    webhookPublicKey: string;
    inboundDomain: string;
  };
  supabase: {
    serviceRoleKey: string;
  };
  cors: {
    origin: string;
  };
}

export default (): AppConfig => ({
  port: parseInt(process.env['PORT'] ?? '4000', 10),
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
  sendgrid: {
    apiKey: process.env['SENDGRID_API_KEY'] ?? '',
    fromEmail: process.env['SENDGRID_FROM_EMAIL'] ?? '',
    webhookPublicKey: process.env['SENDGRID_WEBHOOK_PUBLIC_KEY'] ?? '',
    inboundDomain: process.env['SENDGRID_INBOUND_DOMAIN'] ?? '',
  },
  supabase: {
    serviceRoleKey: process.env['SUPABASE_SERVICE_ROLE_KEY'] ?? '',
  },
  cors: {
    origin: process.env['CORS_ORIGIN'] ?? 'http://localhost:3000',
  },
});
