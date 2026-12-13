/**
 * Painterly surface patch for static MeshStandardMaterials (doc 02 §3.2, §4.2):
 * - analytic forge-glow bounce: warm, unshadowed, wrapped light from the fire that breathes with it
 * - soot: darkens albedo around the hearth hood and up into the rafters
 * - height AO: vertical faces darken toward the floor so props sit on the ground
 */
import { Color, Vector3, Vector4, type IUniform, type Texture, type Material, type MeshStandardMaterial } from 'three';

export interface SurfaceUniforms {
  /** World position of the fire. */
  uForgePos: IUniform<Vector3>;
  uTimeS: IUniform<number>;
  /** Anvil reflection centre (world x/z), effective hot half-length and intensity. */
  uHotBar: IUniform<Vector4>;
  /** Linear radiant colour * power of the fire bounce (0 when unlit). */
  uForgeColor: IUniform<Color>;
  /** Soot ellipsoid centre / radii. */
  uSootPos: IUniform<Vector3>;
  uSootRadii: IUniform<Vector3>;
}

export function createSurfaceUniforms(): SurfaceUniforms {
  return {
    uTimeS: { value: 0 },
    uHotBar: { value: new Vector4(0, 0, 0, 0) },
    uForgePos: { value: new Vector3() },
    uForgeColor: { value: new Color(0, 0, 0) },
    uSootPos: { value: new Vector3(0, -100, 0) },
    uSootRadii: { value: new Vector3(1, 1, 1) },
  };
}

export interface SurfaceOptions {
  /** Height-based ambient occlusion on non-horizontal faces. Default true. */
  ao?: boolean;
  /** 0..1 strength of soot darkening. Default 1. */
  soot?: number;
  /** Multiplier on the forge bounce. Default 1. */
  bounce?: number;
  wallTile?: [number, number];
  heatHaze?: boolean;
  slate?: Texture;
  tubRim?: Vector3;
  capstone?: Texture;
  roofLight?: boolean;
  edgeWear?: boolean;
  reflectBar?: boolean;
}

const surfaceCommonFrag = /* glsl */ `
uniform vec3 uForgePos;
uniform float uTimeS;
uniform vec4 uHotBar;
uniform vec3 uForgeColor;
uniform vec3 uSootPos;
uniform vec3 uSootRadii;
varying vec3 vSurfWorldPos;
varying vec3 vSurfWorldNormal;
`;

export function patchSurfaceMaterial(
  material: MeshStandardMaterial,
  uniforms: SurfaceUniforms,
  options: SurfaceOptions = {},
): void {
  const ao = options.ao ?? true;
  const soot = options.soot ?? 1;
  const bounce = options.bounce ?? 1;
  const previous = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vSurfWorldPos;
varying vec3 vSurfWorldNormal;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
{
  vec4 swp = vec4(transformed, 1.0);
  vec3 swn = objectNormal;
  #ifdef USE_INSTANCING
    swp = instanceMatrix * swp;
    swn = mat3(instanceMatrix) * swn;
  #endif
  vSurfWorldPos = (modelMatrix * swp).xyz;
  vSurfWorldNormal = normalize(mat3(modelMatrix) * swn);
}`,
      );
    if (options.capstone) {
      // The shoulders carry small, soot-filled stone faces. Wear has nearly
      // erased their pattern on the single long stone at the front.
      shader.uniforms.uCapstone = { value: options.capstone };
      shader.fragmentShader = 'uniform sampler2D uCapstone;\n' + shader.fragmentShader
        .replace('#include <map_fragment>', `#include <map_fragment>
          vec3 capPos = vSurfWorldPos - uForgePos;
          float cap = smoothstep(-.37,-.32,capPos.y) * (1.-smoothstep(-.29,-.26,capPos.y))
                    * (1.-smoothstep(.74,.78,abs(capPos.x))) * (1.-smoothstep(.36,.4,capPos.z));
          float shoulder = 1.-smoothstep(.155,.2,capPos.z);
          vec3 facing = texture2D(uCapstone, capPos.xz * vec2(.945,-.695) + vec2(.44,.52)).rgb;
          diffuseColor.rgb = mix(diffuseColor.rgb, facing * vec3(.82,.88,.91), cap*(.22+.7*shoulder));
        `);
    }
    if (options.tubRim) {
      shader.uniforms.uTubRim = { value: options.tubRim };
      shader.fragmentShader = 'uniform vec3 uTubRim;\n' + shader.fragmentShader;
    }
    if (options.slate) {
      // Preserve the metre-scale joints, ash and wetness from the floor map.
      // An independent tile adds sub-centimetre flakes at close viewing distances.
      shader.uniforms.uSlate = { value: options.slate };
      shader.fragmentShader = 'uniform sampler2D uSlate;\n' + shader.fragmentShader
        .replace('#include <map_fragment>', `#include <map_fragment>
          vec2 stoneUV = mat2(.93,.36,-.36,.93) * vSurfWorldPos.xz * .86;
          vec3 slate = texture2D(uSlate, stoneUV).rgb;
          diffuseColor.rgb *= clamp(.56 + slate * vec3(3.3,3.1,2.9), .61, 1.43);
        `)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          roughnessFactor = clamp(roughnessFactor + .36*(.12 - slate.g), .12, 1.);
        `);
    }
    if (options.edgeWear) {
      // Intermediate normals on rounded bevels catch light where scale rubs off.
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <map_fragment>', `#include <map_fragment>
          vec3 axis = abs(normalize(vSurfWorldNormal));
          float bevel = 1.0 - smoothstep(.77,.999,max(max(axis.x,axis.y),axis.z));
          float wear = bevel * smoothstep(.035,.30,diffuseColor.g);
          diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.42,.43,.44),wear*.12);
        `)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          roughnessFactor = mix(roughnessFactor, .36, wear);
        `);
    }
    // Refract only scenery beyond the hot air column. The work and the HUD stay sharp.
    if (options.heatHaze) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
        vec3 ray = vSurfWorldPos - cameraPosition;
        float t = clamp(dot(uForgePos-cameraPosition, ray)/max(.001,dot(ray,ray)),0.,1.);
        vec3 p = cameraPosition + t*ray - uForgePos;
        float mask = max(0.,1.-dot(p.xz,p.xz)*13.-p.y*p.y*4.) * uForgeColor.r;
        vec2 warp = sin(p.yx*46. - uTimeS*5.) * cos(p.xy*19. + uTimeS*3.);
        vec2 stoneUv = vMapUv + warp * .003 * mask;
        ${options.wallTile ? `
        // Offset the recessed lime joints in the tangent frame of each wall.
        // Fade toward grazing angles to avoid folding one stone over another.
        mat3 frame = getTangentFrame(-vViewPosition,normalize(vNormal),vMapUv);
        vec3 eye = normalize(vViewPosition)*frame;
        float depth = texture2D(roughnessMap,stoneUv).b;
        stoneUv -= eye.xy * depth * (.018 / vec2(${options.wallTile.join(",")})) /
                   max(.62,eye.z);
        // Keep normal and roughness samples registered to the displaced colour.
        #define vNormalMapUv stoneUv
        #define vRoughnessMapUv stoneUv
        ` : ''}
        diffuseColor *= texture2D(map, stoneUv);
      `);
    }
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${surfaceCommonFrag}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  vec3 swn = normalize(vSurfWorldNormal);
  ${ao ? `float hAO = mix(0.55, 1.0, smoothstep(0.0, 0.45, vSurfWorldPos.y));
  diffuseColor.rgb *= mix(1.0, hAO, 1.0 - clamp(swn.y, 0.0, 1.0));` : ''}
  ${soot > 0 ? `vec3 sq = (vSurfWorldPos - uSootPos) / uSootRadii;
  float sootAmt = 1.0 - smoothstep(0.32, 1.08, length(sq));
  sootAmt *= .92 + .08*sin(vSurfWorldPos.x*19.0 + sin(vSurfWorldPos.y*5.0));
  sootAmt = max(sootAmt, 0.55 * smoothstep(2.3, 3.6, vSurfWorldPos.y));
  diffuseColor.rgb *= 1.0 - ${soot.toFixed(3)} * 0.9 * sootAmt;` : ''}
}`,
      )
      .replace(
        '#include <opaque_fragment>',
        `{
  vec3 toF = uForgePos - vSurfWorldPos;
  float d2 = dot(toF, toF);
  vec3 swn = normalize(vSurfWorldNormal);
  float wrap = clamp(dot(swn, toF * inversesqrt(max(d2, 1e-4))) * 0.5 + 0.5, 0.0, 1.0);
  ${options.edgeWear ? `
  vec3 viewRay = normalize(cameraPosition - vSurfWorldPos);
  float rim = pow(1.-clamp(dot(viewRay,swn),0.,1.),4.);
  float polish = (.05 + bevel*.43) * (.18 + max(0.,swn.y));
  outgoingLight += (vec3(.079,.114,.16) + uForgeColor * .13) * (rim + polish) * (1.-roughnessFactor);
  ` : ''}
  ${options.reflectBar ? `
  // The anvil anchor runs along world X. A soft line reflection avoids the
  // pin-point hot spot from approximating all of the billet by one light.
  vec2 delta = abs(vSurfWorldPos.xz - uHotBar.xy);
  delta.x = max(0.,delta.x - uHotBar.z);
  float reflection = exp(-dot(delta,delta)*580.) * max(0.,swn.y) * uHotBar.w;
  outgoingLight += vec3(2.94,.73,.064) * reflection * (.43 + diffuseColor.r);
  ` : ''}
  ${options.tubRim ? `
  // Wet end grain and the upper hoop reflect narrow highlights on the fire side.
  vec3 fromTub = vSurfWorldPos - uTubRim;
  float wet = (1.-smoothstep(.32,.36,length(fromTub.xz)))
            * smoothstep(-.58,-.08,fromTub.y);
  vec3 wetN = inverseTransformDirection(normal, viewMatrix);
  float catchLight = max(0., dot(wetN, normalize(vec3(-1.,.46,.42))));
  // The far inside face sits in the shadow of the staves. The wet outer
  // edge catches both the broad furnace glow and a thin specular streak.
  float fireSide = 1. - smoothstep(-.24,.09,fromTub.x);
  float lip = smoothstep(-.035,-.012,fromTub.y);
  float grain = clamp(13.*diffuseColor.r,.17,1.35);
  float gleam = fireSide * (lip * (.08 + .55*max(0.,wetN.y)) + .03*catchLight) * grain;
  float staveLight = max(0.,dot(wetN,normalize(vec3(-.77,.12,.64))));
  // Compress the response as the bed reaches full heat. The iron hoops
  // pick up a narrow glint while diffuse bounce belongs to the oak.
  vec3 fireTint = uForgeColor * vec3(1.,1.18,1.12) / (1. + 3.8*uForgeColor.r);
  float outer = smoothstep(.26,.31,length(fromTub.xz));
  outgoingLight += outer * wet * fireTint * diffuseColor.rgb * 1.85 * staveLight * (1.-metalnessFactor);
  outgoingLight += wet * (fireTint * (gleam + .065*pow(catchLight,6.))
    + vec3(.007,.011,.016)*max(0.,wetN.y+.36*wetN.x));
  ` : ''}
  ${options.capstone ? `
  // The exposed upper facets of the chisel cuts catch the sky. Broken
  // lower edges sit in the shadow of the course immediately above.
  vec3 rock = inverseTransformDirection(normal, viewMatrix);
  float facet = dot(rock, normalize(vec3(-.45,1.,.14)));
  // Under the projecting cap, indirect light falls off toward the joint.
  float underLip = smoothstep(.59,.68,vSurfWorldPos.y) * (1.-smoothstep(.70,.723,vSurfWorldPos.y));
  underLip *= (1.-smoothstep(.65,.81,abs(toF.x))) * smoothstep(.12,.24,-toF.z);
  outgoingLight *= 1. + .68*(facet-.10);
  outgoingLight += diffuseColor.rgb * vec3(.108,.105,.094)*max(0.,rock.y+.24);
  // Broad light reflected out of the mouth onto the stone lip and the front course.
  vec3 lip = (toF + vec3(0.,-.31,.27)) * vec3(2.15,4.,10.);
  float spill = exp(-dot(lip,lip)) * (.43 + max(0.,swn.y));
  // Glancing firelight on the uppermost stones beneath the lip.
  vec3 course = (toF + vec3(0.,-.49,.33)) * vec3(2.85,6.,10.);
  outgoingLight += uForgeColor * exp(-dot(course,course)) * diffuseColor.rgb * vec3(1.64,1.68,.71) * (1.+facet);
  outgoingLight += uForgeColor * spill * (.008 + 4.35*diffuseColor.rgb) * (.84 - .5*rock.z) * clamp(.8 + 2.*(roughnessFactor-.8),.4,1.1);
  // Polished high spots on the rim mirror the broad opening of the fire.
  vec3 halfDir = normalize(normalize(toF) + normalize(cameraPosition-vSurfWorldPos));
  float shine = pow(max(0.,dot(halfDir,rock)),28.);
  outgoingLight += uForgeColor * spill * shine * (1.-roughnessFactor) * 1.42;
  // Blackened shoulders beside the coal bed, scoured at the working edge.
  float top = smoothstep(.725,.775,vSurfWorldPos.y)*(1.-smoothstep(.8,.85,vSurfWorldPos.y));
  float ash = top * (1.-smoothstep(.62,.8,abs(toF.x))) * smoothstep(-.31,-.1,toF.z);
  outgoingLight *= 1.-ash*.21;
  // Shallow chips polish along the front arris where the slab sees most wear.
  float edge = smoothstep(.305,.35,capPos.z) * cap;
  float abrasion = smoothstep(.038,.13,diffuseColor.r);
  outgoingLight += spill * uForgeColor * (.14*edge + .16*abrasion) * max(0.,rock.y);
  outgoingLight += edge * uForgeColor * (.13 + 1.34*abrasion) * pow(max(0.,rock.y),4.) * spill;
  outgoingLight += cap * shoulder * facing * vec3(.034,.043,.05);
  outgoingLight *= 1.-.3*top*max(0.,swn.z);
  outgoingLight *= (1.-.82*underLip) * vec3(.92,.9,.8);
  // Cool light entering the window grazes the jambs and sill. Leave
  // the room-facing edges dark, even near the window fill light.
  if (vSurfWorldPos.x < -2.89 && abs(vSurfWorldPos.z-.75) < .55 && vSurfWorldPos.y > .9) {
    float sky = max(0.,rock.y*.95-rock.x*.48+.61*abs(rock.z));
    float opening = 1.-smoothstep(-3.29,-3.065,vSurfWorldPos.x);
    float shade = smoothstep(.0,.13,1.75-vSurfWorldPos.y);
    vec3 ambient = diffuseColor.rgb * vec3(.46,1.19,2.62) * sky * (.86+.31*opening);
    float sill = max(0.,swn.y)*(1.-smoothstep(1.02,1.08,vSurfWorldPos.y));
    ambient += sill * diffuseColor.rgb * vec3(.20,1.1,3.15) * sky;
    outgoingLight = (min(outgoingLight,vec3(.045,.058,.087))*.67 + ambient + diffuseColor.rgb*.32) * (.52+.48*shade);
  }
  ` : ''}
  ${options.heatHaze ? `
  float eave = smoothstep(2.14,2.5,vSurfWorldPos.y);
  outgoingLight *= 1. - .19*eave;
  vec3 wallN = inverseTransformDirection(normal, viewMatrix);
  float graze = dot(wallN,normalize(vec3(-.4,1.,.12)));
  outgoingLight *= clamp(1.+.64*graze,.4,1.6);
  vec3 reflectedFire = (vSurfWorldPos - uForgePos - vec3(.50,-.43,-.63))*vec3(1.46,1.88,3.);
  outgoingLight += diffuseColor.rgb * uForgeColor * vec3(1.98,1.96,.74) * exp(-dot(reflectedFire,reflectedFire));
  // Diffuse smoke around the flue takes the edge off the contrast behind the fire.
  vec3 flue = (vSurfWorldPos-uSootPos)*vec3(1.55,1.09,3.);
  float veil = exp(-dot(flue,flue)*.68);
  outgoingLight = mix(outgoingLight, vec3(.01,.009,.007) + vec3(.04,.053,.052)*uForgeColor, .71*veil);
  vec3 windowPatch = (vSurfWorldPos - vec3(-3.,1.05,.55))*vec3(1.2,.78,.74);
  outgoingLight += diffuseColor.rgb * vec3(.25,.22,.19)*exp(-dot(windowPatch,windowPatch));
  vec3 sunPatch = (vSurfWorldPos - vec3(.69,1.91,-2.4))*vec3(.93,1.24,2.);
  // Low sun through the broken roof. The rafters interrupt the broad wash.
  float across = vSurfWorldPos.x - 1.56*vSurfWorldPos.y;
  float shafts = smoothstep(-.84,.9,sin(10.*across+.8));
  float topLight = smoothstep(1.3,2.46,vSurfWorldPos.y);
  float sunlit = (.54 + 2.15*shafts*topLight) * exp(-dot(sunPatch,sunPatch));
  outgoingLight += diffuseColor.rgb * vec3(.57,.305,.112) * sunlit * (1.+graze);
  ${options.wallTile ? `
  // The jambs shadow the mortar bed behind them from the window fill.
  if (vSurfWorldPos.x < -2.99 && abs(vSurfWorldPos.z-.75) < .47 && abs(vSurfWorldPos.y-1.375) < .41) {
    float recess = 1.-smoothstep(.65,1.,abs(swn.x));
    outgoingLight = mix(outgoingLight,min(outgoingLight,diffuseColor.rgb*vec3(.28,.31,.37)),recess);
  }
  vec3 bouncePos = (vSurfWorldPos-vec3(.48,1.27,-2.4))*vec3(.92,1.08,2.);
  outgoingLight += diffuseColor.rgb * vec3(.345,.233,.09) * exp(-dot(bouncePos,bouncePos));
  ` : ''}
  ` : ''}
  ${options.roofLight ? `
  // Project three soft gaps in the roof onto surfaces in world space.
  vec2 roof = vSurfWorldPos.xz + vec2(.49,-.13)*vSurfWorldPos.y;
  vec2 beam = roof - vec2(2.18,-2.01);
  float pool = exp(-dot(beam,beam)*2.7) * (1.-smoothstep(1.,1.8,vSurfWorldPos.y));
  float slat = dot(beam,vec2(.65,.76));
  float slit = 1. - smoothstep(.015,.079,abs(mod(slat+.11,.22)-.11));
  float facing = max(0.,dot(swn,normalize(vec3(.64,1.,-.34))));
  vec3 sky = vec3(.52,.74,.95) * facing * pool * (.11+slit*1.67);
  ${!options.slate ? `
  // Skylight grazes the raised grain along the beams. The underside of
  // the lintel receives a second, moving highlight from the fire.
  float upper = smoothstep(2.15,2.68,vSurfWorldPos.y);
  vec3 grainN = inverseTransformDirection(normal,viewMatrix);
  float cut = max(0.,dot(grainN,normalize(vec3(-.54,.4,.8))));
  outgoingLight += diffuseColor.rgb * vec3(.24,.17,.13) * (.08 + 1.22*cut) * upper;
  float wornEdge = 1.-smoothstep(.86,.997,max(abs(swn.x),max(abs(swn.y),abs(swn.z))));
  outgoingLight += (vec3(.032,.018,.008)*upper + uForgeColor*.058/(d2+.31)) *
    wornEdge * cut * (.4 + 9.*diffuseColor.r);
  outgoingLight += upper * vec3(.045,.029,.015) * pow(cut,8.);
  vec3 lintel = (toF + vec3(0.,.55,.28))*vec3(1.8,5.,6.);
  float bounce = exp(-dot(lintel,lintel));
  outgoingLight += uForgeColor * vec3(.84,1.18,.95) * bounce * (diffuseColor.rgb+.005) *
    (1.1 + 9.*max(0.,-grainN.y));
  float post = exp(-13.*abs(abs(toF.x)-.64) - 14.*abs(toF.z+.28));
  outgoingLight += post * uForgeColor * vec3(.046,.063,.051)
    * max(.0,grainN.z - .37*grainN.y);
  ` : ''}
  ${options.slate ? `
  // Diffuse pool immediately in front of the firebox, strongest on damp slate.
  vec2 hearthApron = (toF.xz + vec2(0.,.68))*vec2(2.,3.25);
  outgoingLight += uForgeColor * exp(-dot(hearthApron,hearthApron))
    * (.022 + .10*(1.-roughnessFactor));
  ` : ''}
  float warmSide = max(0.,-swn.x + .5*swn.y);
  vec3 woodN = inverseTransformDirection(normal, viewMatrix);
  float fireFacing = max(0.,dot(woodN,normalize(toF + vec3(0.,-.14,0.))));
  outgoingLight += diffuseColor.rgb * uForgeColor * fireFacing * .68 / (.44+d2);
  outgoingLight += diffuseColor.rgb * uForgeColor * warmSide * .83 / (d2+.31);
  outgoingLight += sky * (diffuseColor.rgb + .115*(1.-roughnessFactor));
  ` : ''}
  outgoingLight += diffuseColor.rgb * uForgeColor * (${bounce.toFixed(3)} * wrap * wrap / (d2 + 0.5));
}
#include <opaque_fragment>`,
      );
  };
  const prevKey = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${prevKey()}|ev-surface-${!!options.capstone}-${options.wallTile ?? 0}-${!!options.tubRim}-${!!options.roofLight}-${!!options.reflectBar}-${!!options.slate}-${!!options.edgeWear}-${options.heatHaze ? 1 : 0}-${ao ? 1 : 0}-${soot}-${bounce}`;
}

/** Type guard used by the world when walking materials. */
export function isStandard(m: Material): m is MeshStandardMaterial {
  return (m as MeshStandardMaterial).isMeshStandardMaterial === true;
}
