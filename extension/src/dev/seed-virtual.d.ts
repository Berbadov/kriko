declare module 'virtual:dev-seed' {
  export const DEV_SEED: {
    route: 'own';
    own: { provider: 'nvidia'; apiKey: string; model: string };
    search: { provider: 'linkup'; apiKey: string; backup: 'tavily'; backupApiKey: string };
  } | null;
  export const DEV_SEED_MARKER: string;
}
