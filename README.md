# cal

A unified web calendar for all CMU academic events, live at [cmucal.com](https://cmucal.com). Deployed with [kennel](https://docs.kennel.scottylabs.org).

- `api/`: Flask API, scrapers, and course agent (the `api` service).
- `web/`: Next.js 16 frontend (the `web` service).
- `docs/`: contributor docs.

Both services are declared and built in `flake.nix`.

## Getting started

```bash
deno task dev   # the site on localhost:3000, the API on localhost:8080
```

[`docs/getting-started.md`](docs/getting-started.md) covers the one-time setup and the other commands.

## Deployment

Kennel deploys `main` to production (`cmucal.com`, `api.cmucal.com`), so a merge ships to users. Preview deployments are off because every deployment would share the one Supabase database.

## Secrets

Declared in `secretspec.toml` and stored in OpenBao. Kennel's [secrets guide](https://docs.kennel.scottylabs.org/guides/secrets/#managing-secrets) covers setting and checking them.

`web/.env.production` is the exception: `NEXT_PUBLIC_*` values are inlined at build time, before kennel resolves secrets, and are public by design.

## Known gaps

- Supabase (free tier) is still the database. `.forgejo/workflows/keepalive.yml` keeps it from pausing. Moving to kennel Postgres means rewriting the scraper and course agent writers, which use the Supabase REST client.
- Scraped course events do not skip holidays, and lecture vs recitation is guessed from the section label.
- Ruff runs a reduced rule set.
- `nix build .#api` fails on macOS (a darwin nix bug); CI builds on Linux.
