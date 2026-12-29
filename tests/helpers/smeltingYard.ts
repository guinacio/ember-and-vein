/**
 * The units track W will build, stood in the yard for S's tests through the contract alone (`Provides.units`). It wraps
 * whatever workshop there is, so nothing in the game knows of it. The browser scenario uses the same list.
 */
import type { Provides, SmeltUnit, SmeltUnitKind } from '../../src/contracts/building';
import type { AreaHost, BuildingArea } from '../../src/core/areas/area';

/** Where each stands: x, z and yaw, and how high its foot is when it is not on the ground. The box is on the hearth's shoulder. */
export const PLACES: Readonly<Record<SmeltUnitKind, readonly [x: number, z: number, yaw: number, y?: number]>> = {
  bloomery: [-0.4, 9.2, 0], clamp: [-1.6, 12.2, 0], roastPit: [2.1, 7.4, Math.PI / 2], dressingStone: [4.6, 5.6, 0],
  stump: [0.55, 0.35, Math.PI], steelBox: [-0.5, -1.86, Math.PI, 0.78],
};

type Create = (host: AreaHost, saved?: never) => BuildingArea;
export function withUnits(create: Create, { chimneyM = 0, hearth }: { chimneyM?: number; hearth?: Provides['hearth'] } = {}): Create {
  return (host, saved) => {
    const real = create(host, saved);
    let units: SmeltUnit[] = (Object.keys(PLACES) as SmeltUnitKind[]).map((kind) => {
      const [x, z, yaw, y = 0] = PLACES[kind];
      return { id: kind, kind, place: 'smithy', pose: { x, y, z, yaw }, spent: () => void (units = units.filter((unit) => unit.id !== kind)) };
    });
    let given: { of: Provides; units: SmeltUnit[]; sum: Provides } | null = null;
    return {
      ...real,
      // What else the workshop stands in the yard is not in the way here. Its fixtures stay: one of them picks things up.
      colliders: () => [],
      provides() {
        const of = real.provides();
        if (given?.of !== of || given.units !== units) given = { of, units, sum: { ...of, units, chimneyM, hearth: hearth ?? of.hearth } };
        return given.sum;
      },
    };
  };
}

/** Hematite sorted, washed and well roasted. */
export const DRESSED = { fe: 62, silica: 8.5, s: 0.03, p: 0.046, size01: 0.5, roasted01: 0.9, washed: true } as const;
