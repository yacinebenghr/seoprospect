# SEOProspect

AI-powered SEO prospecting engine — automated audits, message generation, pipeline tracking.

## Stack

| | |
|---|---|
| Frontend | Next.js 14 |
| Backend | NestJS |
| Database | PostgreSQL |
| Auth + Realtime | Supabase |
| AI Workflows | n8n |
| AI | Claude API |
| Email | Sendgrid |
| Deployment | Docker |

## Structure

```
seoprospect/
├── apps/
│   ├── frontend/          # Next.js 14
│   └── backend/           # NestJS
├── packages/
│   └── shared/            # Shared TypeScript types
├── n8n/
│   └── workflows/         # Importable workflow JSON files
├── infra/
│   ├── docker-compose.yml
│   └── nginx/
├── turbo.json
└── package.json
```

## Getting started

```bash
pnpm install
cp .env.example .env      # fill in your variables
docker compose -f infra/docker-compose.yml up -d
pnpm migrate
pnpm dev
```

- Frontend → http://localhost:3000
- Backend  → http://localhost:4000
- n8n      → http://localhost:5678

## Scripts

```bash
pnpm dev        # start all apps in parallel
pnpm build      # build all packages
pnpm migrate    # run SQL migrations
pnpm test       # run all tests
```

## Environment variables

See `.env.example`.
