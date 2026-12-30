/** The nearest point of a line of straight legs on the floor, such as the middle of the adit, and how far off it is (m). */
export interface NearLine {
  x: number;
  z: number;
  farM: number;
}

/** Written into `out`: it is asked several times a frame, and allocates nothing. */
export function nearLine(line: readonly (readonly [number, number])[], x: number, z: number, out: NearLine): NearLine {
  out.farM = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1]!, [bx, bz] = line[i]!, dx = bx - ax, dz = bz - az;
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    const farM = Math.hypot(x - ax - dx * t, z - az - dz * t);
    if (farM < out.farM) {
      out.x = ax + dx * t;
      out.z = az + dz * t;
      out.farM = farM;
    }
  }
  return out;
}
