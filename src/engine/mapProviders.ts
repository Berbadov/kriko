/**
 * Physical places from Google Places API (New) and Yandex Geosearch.
 *
 * One small client for the two map providers the app has keys for. With the
 * reader's own keys the phone calls Google and Yandex directly; through the
 * Kriko server it calls `<gateway>/v1/places` and `<gateway>/v1/geocode`, which
 * hold the keys. That server route does not exist yet, so a 404/501 is reported
 * as `unavailable` and the turn keeps the web-search dealers instead of failing.
 *
 * Nothing here throws: every function answers with places, or with an error
 * line a step can show. No personal data goes out beyond the text the reader
 * typed and, with their permission, their coordinates.
 */

import { getLanguage, type Language } from '../i18n';
import type { Place } from './places';
import { mapProviderOrder, normalizeCountry } from './market';

export interface GeoPoint {
  lat: number;
  lng: number;
}

/** The shape of `fetch` this module needs; tests pass a stub. */
export type FetchLike = (url: string, init?: {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  signal?: AbortSignal;
}) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export interface MapKeys {
  googleMaps?: string;
  yandex?: string;
  /** The Kriko server's origin, when the app runs hosted. */
  gateway?: string;
  /** The session bearer the gateway knows. */
  gatewayToken?: string;
  /** The hosted turn a photo request belongs to, for the gateway's retrieval count. */
  turn?: string;
  /** The hosted route a photo request belongs to (`research`). */
  route?: string;
}

export interface MapCall {
  keys: MapKeys;
  signal?: AbortSignal;
  language?: Language;
  /** The reader's market (ISO country); it orders the providers. */
  market?: string;
  /** Injected in tests; the phone's own fetch otherwise. */
  fetch?: FetchLike;
}

export interface PlacesLookup {
  places: Place[];
  /** One line per provider that failed; empty when both answered. */
  errors: string[];
  /** True when the gateway does not serve place search yet (404/501). */
  unavailable: boolean;
}

export interface GeocodeOutcome {
  center?: GeoPoint;
  label: string;
  error: string;
  unavailable: boolean;
}

const TIMEOUT_MS = 10_000;
const GOOGLE_PLACES_URL = 'https://places.googleapis.com/v1/places:searchText';
const GOOGLE_GEOCODE_URL = 'https://maps.googleapis.com/maps/api/geocode/json';
const GOOGLE_PHOTO_URL = 'https://places.googleapis.com/v1';
const YANDEX_SEARCH_URL = 'https://search-maps.yandex.ru/v1/';
const YANDEX_GEOCODE_URL = 'https://geocode-maps.yandex.ru/1.x/';

/** Only the fields a place card draws; Google bills by the field mask. */
const GOOGLE_FIELD_MASK = [
  'places.id',
  'places.displayName',
  'places.formattedAddress',
  'places.location',
  'places.rating',
  'places.userRatingCount',
  'places.currentOpeningHours.openNow',
  'places.nationalPhoneNumber',
  'places.websiteUri',
  'places.photos',
  'places.types',
].join(',');

const UNAVAILABLE = 'Shop search isn’t available on this server yet';

function recordOf(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? value as Record<string, unknown> : null;
}

function textOf(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function numOf(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function listOf(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function gatewayOrigin(gateway: string | undefined): string {
  return (gateway ?? '').replace(/\/+$/, '');
}

function withQuery(base: string, params: Record<string, string | number | undefined>): string {
  const pairs = Object.entries(params)
    .filter(([, value]) => value !== undefined && value !== '')
    .map(([name, value]) => `${encodeURIComponent(name)}=${encodeURIComponent(String(value))}`);
  const query = pairs.join('&');
  if (!query) return base;
  return `${base}${base.includes('?') ? '&' : '?'}${query}`;
}

function rounded(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

interface JsonReply {
  body: Record<string, unknown> | null;
  status: number;
  error: string;
  unavailable: boolean;
}

/** One request with a timeout and the turn's own cancellation. Never throws. */
async function requestJson(
  url: string,
  call: MapCall,
  init: { method?: 'GET' | 'POST'; headers?: Record<string, string>; body?: string } = {},
): Promise<JsonReply> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, TIMEOUT_MS);
  const onAbort = () => controller.abort();
  call.signal?.addEventListener('abort', onAbort);
  const run = call.fetch ?? (fetch as FetchLike);
  try {
    const response = await run(url, {
      method: init.method ?? 'GET',
      headers: init.headers,
      body: init.body,
      signal: controller.signal,
    });
    if (!response.ok) {
      if (response.status === 404 || response.status === 501) {
        return { body: null, status: response.status, error: UNAVAILABLE, unavailable: true };
      }
      if (response.status === 401 || response.status === 403) {
        return { body: null, status: response.status, error: 'The map key was refused.', unavailable: false };
      }
      if (response.status === 429) {
        return { body: null, status: response.status, error: 'The map service is rate-limited.', unavailable: false };
      }
      return {
        body: null,
        status: response.status,
        error: `The map service answered ${response.status}.`,
        unavailable: false,
      };
    }
    const parsed = await response.json().catch(() => null);
    return { body: recordOf(parsed), status: response.status, error: '', unavailable: false };
  } catch {
    if (timedOut) return { body: null, status: 0, error: 'The map service did not answer in time.', unavailable: false };
    // The turn was stopped: no error row for work the reader cancelled.
    if (call.signal?.aborted) return { body: null, status: 0, error: '', unavailable: false };
    return { body: null, status: 0, error: 'The map service could not be reached.', unavailable: false };
  } finally {
    clearTimeout(timer);
    call.signal?.removeEventListener('abort', onAbort);
  }
}

function gatewayHeaders(call: MapCall): Record<string, string> {
  return {
    ...(call.keys.gatewayToken ? { Authorization: `Bearer ${call.keys.gatewayToken}` } : {}),
    'Accept-Language': call.language ?? getLanguage(),
  };
}

/* ------------------------------------------------------------------ map --- */

/** Fold a phrase for matching: lowercase, Turkish letters on their ASCII roots. */
function folded(value: string): string {
  return value
    .replace(/[İI]/g, 'i')
    .replace(/ı/g, 'i')
    .toLocaleLowerCase('en')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function tagText(tags: readonly string[]): string {
  return folded(tags.join(' '));
}

/** A pin glyph from provider types, category names or the shop's own name. */
export function shopGlyph(tags: readonly string[]): Place['glyph'] {
  const text = tagText(tags);
  if (/car_repair|car_wash|tire_shop|auto_repair|tyre|oto tamir|oto servis|lastik|servis|motor_repair/.test(text)) return 'wrench';
  if (/gas_station|petrol_station|benzin|akaryakit|petrol |fuel/.test(text)) return 'gas';
  if (/electronics|mobile_phone|computer_store|telefon|elektronik|bilgisayar|teknoloji/.test(text)) return 'device';
  if (/appliance|beyaz esya|ev aletleri/.test(text)) return 'cart';
  if (/supermarket|department_store|shopping_mall|market|avm/.test(text)) return 'cart';
  if (/car_dealer|oto galeri|galeri/.test(text)) return 'storefront';
  if (/store|shop|magaza|mağaza|retail/.test(text)) return 'storefront';
  return 'pin';
}

/** A short kind line for the card, from the same tags. */
export function shopKind(tags: readonly string[]): string {
  const text = tagText(tags);
  if (/car_repair|car_wash|tire_shop|auto_repair|tyre|oto tamir|oto servis|lastik|motor_repair/.test(text)) return 'Car service';
  if (/car_parts|auto_parts|yedek parca/.test(text)) return 'Car parts';
  if (/gas_station|petrol_station|benzin|akaryakit|petrol |fuel/.test(text)) return 'Fuel station';
  if (/car_dealer|oto galeri|galeri/.test(text)) return 'Car dealer';
  if (/electronics|mobile_phone|computer_store|telefon|elektronik|bilgisayar|teknoloji/.test(text)) return 'Electronics store';
  if (/appliance|beyaz esya|ev aletleri/.test(text)) return 'Appliance store';
  return 'Shop';
}

/** Metres between two points; undefined when either is missing a coordinate. */
export function haversineM(
  a: { lat?: number; lng?: number },
  b: { lat?: number; lng?: number },
): number | undefined {
  if (a.lat === undefined || a.lng === undefined || b.lat === undefined || b.lng === undefined) return undefined;
  const radius = 6_371_000;
  const toRad = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * radius * Math.asin(Math.min(1, Math.sqrt(h))));
}

/** A place built from one Places API (New) row. `photoFor` resolves a photo name. */
export function placeFromGoogle(
  raw: unknown,
  photoFor?: (name: string) => { url: string; headers?: Record<string, string> },
): Place | null {
  const row = recordOf(raw);
  if (!row) return null;
  const name = textOf(recordOf(row.displayName)?.text);
  if (!name) return null;
  const id = textOf(row.id);
  const location = recordOf(row.location);
  const lat = numOf(location?.latitude);
  const lng = numOf(location?.longitude);
  const tags = [...listOf(row.types).map(textOf), name].filter(Boolean);
  const rating = numOf(row.rating);
  const count = numOf(row.userRatingCount);
  const openNow = recordOf(row.currentOpeningHours)?.openNow;
  const photoName = listOf(row.photos).map(recordOf).map((photo) => textOf(photo?.name)).find(Boolean);
  const photo = photoName && photoFor ? photoFor(photoName) : undefined;
  return {
    id: `google-${id || `${folded(name)}-${lat ?? ''}-${lng ?? ''}`}`,
    name,
    kind: shopKind(tags),
    glyph: shopGlyph(tags),
    ...(lat !== undefined && lng !== undefined ? { lat, lng } : {}),
    ...(textOf(row.formattedAddress) ? { address: textOf(row.formattedAddress) } : {}),
    ...(textOf(row.nationalPhoneNumber) ? { phone: textOf(row.nationalPhoneNumber) } : {}),
    ...(textOf(row.websiteUri) ? { website: textOf(row.websiteUri) } : {}),
    ...(typeof openNow === 'boolean' ? { openNow } : {}),
    ...(photo ? { photoUrl: photo.url, ...(photo.headers ? { photoHosted: true } : {}) } : {}),
    ...(rating !== undefined && rating > 0
      ? { rating: { value: rating, ...(count !== undefined && count > 0 ? { count } : {}), provider: 'google' as const } }
      : {}),
    ...(id ? { googlePlaceId: id } : {}),
    source: 'google',
  };
}

/** A place built from one server `/v1/places` OpenStreetMap row. */
export function placeFromOsm(raw: unknown): Place | null {
  const row = recordOf(raw);
  if (!row) return null;
  const name = textOf(row.name);
  if (!name) return null;
  const lat = numOf(row.lat);
  const lng = numOf(row.lon);
  const category = textOf(row.category);
  const hours = recordOf(row.openingHours);
  const openNow = hours?.openNow;
  return {
    id: `osm-${textOf(row.id) || `${folded(name)}-${lat ?? ''}-${lng ?? ''}`}`,
    name,
    kind: shopKind([category, name]),
    glyph: shopGlyph([category, name]),
    ...(lat !== undefined && lng !== undefined ? { lat, lng } : {}),
    ...(textOf(row.address) ? { address: textOf(row.address) } : {}),
    ...(textOf(row.phone) ? { phone: textOf(row.phone) } : {}),
    ...(textOf(row.website) ? { website: textOf(row.website) } : {}),
    ...(textOf(hours?.raw) ? { openingHours: textOf(hours?.raw) } : {}),
    ...(typeof openNow === 'boolean' ? { openNow } : {}),
    ...(typeof row.distanceM === 'number' ? { distanceM: row.distanceM } : {}),
    source: 'osm',
  };
}

interface YandexCompany {
  id?: unknown;
  name?: unknown;
  address?: unknown;
  url?: unknown;
  Phones?: unknown;
  Categories?: unknown;
  Hours?: unknown;
}

/** A place built from one Yandex Geosearch feature. */
export function placeFromYandex(raw: unknown): Place | null {
  const feature = recordOf(raw);
  if (!feature) return null;
  const properties = recordOf(feature.properties);
  const company = recordOf(properties?.CompanyMetaData) as YandexCompany | null;
  if (!company) return null;
  const name = textOf(company.name);
  if (!name) return null;
  const coordinates = listOf(recordOf(feature.geometry)?.coordinates);
  const lng = numOf(coordinates[0]);
  const lat = numOf(coordinates[1]);
  const categories = listOf(company.Categories).map(recordOf);
  const tags = categories.flatMap((category) => [textOf(category?.name), textOf(category?.class)]).filter(Boolean);
  const id = textOf(company.id);
  const phone = listOf(company.Phones).map(recordOf).map((row) => textOf(row?.formatted)).find(Boolean);
  const hours = textOf(recordOf(company.Hours)?.text);
  return {
    id: `yandex-${id || `${folded(name)}-${lat ?? ''}-${lng ?? ''}`}`,
    name,
    kind: shopKind([...tags, name]),
    glyph: shopGlyph([...tags, name]),
    ...(lat !== undefined && lng !== undefined ? { lat, lng } : {}),
    ...(textOf(company.address) ? { address: textOf(company.address) } : {}),
    ...(phone ? { phone } : {}),
    ...(textOf(company.url) ? { website: textOf(company.url) } : {}),
    ...(hours ? { openingHours: hours } : {}),
    ...(id ? { yandexOrgId: id } : {}),
    source: 'yandex',
  };
}

/** The same shop from two providers: same folded name and, when known, within 150 m. */
export function sameShop(a: Place, b: Place): boolean {
  const name = (value: string) => folded(value).replace(/\s+/g, ' ').trim();
  if (name(a.name) !== name(b.name)) return false;
  const distance = haversineM(a, b);
  return distance === undefined ? true : distance < 150;
}

/** Merge provider lists, filling gaps without losing either provider's ids. */
export function mergePlaces(places: readonly Place[]): Place[] {
  const out: Place[] = [];
  for (const place of places) {
    const known = out.find((candidate) => sameShop(candidate, place));
    if (!known) {
      out.push({ ...place });
      continue;
    }
    known.address = known.address || place.address;
    known.phone = known.phone || place.phone;
    known.website = known.website || place.website;
    known.openingHours = known.openingHours || place.openingHours;
    if (known.openNow === undefined) known.openNow = place.openNow;
    known.photoUrl = known.photoUrl || place.photoUrl;
    known.photoHosted = known.photoHosted || place.photoHosted;
    known.rating = known.rating ?? place.rating;
    known.googlePlaceId = known.googlePlaceId || place.googlePlaceId;
    known.yandexOrgId = known.yandexOrgId || place.yandexOrgId;
    if (known.lat === undefined && place.lat !== undefined) {
      known.lat = place.lat;
      known.lng = place.lng;
    }
    if (place.authorised) known.authorised = true;
    known.price = known.price || place.price;
  }
  return out;
}

/* -------------------------------------------------------------- google --- */

function googlePhotoFor(call: MapCall): ((name: string) => { url: string; headers?: Record<string, string> }) | undefined {
  if (call.keys.gateway) {
    const headers = call.keys.gatewayToken ? { Authorization: `Bearer ${call.keys.gatewayToken}` } : undefined;
    return (name) => ({
      url: withQuery(`${gatewayOrigin(call.keys.gateway)}/v1/places/photo`, {
        name,
        ...(call.keys.turn ? { turn: call.keys.turn } : {}),
        ...(call.keys.route ? { route: call.keys.route } : {}),
      }),
      headers,
    });
  }
  const key = call.keys.googleMaps;
  if (!key) return undefined;
  return (name) => ({
    url: withQuery(`${GOOGLE_PHOTO_URL}/${name.replace(/^\/+/, '')}/media`, {
      maxWidthPx: 480,
      key,
    }),
  });
}

async function googleShops(
  query: string,
  center: GeoPoint | undefined,
  radiusM: number,
  call: MapCall,
): Promise<{ places: Place[]; error: string; unavailable: boolean }> {
  const language = call.language ?? getLanguage();
  const photoFor = googlePhotoFor(call);
  const textQuery = { textQuery: query, maxResultCount: 10, languageCode: language === 'tr' ? 'tr' : 'en' };
  const bias = center
    ? {
        locationBias: {
          circle: {
            center: { latitude: center.lat, longitude: center.lng },
            radius: radiusM,
          },
        },
      }
    : {};
  if (call.keys.gateway) {
    const reply = await requestJson(withQuery(`${gatewayOrigin(call.keys.gateway)}/v1/places`, {
      provider: 'google',
      text: query,
      lang: language,
      ...(center ? { lat: rounded(center.lat), lng: rounded(center.lng), radius: radiusM } : {}),
    }), call, { headers: gatewayHeaders(call) });
    if (reply.error) return { places: [], error: reply.error, unavailable: reply.unavailable };
    const rows = listOf(reply.body?.places).length ? listOf(reply.body?.places) : listOf(reply.body?.results);
    const places = rows
      .map((row) => placeFromGoogle(row, photoFor) ?? placeFromOsm(row))
      .filter((place): place is Place => Boolean(place));
    return { places, error: '', unavailable: false };
  }
  const key = call.keys.googleMaps ?? '';
  if (!key) return { places: [], error: 'Add a Google Maps or Yandex key to find shops.', unavailable: false };
  const reply = await requestJson(GOOGLE_PLACES_URL, call, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': key,
      'X-Goog-FieldMask': GOOGLE_FIELD_MASK,
      'Accept-Language': language,
    },
    body: JSON.stringify({ ...textQuery, ...bias }),
  });
  if (reply.error) return { places: [], error: reply.error, unavailable: reply.unavailable };
  const places = listOf(reply.body?.places)
    .map((row) => placeFromGoogle(row, photoFor))
    .filter((place): place is Place => Boolean(place));
  return { places, error: '', unavailable: false };
}

async function googleGeocode(text: string, call: MapCall): Promise<GeocodeOutcome> {
  const language = call.language ?? getLanguage();
  if (call.keys.gateway) {
    const reply = await requestJson(withQuery(`${gatewayOrigin(call.keys.gateway)}/v1/geocode`, {
      provider: 'google',
      q: text,
      lang: language,
    }), call, { headers: gatewayHeaders(call) });
    if (reply.error) return { label: '', error: reply.error, unavailable: reply.unavailable };
    return geocodeFromBody(reply.body, language);
  }
  const key = call.keys.googleMaps ?? '';
  if (!key) return { label: '', error: '', unavailable: false };
  const reply = await requestJson(withQuery(GOOGLE_GEOCODE_URL, {
    address: text,
    language,
    key,
  }), call);
  if (reply.error) return { label: '', error: reply.error, unavailable: reply.unavailable };
  return geocodeFromBody(reply.body, language);
}

/** Google's geocode shape, or the gateway's normalised `{ lat, lng, label }`. */
function geocodeFromBody(body: Record<string, unknown> | null, language: Language): GeocodeOutcome {
  const lat = numOf(body?.lat);
  const lng = numOf(body?.lng);
  if (lat !== undefined && lng !== undefined) {
    return { center: { lat, lng }, label: textOf(body?.label) || textOf(body?.name), error: '', unavailable: false };
  }
  const first = recordOf(listOf(body?.results)[0]);
  const location = recordOf(recordOf(first?.geometry)?.location);
  const latitude = numOf(location?.lat);
  const longitude = numOf(location?.lng);
  if (latitude !== undefined && longitude !== undefined) {
    return {
      center: { lat: latitude, lng: longitude },
      label: textOf(first?.formatted_address),
      error: '',
      unavailable: false,
    };
  }
  return {
    label: '',
    error: language === 'tr' ? 'Yer bulunamadı.' : 'The place could not be found.',
    unavailable: false,
  };
}

/* -------------------------------------------------------------- yandex --- */

function yandexSpans(center: GeoPoint, radiusM: number): { ll: string; spn: string } {
  const latSpan = radiusM / 111_000;
  const lngSpan = latSpan / Math.max(0.2, Math.cos((center.lat * Math.PI) / 180));
  return {
    ll: `${rounded(center.lng)},${rounded(center.lat)}`,
    spn: `${rounded(lngSpan)},${rounded(latSpan)}`,
  };
}

async function yandexShops(
  query: string,
  center: GeoPoint | undefined,
  radiusM: number,
  call: MapCall,
): Promise<{ places: Place[]; error: string; unavailable: boolean }> {
  const language = call.language ?? getLanguage();
  const spans = center ? yandexSpans(center, radiusM) : { ll: undefined, spn: undefined };
  if (call.keys.gateway) {
    const reply = await requestJson(withQuery(`${gatewayOrigin(call.keys.gateway)}/v1/places`, {
      provider: 'yandex',
      text: query,
      lang: language === 'tr' ? 'tr_TR' : 'en_US',
      results: 10,
      ...(center ? { ll: spans.ll, spn: spans.spn } : {}),
    }), call, { headers: gatewayHeaders(call) });
    if (reply.error) return { places: [], error: reply.error, unavailable: reply.unavailable };
    const rows = listOf(reply.body?.features).length ? listOf(reply.body?.features) : listOf(reply.body?.places);
    const places = rows
      .map((row) => placeFromYandex(row) ?? placeFromOsm(row))
      .filter((place): place is Place => Boolean(place));
    return { places, error: '', unavailable: false };
  }
  const key = call.keys.yandex ?? '';
  if (!key) return { places: [], error: 'Add a Google Maps or Yandex key to find shops.', unavailable: false };
  const reply = await requestJson(withQuery(YANDEX_SEARCH_URL, {
    apikey: key,
    text: query,
    type: 'biz',
    lang: language === 'tr' ? 'tr_TR' : 'en_US',
    results: 10,
    ...(center ? { ll: spans.ll, spn: spans.spn } : {}),
  }), call);
  if (reply.error) return { places: [], error: reply.error, unavailable: reply.unavailable };
  const places = listOf(reply.body?.features).map(placeFromYandex).filter((place): place is Place => Boolean(place));
  return { places, error: '', unavailable: false };
}

async function yandexGeocode(text: string, call: MapCall): Promise<GeocodeOutcome> {
  const language = call.language ?? getLanguage();
  if (call.keys.gateway) {
    const reply = await requestJson(withQuery(`${gatewayOrigin(call.keys.gateway)}/v1/geocode`, {
      provider: 'yandex',
      q: text,
      lang: language === 'tr' ? 'tr_TR' : 'en_US',
    }), call, { headers: gatewayHeaders(call) });
    if (reply.error) return { label: '', error: reply.error, unavailable: reply.unavailable };
    return yandexGeocodeFromBody(reply.body, language);
  }
  const key = call.keys.yandex ?? '';
  if (!key) return { label: '', error: '', unavailable: false };
  const reply = await requestJson(withQuery(YANDEX_GEOCODE_URL, {
    format: 'json',
    apikey: key,
    geocode: text,
    results: 1,
    lang: language === 'tr' ? 'tr_TR' : 'en_US',
  }), call);
  if (reply.error) return { label: '', error: reply.error, unavailable: reply.unavailable };
  return yandexGeocodeFromBody(reply.body, language);
}

function yandexGeocodeFromBody(body: Record<string, unknown> | null, language: Language): GeocodeOutcome {
  const collection = recordOf(recordOf(body?.response)?.GeoObjectCollection);
  const geoObject = recordOf(recordOf(listOf(collection?.featureMember)[0])?.GeoObject);
  const pos = textOf(recordOf(geoObject?.Point)?.pos).split(/\s+/);
  const lng = Number(pos[0]);
  const lat = Number(pos[1]);
  if (Number.isFinite(lat) && Number.isFinite(lng) && pos.length >= 2) {
    const metadata = recordOf(recordOf(geoObject?.metaDataProperty)?.GeocoderMetaData);
    return {
      center: { lat, lng },
      label: textOf(metadata?.text),
      error: '',
      unavailable: false,
    };
  }
  const normalizedLat = numOf(body?.lat);
  const normalizedLng = numOf(body?.lng);
  if (normalizedLat !== undefined && normalizedLng !== undefined) {
    return { center: { lat: normalizedLat, lng: normalizedLng }, label: textOf(body?.label), error: '', unavailable: false };
  }
  return {
    label: '',
    error: language === 'tr' ? 'Yer bulunamadı.' : 'The place could not be found.',
    unavailable: false,
  };
}

/* ---------------------------------------------------------------- public -- */

/** Shops matching `query`, merged from every provider this install can reach. */
export async function searchShops(
  input: { query: string; center?: GeoPoint; radiusM?: number } & MapCall,
): Promise<PlacesLookup> {
  const query = input.query.replace(/\s+/g, ' ').trim();
  if (!query) return { places: [], errors: ['The shop search had no words in it.'], unavailable: false };
  const hosted = Boolean(input.keys.gateway);
  const hasGoogle = hosted || Boolean(input.keys.googleMaps);
  const hasYandex = hosted || Boolean(input.keys.yandex);
  if (!hasGoogle && !hasYandex) {
    return { places: [], errors: ['Add a Google Maps or Yandex key to find shops.'], unavailable: false };
  }
  const radiusM = Math.max(500, Math.min(50_000, input.radiusM ?? 15_000));
  const [first, second] = mapProviderOrder(normalizeCountry(input.market));
  const find = (provider: 'google' | 'yandex') => (provider === 'google'
    ? googleShops(query, input.center, radiusM, input)
    : yandexShops(query, input.center, radiusM, input));
  const [primary, secondary] = await Promise.all([
    (first === 'google' ? hasGoogle : hasYandex) ? find(first) : null,
    (second === 'google' ? hasGoogle : hasYandex) ? find(second) : null,
  ]);
  const errors = [primary?.error ?? '', secondary?.error ?? ''].filter(Boolean);
  const unavailable = Boolean(primary?.unavailable || secondary?.unavailable);
  const places = mergePlaces([...(primary?.places ?? []), ...(secondary?.places ?? [])]);
  if (input.center) {
    for (const place of places) place.distanceM = haversineM(input.center, place);
    places.sort((a, b) => (a.distanceM ?? Number.MAX_SAFE_INTEGER) - (b.distanceM ?? Number.MAX_SAFE_INTEGER));
  }
  return { places, errors, unavailable };
}

/** A typed place as coordinates: Google first, then Yandex. */
export async function geocodePlace(text: string, call: MapCall): Promise<GeocodeOutcome> {
  const place = text.replace(/\s+/g, ' ').trim();
  if (!place) return { label: '', error: '', unavailable: false };
  const hosted = Boolean(call.keys.gateway);
  const hasGoogle = hosted || Boolean(call.keys.googleMaps);
  const hasYandex = hosted || Boolean(call.keys.yandex);
  if (!hasGoogle && !hasYandex) return { label: '', error: '', unavailable: false };
  const errors: string[] = [];
  let unavailable = false;
  for (const provider of mapProviderOrder(normalizeCountry(call.market))) {
    if (provider === 'google' && !hasGoogle) continue;
    if (provider === 'yandex' && !hasYandex) continue;
    const found = provider === 'google' ? await googleGeocode(place, call) : await yandexGeocode(place, call);
    if (found.center) return found;
    if (found.error) errors.push(found.error);
    unavailable = unavailable || found.unavailable;
  }
  return {
    label: '',
    error: errors[0] || ((call.language ?? getLanguage()) === 'tr' ? 'Yer bulunamadı.' : 'The place could not be found.'),
    unavailable,
  };
}
