/** As much of vitest as the Journey's chapters use, to play them in a page. What a chapter expected and did not get is in `failed`. */
export const failed: string[] = [];
const text = (v: unknown) => JSON.stringify(v)?.slice(0, 200);
const matches = (a: any, b: any): boolean => (b && typeof b === 'object' ? Object.keys(b).every((k) => matches(a?.[k], b[k])) : Object.is(a, b));

export const expect = (got: any, what = '') => {
  const check = (name: string, holds: (want: any) => boolean) => (want?: unknown) => {
    if (!holds(want)) failed.push(`${what} expected ${text(got)} ${name} ${text(want)}`);
  };
  return {
    toMatchObject: check('to match', (v) => matches(got, v)),
    toBeGreaterThan: check('to be more than', (v) => got > v),
    toContain: check('to contain', (v) => got.includes(v)),
  };
};
export const it = () => {};
export const vi = {
  setConfig() {},
  stubGlobal: (name: string, value: unknown) => void Object.assign(globalThis, { [name]: value }),
  unstubAllGlobals() {},
};
