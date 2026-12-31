import { MeshStandardMaterial, Vector2, type Texture } from 'three';

/** Two wavelengths travel downstream at different rates. The quieter margins show the gravel below. */
export function streamSurface(ripples: Texture) {
  const flow = { value: 0 };
  const material = new MeshStandardMaterial({
    color: 0x263d40, vertexColors: true, roughness: 0.21, normalMap: ripples,
    normalScale: new Vector2(0.61, 0.32), envMapIntensity: 0.75, transparent: true, opacity: 0.68,
  });
  material.onBeforeCompile = shader => {
    shader.uniforms.travel = flow;
    shader.vertexShader = 'varying vec2 channel;\n' + shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nchannel = vec2(position.x, uv.y);');
    shader.fragmentShader = 'varying vec2 channel; uniform float travel;\n' + shader.fragmentShader
      .replace('#include <normal_fragment_maps>', `
        float edge = abs(channel.y - .5) * 2.;
        float middle = 1. - smoothstep(.3, .91, edge);
        vec2 drift = vec2(travel, 0.);
        vec2 broad = texture2D(normalMap, channel * vec2(.46, 1.1) + drift).xy - .5;
        vec2 fine = texture2D(normalMap, channel * vec2(1.12, 2.45) + 3. * drift + broad * .08).xy - .5;
        vec2 slope = (broad * 1.35 + fine * .78) * normalScale;
        normal = normalize(tbn * vec3(slope * (.36 + .86 * middle), 1.));
        float glancing = 1. - max(0., dot(normalize(vViewPosition), normal));
        diffuseColor.a *= clamp(.63 + glancing + abs(slope.x), .49, 1.34);
      `)
      .replace('#include <opaque_fragment>', `
        // Small white riffles above the shallows, strongest where the bed rises or falls away.
        float riffle = smoothstep(.074, .195, slope.x + fine.y * .18) * vColor.r;
        float ford = 1. - smoothstep(.27, 1.22, abs(channel.x + .42));
        float wake = smoothstep(.02, .14, slope.x) * ford;
        float glint = (.63 * riffle + .68 * wake) * middle;
        outgoingLight += (reflectedLight.indirectDiffuse + outgoingLight * .24) * glint * vec3(2.4, 1.68, 1.24);
        diffuseColor.a = mix(diffuseColor.a, vColor.a * .81, min(1., glint));
        outgoingLight *= (.68 + .32 * middle) * (1. + riffle * .64);
        #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => 'yard.current';
  return { material, update(dtS: number) { flow.value = (flow.value + dtS * 0.16) % 1; } };
}
