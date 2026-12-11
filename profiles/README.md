# Profiles

Profiles are YAML files that describe a complete local Kubernetes cluster
configuration: which infrastructure charts to install, how the k3d cluster is
shaped, and which Platformatic services to deploy.

Use a profile with any `desk` command that accepts `--profile` / `-p`:

```sh
desk cluster up --profile development
desk cluster status --profile development
desk cluster down --profile development
desk deploy --profile skew-protection --dir ./my-app
```

List built-in profiles and see which clusters are currently running:

```sh
desk profile list
```

## How profiles work

When you pass a profile to `desk`, it:

1. **Loads the profile YAML** — from the built-in `profiles/` directory, or from
   a custom path (see [Specifying a profile](#specifying-a-profile)).
2. **Validates it** against the profile schema for the declared `version`.
3. **Merges it with the chart config** — each profile version maps to a directory
   under `charts/v{N}/config.yaml`, which defines default cluster settings,
   available Helm charts, and their versions.
4. **Builds a runtime context** used to create the k3d cluster, install
   infrastructure, and deploy Platformatic.

The resulting k3d cluster is always named `plt-<profile-name>`. For example,
`--profile development` creates cluster `plt-development` and sets the kubectl
context to `k3d-plt-development`.

### Profile version and chart version

Every profile must declare a `version` field. This number is the **major version
of the Platformatic Helm chart** the profile targets, and it selects which chart
bundle desk uses (`charts/v4/` today).

When the Helm chart has a breaking change, desk adds a new `charts/v{N}/` tree
and a matching profile schema. Profiles with `version: 4` are validated against
the v4 schema and use `charts/v4/config.yaml` for defaults.

You can override the chart directory with the `DESK_CHART_DIR_PATH` environment
variable (useful when developing chart customizations locally).

## Specifying a profile

Profiles can be referenced in three ways:

| Form | Example | Resolves to |
|------|---------|-------------|
| Name | `--profile development` | `profiles/development.yaml` |
| Relative path | `--profile ./my-profile.yaml` | Path relative to cwd |
| Absolute path | `--profile /path/to/profile.yaml` | Exact file |

Override the built-in profiles directory with `DESK_PROFILE_DIR_PATH`.

## Profile structure

A minimal profile looks like this:

```yaml
version: 4

description: |
  A short description shown by `desk profile list`.

cluster:
  namespaces:
    - platformatic
  k3d:
    nodes: 1

dependencies:
  cloudpirates/postgres:
    plt_defaults: true

platformatic:
  skip: true
```

### Top-level fields

| Field | Required | Description |
|-------|----------|-------------|
| `version` | yes | Schema / chart major version (currently `4`) |
| `description` | no | Human-readable summary for `desk profile list` |
| `cluster` | no | Cluster provider and namespace overrides |
| `dependencies` | yes | Infrastructure Helm charts to install |
| `platformatic` | yes | Platformatic deployment config, or `skip: true` |

### `cluster`

The `cluster` section configures the local Kubernetes provider. Today desk
supports **k3d** as the provider key.

Profile values are **deep-merged** on top of defaults from
`charts/v4/config.yaml`. For example, the default config already sets k3d ports,
registry, and kubelet eviction args — a profile typically only overrides what it
needs (such as `nodes`).

```yaml
cluster:
  namespaces:
    - platformatic        # merged with config defaults
  k3d:
    nodes: 1
```

### `dependencies`

Each key is a chart identifier (matching an entry in `charts/v4/config.yaml`).
The profile selects which charts to install and how to configure them.

```yaml
dependencies:
  cloudpirates/postgres:
    plt_defaults: true
  local/kafka:
    plt_defaults: true
```

**`plt_defaults`** — when `true`, desk applies the curated `overrides.yaml` from
`charts/v4/<chart>/overrides.yaml` during `helm install`. Set to `false` to
install the upstream chart without desk's opinionated defaults.

Charts marked `default: true` in `config.yaml` (such as Envoy Gateway and the
local gateway) are installed automatically even if not listed in the profile.

Unknown chart keys are skipped with a warning.

### `platformatic`

Either skip Platformatic entirely, or configure the services to deploy.

#### Skip Platformatic

Useful for testing ICC install scripts or deploying Platformatic manually:

```yaml
platformatic:
  skip: true
```

After `desk cluster up`, run `desk cluster status` to see the generated install
command.

#### Deploy services

Configure ICC, Machinist, and optionally Workflow and ebpfSandbox. Values map
directly to the Platformatic Helm chart (`platformatic/helm`).

```yaml
platformatic:
  chartVersion: "4.6.0"         # optional override
  imagePullSecret:              # optional, for private images
    registry: docker.io
    user: "{{ PULL_SECRET_USER }}"
    token: "{{ PULL_SECRET_TOKEN }}"

  services:
    icc:
      image:
        repository: platformatic/intelligent-command-center
        tag: "v3.6.0"
      log_level: info
      features:
        icc_jobs:
          enable: true
      login_methods:
        github:
          enable: true
          client_id: "{{ GITHUB_OAUTH_CLIENT_ID }}"
          client_secret: "{{ GITHUB_OAUTH_CLIENT_SECRET }}"
          valid_emails: "{{ GITHUB_OAUTH_VALID_EMAILS }}"
      secrets:
        icc_session: "..."

    machinist:
      image:
        repository: platformatic/machinist
        tag: "v2.1.1"
      log_level: info

    workflow:            # optional
      image:
        repository: platformatic/workflow
        tag: "0.7.1"

    ebpfSandbox:         # optional
      image:
        repository: platformatic/ebpf-sandbox
        tag: "v1.0.0"
```

Per-service options include:

| Field | Description |
|-------|-------------|
| `image.repository` / `image.tag` | Container image (remote deployments) |
| `hotReload` + `localRepo` | Mount a local git checkout and run `pnpm run dev` |
| `workingDir` | Working directory inside the container (e.g. workflow monorepo path) |
| `resources` | Kubernetes CPU/memory limits and requests |
| `features` | Feature flags passed to the Helm chart |
| `log_level` | `debug`, `info`, `warn`, or `error` |
| `login_methods` | ICC only: login providers (`github`, `google`, and `dev` for the development-only "Log in as") |
| `sso` | ICC only: single sign-on with an OIDC provider (see [Development single sign-on](#development-single-sign-on)) |
| `notifications` | ICC only: email and Slack notifications (see [Development notifications](#development-notifications)) |
| `secrets` | ICC session and signing keys |
| `env` | ICC only: extra environment variables, appended after the chart's own |
| `scaler` | ICC scaler algorithm version |
| `disableEBPFPolicies` | ebpfSandbox only — disable eBPF policy enforcement |

## Template variables

Profile YAML supports `{{ VARIABLE }}` placeholders. They are replaced with
values from your environment and Desk's `.env` file before the profile is
parsed; a variable set in the environment wins over `.env`.

A variable that is set in neither becomes an empty value, and `desk cluster up`
lists those in a warning. Optional settings, such as the development
notification credentials, then fall back to their defaults. The `*_REPO`
variables of services with `hotReload: true` are required: `desk cluster up`
stops if they are missing.

Common variables:

| Variable | Used by |
|----------|---------|
| `ICC_REPO` | Hot-reload profiles — path to intelligent-command-center checkout |
| `MACHINIST_REPO` | Hot-reload profiles — path to machinist checkout |
| `WORKFLOW_REPO` | skew-protection — path to platformatic-world monorepo root |
| `EBPF_SANDBOX_REPO` | regina — path to ebpf-sandbox monorepo root |
| `GITHUB_OAUTH_CLIENT_ID` | ICC GitHub login |
| `GITHUB_OAUTH_CLIENT_SECRET` | ICC GitHub login |
| `GITHUB_OAUTH_VALID_EMAILS` | ICC GitHub login allowlist |
| `PLT_NOTIFICATIONS_SMTP_USER` / `PLT_NOTIFICATIONS_SMTP_PASSWORD` / `PLT_NOTIFICATIONS_EMAIL_TO` | development — ICC email notifications |
| `PLT_NOTIFICATIONS_SLACK_TOKEN` / `PLT_NOTIFICATIONS_SLACK_CHANNEL` | development — ICC Slack notifications |
| `PLT_SSO_CONNECTION_ID` / `PLT_SSO_ISSUER` / `PLT_SSO_CLIENT_ID` / `PLT_SSO_CLIENT_SECRET` / `PLT_SSO_SUPER_ADMIN_IDS` | development — ICC single sign-on |
| `PULL_SECRET_USER` / `PULL_SECRET_TOKEN` | Private container registry auth |
| `PLT_HELM_CHART_PATH` | Override the Platformatic Helm chart with a local path |

Copy `.env.sample` to `.env` and fill in the values your profile needs.

## Hot reload (development profiles)

Profiles with `hotReload: true` build special dev images that volume-mount your
local repositories into the cluster and run `pnpm run dev`. This is equivalent to
running `cib dev` but inside Kubernetes.

Before starting a hot-reload profile:

1. Set the required `*_REPO` variables in `.env`.
2. Build ICC once (some services require compiled output):
   ```sh
   cd "$ICC_REPO" && npm run build:dev
   ```
3. On non-x86 machines such as Apple Silicon, desk automatically runs a cross-platform `pnpm install` in
   the ICC repo so native modules match the Linux containers.

```sh
desk cluster up --profile development
```

Code changes in the mounted repositories are picked up automatically.

## Development notifications

The development profile configures Gmail SMTP and Slack. Delivery is disabled
by default with `platformatic.services.icc.notifications.enable: false`.
No local mail server is installed.

Set `PLT_NOTIFICATIONS_SMTP_USER` and `PLT_NOTIFICATIONS_SMTP_PASSWORD` in Desk's
local `.env` (use a Gmail App Password). Set `PLT_NOTIFICATIONS_EMAIL_TO` in the same `.env` for the test recipient. Optional Slack credentials use
`PLT_NOTIFICATIONS_SLACK_TOKEN` and `PLT_NOTIFICATIONS_SLACK_CHANNEL`; select
`providers: [email, slack]` under `notifications` to use both.

When ready, change `notifications.enable` to `true` in the profile and
reapply the development profile. The flag requires an ICC restart and overrides
all saved provider settings. Setting it back to `false` preserves those settings.

Recipients, providers, minimum level, and excluded services are seeded only on
first initialization. For an existing settings row, change them through
`PATCH /notifications/settings`; restarting does not overwrite saved settings.
Desk's database initialization includes the `notifications` database.

The profile maps directly to Helm's `services.icc.notifications` values. Helm
creates the environment variables, credential Secret, and notification database
URL using the shared database configuration. To test a local chart checkout,
set `PLT_HELM_CHART_PATH=/path/to/helm/chart` in Desk's local `.env`.

## Development single sign-on

The development profile has an `sso` block under `platformatic.services.icc`,
disabled by default. It maps directly to Helm's `services.icc.sso` values,
available from chart 4.6.0.

The example is for Microsoft Entra ID, with groups mapped to ICC teams:

1. Register an application in Entra ID (platform **Web**, not SPA) with the
   redirect URI `https://icc.plt/api/login/oidc/callback`, a client secret,
   and the optional ID token claims `email` and `xms_edov`. For groups, add
   the groups claim (Group ID).
2. Set in Desk's local `.env`:
   - `PLT_SSO_CONNECTION_ID`, e.g. `entra-dev`;
   - `PLT_SSO_ISSUER`: `https://login.microsoftonline.com/<tenant id>/v2.0`;
   - `PLT_SSO_CLIENT_ID` and `PLT_SSO_CLIENT_SECRET`;
   - `PLT_SSO_SUPER_ADMIN_IDS`: the object id of the first super-admin.
3. In the profile, set `sso.enable` to `true` and
   `login_methods.github.enable` to `false`: SSO is the only login method
   when it is enabled, and the chart refuses both together.
4. Reapply the development profile, log in at https://icc.plt as the
   super-admin, and map groups to teams in Settings > SSO groups.

For other providers, change `correlation.login_claim` to `sub` (or remove
it), and `groups_claim` to the provider's claim. The full list of settings
and the Entra details are in ICC's `docs/oidc-login.md` and
`docs/sso-setup.md`.

## Built-in profiles

| Profile | Platformatic | Summary |
|---------|-------------|---------|
| `lite` | skipped | Infrastructure only (Postgres, Valkey, Prometheus). Use to test ICC install scripts. |
| `oss` | remote images | ICC, Machinist, and Workflow from published Docker images with skew protection enabled. |
| `development` | hot reload | ICC, Machinist, and Workflow from local repos, with skew protection, user invites, and the dev "Log in as". Notifications and SSO are configured but disabled. General day-to-day development. |
| `kafka` | hot reload | Same as development, plus a local Kafka chart. |
| `skew-protection` | hot reload | ICC, Machinist, and Workflow with skew protection and Envoy Gateway routing. |
| `regina` | hot reload | development + a second Valkey instance (`valkey-regina`) and ebpfSandbox service. |

Profiles that enable ICC skew protection (`development`, `oss`,
`skew-protection`) make every `desk deploy` versioned; `--no-skew` deploys in
place instead. See the main [README](../README.md) for details and worked
examples (development, skew protection, and lite).

## Creating a custom profile

1. Start from the profile closest to your needs (e.g. `development.yaml` or
   `oss.yaml`).
2. Save it as a new `.yaml` file — either in `profiles/` or anywhere on disk.
3. Adjust `dependencies`, `cluster`, and `platformatic` sections.
4. Set `version: 4` and run `desk cluster up --profile <your-file>`.

Only list charts that exist in `charts/v4/config.yaml`. To add a new chart, you
need a corresponding directory under `charts/v4/` with `overrides.yaml` (and
optionally `offline.yaml`).

For chart development, set `PLT_HELM_CHART_PATH` in `.env` to point at a local
Platformatic Helm chart checkout instead of the OCI release.

## Validation

Profiles are validated at load time. If a field is missing or has the wrong
type, desk prints a JSON error from the schema validator. Run the schema tests
locally:

```sh
node --test tests/profile-schema.test.js
```
