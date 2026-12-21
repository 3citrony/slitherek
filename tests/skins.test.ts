import { expect, it } from 'vitest';
import { SKIN_COUNT } from '../src/sim/names';
import { SKIN_ORDER, SKINS } from '../src/render/textures';

it('każda skórka z symulacji ma rysunek, nazwę i miejsce w menu', () => {
  expect(SKINS.length).toBe(SKIN_COUNT);
  expect(new Set(SKINS.map((s) => s.name)).size).toBe(SKIN_COUNT);
  expect([...SKIN_ORDER].sort((a, b) => a - b)).toEqual(SKINS.map((_, i) => i));
});
