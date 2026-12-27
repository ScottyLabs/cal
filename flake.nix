{
  description = "CMU Cal - a unified web calendar for all CMU academic events";

  nixConfig = {
    extra-substituters = [ "https://scottylabs.cachix.org" ];
    extra-trusted-public-keys = [
      "scottylabs.cachix.org-1:hajjEX5SLi/Y7yYloiXTt2IOr3towcTGRhMh1vu6Tjg="
    ];
  };

  inputs = {
    scottylabs.url = "git+https://git.cmu.dev/ScottyLabs/kennel";
    nixpkgs.follows = "scottylabs/nixpkgs";
    flake-parts.follows = "scottylabs/flake-parts";
  };

  outputs =
    inputs:
    inputs.flake-parts.lib.mkFlake { inherit inputs; } {
      imports = [ inputs.scottylabs.flakeModules.default ];
      systems = [
        "x86_64-linux"
        "aarch64-linux"
        "aarch64-darwin"
      ];

      perSystem =
        {
          pkgs,
          lib,
          helpers,
          ...
        }:
        let
          node = pkgs.nodejs_22;
        in
        {
          scottylabs = {
            project.name = "cal";

            python = {
              enable = true;
              dir = "api";
            };

            # the hooks check runs the tests against a migrated copy
            postgres.enable = true;
            hooksCheck.setup = lib.mkMerge [
              # initdb takes the encoding from here, and the search needs the UTF-8 that production has
              (lib.mkBefore ''
                export LC_ALL=C.UTF-8
              '')
              (lib.mkAfter ''
                export SUPABASE_DB_URL="$DATABASE_URL"
                (cd api && APP_ENV=development alembic upgrade head)
              '')
            ];

            ricochet = {
              enable = true;
              appUrl = "http://localhost:3000";
            };

            deno = {
              enable = true;
              react.enable = true;
              dirs = [ "web" ];
            };

            # every deployment would share the one Supabase database
            previewDeployments = false;
          };

          # scraper fixtures are saved copies of real (malformed) pages
          treefmt.settings.global.excludes = [
            "api/tests/scraper/fixtures/*"
            # these are templates, and a line break in one can end up in an email
            "api/app/emails/*.html"
          ];

          pre-commit.settings.hooks = {
            deno-test.enable = lib.mkForce false;
            oxlint.settings = {
              # `deno check` covers the scripts, and knows the types of Deno
              ignorePattern = [ "scripts/**" ];
              allow = [
                # for the React Compiler, which the website does not use
                "capitalized-calls"
                "exhaustive-effect-dependencies"
                "globals"
                "immutability"
                "memo-dependencies"
                "preserve-manual-memoization"
                "purity"
                "refs"
                "set-state-in-effect"
                "use-memo"
                # lists and search boxes that handle the keyboard on the element around them
                "anchor-has-content"
                "click-events-have-key-events"
                "no-autofocus"
                "no-noninteractive-element-interactions"
                "no-noninteractive-element-to-interactive-role"
                "prefer-tag-over-role"
                # style
                "consistent-function-scoping"
                "consistent-return"
                "jsx-no-constructed-context-values"
                "max-lines"
                "max-lines-per-function"
                "no-array-callback-reference"
                "no-array-index-key"
                "no-array-reverse"
                "no-array-sort"
                "no-await-in-loop"
                "no-confusing-void-expression"
                "no-deprecated"
                "no-inline-comments"
                "no-map-spread"
                "no-misused-spread"
                "no-new-array"
                "no-promise-executor-return"
                "no-shadow"
                "no-underscore-dangle"
                "no-unescaped-entities"
                "no-unnecessary-type-conversion"
                "no-unnecessary-type-parameters"
                "no-unsafe-type-assertion"
                "no-useless-undefined"
                "prefer-nullish-coalescing"
                "prefer-number-coercion"
                "require-await"
                "require-unicode-regexp"
                "strict-boolean-expressions"
                "strict-void-return"
                "unbound-method"
              ];
            };
            # the dev shell exports the shared dev database as SUPABASE_DB_URL, so point the tests at the local one instead (`pitchfork start postgres-setup`)
            pytest.entry = lib.mkForce (
              lib.getExe (
                pkgs.writeShellApplication {
                  name = "pytest-local-db";
                  text = ''
                    export SUPABASE_DB_URL="''${DATABASE_URL:?no local database; run pitchfork start postgres-setup}"
                    cd api
                    if ! alembic upgrade head >/dev/null 2>&1; then
                      echo "pytest: local database unreachable; run pitchfork start postgres-setup" >&2
                      exit 1
                    fi
                    rc=0
                    python -m pytest "$@" || rc=$?
                    [ "$rc" -eq 5 ] && exit 0
                    exit "$rc"
                  '';
                }
              )
            );
            vitest = {
              enable = true;
              name = "vitest";
              entry = "deno task --cwd web test --run";
              files = "^web/.*\\.(ts|tsx|js|jsx|mts|cjs|mjs)$";
              pass_filenames = false;
              language = "system";
            };
          };

          # the venv has a console script for every dependency
          services.api = {
            package = lib.addMetaAttrs { mainProgram = "api"; } (helpers.buildPythonService { src = ./api; });
            customDomain = "api.cmucal.com";
          };

          services.web = {
            package =
              (helpers.buildDenoTask {
                src = ./web;
                pname = "cal-web";
                output = ".";
              }).overrideAttrs
                (old: {
                  nativeBuildInputs = old.nativeBuildInputs ++ [ pkgs.makeWrapper ];

                  env = {
                    NEXT_TELEMETRY_DISABLED = "1";
                    # next.config.js validates src/env.js at build time, and the deployed values come from web/.env.production
                    SKIP_ENV_VALIDATION = "1";
                  };

                  # the deploy host exports its own HOSTNAME, which the standalone server would bind to
                  installPhase = ''
                    runHook preInstall

                    mkdir -p $out/share/cal-web/.next
                    cp -r .next/standalone/. $out/share/cal-web/
                    cp -r .next/static $out/share/cal-web/.next/static
                    cp -r public $out/share/cal-web/public

                    chmod -R u+w $out/share/cal-web
                    find $out/share/cal-web/node_modules -name '*musl*' -prune -exec rm -rf {} +
                    autoPatchelf $out/share/cal-web/node_modules

                    makeWrapper ${node}/bin/node $out/bin/web \
                      --add-flags "$out/share/cal-web/server.js" \
                      --set HOSTNAME "0.0.0.0" \
                      --chdir "$out/share/cal-web"

                    runHook postInstall
                  '';

                  meta.mainProgram = "web";
                });
            customDomain = "cmucal.com";
          };

          # forwards the retired domain to cmucal.com, keeping the path
          sites.redirect = {
            package = pkgs.runCommand "cal-redirect" { } ''
              mkdir -p $out
              cp ${./redirect/index.html} $out/index.html
            '';
            spa = true;
            customDomain = "cal.scottylabs.org";
          };
        };
    };
}
