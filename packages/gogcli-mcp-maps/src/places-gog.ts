/**
 * Google Places and Geocoding THROUGH gog (runner.ts) — this package opens no
 * network connection of its own and never sees an API key: gog reads
 * `places_api_key` from its own config and makes the request.
 *
 * Three gog maps reads feed the policy-bounded Places cache (places-service.ts),
 * wrapped as they are (JSON mode is the runner's global `--json`):
 *  - `gog maps places search <query>`  → `{"place":{id,name,formatted_address,google_maps_uri}}`,
 *    the TOP match only (no coordinates, no location bias, no result count);
 *    no match is a gog failure whose message says "no places matched".
 *  - `gog maps places details <id>`    → the same `{"place":{…}}` shape.
 *  - `gog maps geocode <address>`      → `{"geocode":{status,results:[{place_id,geometry:{location:{lat,lng}}}]}}`;
 *    ZERO_RESULTS is a success with no results.
 *
 * Three more (also since gog 0.48.0) are passed through UNCACHED by
 * tools/routes.ts — the Maps Platform terms do not allow keeping them:
 *  - `gog maps directions --origin= --destination=`   → `{"directions":{…}}` (legacy Directions API).
 *  - `gog maps distance --origins= --destinations=`   → `{"distanceMatrix":{…}}` (legacy Distance Matrix API).
 *  - `gog maps reverse-geocode --lat= --lng=`         → `{"geocode":{…}}` (Geocoding API).
 */
import { pos, run, type Spawner } from '../../gogcli-mcp/src/lib.js';

/** A place as gog returns it, camel-cased. */
export interface GogPlace {
  id: string;
  name?: string;
  formattedAddress?: string;
  googleMapsUri?: string;
}

export interface GeocodeHit {
  lat: number;
  lng: number;
  /** The geocoder's own place id for the point it found. */
  placeId?: string;
}

export interface GogMapsOps {
  spawner?: Spawner;
}

interface GogPlaceJson {
  id?: string;
  name?: string;
  formatted_address?: string;
  google_maps_uri?: string;
}

const NO_MATCH = /no places matched/i;

function placeOf(raw: GogPlaceJson | null | undefined, fallbackId?: string): GogPlace | undefined {
  if (!raw) return undefined;
  const id = raw.id || fallbackId;
  if (!id) return undefined;
  const place: GogPlace = { id };
  if (raw.name) place.name = raw.name;
  if (raw.formatted_address) place.formattedAddress = raw.formatted_address;
  if (raw.google_maps_uri) place.googleMapsUri = raw.google_maps_uri;
  return place;
}

async function gog<T>(args: Parameters<typeof run>[0], ops: GogMapsOps): Promise<T> {
  return JSON.parse(await run(args, { spawner: ops.spawner })) as T;
}

/** The top Places Text Search match for `query`, or undefined when there is none. */
export async function searchPlace(query: string, ops: GogMapsOps = {}): Promise<GogPlace | undefined> {
  try {
    const out = await gog<{ place?: GogPlaceJson | null }>(['maps', 'places', 'search', pos(query)], ops);
    return placeOf(out.place);
  } catch (err) {
    if (NO_MATCH.test((err as Error).message)) return undefined;
    throw err;
  }
}

/** Place Details for one id ("places/" prefix accepted). Throws when gog fails. */
export async function placeDetails(placeId: string, ops: GogMapsOps = {}): Promise<GogPlace> {
  const id = placeId.startsWith('places/') ? placeId.slice('places/'.length) : placeId;
  const out = await gog<{ place?: GogPlaceJson | null }>(['maps', 'places', 'details', pos(id)], ops);
  const place = placeOf(out.place, id);
  if (!place) throw new Error(`gog maps places details returned no place for ${id}`);
  return place;
}

/** The first geocoding result for an address, or undefined when there is none. */
export async function geocodeAddress(address: string, ops: GogMapsOps = {}): Promise<GeocodeHit | undefined> {
  const out = await gog<{
    geocode?: { results?: Array<{ place_id?: string; geometry?: { location?: { lat?: unknown; lng?: unknown } } }> };
  }>(['maps', 'geocode', pos(address)], ops);
  const first = out.geocode?.results?.[0];
  const loc = first?.geometry?.location;
  if (typeof loc?.lat !== 'number' || typeof loc.lng !== 'number') return undefined;
  const hit: GeocodeHit = { lat: loc.lat, lng: loc.lng };
  if (first!.place_id) hit.placeId = first!.place_id;
  return hit;
}

/** gog's travel modes (`normalizeMapsMode`). */
export const TRAVEL_MODES = ['driving', 'walking', 'bicycling', 'transit'] as const;
export type TravelMode = (typeof TRAVEL_MODES)[number];

/** gog's distance units (`normalizeMapsUnits`). */
export const DISTANCE_UNITS = ['metric', 'imperial'] as const;
export type DistanceUnits = (typeof DISTANCE_UNITS)[number];

export interface LocaleOptions extends GogMapsOps {
  /** BCP-47 language code for the returned text. */
  language?: string;
  /** Region bias (a ccTLD-style code such as "us"). */
  region?: string;
}

export interface RouteOptions extends LocaleOptions {
  mode?: TravelMode;
}

export interface DistanceOptions extends RouteOptions {
  units?: DistanceUnits;
}

function withOptions(args: string[], opts: DistanceOptions): string[] {
  if (opts.mode) args.push(`--mode=${opts.mode}`);
  if (opts.units) args.push(`--units=${opts.units}`);
  if (opts.language) args.push(`--language=${opts.language}`);
  if (opts.region) args.push(`--region=${opts.region}`);
  return args;
}

/** `gog maps directions`: gog's JSON, untouched and uncached. */
export async function directions(origin: string, destination: string, opts: RouteOptions = {}): Promise<unknown> {
  return gog(withOptions(['maps', 'directions', `--origin=${origin}`, `--destination=${destination}`], opts), opts);
}

const COORDINATE_PAIR = /^[-+]?\d+(?:\.\d+)?\s*,\s*[-+]?\d+(?:\.\d+)?$/;

/**
 * One `--origins`/`--destinations` value. gog 0.48 splits it on EVERY comma
 * (`splitCSV`) and joins the parts with "|" for Google, so a comma inside an
 * address would make two stops. Commas in an address become spaces (Google
 * reads "1910 N Ola Ave Tampa FL" the same); a "lat,lng" pair cannot survive
 * the split at all, and a "|" would be read by Google as a separator, so both
 * are refused with a message naming the item.
 */
export function matrixArg(items: string[], label: 'origin' | 'destination'): string {
  return items.map((raw, i) => {
    const item = raw.trim();
    if (item.includes('|')) {
      throw new Error(`${label} ${i + 1} contains "|", which Google reads as a separator between ${label}s: give each one as its own item`);
    }
    if (COORDINATE_PAIR.test(item)) {
      throw new Error(
        `${label} ${i + 1} is coordinates ("${item}"), which gog 0.48 splits on the comma into two ${label}s. `
        + 'Use an address or "place_id:<id>" instead (gog_maps_reverse_geocode returns both for a point).',
      );
    }
    return item.split(/\s*,\s*/).filter(Boolean).join(' ');
  }).join(',');
}

/** `gog maps distance`: one origins × destinations matrix, gog's JSON untouched and uncached. */
export async function distanceMatrix(origins: string[], destinations: string[], opts: DistanceOptions = {}): Promise<unknown> {
  const args = [
    'maps', 'distance', `--origins=${matrixArg(origins, 'origin')}`, `--destinations=${matrixArg(destinations, 'destination')}`,
  ];
  return gog(withOptions(args, opts), opts);
}

/** `gog maps reverse-geocode`: the addresses at a point, gog's JSON untouched and uncached. */
export async function reverseGeocode(lat: number, lng: number, opts: LocaleOptions = {}): Promise<unknown> {
  return gog(withOptions(['maps', 'reverse-geocode', `--lat=${String(lat)}`, `--lng=${String(lng)}`], opts), opts);
}
