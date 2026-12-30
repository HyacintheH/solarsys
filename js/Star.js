/**
 * Les étoiles vues de près : surface animée selon le type, et ce qui entoure les astres
 * extrêmes (faisceaux d'un pulsar, champ d'un magnétar, disque d'un trou noir).
 * Tailles en unités de la scène, toujours réelles ; couleurs un peu renforcées.
 */
import * as THREE from "three";

const NOISE = `
  float hash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  float noise(vec3 p) {
    vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.07 + 11.3; a *= 0.5; } return v; }`;

// cells : finesse des cellules de convection ; contrast : leur relief ; spots : taches ; bands : nuages en bandes
const KINDS = {
  dwarf: { cells: 9, contrast: 0.55, spots: 0.5 },
  sunlike: { cells: 16, contrast: 0.4, spots: 0.25 },
  hot: { cells: 8, contrast: 0.5, spots: 0 },
  giant: { cells: 3.2, contrast: 0.75, spots: 0.2 },
  brown: { cells: 3, contrast: 0.85, spots: 0.3, bands: 1 },
  wolfrayet: { cells: 4.5, contrast: 0.85, spots: 0 },
  compact: { cells: 5, contrast: 0.12, spots: 0 },
};

export function buildStarSurface({ radius, kind = "dwarf", tint, flat = 1, seed = 0 }) {
  const look = KINDS[kind] || KINDS.dwarf;
  const cool = !["hot", "wolfrayet", "compact"].includes(kind);
  // Teinte plus franche que le ton pastel des boutons : le rendu final éclaircit les couleurs vives
  const color = new THREE.Color(tint);
  color.setRGB(color.r ** 1.35, color.g ** 1.35, color.b ** 1.35).multiplyScalar(cool ? 0.95 : 1);
  const uniforms = {
    uTime: { value: seed * 37 },
    uTint: { value: color },
    uDark: { value: color.clone().multiply(new THREE.Color(0.42, 0.2, 0.16)) },
    uHot: { value: color.clone().lerp(new THREE.Color(cool ? 0xffc070 : 0xffffff), cool ? 0.6 : 0.7) },
    uLook: { value: new THREE.Vector4(look.cells, look.contrast, look.spots, look.bands || 0) },
  };
  // Une étoile chaude s'assombrit vers le bleu, pas vers le brun
  if (!cool) uniforms.uDark.value.copy(color).multiply(new THREE.Color(0.22, 0.34, 0.62));
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 96, 64), new THREE.ShaderMaterial({
    uniforms,
    transparent: true, // dessinée après sa lueur, qui sinon la traverserait par éclats (profondeur trop peu précise si loin)
    vertexShader: `
      varying vec3 vPoint, vNormalV, vView;
      void main() {
        vPoint = normalize(position);
        vNormalV = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uTint, uDark, uHot;
      uniform vec4 uLook;
      varying vec3 vPoint, vNormalV, vView;
      ${NOISE}
      void main() {
        vec3 p = normalize(vPoint);
        // Bandes : le motif s'étire le long des parallèles
        vec3 q = mix(p, vec3(p.x * 0.45, p.y * 3.2, p.z * 0.45), uLook.w) * uLook.x;
        vec3 drift = vec3(0.0, uTime * 0.03, uTime * 0.05);
        float warp = fbm(q * 0.7 + drift);
        float n = fbm(q + warp * 1.6 + drift);
        float fine = noise(q * 7.0 + warp * 4.0 - drift * 3.0);
        float cell = smoothstep(0.28, 0.72, n) * 0.82 + fine * 0.18;
        vec3 c = mix(mix(uTint, uDark, uLook.y), mix(uTint, uHot, uLook.y), cell);
        float spot = smoothstep(0.62, 0.72, fbm(p * 2.3 + 31.0 + uTime * 0.004)) * uLook.z;
        c = mix(c, uDark * 0.6, spot);
        // Le bord d'une étoile paraît plus sombre : on y voit des couches plus froides
        float mu = clamp(dot(normalize(vNormalV), normalize(vView)), 0.0, 1.0);
        c = mix(c * uTint, c, pow(mu, 0.5)) * mix(0.42, 1.08, pow(mu, 0.55));
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  mesh.renderOrder = -1;
  mesh.scale.y = flat; // une étoile qui tourne très vite s'aplatit
  return { mesh, animate: (dt) => { uniforms.uTime.value += dt; } };
}

/** Lueur en cône, douce sur les bords : faisceau de pulsar ou courant de gaz. */
function softCone(near, far, length, color, opacity, streaks = 0) {
  const geometry = new THREE.CylinderGeometry(far, near, length, 40, 48, true).translate(0, length / 2, 0);
  const uniforms = { uColor: { value: new THREE.Color(color) }, uOpacity: { value: opacity }, uTime: { value: 0 }, uStreaks: { value: streaks } };
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      varying vec2 vUv; varying vec3 vN, vV;
      void main() {
        vUv = uv; vN = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uColor; uniform float uOpacity, uTime, uStreaks;
      varying vec2 vUv; varying vec3 vN, vV;
      ${NOISE}
      void main() {
        float soft = pow(abs(dot(normalize(vN), normalize(vV))), 2.0);
        float along = pow(1.0 - vUv.y, 1.7);
        float gas = mix(1.0, 0.35 + 1.1 * noise(vec3(vUv.x * 16.0, vUv.y * 9.0 + uTime * 0.7, uTime * 0.1)), uStreaks);
        gl_FragColor = vec4(uColor, soft * mix(along, (sin(vUv.y * 3.14159) * 0.8 + 0.2) * (1.0 - smoothstep(0.9, 0.99, vUv.y)), uStreaks) * gas * uOpacity);
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  }));
  return { mesh, uniforms };
}

/** Lignes d'un champ magnétique en forme de pomme (dipôle). */
function fieldLines(sizes, turns, color, opacity, twist = 0) {
  const points = [];
  for (const size of sizes) {
    for (let k = 0; k < turns; k++) {
      let last = null;
      for (let i = 0; i <= 48; i++) {
        const a = 0.12 + (i / 48) * (Math.PI - 0.24);
        const r = size * Math.sin(a) ** 2;
        const phi = (k / turns) * Math.PI * 2 + twist * (i / 48 - 0.5);
        const at = [r * Math.sin(a) * Math.cos(phi), r * Math.cos(a), r * Math.sin(a) * Math.sin(phi)];
        if (last) points.push(...last, ...at);
        last = at;
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  return new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({
    color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
}

/** Pulsar : deux faisceaux de phare. Sa rotation réelle, trop rapide pour l'œil, est ralentie. */
export function buildPulsar(color) {
  const group = new THREE.Group();
  const axis = new THREE.Group();
  axis.rotation.z = 0.75; // l'axe magnétique n'est pas l'axe de rotation
  for (const side of [1, -1]) {
    const beam = softCone(0.4, 34, 260, color, 0.55).mesh;
    if (side < 0) beam.rotation.x = Math.PI;
    axis.add(beam);
  }
  axis.add(fieldLines([7, 12, 18], 10, color, 0.2));
  group.add(axis);
  return { group, animate: (dt) => { group.rotation.y += dt * 2.2; } };
}

/** Magnétar : un champ si fort qu'il se tord, et des sursauts. */
export function buildMagnetar(color) {
  const group = new THREE.Group();
  const lines = fieldLines([6, 10, 15, 22, 30], 16, color, 0.3, 1.5);
  const hot = fieldLines([8, 13, 19], 7, 0xffd9ff, 0.3, 2.4);
  group.add(lines, hot);
  group.rotation.z = 0.35;
  let clock = 0;
  return {
    group,
    animate: (dt) => {
      clock += dt;
      group.rotation.y += dt * 0.83; // un tour en 7,6 secondes : sa vraie vitesse
      const burst = Math.max(0, Math.sin(clock * 0.9)) ** 24;
      lines.material.opacity = 0.24 + 0.5 * burst;
      hot.material.opacity = 0.16 + 0.84 * burst;
    },
  };
}

/**
 * Trou noir stellaire : chaque pixel suit un rayon de lumière dévié par la gravité.
 * C'est ce qui fait apparaître l'arrière du disque au-dessus de l'ombre.
 * horizon : rayon de l'horizon, en unités.
 */
const DISC = 15; // bord lumineux du disque, en rayons de l'horizon
export function buildAccretion(horizon) {
  const group = new THREE.Group();
  const half = DISC * 1.7;
  const uniforms = { uCam: { value: new THREE.Vector3(0, 0, 80) }, uFrame: { value: new THREE.Matrix3() }, uTime: { value: 0 } };
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(half * 2 * horizon, half * 2 * horizon), new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      uniform mat3 uFrame;
      varying vec3 vAt; // point du cadre, dans le repère du disque, en rayons d'horizon
      void main() {
        vAt = uFrame * (position / ${horizon.toFixed(4)});
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 uCam; uniform float uTime;
      varying vec3 vAt;
      ${NOISE}
      vec4 disc(vec3 p, vec3 v) {
        float r = length(p.xz);
        if (r < 2.6 || r > ${DISC.toFixed(1)}) return vec4(0.0);
        float a = atan(p.z, p.x) + uTime * 5.0 * pow(r, -1.5) + 4.0 * log(r);
        float n = fbm(vec3(cos(a) * 3.0, sin(a) * 3.0, r * 1.3));
        float heat = pow(2.6 / r, 0.9);
        vec3 c = mix(vec3(0.95, 0.22, 0.05), vec3(1.0, 0.72, 0.38), smoothstep(0.15, 0.55, heat));
        c = mix(c, vec3(0.8, 0.9, 1.0), smoothstep(0.55, 1.0, heat));
        // Le côté qui vient vers nous est plus brillant
        vec3 spin = normalize(vec3(-p.z, 0.0, p.x));
        float beam = pow(1.0 + 0.55 * dot(spin, -normalize(v)) * sqrt(3.0 / r), 3.0);
        float density = smoothstep(2.6, 3.4, r) * (1.0 - smoothstep(${(DISC * 0.45).toFixed(1)}, ${DISC.toFixed(1)}, r)) * (0.35 + 1.1 * n);
        return vec4(c * (0.25 + 0.95 * heat) * beam, clamp(density, 0.0, 1.0));
      }
      void main() {
        vec3 v = normalize(vAt - uCam);
        // On part du bord de la zone où la lumière tourne vraiment
        float start = max(0.0, length(uCam) - ${(half * 1.3).toFixed(1)});
        vec3 p = uCam + v * start;
        vec3 h = cross(p, v);
        float h2 = dot(h, h);
        vec3 light = vec3(0.0);
        float clear = 1.0;
        for (int i = 0; i < 130; i++) {
          float r = length(p);
          if (r < 1.0) { light += vec3(0.0); clear = 0.0; break; }
          if (r > ${(half * 1.5).toFixed(1)} && dot(p, v) > 0.0) break;
          float dt = clamp(r * 0.11, 0.05, 1.6);
          vec3 next = p + v * dt;
          if (p.y * next.y < 0.0) {
            vec3 hit = mix(p, next, p.y / (p.y - next.y));
            vec4 d = disc(hit, v);
            light += clear * d.a * d.rgb;
            clear *= 1.0 - d.a * 0.85;
          }
          v += -1.5 * h2 * p / pow(r, 5.0) * dt;
          p = next;
          if (clear < 0.02) break;
        }
        float a = 1.0 - clear;
        if (a < 0.003) discard;
        gl_FragColor = vec4(light, a);
        #include <colorspace_fragment>
      }`,
    transparent: true, premultipliedAlpha: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  }));
  quad.frustumCulled = false;
  group.add(quad);
  const tilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.16, 0, 0.1));
  const inverse = tilt.clone().invert();
  const at = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  return {
    group,
    animate: (dt) => { uniforms.uTime.value += dt; },
    face(camera) {
      quad.lookAt(camera.position);
      uniforms.uCam.value.copy(camera.position).sub(group.getWorldPosition(at)).divideScalar(horizon).applyQuaternion(inverse);
      uniforms.uFrame.value.setFromMatrix4(matrix.makeRotationFromQuaternion(quad.quaternion.clone().premultiply(inverse)));
    },
  };
}

/** Le gaz que l'étoile perd et que le trou noir attire ; +x pointe vers l'étoile. */
export function buildGasStream(length, width, color) {
  const { mesh, uniforms } = softCone(width, 30, length, color, 0.3, 1);
  // De l'étoile (large) au trou noir (étroit), en s'incurvant dans le sens de l'orbite
  const at = mesh.geometry.attributes.position;
  for (let i = 0; i < at.count; i++) {
    const k = at.getY(i) / length;
    const x = length - at.getY(i);
    at.setXYZ(i, x, at.getX(i) * 0.6, at.getZ(i) + Math.sin(k * Math.PI) * length * 0.09);
  }
  mesh.geometry.computeVertexNormals();
  mesh.geometry.computeBoundingSphere();
  return { mesh, animate: (dt) => { uniforms.uTime.value += dt; } };
}
