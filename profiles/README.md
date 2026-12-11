# Profiles

Profiles are versioned and this version is directly related to our Helm chart
major version. Every profile version 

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
disabled by default. It maps directly to Helm's `services.icc.sso` values, so
it needs a chart with SSO support: until one is released, set
`PLT_HELM_CHART_PATH=/path/to/helm/chart` in Desk's local `.env`.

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

