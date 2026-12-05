import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { existsSync, mkdtempSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createTestHarness, type TestHarness } from '@chrischall/mcp-utils/test';
import { routesTools } from '../../src/tools/routes.js';
import { command, fakeMapsGog, positionals, type MapsFixtures } from '../support/fake-maps.js';

let home: string;
let harness: TestHarness;
const ORIGINAL_ENV = { ...process.env };

type Result = Awaited<ReturnType<TestHarness['callTool']>>;
const text = (r: Result): string => (r.content as Array<{ type: string; text: string }>).map((c) => c.text).join('\n');

/** The `--flag=value` args of one argv, minus the runner's globals. */
const flags = (argv: string[]): string[] => argv
  .slice(0, argv.includes('--') ? argv.indexOf('--') : argv.length)
  .filter((a) => a.startsWith('--') && a.includes('=') && a !== '--color=never');

async function start(fx: MapsFixtures = {}): Promise<ReturnType<typeof fakeMapsGog>> {
  const gog = fakeMapsGog(fx);
  await harness?.close();
  harness = await createTestHarness(routesTools({ spawner: gog.spawner }));
  return gog;
}

const ROUTE = {
  status: 'OK',
  routes: [{ summary: 'I-4 E', legs: [{ start_address: 'Tampa, FL, USA', end_address: 'Orlando, FL, USA', duration: { text: '1 h 25 min' } }] }],
};

beforeEach(() => {
  // Every tool here must leave the Places cache (~/.gogcli-mcp/places-cache.json) alone.
  home = mkdtempSync(join(tmpdir(), 'routes-tools-test-'));
  process.env = { ...ORIGINAL_ENV, HOME: home };
});

afterEach(async () => {
  await harness?.close();
  expect(existsSync(join(home, '.gogcli-mcp')), 'a route tool wrote the Places cache').toBe(false);
  process.env = ORIGINAL_ENV;
  await rm(home, { recursive: true, force: true });
});

describe('gog_maps_directions', () => {
  it('runs gog maps directions with flags only and returns gog\'s JSON, minified', async () => {
    const gog = await start({ directions: ROUTE });
    const r = await harness.callTool('gog_maps_directions', {
      origin: 'Tampa, FL', destination: 'place_id:ChIJ_orlando', mode: 'driving', language: 'en', region: 'us',
    });
    expect(r.isError).toBeFalsy();
    expect(text(r)).toBe(JSON.stringify({ directions: ROUTE }));
    const [argv] = gog.argvs;
    expect(command(argv!)).toEqual(['maps', 'directions']);
    expect(positionals(argv!)).toEqual([]);
    expect(flags(argv!)).toEqual([
      '--origin=Tampa, FL', '--destination=place_id:ChIJ_orlando', '--mode=driving', '--language=en', '--region=us',
    ]);
  });

  it('rejects a travel mode gog does not know', async () => {
    const gog = await start();
    const r = await harness.callTool('gog_maps_directions', { origin: 'A', destination: 'B', mode: 'flying' });
    expect(r.isError).toBe(true);
    expect(gog.argvs).toEqual([]);
  });

  it('returns a gog failure as a tool error with secrets redacted', async () => {
    const gog = fakeMapsGog({ fail: () => 'maps API error: REQUEST_DENIED for key AIzaSyA1234567890abcdefghijklmnopqrstuv' });
    harness = await createTestHarness(routesTools({ spawner: gog.spawner }));
    const r = await harness.callTool('gog_maps_directions', { origin: 'A', destination: 'B' });
    expect(r.isError).toBe(true);
    expect(text(r)).toContain('REQUEST_DENIED');
    expect(text(r)).not.toContain('AIzaSyA1234567890abcdefghijklmnopqrstuv');
  });
});

describe('gog_maps_distance', () => {
  it('runs one matrix with the lists comma-joined (commas inside an address become spaces)', async () => {
    const matrix = { status: 'OK', origin_addresses: ['Tampa'], destination_addresses: ['Orlando', 'Miami'], rows: [] };
    const gog = await start({ distance: matrix });
    const r = await harness.callTool('gog_maps_distance', {
      origins: ['Tampa, FL'], destinations: ['Orlando, FL', 'Miami'], mode: 'walking', units: 'metric',
    });
    expect(r.isError).toBeFalsy();
    expect(JSON.parse(text(r))).toEqual({ distanceMatrix: matrix });
    expect(flags(gog.argvs[0]!)).toEqual([
      '--origins=Tampa FL', '--destinations=Orlando FL,Miami', '--mode=walking', '--units=metric',
    ]);
  });

  it('refuses coordinates without running gog', async () => {
    const gog = await start();
    const r = await harness.callTool('gog_maps_distance', { origins: ['27.96,-82.46'], destinations: ['Miami'] });
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(/origin 1 is coordinates/);
    expect(gog.argvs).toEqual([]);
  });

  it('refuses more than 100 origin × destination pairs without running gog', async () => {
    const gog = await start();
    const eleven = Array.from({ length: 11 }, (_, i) => `Stop ${i + 1}`);
    const tooMany = await harness.callTool('gog_maps_distance', { origins: eleven, destinations: eleven.slice(0, 10) });
    expect(tooMany.isError).toBe(true);
    expect(text(tooMany)).toMatch(/110 origin × destination pairs.*100/);
    expect(gog.argvs).toEqual([]);
    const ten = await harness.callTool('gog_maps_distance', { origins: eleven.slice(0, 10), destinations: eleven.slice(0, 10) });
    expect(ten.isError).toBeFalsy();
  });

  it('rejects an empty list or unit system gog does not know', async () => {
    const gog = await start();
    expect((await harness.callTool('gog_maps_distance', { origins: [], destinations: ['B'] })).isError).toBe(true);
    expect((await harness.callTool('gog_maps_distance', { origins: ['A'], destinations: ['B'], units: 'furlongs' })).isError).toBe(true);
    expect(gog.argvs).toEqual([]);
  });
});

describe('gog_maps_reverse_geocode', () => {
  it('runs gog maps reverse-geocode with stringified coordinates and returns gog\'s JSON', async () => {
    const geocode = { status: 'OK', results: [{ formatted_address: '1910 N Ola Ave, Tampa, FL 33602, USA', place_id: 'ChIJ_armature' }] };
    const gog = await start({ reverse: geocode });
    const r = await harness.callTool('gog_maps_reverse_geocode', { lat: 27.9606, lng: -82.4637, language: 'en' });
    expect(r.isError).toBeFalsy();
    expect(JSON.parse(text(r))).toEqual({ geocode });
    expect(flags(gog.argvs[0]!)).toEqual(['--lat=27.9606', '--lng=-82.4637', '--language=en']);
  });

  it('rejects coordinates out of range', async () => {
    const gog = await start();
    expect((await harness.callTool('gog_maps_reverse_geocode', { lat: 91, lng: 0 })).isError).toBe(true);
    expect((await harness.callTool('gog_maps_reverse_geocode', { lat: 0, lng: -181 })).isError).toBe(true);
    expect(gog.argvs).toEqual([]);
  });

  it('uses the real gog spawner by default (no deps)', () => {
    expect(typeof routesTools()).toBe('function');
  });
});
