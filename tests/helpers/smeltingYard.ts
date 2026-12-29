/**
 * All the units the workshop can build, there from the start for the smelter's tests, through the contract alone
 * (`Provides.units`) and where the workshop builds them. The browser scenario uses the same list.
 */
import type { Provides, SmeltUnit, SmeltUnitKind } from '../../src/contracts/building';
import type { AreaHost, BuildingArea } from '../../src/core/areas/area';
import { buildOf, YARD_SPOTS } from '../../src/game/building/builds';

type Spot = readonly [x: number, z: number, yaw: number, y: number];
const spot = ({ x, y, z, yaw }: SmeltUnit['pose']): Spot => [x, z, yaw, y];
const { clamps, bloomery, roastPit, dressingStone, stump } = YARD_SPOTS, box = buildOf('steelBox').stand;
/** Where each stands: x, z and yaw, and how high its foot is. */
export const PLACES: Readonly<Record<SmeltUnitKind, Spot>> = {
  bloomery: spot(bloomery), clamp: spot(clamps[0]), roastPit: spot(roastPit), dressingStone: spot(dressingStone), stump: spot(stump),
  steelBox: spot((box as Extract<typeof box, { at: 'fixed' }>).spots[0]!),
};

type Create = (host: AreaHost, saved?: never) => BuildingArea;
export function withUnits(create: Create, { chimneyM = 0, hearth }: { chimneyM?: number; hearth?: Provides['hearth'] } = {}): Create {
  return (host, saved) => {
    const real = create(host, saved);
    let units: SmeltUnit[] = (Object.keys(PLACES) as SmeltUnitKind[]).map((kind) => {
      const [x, z, yaw, y] = PLACES[kind];
      return { id: kind, kind, place: 'smithy', pose: { x, y, z, yaw }, spent: () => void (units = units.filter((unit) => unit.id !== kind)) };
    });
    let given: { of: Provides; units: SmeltUnit[]; sum: Provides } | null = null;
    return {
      ...real,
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
