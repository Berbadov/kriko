import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { defineConfig } from 'wxt';

import { RETAILER_HOSTS, hostPatterns } from './src/page/retailer-hosts';
import { assertStoreBuildAllowed } from './src/dev/guard';

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));
const generatedSeed = path('./src/dev/seed.generated.ts');

const GATEWAY_ORIGIN = 'https://api.kriko.cc/*';

const PROVIDER_ORIGINS = [
  'https://api.openai.com/*',
  'https://openrouter.ai/*',
  'https://api.deepseek.com/*',
  'https://api.groq.com/*',
  'https://integrate.api.nvidia.com/*',
  'https://api.mistral.ai/*',
  'https://generativelanguage.googleapis.com/*',
  'https://api.anthropic.com/*',
  'https://api.tavily.com/*',
  'https://api.search.brave.com/*',
  'https://api.linkup.so/*',
  'https://api.exa.ai/*',
  'http://localhost/*',
  'http://127.0.0.1/*',
];

const WEB_AI_ORIGINS = [
  'https://gemini.google.com/*',
  'https://claude.ai/*',
  'https://chatgpt.com/*',
];

const DEV_SEED_HOSTS = [
  'https://integrate.api.nvidia.com/*',
  'https://api.linkup.so/*',
  'https://api.tavily.com/*',
];

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  srcDir: '.',
  outDir: '.output',
  manifestVersion: 3,
  hooks: {
    // Edge turns any `side_panel` entry into a sidebar the toolbar opens instead
    // of firing `action.onClicked`. Edge keeps the floating panel; restricted
    // pages fall back to a popup window there. Chrome and Firefox keep the panel.
    'build:manifestGenerated': (wxt, manifest) => {
      if (wxt.config.browser === 'edge') delete (manifest as { side_panel?: unknown }).side_panel;
      if (Array.isArray(manifest.host_permissions)) {
        manifest.host_permissions = manifest.host_permissions.filter((origin) => !WEB_AI_ORIGINS.includes(origin));
      }
    },
  },
  vite: () => ({
    define: {
      'process.env': '{}',
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@engine': path('../src/engine'),
        '@shared': path('../shared'),
        'virtual:dev-seed': existsSync(generatedSeed) ? generatedSeed : path('./src/dev/seed-none.ts'),
        '@react-native-async-storage/async-storage': path('./src/storage/async-storage.ts'),
      },
    },
  }),
  manifest: ({ browser, mode, command }) => {
    assertStoreBuildAllowed(command, mode);
    return {
      name: 'Kriko',
      description: 'Check what is known to go wrong with an exact product, with a source beside every finding.',
      version: '0.8.0',
      permissions: [
        'storage',
        'activeTab',
        'scripting',
        'alarms',
        'contextMenus',
        'identity',
        // The agent route asks the installed Kriko agent host to run a CLI agent.
        'nativeMessaging',
        ...(browser === 'firefox' ? [] : ['sidePanel']),
      ],
      optional_permissions: ['notifications'],
      host_permissions: [
        GATEWAY_ORIGIN,
        ...hostPatterns(RETAILER_HOSTS),
        ...(mode === 'dev-seed' ? DEV_SEED_HOSTS : []),
      ],
      optional_host_permissions: [
        'https://*/*',
        ...WEB_AI_ORIGINS,
        ...PROVIDER_ORIGINS,
      ],
      web_accessible_resources: [
        {
          resources: ['panel.html'],
          matches: ['http://*/*', 'https://*/*'],
        },
      ],
      action: {
        default_title: 'Kriko',
      },
      commands: {
        'open-kriko': {
          suggested_key: { default: 'Alt+K' },
          description: 'Open Kriko',
        },
        ...(browser === 'firefox'
          ? {}
          : {
              _execute_action: {
                suggested_key: { default: 'Alt+Shift+K' },
                description: 'Open Kriko from the toolbar action',
              },
            }),
      },
      ...(browser === 'firefox'
        ? {
            browser_specific_settings: {
              gecko: {
                id: 'kriko@kriko.cc',
                strict_min_version: '140.0',
                data_collection_permissions: {
                  required: ['authenticationInfo', 'websiteContent'],
                  optional: ['technicalAndInteraction'],
                },
              },
            },
          }
        : {}),
    };
  },
});
