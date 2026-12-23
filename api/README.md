# Backend

See [Getting Started](../docs/getting-started.md) for setup, running, and testing.

Add a dependency with `uv add <package>`, or `uv add --optional dev <package>` if only the tests need it.

## Supabase

(ignore this unless told otherwise) IF need to get the table schema from Supabase: in the terminal, run `sqlacodegen [SUPABASE_DB_URL from env file] --outfile models.py`

- comment out the `class Base` section in `models.py`
- add `from app.services.db import Base` to the top of `models.py`
- change all capitalized class names from plural to singular. i.e. class Events --> class Event. Don't change the lowercase names in quotes.

## Database Migrations

Create a migration in this directory with:

```
secretspec run -P dev -p openbao -- uv run alembic revision --autogenerate -m "<insert your message>"
```

Apply it with `deno task migrate`. To undo the latest one, ask the tech lead, then run the command above with `alembic downgrade -1`.

## Course data

- See the scraper README's instructions on `export_soc`. `.forgejo/workflows/scrape.yml` runs it in production.

## Scraped Info

(ignore this unless told otherwise) IF need to scrape data from handshake, tartanconnect, si, peer tutoring

1. `cd scraper`
1. Run these commands:
   - `python exporters/handshake_export_to_excel.py`
   - `python exporters/tartanconnect_export_to_excel.py`
   - `python exporters/si_export_to_excel.py`
   - `python exporters/peer_tutoring_export_to_excel.py`
1. Then you can see an excel sheet exported to the base folder
