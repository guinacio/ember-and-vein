import { describe, expect, it } from 'vitest';
import { BILLET, STOCK } from '../src/contracts/constants';
import { forge } from '../src/forge';
import { planCut } from '../src/forge/cut';
import { dimensions } from '../src/forge/patterns';
import { crossSection, sectionArea, sectionScale } from '../src/forge/shape';
import { SimEngine } from '../src/sim/simCore';

const last = BILLET.stations-1;
const fresh = () => forge.createStock(STOCK);

describe('cut previews', () => {
  it('keeps a tapered end within the preview plane without moving the opposite face', () => {
    const shape = fresh();
    shape.endScale = .08;
    shape.endBias = [.005, .002];
    const length = forge.lengthM(shape);
    const base = length - shape.ds[last];
    const p = planCut(shape,'Slope',length-.001,0,.45);
    expect(p.blocked).toBeUndefined();
    expect(p.start).toBeCloseTo(base, 8);
    expect(p.removed).toBeCloseTo(forge.summarize(shape).area[last] * shape.ds[last] * .45, 11);
    const [a,b,c,d] = p.planes.slice(4*last);
    for (const x of [base, (base+length)/2, length]) {
      const s = sectionScale(shape,length-x);
      const pts = crossSection(p.shape,last,0,s);
      const old = crossSection(shape,last,0,s);
      const distances = pts.filter((_,j) => j%2===0).map((u,j) => a*x - b*pts[j*2+1] + c*u + d);
      expect(Math.max(...distances)).toBeCloseTo(0, 7);
      const underside = (v: number[]) => Math.max(...v.filter((_,j) => j%2));
      expect(underside(pts)).toBeCloseTo(underside(old), 8);
    }
    expect(shape.endBias).toEqual([.005, .002]);
  });

  it.each([0,1,2,3])('clips just the selected corner after %i turns', turns => {
    const stock = fresh();
    const p = planCut(stock, 'Bevel', .16, turns, .5);
    expect(p.blocked).toBeUndefined();
    expect(stock).toEqual(fresh());
    expect(forge.lengthM(p.shape)).toBe(forge.lengthM(stock));
    expect(sectionArea(p.shape.section,last)/sectionArea(stock.section,last)).toBeCloseTo(.875,6);
    const bounds = dimensions(p.shape,last);
    expect(bounds.width).toBeCloseTo(STOCK.widthM,7);
    expect(bounds.height).toBeCloseTo(STOCK.thicknessM,7);
    const pts = crossSection(p.shape,last,turns*Math.PI/2);
    const diagonal = pts.filter((_,k)=>k%2===0).map((x,j)=>x-pts[2*j+1]);
    expect(Math.max(...diagonal)).toBeCloseTo(.012,6);
    expect(Math.min(...diagonal)).toBeCloseTo(-.024,6);
    expect(crossSection(p.shape,0,0)).toEqual(crossSection(stock,0,0));
  });

  it('keeps the same edge slots across changes in section aspect ratio', () => {
    const stock = fresh();
    const stride = BILLET.radial * 2;
    for (let i = 0; i <= last; i++) {
      const stretch = .5 + 2 * i / last;
      for (let j = i * stride; j < (i + 1) * stride; j += 2) {
        stock.section[j] *= stretch;
        stock.section[j + 1] /= stretch;
      }
    }
    const first = planCut(stock, 'Bevel', .12, 1, .4);
    const second = planCut(first.shape, 'Bevel', .12, 2, .4);
    for (const edit of [first, second]) {
      expect(edit.blocked).toBeUndefined();
      const exposed = edit.shape.cutEdges!;
      for (let i = 22; i <= last; i++) {
        const start = i * BILLET.radial;
        expect(exposed.slice(start, start + BILLET.radial)).toEqual(exposed.slice(-BILLET.radial));
      }
    }
    for (let i = 22; i <= last; i++) {
      const before = dimensions(stock, i);
      const after = dimensions(second.shape, i);
      expect(after.width).toBeCloseTo(before.width, 7);
      expect(after.height).toBeCloseTo(before.height, 7);
      expect(sectionArea(second.shape.section, i) / sectionArea(stock.section, i)).toBeCloseTo(.84, 6);
    }
  });

  it('keeps the opposite surface in place and exposes the new face', () => {
    const p = planCut(fresh(), 'Slope', .21, 0, .91);
    expect(p.blocked).toBeUndefined();
    expect(dimensions(p.shape,last).height).toBeCloseTo(.09*STOCK.thicknessM,6);
    const mesh = forge.createMeshBuffers();
    forge.writeMesh(p.shape,mesh);
    expect(mesh.fresh.some(Boolean)).toBe(true);
    for (let i=0; i<=last; i++) {
      const ys = crossSection(p.shape,i,0).filter((_,j)=>j%2);
      expect(Math.max(...ys)).toBeCloseTo(STOCK.thicknessM/2,7);
    }
    forge.writeMesh(fresh(),mesh);
    expect(mesh.fresh.some(Boolean)).toBe(false);
  });

  it('prevents empty, collapsed and too-short cuts', () => {
    expect(planCut(fresh(),'Trim',.08,0,.5).blocked).toBeTruthy();
    expect(planCut(fresh(),'Slope',.31,0,.5).blocked).toBeTruthy();
    const small = planCut(fresh(),'Slope',.23,0,.97).shape;
    expect(planCut(small,'Slope',.23,0,.97).blocked).toBeTruthy();
    const p = planCut(fresh(),'Bevel',.15,0,.45);
    expect(planCut(p.shape,'Bevel',.15,0,.45).blocked).toBeTruthy();
  });

  it('subdivides surviving slabs and remaps heat, scale and damage on trim', () => {
    const stock = planCut(fresh(),'Bevel',.135,1,.52).shape;
    const p = planCut(stock,'Trim',.226,0,.5);
    expect(p.blocked).toBeUndefined();
    expect(forge.lengthM(p.shape)).toBeCloseTo(.225,6);
    const sim = new SimEngine();
    sim.handle({type:'reset',geometry:forge.summarize(stock), carbonPct:STOCK.carbonPct});
    const fields = ['surfaceK','coreK','scale01','burn','crack','workHardening'] as const;
    for (const key of fields) {
      for (let i=0; i<=last; i++) sim.bar[key][i] = key.endsWith('K') ? 300+i : i/100;
    }
    const before = sim.snapshot();
    const mass = sim.bar.geometry.mass.slice(0,36).reduce((a,b)=>a+b,0);
    sim.handle({type:'cut',geometry:forge.summarize(p.shape),source:p.source});
    const after = sim.snapshot();
    expect(after.generation).toBe(before.generation+1);
    expect(sim.bar.geometry.mass.reduce((a,b)=>a+b,0)).toBeCloseTo(mass,7);
    expect(p.source[last]).toBe(35);
    for (const key of fields) expect(after[key]).toEqual(Float32Array.from(p.source,i=>before[key][i]));
    sim.step();
    expect(sim.snapshot().coreK.every(Number.isFinite)).toBe(true);
  });
});
