/**
 * Build-time feature flags.
 *
 * Expo inlines every `process.env.EXPO_PUBLIC_*` reference at bundle time, so
 * the value is fixed by the build's environment, not read on the phone.
 */

/** The retailer finder (Shops): on in release builds, off only when the build sets the flag to exactly "0". */
export const FEATURE_SHOPS = process.env.EXPO_PUBLIC_FEATURE_SHOPS !== '0';

/**
 * Full photo-library access for the inline grid and the long-press strip. It is
 * off by default for now: the Play "Photo and video permissions" declaration is
 * not approved yet, so the build keeps READ_MEDIA_IMAGES blocked and both
 * shapes use the system picker. Set EXPO_PUBLIC_MEDIA_LIBRARY=1 to turn the
 * gallery path on after the declaration is approved.
 */
export const FEATURE_MEDIA_LIBRARY = process.env.EXPO_PUBLIC_MEDIA_LIBRARY === '1';
