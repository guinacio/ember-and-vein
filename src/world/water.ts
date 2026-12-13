import { Vector2, type MeshStandardMaterial } from 'three';

/** Circular wave normals, plus the two broad light sources reflected in the tub. */
export function quenchRipples(material: MeshStandardMaterial, x: number, z: number) {
  const uniforms = {
    uEntry: { value: new Vector2(x, z) },
    uWaveTime: { value: 0 },
    uBoil: { value: 0 },
    uFirePower: { value: 0 },
  };
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = 'varying vec2 vPool;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nvPool = vec2(position.x, -position.y);');
    shader.fragmentShader = `
      varying vec2 vPool;
      uniform vec2 uEntry;
      uniform float uWaveTime, uBoil, uFirePower;
    ` + shader.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      vec2 delta = vPool - uEntry;
      float r = length(delta);
      float phase = 186.0*r - uWaveTime*31.0 + 0.35*sin(62.*delta.y + uWaveTime*3.);
      float slope = (.093*cos(phase) + .048*sin(phase*.67)) * uBoil * exp(-r*3.0);
      vec2 tilt = delta * slope / max(r,.003);
      normal = normalize(normal + mat3(viewMatrix) * vec3(tilt.x,0.,tilt.y));
    `).replace('#include <opaque_fragment>', `
      vec3 worldN = inverseTransformDirection(normal, viewMatrix);
      vec3 reflected = reflect(-inverseTransformDirection(normalize(vViewPosition), viewMatrix),worldN);
      float rim = smoothstep(.23,.29,length(vPool));
      float amber = pow(max(0.,dot(reflected,normalize(vec3(-.68,.73,-.15)))),16.);
      float sky = pow(max(0.,dot(reflected,normalize(vec3(.64,.71,-.32)))),12.);
      outgoingLight += vec3(.36,.107,.02)*uFirePower*amber + vec3(.08,.125,.18)*sky;
      // Opposite banks of the tub pick up the hearth and the roof opening.
      float crest = pow(max(0.,cos(phase + .48*sin(phase*.67))),8.);
      float side = delta.x / max(.012,r);
      // Break the long highlights into short glints on crossing wavelets.
      float chop = sin(191.*delta.y - 5.*uWaveTime + sin(delta.x*135.))
                 + sin(146.*delta.x + 83.*delta.y + 3.*uWaveTime);
      float glint = smoothstep(.32,1.84,chop);
      float arc = crest * pow(abs(side),4.) * smoothstep(.02,.10,r) * uBoil
                * (.023 + .54*glint);
      outgoingLight += arc * mix(vec3(1.15,.36,.075)*uFirePower,vec3(.085,.13,.18),step(0.,side));
      outgoingLight *= 1.0 - .7*rim;
      #include <opaque_fragment>`);
  };
  return (time: number, boil: number, power: number) => {
    uniforms.uWaveTime.value = time;
    uniforms.uBoil.value = Math.sqrt(boil);
    uniforms.uFirePower.value = power;
  };
}
