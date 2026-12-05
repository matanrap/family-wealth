# FAMILY WEALTH

A private family-wealth dashboard for one household. Hebrew-only and RTL, dark mode by default.
Built with Next.js 15, TypeScript, Tailwind v4, Motion, ECharts, Supabase and Vercel.

- **Demo mode** works without any keys: run `npm run dev`, open the app and click "מצב הדגמה".
  It uses simulated data and never touches the database.
- **Setup (Hebrew, for a non-programmer):** [docs/SETUP_HE.md](docs/SETUP_HE.md)
- **Docs:**
  - Financial rules: [docs/FINANCIAL_LOGIC.md](docs/FINANCIAL_LOGIC.md)
  - Data model: [docs/DATA_MODEL.md](docs/DATA_MODEL.md)
  - Roadmap: [docs/ROADMAP.md](docs/ROADMAP.md)
  - Codebase guide: [CLAUDE.md](CLAUDE.md)

```bash
npm install
npm run dev          # http://localhost:3000
npm test             # unit tests (financial engine + market layer)
npm run verify:sql   # migrations + RLS checks in PGlite
npm run build && npm run e2e
```

Secrets (`SUPABASE_SERVICE_ROLE_KEY`, `TWELVE_DATA_API_KEY`, `CRON_SECRET`) belong only in the
hosting environment. See `.env.example`. Never commit `.env`.
