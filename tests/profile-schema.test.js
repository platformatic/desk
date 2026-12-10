import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { parseProfile } from '../schemas/profile.js'
import { loadYamlFile } from '../lib/utils.js'
import { fileURLToPath } from 'node:url'

test('development notification settings survive profile parsing', async () => {
  const profilePath = fileURLToPath(new URL('../profiles/development.yaml', import.meta.url))
  const profile = await loadYamlFile(profilePath)
  const parsed = parseProfile(profile)

  assert.deepEqual(parsed.platformatic.services.icc.notifications, profile.platformatic.services.icc.notifications)
  assert.equal(parsed.platformatic.services.icc.notifications.enable, false)

  profile.platformatic.services.icc.notifications.providers = ['unsupported']
  assert.throws(() => parseProfile(profile), /Validation failed/)
})

test('parse a minimum v4 profile', async t => {
  const minimumProfile = {
    version: 4,
    dependencies: {
      'prometheus-community/prometheus-adapter': {
        plt_defaults: true
      }
    },
    platformatic: {
      skip: true
    }
  }

  const result = parseProfile(minimumProfile)
  assert.deepEqual(result, minimumProfile)
})

test('parse a full v4 profile', async t => {
  const profile = {
    version: 4,

    cluster: {
      namespaces: [],
      k3d: {
        nodes: 1,
        ports: [443],
        args: ['--volume=/dev/mapper:/dev/mapper'],
        registry: {
          address: 'http://some-where:5000',
          configPath: 'registry.yaml',
          name: 'some-where'
        }
      }
    },

    dependencies: {
      'prometheus-community/prometheus-adapter': {
        plt_defaults: true
      }
    },

    platformatic: {
      imagePullSecret: {
        user: 'MzUgM',
        token: 'ghp_lollers'
      },

      services: {
        icc: {
          image: {
            tag: 'latest',
            repository: 'platformatic/intelligent-command-center'
          },
          features: {
            ffc: {
              enable: false
            }
          },
          log_level: 'debug',
          login_methods: {
            demo: {
              enable: true
            }
          },
          secrets: {
            icc_session: 'aaaaaaaaaaaaaaaaaaaaaaaa'
          },
          env: [
            { name: 'PLT_DEV_LOGIN_AS', value: 'true' }
          ]
        },

        machinist: {
          image: {
            tag: 'latest',
            repository: 'platformatic/machinist'
          },
          features: {
            dev_mode: {
              enable: false
            }
          },
          log_level: 'debug',
        }
      }
    }
  }

  const result = parseProfile(profile)
  assert.deepEqual(result, profile)
})

test('SSO settings survive profile parsing', async () => {
  const profile = await loadYamlFile(fileURLToPath(new URL('../profiles/development.yaml', import.meta.url)), {
    PLT_SSO_CONNECTION_ID: 'entra-dev',
    PLT_SSO_ISSUER: 'https://login.microsoftonline.com/tenant/v2.0',
    PLT_SSO_CLIENT_ID: 'client',
    PLT_SSO_CLIENT_SECRET: 'secret',
    PLT_SSO_SUPER_ADMIN_IDS: 'oid-1'
  })
  const parsed = parseProfile(profile)
  assert.deepEqual(parsed.platformatic.services.icc.sso, {
    enable: false,
    connection_id: 'entra-dev',
    issuer: 'https://login.microsoftonline.com/tenant/v2.0',
    client_id: 'client',
    client_secret: 'secret',
    super_admin_ids: 'oid-1',
    correlation: { login_claim: 'oid' },
    membership_source: 'claims',
    groups_claim: 'groups',
    provisioning: 'mapped-groups'
  })

  profile.platformatic.services.icc.sso.provisioning = 'everyone'
  assert.throws(() => parseProfile(profile), /Validation failed/)
})
