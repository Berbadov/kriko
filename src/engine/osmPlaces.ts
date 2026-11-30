/**
 * Local places from OpenStreetMap, through the Kriko server (`GET|POST
 * /v1/places`). Pure: no React Native import, so the offline suite covers the
 * tool, the parsing, the opening-hours wording and the action links.
 *
 * The phone never reads a location: the area is whatever the reader typed.
 * Each place found becomes a numbered source carrying its facts, and a
 * `places` visual block cites those numbers, so a card can only show a business
 * the lookup really returned.
 */

export type PlaceLanguage = 'en' | 'tr';

export const OSM_ATTRIBUTION = '© OpenStreetMap contributors';
export const OSM_COPYRIGHT_URL = 'https://www.openstreetmap.org/copyright';

export interface PlaceHours {
  raw: string;
  /** null when the hours text is outside what the server reads. */
  openNow: boolean | null;
  closesAt?: string;
  nextOpen?: { weekday: string; time: string; inDays: number };
}

export interface PlaceFact {
  id: string;
  name: string;
  /** OSM tag value such as car_repair, fuel or pharmacy. */
  category: string;
  brand?: string;
  address?: string;
  phone?: string;
  website?: string;
  hours?: PlaceHours;
  lat: number;
  lon: number;
  distanceM: number;
  osmUrl: string;
}

export interface PlacesLookup {
  places: PlaceFact[];
  area: string;
  /** OSM could not be reached in time; the answer must come from the web. */
  unavailable: boolean;
  /** No area was given, or none was found. */
  needsArea: boolean;
  error?: string;
  code?: string;
}

/** Offered only to a hosted turn about a local business. */
export const FIND_PLACES_TOOL = {
  type: 'function',
  function: {
    name: 'find_places',
    description:
      'Look up local businesses on OpenStreetMap (free): authorised dealers, service points, shops, fuel stations, pharmacies. Use it once when the reader asks for a business in a named area, with the brand or business kind in query and the area in near. Each result carries a number to cite, its address, phone, website and opening state. OpenStreetMap misses many small businesses, so also search the web and never present an empty result as "there is none".',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', minLength: 1, maxLength: 120, description: 'Brand or business kind, without the area: "Castrol servis", "Shell istasyonu", "eczane".' },
        near: { type: 'string', maxLength: 120, description: 'Neighbourhood, district and city as the reader wrote them: "Erenler, Sakarya".' },
      },
      required: ['query', 'near'],
      additionalProperties: false,
    },
  },
} as const;

export type PostJson = (
  url: string,
  key: string,
  body: unknown,
  signal: AbortSignal | undefined,
  timeoutMs: number,
  headers?: Record<string, string>,
) => Promise<Record<string, unknown>>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function clip(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const text = value.replace(/\s+/g, ' ').trim();
  return text ? text.slice(0, max) : undefined;
}

/** A place the server returned, or null when it is not one this app can stand behind. */
export function placeFactOf(raw: unknown): PlaceFact | null {
  if (!isRecord(raw)) return null;
  const name = clip(raw.name, 160);
  const id = clip(raw.id, 40);
  const lat = typeof raw.lat === 'number' ? raw.lat : NaN;
  const lon = typeof raw.lon === 'number' ? raw.lon : NaN;
  const osmUrl = clip(raw.osmUrl, 200);
  if (!name || !id || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  if (!osmUrl || !/^https:\/\/www\.openstreetmap\.org\//.test(osmUrl)) return null;
  const hours = isRecord(raw.openingHours) && clip(raw.openingHours.raw, 300)
    ? ((): PlaceHours => {
        const source = raw.openingHours as Record<string, unknown>;
        const next = isRecord(source.nextOpen) ? source.nextOpen : null;
        const time = clip(next?.time, 5);
        const weekday = clip(next?.weekday, 2);
        return {
          raw: clip(source.raw, 300) as string,
          openNow: typeof source.openNow === 'boolean' ? source.openNow : null,
          ...(clip(source.closesAt, 5) ? { closesAt: clip(source.closesAt, 5) } : {}),
          ...(time && weekday && typeof next?.inDays === 'number' ? { nextOpen: { weekday, time, inDays: next.inDays } } : {}),
        };
      })()
    : undefined;
  return {
    id,
    name,
    category: clip(raw.category, 40) ?? 'place',
    ...(clip(raw.brand, 80) ? { brand: clip(raw.brand, 80) } : {}),
    ...(clip(raw.address, 200) ? { address: clip(raw.address, 200) } : {}),
    ...(clip(raw.phone, 40) ? { phone: clip(raw.phone, 40) } : {}),
    ...(websiteOf(raw.website) ? { website: websiteOf(raw.website) } : {}),
    ...(hours ? { hours } : {}),
    lat,
    lon,
    distanceM: typeof raw.distanceM === 'number' && Number.isFinite(raw.distanceM) ? Math.max(0, Math.round(raw.distanceM)) : 0,
    osmUrl,
  };
}

/** An http(s) address only; a bare domain gets https. */
export function websiteOf(value: unknown): string | undefined {
  const text = clip(value, 300);
  if (!text) return undefined;
  const full = /^https?:\/\//i.test(text) ? text : /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(text) ? `https://${text}` : '';
  return /^https?:\/\/[^\s]+$/i.test(full) ? full : undefined;
}

/** The server's `/v1/places` route, derived from the turn's own search route (same turn, same bearer). */
export function placesUrl(searchUrl: string): string {
  return searchUrl.replace('/v1/search', '/v1/places');
}

export async function lookupPlaces(input: {
  post: PostJson;
  route: { url: string; key: string; headers?: Record<string, string> };
  query: string;
  near: string;
  signal?: AbortSignal;
  timeoutMs: number;
}): Promise<PlacesLookup> {
  try {
    const data = await input.post(
      placesUrl(input.route.url),
      input.route.key,
      { q: input.query.slice(0, 200), near: input.near.slice(0, 120) },
      input.signal,
      input.timeoutMs,
      input.route.headers,
    );
    const rows = Array.isArray(data.places) ? data.places : [];
    const places = rows.map(placeFactOf).filter((place): place is PlaceFact => place !== null).slice(0, 8);
    const area = isRecord(data.area) ? clip(data.area.name, 160) ?? '' : '';
    return { places, area, unavailable: data.unavailable === true, needsArea: data.needsArea === true };
  } catch (error) {
    if (error instanceof Error && error.name === 'RequestAborted') throw error;
    const failure = isRecord(error) ? error : {};
    const code = typeof failure.code === 'string' ? failure.code : '';
    const message = error instanceof Error ? error.message.slice(0, 200) : 'the places service could not be reached';
    return { places: [], area: '', unavailable: true, needsArea: false, error: message, ...(code ? { code } : {}) };
  }
}

/* ------------------------------------------------------------------ wording -- */

const WEEKDAY_NAMES: Record<PlaceLanguage, Record<string, string>> = {
  en: { Mo: 'Monday', Tu: 'Tuesday', We: 'Wednesday', Th: 'Thursday', Fr: 'Friday', Sa: 'Saturday', Su: 'Sunday' },
  tr: { Mo: 'Pazartesi', Tu: 'Salı', We: 'Çarşamba', Th: 'Perşembe', Fr: 'Cuma', Sa: 'Cumartesi', Su: 'Pazar' },
};

export interface PlaceStatus {
  tone: 'open' | 'closed' | 'unknown';
  text: string;
}

/** "Open now · closes 18:00", "Closed · opens tomorrow 09:00": what the hours say right now. */
export function placeStatus(hours: PlaceHours | undefined, lang: PlaceLanguage): PlaceStatus | null {
  if (!hours || hours.openNow === null) return null;
  const tr = lang === 'tr';
  if (hours.openNow) {
    return { tone: 'open', text: hours.closesAt ? `${tr ? 'Şu an açık' : 'Open now'} · ${tr ? 'kapanış' : 'closes'} ${hours.closesAt}` : (tr ? 'Şu an açık' : 'Open now') };
  }
  const next = hours.nextOpen;
  if (!next) return { tone: 'closed', text: tr ? 'Şu an kapalı' : 'Closed now' };
  const when = next.inDays === 0
    ? (tr ? 'bugün' : 'today')
    : next.inDays === 1
      ? (tr ? 'yarın' : 'tomorrow')
      : WEEKDAY_NAMES[lang][next.weekday] ?? next.weekday;
  return { tone: 'closed', text: `${tr ? 'Kapalı' : 'Closed'} · ${tr ? 'açılış' : 'opens'} ${when} ${next.time}` };
}

export function distanceLabel(metres: number, lang: PlaceLanguage): string {
  if (!Number.isFinite(metres) || metres < 0) return '';
  if (metres < 1000) return `${Math.round(metres / 10) * 10 || 10} m`;
  const km = (metres / 1000).toFixed(metres < 10_000 ? 1 : 0);
  return `${lang === 'tr' ? km.replace('.', ',') : km} km`;
}

const CATEGORY_LABELS: Record<string, [string, string]> = {
  car_repair: ['Car service', 'Oto servis'],
  car: ['Car dealer', 'Araç bayii'],
  car_parts: ['Auto parts', 'Yedek parça'],
  tyres: ['Tyre shop', 'Lastikçi'],
  car_wash: ['Car wash', 'Oto yıkama'],
  fuel: ['Fuel station', 'Akaryakıt istasyonu'],
  pharmacy: ['Pharmacy', 'Eczane'],
  hospital: ['Hospital', 'Hastane'],
  clinic: ['Clinic', 'Klinik'],
  bank: ['Bank', 'Banka'],
  atm: ['ATM', 'ATM'],
  hairdresser: ['Hairdresser', 'Kuaför'],
  barber: ['Barber', 'Berber'],
  restaurant: ['Restaurant', 'Restoran'],
  fast_food: ['Fast food', 'Fast food'],
  cafe: ['Café', 'Kafe'],
  supermarket: ['Supermarket', 'Süpermarket'],
  convenience: ['Convenience store', 'Bakkal'],
  bakery: ['Bakery', 'Fırın'],
  pastry: ['Pastry shop', 'Pastane'],
  hotel: ['Hotel', 'Otel'],
  electronics: ['Electronics store', 'Elektronik mağazası'],
  computer: ['Computer shop', 'Bilgisayar mağazası'],
  mobile_phone: ['Phone shop', 'Telefoncu'],
  furniture: ['Furniture store', 'Mobilya mağazası'],
  paint: ['Paint shop', 'Boya mağazası'],
  doityourself: ['Hardware store', 'Yapı market'],
  hardware: ['Hardware store', 'Hırdavatçı'],
};

export function categoryLabel(category: string, lang: PlaceLanguage): string {
  const known = CATEGORY_LABELS[category];
  if (known) return known[lang === 'tr' ? 1 : 0];
  if (lang === 'tr') return 'İşletme';
  const plain = category.replace(/_/g, ' ');
  return plain === 'place' ? 'Business' : plain.charAt(0).toUpperCase() + plain.slice(1);
}

export type PlaceGlyph = 'wrench' | 'gas' | 'store' | 'pin';

export function placeGlyph(category: string): PlaceGlyph {
  if (['car_repair', 'car', 'car_parts', 'tyres', 'car_wash'].includes(category)) return 'wrench';
  if (category === 'fuel') return 'gas';
  return category === 'place' ? 'pin' : 'store';
}

/* ------------------------------------------------------------------ actions -- */

/** `tel:` with the digits and a leading plus only; null when nothing dialable is left. */
export function callUrl(phone: string | undefined): string | null {
  const digits = (phone ?? '').replace(/[^\d+]/g, '');
  return digits.replace(/\D/g, '').length >= 5 ? `tel:${digits}` : null;
}

/**
 * Directions open the phone's own maps app on the pin: Android's `geo:` intent
 * (Google Maps or whatever the reader keeps), Apple Maps on iOS, and the
 * OpenStreetMap page on the web.
 */
export function directionsUrl(place: { name: string; lat: number; lon: number }, platform: string): string {
  const { lat, lon } = place;
  const label = encodeURIComponent(place.name.replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim());
  if (platform === 'android') return `geo:${lat},${lon}?q=${lat},${lon}(${label})`;
  if (platform === 'ios') return `https://maps.apple.com/?ll=${lat},${lon}&q=${label}`;
  return `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=17/${lat}/${lon}`;
}

/* ------------------------------------------------------------ model's view -- */

/** What the model reads back: compact, numbered, with the app's own wording of the open state. */
export function placesForModel(lookup: PlacesLookup, numbers: number[]): Record<string, unknown> {
  if (lookup.needsArea) {
    return { places: [], note: 'No area was given or found. Ask the reader for the neighbourhood and city, or search the web.' };
  }
  if (lookup.unavailable) {
    return { places: [], error: lookup.error ?? 'OpenStreetMap did not answer in time', note: 'Use the search tool for this question instead.' };
  }
  if (!lookup.places.length) {
    return { area: lookup.area, places: [], note: 'OpenStreetMap lists no matching business here. That does not mean none exists: search the web and say what you could not confirm.' };
  }
  return {
    area: lookup.area,
    source: 'OpenStreetMap',
    places: lookup.places.map((place, index) => {
      const status = placeStatus(place.hours, 'en');
      return {
        n: numbers[index],
        name: place.name,
        kind: categoryLabel(place.category, 'en'),
        ...(place.address ? { address: place.address } : {}),
        ...(place.phone ? { phone: place.phone } : {}),
        ...(place.website ? { website: place.website } : {}),
        ...(status ? { hours: status.text } : place.hours ? { hours_raw: place.hours.raw } : {}),
        distance: distanceLabel(place.distanceM, 'en'),
      };
    }),
    note: 'Cite a place by its n. To draw cards for the best matches, add one kriko block {"type":"places","cites":[n,...]} using only these numbers, and keep the prose to the one or two lines the card does not carry. OpenStreetMap misses many small businesses: also search the web. Never invent an address, phone number or hours.',
  };
}
