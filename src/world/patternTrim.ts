import { BufferGeometry, CylinderGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial } from 'three';
import { boxUV } from './kit';

// A gently curved wrap with a rounded rectangular section. Share vertices
// around each ring to keep highlights continuous as the player turns it.
function wrapGeometry(rings: [x: number, y: number, z: number][]) {
  const positions: number[] = [], indices: number[] = [];
  const count = 32;
  const round = (t: number) => Math.sign(t) * Math.sqrt(Math.abs(t));
  rings.forEach(([x,y,z],i) => {
    for (let j=0; j<count; j++) {
      const a = j*2*Math.PI/count;
      positions.push(x, y*round(Math.cos(a)), z*round(Math.sin(a)));
      const p = i*count + j, q = i*count + (j+1)%count;
      if (i) indices.push(p-count,q-count,p, p,q-count,q);
    }
  });
  const end = (rings.length-1)*count;
  for (let j=1; j<count-1; j++) indices.push(0,j+1,j, end,end+j,end+j+1);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** Optional workshop livery, independent of the selected guide. */
export function createPatternTrim(oak: MeshStandardMaterial) {
  const trim = new Group();
  trim.name = 'pattern-trim';
  const wood = new MeshStandardMaterial({
    map: oak.map, normalMap: oak.normalMap, color: 0xffc48a, roughness: .53,
    emissive: 0x341605,
  });
  const brass = new MeshStandardMaterial({
    color: 0xe8b661, roughness: .31, metalness: .66, emissive: 0x432000,
  });
  const binding = new MeshStandardMaterial({ color: 0x291e18, metalness: .32, roughness: .53 });
  const grip = wrapGeometry([
    [-.004,.016,.018], [.005,.016,.018], [.022,.015,.0165],
    [.044,.0158,.0176], [.059,.016,.018], [.078,.0158,.0174],
    [.096,.015,.0157], [.11,.0154,.016], [.122,.016,.018],
  ]);
  boxUV(grip, .32, .085, .47, .42);
  const wrap = new Mesh(grip, wood);
  trim.add(wrap);
  for (const x of [-.008, .124]) {
    const cap = new Mesh(wrapGeometry([
      [-.0055,.014,.015], [-.0054,.016,.0175], [-.0035,.018,.0195],
      [.0035,.018,.0195], [.0054,.016,.0175], [.0055,.014,.015],
    ]), brass);
    cap.position.x = x;
    trim.add(cap);
    const sign = x < 0 ? 1 : -1;
    for (const distance of [.007, .010]) {
      const band = new Mesh(wrapGeometry([[-.001,.0166,.0186],[.001,.0166,.0186]]),
        distance === .007 ? binding : brass);
      band.position.x = x + sign * distance;
      trim.add(band);
    }
  }
  for (const x of [.022, .059, .096]) {
    const stud = new Mesh(new CylinderGeometry(.0023, .0023, x === .059 ? .0326 : .0306, 20), brass);
    stud.position.x = x;
    trim.add(stud);
  }
  trim.visible = false;
  return trim;
}
