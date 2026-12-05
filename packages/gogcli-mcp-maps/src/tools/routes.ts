/**
 * gog_maps_directions / gog_maps_distance / gog_maps_reverse_geocode — travel
 * time, distance and the address at a point, through gog (`gog maps
 * directions|distance|reverse-geocode`, since gog 0.48.0). gog's JSON is
 * passed through as it comes and is NEVER cached: unlike place ids and
 * coordinates, the Maps Platform terms leave no room to keep these answers,
 * so this module never touches places-cache.ts. Every call is one billed
 * Google request on the `places_api_key` in gog's own config.
 *
 * These tools are separate from gog_trip_map, which stays pins, not a route.
 */
import type { CallToolResult, McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { minifiedResult } from '@chrischall/mcp-utils';
import type { Spawner } from '../../../gogcli-mcp/src/lib.js';
import { DISTANCE_UNITS, TRAVEL_MODES, directions, distanceMatrix, reverseGeocode } from '../places-gog.js';
import { failure } from './places.js';

export interface RoutesToolDeps {
  spawner?: Spawner;
}

/** Google's ceiling for one Distance Matrix request (origins × destinations). */
export const MAX_MATRIX_ELEMENTS = 100;

const BILLED =
  'One billed Google request through the places_api_key in gog\'s config; the answer is not cached.';
const LEGACY = (api: string) =>
  `Uses Google's legacy ${api} API, which must be enabled for that key (Google stopped offering the legacy APIs to `
  + 'new projects in 2025).';

const placeParam = (what: string) => z.string().trim().min(1).max(500).describe(
  `${what}: an address, "place_id:<id>" (from gog_places_search/resolve), or "lat,lng"`,
);
const matrixItem = z.string().trim().min(1).max(300);
const modeParam = z.enum(TRAVEL_MODES).optional().describe('Travel mode (Google\'s default is driving)');
const languageParam = z.string().trim().min(2).max(35).optional().describe('BCP-47 language for the returned text, e.g. "en" or "es-419"');
const regionParam = z.string().trim().min(2).max(10).optional().describe('Region bias as a ccTLD-style code, e.g. "us" or "uk"');

async function passThrough(call: () => Promise<unknown>): Promise<CallToolResult> {
  try {
    return minifiedResult(await call());
  } catch (err) {
    return failure(err);
  }
}

export function routesTools(deps: RoutesToolDeps = {}): (server: McpServer) => void {
  const { spawner } = deps;
  return (server: McpServer) => {
    server.registerTool('gog_maps_directions', {
      description:
        'Travel options between two places: Google\'s suggested routes with distance and travel time per leg and '
        + 'step-by-step instructions, as gog returns them (`gog maps directions`). ' + BILLED + ' '
        + LEGACY('Directions'),
      annotations: { readOnlyHint: true, openWorldHint: true },
      inputSchema: z.object({
        origin: placeParam('Where to start'),
        destination: placeParam('Where to go'),
        mode: modeParam,
        language: languageParam,
        region: regionParam,
      }),
    }, async ({ origin, destination, mode, language, region }) =>
      passThrough(() => directions(origin, destination, { mode, language, region, spawner })));

    server.registerTool('gog_maps_distance', {
      description:
        'Distance and travel time for every origin × destination pair in one request (`gog maps distance`), '
        + `at most ${MAX_MATRIX_ELEMENTS} pairs. Give each origin and destination as its own list item (gog joins `
        + 'them into Google\'s pipe-separated list): an address or "place_id:<id>". gog 0.48 splits on commas, so '
        + 'commas inside an address are turned into spaces, and "lat,lng" coordinates are refused (reverse-geocode '
        + 'them first). Billed per pair. ' + BILLED + ' ' + LEGACY('Distance Matrix'),
      annotations: { readOnlyHint: true, openWorldHint: true },
      inputSchema: z.object({
        origins: z.array(matrixItem).min(1).max(25).describe('Starting points, one per item (1-25)'),
        destinations: z.array(matrixItem).min(1).max(25).describe('End points, one per item (1-25)'),
        mode: modeParam,
        units: z.enum(DISTANCE_UNITS).optional().describe('Units for the distance text (Google\'s default follows the origin\'s country)'),
        language: languageParam,
        region: regionParam,
      }),
    }, async ({ origins, destinations, mode, units, language, region }) => {
      const pairs = origins.length * destinations.length;
      if (pairs > MAX_MATRIX_ELEMENTS) {
        return failure(
          `${pairs} origin × destination pairs; Google allows at most ${MAX_MATRIX_ELEMENTS} per request. Split the lists.`,
        );
      }
      return passThrough(() => distanceMatrix(origins, destinations, { mode, units, language, region, spawner }));
    });

    server.registerTool('gog_maps_reverse_geocode', {
      description:
        'The addresses and place ids Google has at a point (`gog maps reverse-geocode`), most specific first. '
        + BILLED + ' Uses the Geocoding API.',
      annotations: { readOnlyHint: true, openWorldHint: true },
      inputSchema: z.object({
        lat: z.number().min(-90).max(90).describe('Latitude in decimal degrees'),
        lng: z.number().min(-180).max(180).describe('Longitude in decimal degrees'),
        language: languageParam,
        region: regionParam,
      }),
    }, async ({ lat, lng, language, region }) =>
      passThrough(() => reverseGeocode(lat, lng, { language, region, spawner })));
  };
}
