/**
 * The model ids the phone sends to the Kriko server, shared by both sides.
 *
 * One logical id per job, provider-neutral: the server decides which provider
 * answers and can move a job to a cheaper provider without an app release.
 * Builds already on phones send the legacy ids below, so the server keeps
 * accepting them and maps them to the same jobs.
 *
 * The real provider ids are here too, because the ledger prices a call by the
 * model that was actually called.
 */

/** Research and quick answers. Served by Mistral / DeepSeek, with NVIDIA as fallback. */
export const AGENT_MODEL = 'kriko-agent';
/** Web extension answers. Served by the configured web model / agent chain. */
export const WEB_MODEL = 'kriko-web';
/** Screenshot and photo reads. Served by a vision-capable Mistral model. */
export const VISION_MODEL = 'kriko-vision';

/**
 * What an installed build sends for research/quick, and for screenshots.
 * Legacy ids stay accepted and map onto the active provider models.
 */
export const LEGACY_AGENT_MODEL = 'zai-glm-5-3-flash';
export const LEGACY_VISION_MODEL = 'mistral-small-2603';

/** Read-aloud speech. Hosted builds send `kriko-tts`; the gateway serves Voxtral Mini TTS 3. */
export const TTS_MODEL = 'kriko-tts';

/** Provider ids, as the providers bill them (see src/pricing.ts on the server). */
export const DEEPSEEK_FLASH = 'deepseek-flash';
export const MISTRAL_MINISTRAL_3B = 'ministral-3b-2512';
export const MISTRAL_MINISTRAL_8B = 'ministral-8b-2512';
export const MISTRAL_LARGE = 'mistral-large-latest';
export const MISTRAL_GLM_FLASH = 'zai-glm-5-3-flash';
export const MISTRAL_SMALL = 'mistral-small-2603';
export const MISTRAL_TTS = 'voxtral-mini-tts-3-0';
export const NEMOTRON_LIGHTNING = 'nvidia/nemotron-3.5-lightning-30b-a3b';
