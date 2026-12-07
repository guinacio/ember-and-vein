/** Shared GLSL snippets for patched materials. */

/** Hashes, 3D value noise and 3D cellular (F1, F2) noise. */
export const noiseGlsl = /* glsl */ `
vec3 ev_hash33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}
float ev_hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float ev_vnoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  float n000 = ev_hash13(i);
  float n100 = ev_hash13(i + vec3(1.0, 0.0, 0.0));
  float n010 = ev_hash13(i + vec3(0.0, 1.0, 0.0));
  float n110 = ev_hash13(i + vec3(1.0, 1.0, 0.0));
  float n001 = ev_hash13(i + vec3(0.0, 0.0, 1.0));
  float n101 = ev_hash13(i + vec3(1.0, 0.0, 1.0));
  float n011 = ev_hash13(i + vec3(0.0, 1.0, 1.0));
  float n111 = ev_hash13(i + vec3(1.0, 1.0, 1.0));
  return mix(
    mix(mix(n000, n100, u.x), mix(n010, n110, u.x), u.y),
    mix(mix(n001, n101, u.x), mix(n011, n111, u.x), u.y),
    u.z);
}
/** Returns (F1, F2, cell id hash). */
vec3 ev_cells(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  float f1 = 8.0;
  float f2 = 8.0;
  float id = 0.0;
  for (int z = -1; z <= 1; z++)
  for (int y = -1; y <= 1; y++)
  for (int x = -1; x <= 1; x++) {
    vec3 g = vec3(float(x), float(y), float(z));
    vec3 o = ev_hash33(i + g);
    vec3 r = g + o - f;
    float d = dot(r, r);
    if (d < f1) { f2 = f1; f1 = d; id = o.x; }
    else if (d < f2) { f2 = d; }
  }
  return vec3(sqrt(f1), sqrt(f2), id);
}
`;

/** Bump-map style normal perturbation from a scalar height using screen derivatives. */
export const bumpGlsl = /* glsl */ `
vec3 ev_bump(vec3 surfPos, vec3 surfNorm, float h, float strength) {
  vec3 sx = dFdx(surfPos);
  vec3 sy = dFdy(surfPos);
  vec3 r1 = cross(sy, surfNorm);
  vec3 r2 = cross(surfNorm, sx);
  float det = dot(sx, r1);
  vec2 dh = vec2(dFdx(h), dFdy(h)) * strength;
  vec3 grad = sign(det) * (dh.x * r1 + dh.y * r2);
  return normalize(abs(det) * surfNorm - grad);
}
`;
