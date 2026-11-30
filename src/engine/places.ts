export type PlaceSource = 'google' | 'yandex' | 'osm' | 'web';

export interface Place {
  id: string;
  name: string;
  /** e.g. 'Authorised dealer', 'Car service', 'Electronics store' */
  kind: string;
  /** Phosphor-friendly glyph key for the pin: 'wrench' | 'storefront' | 'gas' | 'device' | 'cart' | 'pin' */
  glyph: 'wrench' | 'storefront' | 'gas' | 'device' | 'cart' | 'pin';
  lat?: number;
  lng?: number;
  address?: string;
  phone?: string;
  website?: string;
  openingHours?: string;
  openNow?: boolean;
  /** HTTPS photo URL (Google Places photo media URL resolved without exposing a key in the URL when hosted) */
  photoUrl?: string;
  /** True when the photo sits behind the hosted photo route and needs the session bearer. */
  photoHosted?: boolean;
  /** map-provider rating, e.g. 4.6 from 128 reviews */
  rating?: { value: number; count?: number; provider: 'google' | 'yandex' };
  /** provider ids for exact deep links */
  googlePlaceId?: string;
  yandexOrgId?: string;
  /** metres from the reader, when their location is known */
  distanceM?: number;
  /** true when a brand/dealer page lists this shop as authorised */
  authorised?: boolean;
  /** a price this shop itself published, e.g. 'TRY 1549' */
  price?: string;
  /** source numbers [n] in the answer that mention this place */
  cites?: number[];
  source: PlaceSource;
  /** filled automatically for the top places, no extra tap needed */
  credibility?: PlaceCredibility;
}

export interface PlaceCredibility {
  /** 'trusted' = authorised on the brand's own dealer list or strong independent record;
   *  'mixed' = some complaints; 'warning' = repeated unresolved complaints, regulator notice or scam reports;
   *  'unknown' = nothing found either way */
  level: 'trusted' | 'mixed' | 'warning' | 'unknown';
  /** 0-100, for the gauge */
  score: number;
  /** one short line each, concrete: 'On Castrol's dealer list', '12 complaints on Şikayetvar, 9 resolved' */
  reasons: string[];
  complaints?: { total: number; resolved?: number; url?: string };
  rating?: { value: number; count?: number; url?: string };
  /** source numbers [n] backing it */
  cites?: number[];
}

export interface PriceEstimate {
  currency: string;
  low: number;     // p25
  typical: number; // median
  high: number;    // p75
  samples: number; // listings used
  /** individual listing prices used, for dots on the bar */
  points: { amount: number; label: string; url?: string }[];
}

export interface PlacesResult {
  /** what was searched, e.g. 'Castrol authorised dealers' */
  query: string;
  /** the area, e.g. 'Erenler, Sakarya' */
  area: string;
  center?: { lat: number; lng: number };
  places: Place[];
  estimate?: PriceEstimate;
  /** 'device' when GPS was used, 'text' when geocoded from the question */
  located: 'device' | 'text' | 'none';
}

export interface MapsLinks {
  google: string;
  yandex: string;
  /** The Yandex Maps app's own scheme; falls back to `yandex` when nothing opens it. */
  yandexApp: string;
  apple: string;
}

export function mapsLinks(place: Place): MapsLinks {
  const q = encodeURIComponent([place.name, place.address].filter(Boolean).join(', '));
  const at = place.lat !== undefined && place.lng !== undefined;
  const point = at ? `pt=${place.lng},${place.lat}&z=17&l=map` : '';
  return {
    google: place.googlePlaceId
      ? `https://www.google.com/maps/search/?api=1&query=${q}&query_place_id=${place.googlePlaceId}`
      : at
        ? `https://www.google.com/maps/search/?api=1&query=${place.lat},${place.lng}`
        : `https://www.google.com/maps/search/?api=1&query=${q}`,
    yandex: place.yandexOrgId
      ? `https://yandex.com/maps/org/${place.yandexOrgId}/`
      : at
        ? `https://yandex.com/maps/?${point}&text=${q}`
        : `https://yandex.com/maps/?text=${q}`,
    yandexApp: place.yandexOrgId
      ? `yandexmaps://maps.yandex.com/?ol=biz&oid=${place.yandexOrgId}`
      : at
        ? `yandexmaps://maps.yandex.com/?${point}&text=${q}`
        : `yandexmaps://maps.yandex.com/?text=${q}`,
    apple: at
      ? `https://maps.apple.com/?q=${q}&ll=${place.lat},${place.lng}`
      : `https://maps.apple.com/?q=${q}`,
  };
}
