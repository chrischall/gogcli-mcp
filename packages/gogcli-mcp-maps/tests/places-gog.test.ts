import { describe, it, expect } from 'vitest';
import {
  directions, distanceMatrix, geocodeAddress, matrixArg, placeDetails, reverseGeocode, searchPlace,
} from '../src/places-gog.js';
import { ARMATURE, command, fakeMapsGog, GEO, positionals } from './support/fake-maps.js';

describe('searchPlace (gog maps places search)', () => {
  it('runs the query as one positional and maps gog\'s snake_case place', async () => {
    const gog = fakeMapsGog({ search: { Armature: ARMATURE } });
    const place = await searchPlace('-Armature Works, Tampa', { spawner: gog.spawner });
    expect(place).toEqual({
      id: 'ChIJ_armature',
      name: 'Armature Works',
      formattedAddress: '1910 N Ola Ave, Tampa, FL 33602, USA',
      googleMapsUri: 'https://maps.google.com/?cid=1',
    });
    const [argv] = gog.calls('maps', 'places', 'search');
    expect(argv).toEqual(expect.arrayContaining(['--json', '--no-input']));
    // A query starting with "-" is data, never a flag.
    expect(positionals(argv!)).toEqual(['-Armature Works, Tampa']);
  });

  it('returns undefined when gog finds no match', async () => {
    const gog = fakeMapsGog();
    await expect(searchPlace('Nowhere', { spawner: gog.spawner })).resolves.toBeUndefined();
  });

  it('returns undefined for a place with no id, and rethrows any other gog failure', async () => {
    const empty = fakeMapsGog({ search: { X: { id: '' } } });
    await expect(searchPlace('X', { spawner: empty.spawner })).resolves.toBeUndefined();
    const broken = fakeMapsGog({ fail: () => 'Google Maps/Places API key required' });
    await expect(searchPlace('X', { spawner: broken.spawner })).rejects.toThrow(/API key required/);
  });

  it('treats output without a place object as no match', async () => {
    const gog = fakeMapsGog({ search: { X: null } });
    await expect(searchPlace('X', { spawner: gog.spawner })).resolves.toBeUndefined();
  });
});

describe('placeDetails (gog maps places details)', () => {
  it('fetches by id, stripping a "places/" prefix', async () => {
    const gog = fakeMapsGog({ details: { ChIJ_armature: ARMATURE } });
    const place = await placeDetails('places/ChIJ_armature', { spawner: gog.spawner });
    expect(place.name).toBe('Armature Works');
    expect(positionals(gog.calls('maps', 'places', 'details')[0]!)).toEqual(['ChIJ_armature']);
  });

  it('keeps the asked-for id when gog omits it, and propagates gog errors', async () => {
    const gog = fakeMapsGog({ details: { abc: { id: '', name: 'Somewhere' } } });
    await expect(placeDetails('abc', { spawner: gog.spawner })).resolves.toEqual({ id: 'abc', name: 'Somewhere' });
    await expect(placeDetails('missing', { spawner: gog.spawner })).rejects.toThrow(/404/);
    const bare = fakeMapsGog({ details: { b: { id: 'b' } } });
    await expect(placeDetails('b', { spawner: bare.spawner })).resolves.toEqual({ id: 'b' });
    const nul = fakeMapsGog({ details: { z: null } });
    await expect(placeDetails('z', { spawner: nul.spawner })).rejects.toThrow(/returned no place for z/);
  });
});

describe('geocodeAddress (gog maps geocode)', () => {
  it('takes the first result\'s point and place id', async () => {
    const gog = fakeMapsGog({ geocode: GEO });
    const hit = await geocodeAddress(ARMATURE.formatted_address!, { spawner: gog.spawner });
    expect(hit).toEqual({ lat: 27.9606, lng: -82.4637, placeId: 'ChIJ_armature' });
    expect(positionals(gog.calls('maps', 'geocode')[0]!)).toEqual([ARMATURE.formatted_address]);
  });

  it('returns undefined for ZERO_RESULTS or a result without numeric coordinates', async () => {
    const gog = fakeMapsGog({ geocode: { odd: [{ place_id: 'x', geometry: { location: { lat: 1 } } }] } });
    await expect(geocodeAddress('nowhere', { spawner: gog.spawner })).resolves.toBeUndefined();
    await expect(geocodeAddress('odd', { spawner: gog.spawner })).resolves.toBeUndefined();
  });

  it('omits an absent place id', async () => {
    const gog = fakeMapsGog({ geocode: { a: [{ geometry: { location: { lat: 1, lng: 2 } } }] } });
    await expect(geocodeAddress('a', { spawner: gog.spawner })).resolves.toEqual({ lat: 1, lng: 2 });
  });
});

/** The `--flag=value` args of one recorded argv, minus the runner's own globals (`--account <email>` included). */
const flags = (argv: string[]): string[] => argv
  .slice(0, argv.includes('--') ? argv.indexOf('--') : argv.length)
  .filter((a) => a.startsWith('--') && a.includes('=') && a !== '--color=never');

describe('directions (gog maps directions)', () => {
  it('passes origin and destination as flags (no positionals) and returns gog\'s JSON as is', async () => {
    const route = { status: 'OK', routes: [{ summary: 'I-4 E', legs: [{ distance: { text: '84 mi' } }] }] };
    const gog = fakeMapsGog({ directions: route });
    const out = await directions('-Tampa, FL', '27.9,-82.4', {
      mode: 'transit', language: 'en', region: 'us', spawner: gog.spawner,
    });
    expect(out).toEqual({ directions: route });
    const [argv] = gog.calls('maps', 'directions');
    expect(command(argv!)).toEqual(['maps', 'directions']);
    expect(positionals(argv!)).toEqual([]);
    expect(flags(argv!)).toEqual([
      '--origin=-Tampa, FL', '--destination=27.9,-82.4', '--mode=transit', '--language=en', '--region=us',
    ]);
  });

  it('sends only the flags it is given, and propagates gog failures', async () => {
    const gog = fakeMapsGog();
    await directions('A', 'B', { spawner: gog.spawner });
    expect(flags(gog.argvs[0]!)).toEqual(['--origin=A', '--destination=B']);
    const broken = fakeMapsGog({ fail: () => 'maps API error: REQUEST_DENIED' });
    await expect(directions('A', 'B', { spawner: broken.spawner })).rejects.toThrow(/REQUEST_DENIED/);
  });
});

describe('matrixArg (gog splits --origins/--destinations on commas)', () => {
  it('joins the list with commas, turning commas inside an address into spaces', () => {
    expect(matrixArg(['1910 N Ola Ave, Tampa, FL', ' Orlando ,FL ', 'place_id:ChIJ_x'], 'origin'))
      .toBe('1910 N Ola Ave Tampa FL,Orlando FL,place_id:ChIJ_x');
  });

  it('refuses a coordinate pair, which gog would split into two stops', () => {
    expect(() => matrixArg(['Tampa', '27.96, -82.46'], 'destination'))
      .toThrow(/destination 2 .*coordinates.*place_id:/);
    expect(() => matrixArg(['+27,82'], 'origin')).toThrow(/origin 1/);
  });

  it('refuses a "|", which Google would read as a separator', () => {
    expect(() => matrixArg(['Tampa|Orlando'], 'origin')).toThrow(/origin 1 .*"\|"/);
  });
});

describe('distanceMatrix (gog maps distance)', () => {
  it('runs one matrix request with comma-joined lists and returns gog\'s JSON', async () => {
    const matrix = { status: 'OK', rows: [{ elements: [{ status: 'OK', duration: { text: '1 h 20 min' } }] }] };
    const gog = fakeMapsGog({ distance: matrix });
    const out = await distanceMatrix(['Tampa, FL', 'Ybor City'], ['Orlando, FL'], {
      mode: 'driving', units: 'imperial', language: 'en', region: 'us', spawner: gog.spawner,
    });
    expect(out).toEqual({ distanceMatrix: matrix });
    const [argv] = gog.calls('maps', 'distance');
    expect(positionals(argv!)).toEqual([]);
    expect(flags(argv!)).toEqual([
      '--origins=Tampa FL,Ybor City', '--destinations=Orlando FL',
      '--mode=driving', '--units=imperial', '--language=en', '--region=us',
    ]);
  });

  it('sends only the flags it is given, and checks the lists before running gog', async () => {
    const gog = fakeMapsGog();
    await distanceMatrix(['A'], ['B'], { spawner: gog.spawner });
    expect(flags(gog.argvs[0]!)).toEqual(['--origins=A', '--destinations=B']);
    const none = fakeMapsGog();
    await expect(distanceMatrix(['1,2'], ['B'], { spawner: none.spawner })).rejects.toThrow(/origin 1/);
    expect(none.argvs).toEqual([]);
  });
});

describe('reverseGeocode (gog maps reverse-geocode)', () => {
  it('stringifies the coordinates into flags and returns gog\'s JSON', async () => {
    const geocode = { status: 'OK', results: [{ formatted_address: '1910 N Ola Ave, Tampa, FL 33602, USA', place_id: 'ChIJ_armature' }] };
    const gog = fakeMapsGog({ reverse: geocode });
    const out = await reverseGeocode(27.9606, -82.4637, { language: 'es', region: 'us', spawner: gog.spawner });
    expect(out).toEqual({ geocode });
    const [argv] = gog.calls('maps', 'reverse-geocode');
    expect(positionals(argv!)).toEqual([]);
    expect(flags(argv!)).toEqual(['--lat=27.9606', '--lng=-82.4637', '--language=es', '--region=us']);
  });

  it('sends only the coordinates when nothing else is given', async () => {
    const gog = fakeMapsGog();
    await expect(reverseGeocode(0, 0, { spawner: gog.spawner })).resolves.toEqual({ geocode: { status: 'ZERO_RESULTS' } });
    expect(flags(gog.argvs[0]!)).toEqual(['--lat=0', '--lng=0']);
  });
});
