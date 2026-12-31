/**
 * Décors des voyages commentés : ce qu'on ajoute à un astre quand un voyage s'y arrête.
 * Carte haute définition et grain de près, geysers, volcans, brumes, nuages en mouvement, blocs des anneaux.
 * createDecor(corps) rend { ready, update(dt, camera, height), show(oui) } ; rien n'est chargé avant.
 */
import * as THREE from "three";
import { loadGen } from "./TextureLibrary.js";

const NOISE = /* glsl */ `
  float dHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float dNoise(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(dHash(i), dHash(i + vec3(1,0,0)), f.x), mix(dHash(i + vec3(0,1,0)), dHash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(dHash(i + vec3(0,0,1)), dHash(i + vec3(1,0,1)), f.x), mix(dHash(i + vec3(0,1,1)), dHash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float dFbm(vec3 p) { return dNoise(p) * 0.5 + dNoise(p * 2.1) * 0.27 + dNoise(p * 4.3) * 0.15 + dNoise(p * 8.9) * 0.08; }`;

const sunView = new THREE.Vector3();
/** Direction du Soleil (à l'origine) dans le repère de la caméra. */
function sunFrom(mesh, camera, out) {
  mesh.getWorldPosition(sunView).negate().normalize();
  return out.copy(sunView).transformDirection(camera.matrixWorldInverse);
}

/** Point de la surface (rayon 1) à une latitude et une longitude est ; la longitude 180° est au centre de la carte. */
export function pointAt(lat, lon, out = new THREE.Vector3()) {
  const phi = THREE.MathUtils.degToRad(lon);
  const theta = THREE.MathUtils.degToRad(90 - lat);
  return out.set(-Math.cos(phi) * Math.sin(theta), Math.cos(theta), Math.sin(phi) * Math.sin(theta));
}

/**
 * Retouche d'un matériau : grain plus fin que la carte (avec son relief), nuit plus noire.
 * `extra` ajoute du code après la lecture de la carte (vDir : direction depuis le centre, rayon 1).
 */
export function refine(material, { grain = 0.16, relief = 0.5, scale = 60, night = 0.28, extra = "", emissive = "", uniforms = {}, key = "" } = {}) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vDir;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvDir = normalize(position);");
    const declare = Object.entries(uniforms).map(([name, u]) => `uniform ${u.value?.isVector3 ? "vec3" : "float"} ${name};`).join("\n");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vDir;\nuniform mat3 normalMatrix;\n${declare}\n${NOISE}`)
      .replace("#include <map_fragment>", `#include <map_fragment>
        vec3 dir = normalize(vDir);
        // Le grain s'efface dès qu'il devient plus fin que les pixels
        float dPix = length(fwidth(dir)) * ${scale.toFixed(1)};
        float dNear = 1.0 - smoothstep(0.15, 0.9, dPix);
        float dGrain = dFbm(dir * ${scale.toFixed(1)}) - 0.5;
        diffuseColor.rgb *= 1.0 + dGrain * ${(grain * 2).toFixed(3)} * dNear;
        ${extra}`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        {
          vec3 q = dir * ${(scale * 1.7).toFixed(1)};
          vec3 slope = vec3(dNoise(q + vec3(0.35,0.0,0.0)), dNoise(q + vec3(0.0,0.35,0.0)), dNoise(q + vec3(0.0,0.0,0.35))) - dNoise(q);
          slope -= dir * dot(slope, dir);
          normal = normalize(normal - normalMatrix * slope * ${relief.toFixed(3)} * dNear);
        }`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\n${emissive}`)
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>\nreflectedLight.indirectDiffuse *= ${night.toFixed(2)};`);
  };
  material.customProgramCacheKey = () => `decor-${key}-${scale}-${grain}-${relief}`;
  material.needsUpdate = true;
}

/** Panaches : des grains lancés depuis des points de la surface. `dome` les fait retomber en parapluie. */
function makeJets(radius, vents, { reach, spread, size, color, opacity, dome = 0, rate = 0.05, base = 0.1 }) {
  const count = vents.length;
  const origin = new Float32Array(count * 3);
  const seed = new Float32Array(count * 4);
  vents.forEach((p, i) => {
    origin.set([p.x * radius, p.y * radius, p.z * radius], i * 3);
    seed.set([Math.random(), Math.random() - 0.5, Math.random() - 0.5, Math.random()], i * 4);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(origin, 3));
  geometry.setAttribute("seed", new THREE.BufferAttribute(seed, 4));
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: Math.random() * 50 }, uRadius: { value: radius }, uHeight: { value: 600 },
      uSun: { value: new THREE.Vector3(1, 0, 0) }, uColor: { value: new THREE.Color(...color) },
    },
    vertexShader: /* glsl */ `
      attribute vec4 seed;
      uniform float uTime, uRadius, uHeight;
      uniform vec3 uSun;
      varying float vAlpha;
      void main() {
        float age = fract(seed.x + uTime * (${rate.toFixed(3)} + seed.w * 0.05));
        float reach = uRadius * (${reach[0].toFixed(3)} + seed.w * seed.w * ${reach[1].toFixed(3)});
        vec3 up = normalize(position);
        vec3 a = normalize(cross(up, vec3(0.31, 0.2, 0.93)));
        vec3 b = cross(up, a);
        float turn = seed.y * 6.2832;
        vec3 side = (a * cos(turn) + b * sin(turn)) * (0.25 + abs(seed.z) * 1.5);
        // Jet droit, ou gerbe balistique qui retombe autour du volcan
        float rise = mix(age, 4.0 * age * (1.0 - age), ${dome.toFixed(1)});
        vec3 p = position + (up * rise + side * ${spread.toFixed(3)} * mix(0.25 + age, age * 1.6, ${dome.toFixed(1)})) * reach;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        // La poussière fine diffuse vers l'avant : les panaches s'illuminent à contre-jour
        float forward = max(dot(normalize(mv.xyz), uSun), 0.0);
        float lit = smoothstep(-0.35, 0.1, dot(normalize(normalMatrix * up), uSun));
        vAlpha = mix((1.0 - age) * (1.0 - age), 1.0 - age * 0.6, ${dome.toFixed(1)}) * smoothstep(0.0, 0.05, age) * smoothstep(1.0, 0.85, age)
          * (${base.toFixed(2)} + (1.0 - ${base.toFixed(2)}) * forward * forward) * mix(0.15, 1.0, lit);
        // Vu de dessus, un panache transparent se perd sur le sol clair : il ne se détache qu'au limbe
        float facing = abs(dot(normalize(normalMatrix * up), normalize(mv.xyz)));
        vAlpha *= mix(1.0, 1.0 - smoothstep(0.25, 0.6, facing), ${dome.toFixed(1)});
        gl_PointSize = clamp(uRadius * (${size[0].toFixed(3)} + age * ${size[1].toFixed(3)}) * uHeight / -mv.z, 1.0, 90.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying float vAlpha;
      void main() {
        float a = smoothstep(1.0, 0.0, length(gl_PointCoord - 0.5) * 2.0) * vAlpha * ${opacity.toFixed(3)};
        if (a < 0.002) discard;
        gl_FragColor = vec4(uColor, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.userData.update = (dt, camera, height) => {
    material.uniforms.uTime.value += dt;
    material.uniforms.uHeight.value = height;
    sunFrom(points, camera, material.uniforms.uSun.value);
  };
  return points;
}

/** Brume autour d'un astre, calculée d'après la distance du regard au limbe : jamais de bord franc. */
export function makeHaze(radius, { height, color, limb = color, density, layer = 0, forward = 0.5, disc = 1 }) {
  const top = 1 + height * 7;
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, 
    uniforms: { uSun: { value: new THREE.Vector3() } },
    vertexShader: /* glsl */ `
      varying vec3 vPos;
      varying vec3 vCenter;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vPos = mv.xyz;
        vCenter = (modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uSun;
      varying vec3 vPos;
      varying vec3 vCenter;
      void main() {
        vec3 ray = normalize(vPos);
        float along = dot(vCenter, ray);
        vec3 closest = ray * along - vCenter;
        float b = length(closest) / ${radius.toFixed(4)};
        // Devant le disque : le point visible de la surface ; au-delà du limbe : le point le plus proche
        float inside = step(b, 1.0);
        vec3 surface = ray * (along - sqrt(max(1.0 - b * b, 0.0)) * ${radius.toFixed(4)}) - vCenter;
        vec3 n = normalize(mix(closest, surface, inside));
        float path = inside > 0.5
          ? 0.16 / max(sqrt(1.0 - b * b), 0.16) * ${disc.toFixed(2)}
          : exp(-(b - 1.0) / ${height.toFixed(4)}) + ${layer > 0 ? `0.13 * exp(-pow((b - ${(1 + layer).toFixed(4)}) / ${(layer * 0.16).toFixed(4)}, 2.0))` : "0.0"};
        float light = smoothstep(-0.25, 0.35, dot(n, uSun));
        float glow = pow(max(dot(ray, uSun), 0.0), 6.0) * ${forward.toFixed(2)} * (1.0 - inside);
        vec3 tint = mix(vec3(${color.join(",")}), vec3(${limb.join(",")}), smoothstep(0.94, ${(1 + (layer || height)).toFixed(4)}, b));
        float a = clamp(path * ${density.toFixed(2)}, 0.0, 1.0) * clamp(light + glow, 0.0, 1.0);
        a *= 1.0 - smoothstep(${(1 + height * 4).toFixed(4)}, ${top.toFixed(4)}, b);
        gl_FragColor = vec4(tint * (light * 0.9 + glow * 1.6 + 0.02), a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius * top, 96, 64), material);
  mesh.renderOrder = 4;
  mesh.userData.update = (dt, camera) => sunFrom(mesh, camera, material.uniforms.uSun.value);
  return mesh;
}

// Les quatre fractures du pôle Sud d'Encelade, relevées sur la carte de Cassini (repère de la lune, rayon 1, sud en -y)
const STRIPES = [
  [[-0.07, -0.39], [0.02, -0.325], [0.09, -0.25], [0.15, -0.18], [0.21, -0.125], [0.27, -0.085], [0.32, -0.03]],
  [[-0.23, -0.235], [-0.14, -0.205], [-0.05, -0.17], [0.02, -0.125], [0.09, -0.085], [0.15, -0.035], [0.21, 0.015]],
  [[-0.21, -0.17], [-0.15, -0.1], [-0.08, -0.03], [0, 0.02], [0.06, 0.075], [0.12, 0.14], [0.2, 0.215]],
  [[-0.26, 0.08], [-0.16, 0.1], [-0.07, 0.135], [0, 0.185], [0.06, 0.24], [0.11, 0.28]],
];
function stripeVents(count) {
  const hot = STRIPES.map((line) => Array.from({ length: 7 }, () => Math.random() * (line.length - 1)));
  return Array.from({ length: count }, (_, i) => {
    const line = STRIPES[i % 4];
    const at = THREE.MathUtils.clamp(Math.random() < 0.7 ? hot[i % 4][Math.floor(Math.random() * 7)] + (Math.random() - 0.5) * 0.2 : Math.random() * (line.length - 1), 0, line.length - 1.001);
    const k = Math.floor(at);
    const x = THREE.MathUtils.lerp(line[k][0], line[k + 1][0], at - k);
    const z = THREE.MathUtils.lerp(line[k][1], line[k + 1][1], at - k);
    return new THREE.Vector3(x, -Math.sqrt(1 - x * x - z * z), z);
  });
}

// Volcans d'Io : latitude, longitude est, vigueur du panache
const VOLCANS = [[-19, 105, 1], [62, 237, 1.15], [-2, 206, 0.35], [13, 51, 0.5], [-12, 117, 0.6], [-49, 218, 0.4], [28, 249, 0.35], [-28, 164, 0.3]];

// Blocs de glace des anneaux, autour d'un point du plan des anneaux (vue d'artiste)
function makeIceField(radius) {
  const count = 7000;
  const geometry = new THREE.SphereGeometry(1, 26, 18);
  const position = geometry.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i);
    const k = 0.78 + 0.22 * Math.sin(v.x * 4.1 + v.y * 2.3) * Math.cos(v.z * 3.7 - v.y) + 0.12 * Math.sin(v.z * 9 + v.x * 7);
    v.multiplyScalar(k);
    position.setXYZ(i, v.x, v.y * 0.8, v.z);
  }
  geometry.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({ color: 0xb9b2a6, roughness: 0.8, metalness: 0 });
  refine(material, { grain: 0.35, relief: 1.2, scale: 7, night: 0.5, key: "glace" });
  const field = new THREE.InstancedMesh(geometry, material, count);
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * radius;
    const s = 0.1 + Math.pow(Math.random(), 9) * 2.6;
    v.set(Math.cos(a) * r, (Math.random() + Math.random() - 1) * 4.5, Math.sin(a) * r);
    quaternion.setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6));
    field.setMatrixAt(i, matrix.compose(v, quaternion, scale.set(s, s, s)));
  }
  field.frustumCulled = false;
  return field;
}

// Jupiter : chaque bande défile à sa vitesse, la Grande Tache rouge tourne sur elle-même
const JUPITER_FLOW = /* glsl */ `
  #ifdef USE_MAP
  {
    float dNearJ = 1.0 - smoothstep(0.0006, 0.004, length(fwidth(dir)));
    float lat = asin(clamp(dir.y, -1.0, 1.0));
    float jet = (sin(lat * 24.0) * 0.6 + sin(lat * 11.0 + 0.7) * 0.4) * (1.0 - smoothstep(0.9, 1.25, abs(lat)));
    vec2 spot = (vMapUv - vec2(0.366, 0.392)) * vec2(2.0, 1.0) * vec2(1.0, 1.55);
    float inSpot = 1.0 - smoothstep(0.03, 0.062, length(spot));
    vec3 sum = vec3(0.0);
    // Deux copies décalées qui se relaient : le mouvement continue sans étirer l'image
    for (int i = 0; i < 2; i++) {
      float phase = fract(uFlow * 0.035 + float(i) * 0.5);
      float weight = 1.0 - abs(phase * 2.0 - 1.0);
      vec2 shift = vec2(jet * (phase - 0.5) * 0.012, 0.0);
      vec3 q = vec3(vMapUv.x * 90.0, vMapUv.y * 130.0, uFlow * 0.05 + float(i) * 7.0);
      shift += (vec2(dNoise(q), dNoise(q + 31.0)) - 0.5) * 0.0022 * dNearJ;
      float turn = (phase - 0.5) * 1.5 * inSpot;
      vec2 swirl = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * spot - spot;
      vec2 uvJ = vMapUv + shift * (1.0 - inSpot) + swirl / vec2(2.0, 1.55);
      sum += texture2D(map, uvJ).rgb * weight;
    }
    float streak = dFbm(vec3(vMapUv.x * 120.0 + uFlow * jet * 0.08, vMapUv.y * 620.0, 3.0)) - 0.5;
    diffuseColor.rgb = sum * (1.0 + streak * 0.22 * dNearJ);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.12, 0.8, 0.66), (1.0 - smoothstep(0.012, 0.05, length(spot))) * 0.65);
    // De près, les nuages clairs saturent : on baisse l'exposition et on rend du contraste
    float grey = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
    diffuseColor.rgb = max(mix(vec3(grey), diffuseColor.rgb, 1.3), 0.0) * mix(vec3(0.8), vec3(0.42) + grey * 0.42, dNearJ);
  }
  #endif`;

// Atmosphères des planètes, à la place du halo simple du simulateur ; disc : voile devant le disque
const AIR = {
  mercury: null,
  venus: { height: 0.012, color: [0.96, 0.86, 0.62], density: 0.55 },
  earth: { height: 0.011, color: [0.3, 0.58, 1], density: 0.55, disc: 0.7, forward: 0.9 },
  mars: { height: 0.008, color: [0.8, 0.55, 0.42], density: 0.16, disc: 0.8 },
  jupiter: { height: 0.004, color: [0.95, 0.8, 0.66], density: 0.3, disc: 0.3 },
  saturn: { height: 0.006, color: [0.96, 0.88, 0.68], density: 0.3, disc: 0 },
  uranus: { height: 0.008, color: [0.62, 0.92, 0.96], density: 0.4, disc: 0 },
  neptune: { height: 0.009, color: [0.36, 0.56, 1], density: 0.45 },
};

const HD = {
  mimas: { grain: 0.14, relief: 0.6, scale: 90 }, enceladus: { grain: 0.1, relief: 0.4, scale: 110 },
  tethys: { grain: 0.14, relief: 0.55, scale: 100 }, dione: { grain: 0.14, relief: 0.55, scale: 100 },
  rhea: { grain: 0.15, relief: 0.6, scale: 110 }, iapetus: { grain: 0.18, relief: 0.6, scale: 100 },
  titan: { grain: 0, relief: 0, scale: 60 }, io: { grain: 0.14, relief: 0.35, scale: 120 },
  europa: { grain: 0.1, relief: 0.3, scale: 130, shine: 0.55 }, ganymede: { grain: 0.18, relief: 0.6, scale: 130 },
  callisto: { grain: 0.22, relief: 0.8, scale: 130 }, charon: { grain: 0.18, relief: 0.6, scale: 90 },
  pluto: { grain: 0.12, relief: 0.4, scale: 110 },
};

/** corps : { name, mesh (repère), surface (sphère), radius, planet } */
export function createDecor(corps) {
  const { name, surface, radius } = corps;
  const extras = [];
  const add = (object, parent = surface) => { parent.add(object); extras.push(object); return object; };
  const uniforms = {};
  const waits = [];
  let clock = null;

  const hd = HD[name];
  if (hd) {
    surface.geometry.dispose();
    surface.geometry = new THREE.SphereGeometry(radius, 256, 160);
    const material = surface.material;
    let extra = "";
    let emissive = "";
    if (name === "io") {
      // Lave visible la nuit au cœur des plus grands volcans
      emissive = VOLCANS.map(([lat, lon]) => {
        const p = pointAt(lat, lon);
        return `totalEmissiveRadiance += vec3(1.0, 0.32, 0.06) * 1.6 * smoothstep(0.99995, 0.999995, dot(dir, vec3(${p.x.toFixed(5)}, ${p.y.toFixed(5)}, ${p.z.toFixed(5)})));`;
      }).join("\n");
    }
    if (name === "titan") extra = "diffuseColor.rgb = mix(vec3(0.62, 0.36, 0.1), diffuseColor.rgb, 0.3);";
    waits.push(loadGen(`voyages/${name}`).then((tex) => {
      if (tex) {
        tex.wrapS = THREE.RepeatWrapping;
        tex.needsUpdate = true;
        material.map = material.emissiveMap = tex;
        material.bumpMap = null;
        material.color.setHex(0xffffff);
        material.emissive.setHex(0xffffff);
        material.emissiveIntensity = 0.015;
        material.metalness = 0;
        material.roughness = hd.shine || 0.95;
      }
      refine(material, { ...hd, extra, emissive, key: name });
    }));
  }

  if (name === "enceladus") {
    add(makeJets(radius, stripeVents(10400), { reach: [0.4, 2.1], spread: 0.24, size: [0.02, 0.2], color: [0.82, 0.9, 1], opacity: 0.1 }));
  }
  if (name === "io") {
    VOLCANS.forEach(([lat, lon, force]) => {
      const p = pointAt(lat, lon);
      add(makeJets(radius, Array.from({ length: Math.round(1500 * force) }, () => p),
        { reach: [0.09 * force, 0.12 * force], spread: 0.95, size: [0.012, 0.045], color: [0.66, 0.76, 1], opacity: 0.045, dome: 1, rate: 0.09, base: 0.5 }));
    });
  }
  if (name === "titan") {
    add(makeHaze(radius, { height: 0.018, layer: 0.062, color: [0.93, 0.55, 0.16], limb: [0.42, 0.46, 0.85], density: 1.25, forward: 0.8 }));
  }
  if (name === "pluto") {
    add(makeHaze(radius, { height: 0.02, color: [0.35, 0.55, 1], density: 0.3, forward: 1.0 }));
  }
  const halo = surface !== corps.mesh && corps.planet?.surfaceMesh === surface ? corps.planet.atmosphereMesh : null;
  if (AIR[name] && halo) add(makeHaze(radius, AIR[name]));
  if (name === "jupiter") {
    surface.geometry.dispose();
    surface.geometry = new THREE.SphereGeometry(radius, 256, 160);
    uniforms.uFlow = clock = { value: 0 };
    waits.push(corps.planet.loadAll().then(() => refine(surface.material, { grain: 0, relief: 0, extra: JUPITER_FLOW, uniforms, key: "jupiter" })));
  }
  if (name === "mars" || name === "mercury") {
    waits.push(corps.planet.loadAll().then(() => refine(surface.material, { grain: 0.12, relief: 0.35, scale: 140, key: name })));
  }
  let ice = null;
  if (corps.stop === "anneaux") {
    // Posé à l'extérieur de l'anneau B, dans le repère équatorial de Saturne
    ice = makeIceField(110);
    corps.mesh.add(ice);
    ice.visible = false;
    extras.push(ice);
  }

  return {
    ice,
    ready: Promise.all(waits),
    update(dt, camera, height) {
      if (clock) clock.value += dt;
      extras.forEach((object) => object.userData.update?.(dt, camera, height));
    },
    /** Le décor n'est dessiné que pendant l'arrêt et ses trajets. */
    show(yes) {
      extras.forEach((object) => { if (object !== ice) object.visible = yes; });
      if (halo) halo.visible = !yes;
    },
  };
}
