# Backend

See [Getting Started](../docs/getting-started.md) for setup, running, and testing.

Add a dependency with `uv add <package>`, or `uv add --optional dev <package>` if only the tests need it.

## Database Migrations

`app/models/models.py` has every table. Change it by hand first, then create a migration from it, in this directory, with:

```
secretspec run -P dev -p openbao -- uv run alembic revision --autogenerate -m "<insert your message>"
```

Apply it with `deno task migrate`. To undo the latest one, ask the tech lead, then run the command above with `alembic downgrade -1`.

## The database is far away

Every query is a trip of about 20 ms, so load what a page needs with joins, once. `tests/api/schedule/test_trips.py` has a highest number for the pages that people wait for. A GET runs without a transaction and cannot save anything, unless it calls `starts_to_write()` first. Nothing waits for another site with a transaction open.

## Who may see and do what

`app/utils/auth.py` has all of it. An event that is not listed is only there for people with the key in its link, see `can_open()`, so every link to an event is made by `event_path()` here and `linkIdOf()` in the web app. What others hear of can only be done so many times a day, see `app/models/limits.py`.

Who scanned the code at the door of an event has a key that is signed and not stored, see `app/models/check_in.py`.

## Scraped data

Classes, clubs and campus events are read every day, see the [scraper](scraper/README.md).

## Updates

What changes for someone, such as an event that moved or a request to manage their club, is written into `updates` by `app/services/updates.py`, in the same transaction as the change and whether email is on or not. A row only has what they knew before. `app/models/update.py` compares that with what is true now, for the app and for the email.

## Emails

`app/services/email.py` sends what is in the `emails` table: a letter for each update that nobody has seen in the app, and what is only ever an email, such as a sign-up or a reminder. It does so in production only and once all of `EMAIL_FROM`, `EMAIL_INBOX`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME` and `SMTP_PASSWORD` are there. Emails only go to people with an account. `EMAIL_INBOX` is where their answers go, and never gets one of ours. To see emails on your laptop, set `EMAIL_DIR` to a folder, and each one is written there as an `.eml` file. The weekly email is only there with `EMAIL_WEEK=on`, and until then the app does not mention it. For one of every other kind, as HTML too, set `MAIL_EXAMPLES` to a folder and run the tests of `tests/api/schedule/test_emails.py`.
