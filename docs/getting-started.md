# Getting Started

Run CMU Cal on your laptop. After a one-time setup, everything is one command: `deno task dev`.

## One-time setup

1. **Get access.** [Sign up on git.cmu.dev](https://git.cmu.dev/user/sign_up), add an SSH key, and [join the CMU Cal team through governance](https://git.cmu.dev/ScottyLabs/governance#joining-a-team).

1. **Install the tools.**

   macOS, or Linux and WSL with [Homebrew](https://brew.sh):

   ```bash
   brew install deno uv openbao secretspec
   ```

   Windows, in PowerShell (not as administrator). The first two lines install [Scoop](https://scoop.sh), a package manager like Homebrew, so skip them if you have it:

   ```powershell
   Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser
   irm get.scoop.sh | iex
   scoop install git deno uv openbao secretspec
   ```

   Open a new terminal afterwards so it finds the new commands.

1. **Clone the repository.**

   ```bash
   git clone git@git.cmu.dev:ScottyLabs/cal.git
   cd cal
   ```

## Commands

Run these from the repository root. They are the same on macOS, Linux and Windows.

| Command | What it does |
| -- | -- |
| `deno task dev` | Runs the site and the API. Ctrl-C stops both. |
| `deno task test` | Runs the tests. The ones that need a database are skipped, and CI runs them. |
| `deno task format` | Formats the code. Run it before you commit. |
| `deno task migrate` | Updates the dev database when a pull request adds a migration. |

The first `deno task dev` opens a browser to log in with your CMU account, then installs the dependencies, which takes a minute or two. Later runs start in seconds. The site is at http://localhost:3000 and reloads as you edit.

**Signing in:** ScottyLabs sign-in is down, so for now the site offers two made-up accounts instead, a student and a site admin. Everyone shares them. `deno task dev --keycloak` uses the real sign-in.

If you know npm, Deno works the same way: `npm run dev` is `deno task dev`, and `npm install <package>` is `deno add npm:<package>` in `web/`. For Python, run `uv add <package>` in `api/`.

## Making a change

```bash
git switch main
git pull
git switch -c my-change
# edit, then
deno task format
deno task test
git add -A
git commit -m "fix: say what changed"
git push -u origin my-change
```

Then open a pull request from the link that `git push` prints. Start commit messages with a type such as `feat:`, `fix:` or `docs:`. Merging to `main` deploys to [cmucal.com](https://cmucal.com).

Everyone shares one dev database, so ask the tech lead before undoing a migration, and never point a local checkout at production.

## Without OpenBao

If you are not on the team in governance yet, or the login fails because ScottyLabs sign-in is down, ask the tech lead for a `.env` file and put it in the repository root. `deno task dev` then skips the login and uses that file, so you only need Deno and uv. Never commit it.

## Troubleshooting

| Symptom | Fix |
| -- | -- |
| Login works, but secretspec reports permission denied | Governance has not added you to the CMU Cal team yet. |
| Pages load, but data never does | Some CMU networks block outbound Postgres. Try CMU-SECURE, eduroam, or a hotspot. |
| Connect Google Calendar ends on a Google `redirect_uri_mismatch` page | Google only returns to registered addresses. The Google OAuth client must list `http://localhost:8080/api/google/oauth/callback`, and `GOOGLE_REDIRECT_URI` must be set to it. |
| `bao is not installed`, or the same for another tool | Open a new terminal. If it still happens, repeat the install step. |
| `Port 8090 is in use` | Another `deno task dev` is still running. Stop it first. |

## Nix (optional)

CI and deployment use Nix, but you do not need it to work on CMU Cal. With it, `nix develop` provides every tool above plus the git hooks CI runs. To run them all, start a local database with `pitchfork start postgres-setup`, then run `prek run --all-files`. Kennel's [local development guide](https://docs.kennel.scottylabs.org/guides/local-development/) covers installing it.
