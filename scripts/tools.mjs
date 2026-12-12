import { readFileSync, writeFileSync } from "node:fs";
import { parse, stringify } from "yaml";
import { execFileSync } from "node:child_process";
const tools = parse(readFileSync("catalog/tools.yaml", "utf8")).slice(0, 1);
const sources = {};
for (const line of `GitHub|cli/cli|gh|gh
Git|git/git|git|git
Filesystem|modelcontextprotocol/servers|mcp-server-filesystem|@modelcontextprotocol/server-filesystem
Playwright|microsoft/playwright-mcp|playwright-mcp|@playwright/mcp
agent-browser|vercel-labs/agent-browser|agent-browser|agent-browser
Brave Search|brave/brave-search-mcp-server|brave-search-mcp-server|@brave/brave-search-mcp-server|key
Exa|exa-labs/exa-mcp-server|exa-mcp-server|exa-mcp-server|key
Supabase|supabase/cli|supabase|supabase/tap/supabase|account
Postgres|postgres/postgres|psql|libpq
MongoDB|mongodb-js/mongodb-mcp-server|mongodb-mcp-server|mongodb-mcp-server
Neon|neondatabase/neonctl|neonctl|neonctl|account
Firebase|firebase/firebase-tools|firebase|firebase-tools|account
Vercel|vercel/vercel|vercel|vercel|account
Cloudflare|cloudflare/workers-sdk|wrangler|wrangler|account
AWS|aws/aws-cli|aws|awscli|account
Netlify|netlify/cli|netlify|netlify-cli|account
Docker|docker/cli|docker|docker
Terraform|hashicorp/terraform|terraform|hashicorp/tap/terraform
Kubernetes|kubernetes/kubernetes|kubectl|kubernetes-cli
shadcn|shadcn-ui/ui|shadcn|shadcn
Datadog|DataDog/datadog-ci|datadog-ci|@datadog/datadog-ci|key
PostHog|PostHog/posthog-js|posthog-cli|@posthog/cli|key
Stripe|stripe/stripe-cli|stripe|stripe/stripe-cli/stripe|account
Snyk|snyk/cli|snyk|snyk|account
Semgrep|semgrep/semgrep|semgrep|semgrep
Hugging Face|huggingface/huggingface_hub|hf|huggingface-cli
Context7|upstash/context7|context7-mcp|@upstash/context7-mcp
Sentry|getsentry/sentry-cli|sentry-cli|@sentry/cli|account
Notion|makenotion/notion-mcp-server|notion-mcp-server|@notionhq/notion-mcp-server|key
Slack|slackapi/slack-cli|slack|slack-cli|account
Redis|redis/redis|redis-cli|redis
MySQL|mysql/mysql-server|mysql|mysql-client
Azure|Azure/azure-cli|az|azure-cli|account
Railway|railwayapp/cli|railway|@railway/cli|account
Cypress|cypress-io/cypress|cypress|cypress
Expo|expo/expo|expo|expo
Auth0|auth0/auth0-cli|auth0|auth0/auth0-cli/auth0|account
Sanity|sanity-io/sanity|sanity|sanity|account
Contentful|contentful/contentful-cli|contentful|contentful-cli|account
Gitleaks|gitleaks/gitleaks|gitleaks|gitleaks
Helm|helm/helm|helm|helm
Podman|containers/podman|podman|podman
Ansible|ansible/ansible|ansible|ansible
OpenTofu|opentofu/opentofu|tofu|opentofu
Pulumi|pulumi/pulumi|pulumi|pulumi
Minikube|kubernetes/minikube|minikube|minikube
Kind|kubernetes-sigs/kind|kind|kind
Kustomize|kubernetes-sigs/kustomize|kustomize|kustomize
Argo CD|argoproj/argo-cd|argocd|argocd
Flux|fluxcd/flux2|flux|fluxcd/tap/flux
jq|jqlang/jq|jq|jq
yq|mikefarah/yq|yq|yq
ripgrep|BurntSushi/ripgrep|rg|ripgrep
fd|sharkdp/fd|fd|fd
bat|sharkdp/bat|bat|bat
fzf|junegunn/fzf|fzf|fzf
ShellCheck|koalaman/shellcheck|shellcheck|shellcheck
Prettier|prettier/prettier|prettier|prettier
ESLint|eslint/eslint|eslint|eslint
Biome|biomejs/biome|biome|@biomejs/biome
Ruff|astral-sh/ruff|ruff|ruff
uv|astral-sh/uv|uv|uv
Poetry|python-poetry/poetry|poetry|poetry
pnpm|pnpm/pnpm|pnpm|pnpm
Deno|denoland/deno|deno|deno
Bun|oven-sh/bun|bun|bun
Vitest|vitest-dev/vitest|vitest|vitest
Jest|jestjs/jest|jest|jest
TypeScript|microsoft/TypeScript|tsc|typescript
Vite|vitejs/vite|vite|vite
Astro|withastro/astro|astro|astro
Prisma|prisma/prisma|prisma|prisma
Drizzle|drizzle-team/drizzle-orm|drizzle-kit|drizzle-kit
SQLite|sqlite/sqlite|sqlite3|sqlite
DuckDB|duckdb/duckdb|duckdb|duckdb
Hugo|gohugoio/hugo|hugo|hugo
Pandoc|jgm/pandoc|pandoc|pandoc
FFmpeg|FFmpeg/FFmpeg|ffmpeg|ffmpeg
ImageMagick|ImageMagick/ImageMagick|magick|imagemagick
Caddy|caddyserver/caddy|caddy|caddy
Nginx|nginx/nginx|nginx|nginx
Doppler|DopplerHQ/cli|doppler|dopplerhq/cli/doppler|account
Fly.io|superfly/flyctl|flyctl|flyctl|account
Heroku|heroku/cli|heroku|heroku|account
Mailpit|axllent/mailpit|mailpit|mailpit
GitLab|gitlabhq/gitlabhq|glab|glab|account
Gitea|go-gitea/gitea|gitea|gitea
Grafana|grafana/grafana|grafana|grafana
Prometheus|prometheus/prometheus|prometheus|prometheus
Loki|grafana/loki|loki|loki
Zig|ziglang/zig|zig|zig
Go|golang/go|go|go
Rustup|rust-lang/rustup|rustup|rustup
Ruby|ruby/ruby|ruby|ruby
PHP|php/php-src|php|php
Composer|composer/composer|composer|composer
Gradle|gradle/gradle|gradle|gradle
Maven|apache/maven|mvn|maven
HTTPie|httpie/cli|http|httpie
curl|curl/curl|curl|curl
tmux|tmux/tmux|tmux|tmux
Neovim|neovim/neovim|nvim|neovim
Vim|vim/vim|vim|vim
Fish|fish-shell/fish-shell|fish|fish
Zoxide|ajeetdsouza/zoxide|zoxide|zoxide
Starship|starship/starship|starship|starship
Difftastic|Wilfred/difftastic|difft|difftastic
Delta|dandavison/delta|delta|git-delta
LazyGit|jesseduffield/lazygit|lazygit|lazygit
GitHub CLI|cli/cli|gh|gh
Watchexec|watchexec/watchexec|watchexec|watchexec
Hyperfine|sharkdp/hyperfine|hyperfine|hyperfine
Just|casey/just|just|just
Task|go-task/task|task|go-task
Mise|jdx/mise|mise|mise
Zellij|zellij-org/zellij|zellij|zellij
Tokei|XAMPPRocky/tokei|tokei|tokei
Dust|bootandy/dust|dust|dust
Duf|muesli/duf|duf|duf
Btop|aristocratos/btop|btop|btop
K9s|derailed/k9s|k9s|k9s
Colima|abiosoft/colima|colima|colima
Lima|lima-vm/lima|limactl|lima
CMake|Kitware/CMake|cmake|cmake
Ninja|ninja-build/ninja|ninja|ninja
Meson|mesonbuild/meson|meson|meson
Bazelisk|bazelbuild/bazelisk|bazelisk|bazelisk
OpenSSL|openssl/openssl|openssl|openssl@3
Cobra|spf13/cobra-cli|cobra-cli|cobra-cli
GolangCI-Lint|golangci/golangci-lint|golangci-lint|golangci-lint
Goreleaser|goreleaser/goreleaser|goreleaser|goreleaser
Buf|bufbuild/buf|buf|buf
Protocol Buffers|protocolbuffers/protobuf|protoc|protobuf
Graphviz|rossbar/graphviz|dot|graphviz
Lighthouse|GoogleChrome/lighthouse|lighthouse|lighthouse
Storybook|storybookjs/storybook|storybook|storybook
Rollup|rollup/rollup|rollup|rollup
Parcel|parcel-bundler/parcel|parcel|parcel
Webpack|webpack/webpack|webpack|webpack
Turbo|vercel/turborepo|turbo|turbo
Nx|nrwl/nx|nx|nx
Next.js|vercel/next.js|next|next
Nuxt|nuxt/nuxt|nuxt|nuxt
Angular CLI|angular/angular-cli|ng|@angular/cli
Tailwind CSS|tailwindlabs/tailwindcss|tailwindcss|@tailwindcss/cli
Sass|sass/dart-sass|sass|sass
Stylelint|stylelint/stylelint|stylelint|stylelint
Knip|webpro-nl/knip|knip|knip
TypeDoc|TypeStrong/typedoc|typedoc|typedoc
Mocha|mochajs/mocha|mocha|mocha
AVA|avajs/ava|ava|ava
tsx|privatenumber/tsx|tsx|tsx
esbuild|evanw/esbuild|esbuild|esbuild
Oxc|oxc-project/oxc|oxlint|oxlint
`
  .trim()
  .split("\n")) {
  const [name, repo, exe, pkg, access] = line.split("|");
  if (tools.some((t) => t.id === exe.toLowerCase())) continue;
  try {
    const api = (path, q) =>
      JSON.parse(
        execFileSync("gh", ["api", "repos/" + repo + path, "--jq", q], {
          encoding: "utf8",
          stdio: ["ignore", "pipe", "ignore"],
        }),
      );
    const m = api(
      "",
      "{name:.full_name,summary:.description,archived:.archived,license:.license.spdx_id}",
    );
    if (
      m.name.toLowerCase() !== repo.toLowerCase() ||
      m.archived ||
      !m.summary ||
      !m.license ||
      m.license === "NOASSERTION"
    )
      throw Error();
    const last = api("/commits/HEAD", "{date:.commit.committer.date}").date;
    if (Date.now() - Date.parse(last) > 183 * 86400000) throw Error();
    let install;
    try {
      const info = await (
        await fetch(
          "https://registry.npmjs.org/" + encodeURIComponent(pkg) + "/latest",
          { signal: AbortSignal.timeout(5000) },
        )
      ).json();
      if (
        info.bin?.[exe] &&
        info.repository?.url?.toLowerCase().includes(repo.toLowerCase())
      )
        install = "npm install -g " + pkg;
    } catch {}
    if (!install && !pkg.includes("/"))
      try {
        const r = await fetch(
          "https://formulae.brew.sh/api/formula/" + pkg + ".json",
          { signal: AbortSignal.timeout(5000) },
        );
        if (r.ok) {
          const formula = await r.json();
          if (formula.name === pkg && !formula.disabled)
            install = "brew install " + pkg;
        }
      } catch {}
    if (!install) throw Error();
    const npm = install.startsWith("npm"),
      mcp = pkg.includes("mcp") || pkg.includes("modelcontextprotocol");
    const id = exe.toLowerCase(),
      detect = { command: exe + " --version", expect: "version" };
    tools.push({
      id,
      name,
      subtype: mcp ? "mcp-server" : "cli",
      summary: m.summary.replaceAll("\u2014", ","),
      homepage: "https://github.com/" + repo,
      license: m.license,
      free_to_use: true,
      needs_account: !!access,
      needs_api_key: access === "key",
      requires: {
        bash: false,
        network: !!access,
        node: npm,
        python: false,
        mcp: [],
        env_keys: [],
      },
      os: npm ? ["win", "mac", "linux"] : ["mac"],
      platforms: [],
      detect,
      install: npm
        ? { win: install, linux: install, mac: install }
        : { mac: install },
      setup_per_agent: {},
      verify: detect,
      uninstall: npm ? "npm uninstall -g " + pkg : "brew uninstall " + pkg,
      warnings: access
        ? ["Check free tier limits and authentication requirements."]
        : [],
      suggest_when: {
        asked_topics: [name.toLowerCase()],
        stack_signals: [],
        paired_skill_families: [],
      },
    });
    sources[id] = { repo, last, install };
    if (tools.length === 80) break;
  } catch {
    console.error("skip", name);
  }
}
writeFileSync("catalog/tools.yaml", stringify(tools));
writeFileSync("docs/tool-sources.json", JSON.stringify(sources, null, 2));
console.log(tools.length);
await import("./priority.mjs");
