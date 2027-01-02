/** Galaxies, trou noir et comète en vrai volume (moteur : js/VolumeCore.js). */
import * as THREE from "three";
import { createVolume } from "./VolumeCore.js";
import { galaxyVolume } from "./Volume.js";

/* ---------- Galaxies ---------- */

// Le disque est dans le plan XZ. La photo donne la lumière ; les étoiles, le bulbe et la poussière ont chacun leur épaisseur.
const GALAXY = /* glsl */ `
  uniform sampler2D uPhoto;
  uniform vec3 uBulgeColor;
  uniform float uThin, uBulge, uDust, uGain;
  float slab(float z, float s){ z /= s; return exp(-z * z) / (s * 1.7725); }

  vec4 march(vec3 rd, float t, float end, float dither){
    vec3 sum = vec3(0.0), through = vec3(1.0);
    float ay = abs(rd.y);
    float tilt = 1.35 * sqrt(max(ay, 0.07)); // de biais, le regard traverse plus d'étoiles : on évite l'éblouissement
    float dsMin = 0.6 / float(STEPS) * mix(0.32, 1.0, 1.0 - ay);
    bool first = true;
    for (int i = 0; i < STEPS; i++){
      if (t > end || through.g < 0.02) break;
      vec3 q = uCam + rd * t;
      // Grands pas loin du disque, petits en le traversant
      float ds = clamp(abs(q.y) * 0.45 / max(ay, 0.12), dsMin, 0.06);
      if (first) { t += ds * dither; first = false; continue; }
      // Tout le rayon lit le même point du disque : les bras restent nets au lieu de filer en hauteur
      vec2 slip = clamp(rd.xz / max(ay, 0.05) * abs(q.y) * (q.y * rd.y < 0.0 ? 1.0 : -1.0), -0.09, 0.09);
      vec2 uv = (q.xz + slip) * vec2(1.0, -1.0) + 0.5;
      float R = length(q.xz) * 2.0;
      if (R > 1.0) { t += max(ds, 0.02); continue; }
      vec3 photo = textureLod(uPhoto, uv, 0.0).rgb;
      vec3 around = textureLod(uPhoto, uv, 5.0).rgb;
      float light = dot(photo, vec3(0.33)), mean = dot(around, vec3(0.33));
      vec2 n = noise(q * vec3(5.0, 9.0, 5.0));

      // Bulbe : une boule d'étoiles vieilles, dont la lumière est retirée du disque
      float inner = exp(-R * R / (4.0 * uBulge * uBulge));
      float ball = inner * slab(q.y, uBulge * 0.62);
      // Disque : les bras jeunes sont fins, les étoiles anciennes forment un voile plus épais
      float arms = slab(q.y - (n.x - 0.5) * uThin * 0.8, uThin * (0.7 + 0.6 * n.x));
      float old = slab(q.y, uThin * 3.0);
      vec3 emit = photo * (1.0 - 0.8 * inner) * arms * 0.72 + around * (1.0 - 0.8 * inner) * old * 0.28
                + uBulgeColor * ball * 0.62;
      emit *= uGain;
      // Poussière : très mince, au milieu ; invisible de face hors des bandes sombres, noire par la tranche
      float lane = clamp((mean - light) / (mean + 0.02), 0.0, 1.0);
      float disc = smoothstep(0.02, 0.16, mean) * smoothstep(0.03, 0.2, R) * smoothstep(0.92, 0.6, R);
      float dust = slab(q.y - (n.x - 0.5) * 0.004, uThin * 0.42) * disc * uDust * (0.1 + 0.55 * lane) * (0.5 + n.g);

      vec3 dim = exp(-dust * ds * vec3(0.75, 1.0, 1.35));
      sum += through * emit * ds * tilt;
      through *= dim * exp(-ds * (arms * 0.1 + ball * 0.25) * mean);
      t += ds;
    }
    return vec4(sum, 1.0 - dot(through, vec3(0.3333)));
  }`;

const GALAXIES = {
  andromeda: { thin: 0.011, bulge: 0.085, dust: 1, color: 0xffdca8 },
  "milky-way-core": { thin: 0.012, bulge: 0.075, dust: 1.1, color: 0xffcf95 },
  "large-magellanic-cloud": { thin: 0.03, bulge: 0.02, dust: 0.2, color: 0xf5e6d0 },
  // Galaxie en boule : plus diffuse, sinon elle éblouit et cache ses bandes de poussière
  "fornax-a": { thin: 0.04, bulge: 0.08, dust: 2.4, gain: 0.55, color: 0xffe3bd },
};

export function createGalaxy(id, photo, width, starMap, onGiveUp) {
  const { thin, bulge, dust, color, gain = 1 } = GALAXIES[id] || GALAXIES.andromeda;
  const volume = createVolume({
    half: new THREE.Vector3(0.5, Math.max(0.07, bulge * 1.5, thin * 6), 0.5),
    width, march: GALAXY, onGiveUp,
    uniforms: {
      uPhoto: { value: photo },
      uBulgeColor: { value: new THREE.Color(color) },
      uThin: { value: thin }, uBulge: { value: bulge }, uDust: { value: dust }, uGain: { value: gain },
    },
  });
  // Étoiles distinctes par-dessus la lumière diffuse : elles se détachent quand on traverse le disque
  const grains = galaxyVolume(photo.image, 1, { map: starMap, bulge: bulge * 0.7, thin: thin * 1.3, count: 9000 });
  grains.children.forEach((points, i) => {
    points.renderOrder = 2;
    points.material.size = width * (i ? 0.0042 : 0.003);
    points.material.opacity = i ? 0.7 : 0.6;
  });
  volume.object.add(grains);
  return volume;
}

/* ---------- Trou noir ---------- */

// Unités : largeur de la boîte = 1. RS est le rayon de l'horizon ; l'ombre visible fait environ 2,6 fois plus.
const HOLE = /* glsl */ `
  uniform sampler2D uSky;
  uniform float uSkyOn;
  uniform vec3 uSkyTint;
  uniform mat3 uToSky;
  const float RS = 0.047;
  const float R_IN = 0.128;
  const float R_OUT = 0.46;

  // Braises étirées par la rotation. Deux copies décalées se relaient : le motif s'enroule sans jamais se figer
  float swirl(vec3 p, float R, float seed, float age){
    float a = age * 0.55 * pow(R_IN / R, 1.5) * 6.2831;
    float c = cos(a), s = sin(a);
    vec2 q = mat2(c, -s, s, c) * p.xz;
    float angle = atan(q.y, q.x);
    // Lu sur un cercle : aucune couture à l'angle ±180°
    vec3 streak = vec3(cos(angle) * 0.22, sin(angle) * 0.22, R * 7.0 + seed);
    vec2 n = texture(uNoise, streak).rg;
    vec2 m = texture(uNoise, vec3(streak.xy * 3.2, R * 19.0 - seed)).rg;
    vec2 clumps = noise(vec3(q * 3.0, seed));
    return clamp(n.g * 0.8 + m.x * 0.7 - 0.55, 0.0, 1.0) * (0.45 + 1.1 * clumps.x);
  }
  vec4 disk(vec3 p, vec3 dir){
    float R = length(p.xz);
    if (R < R_IN || R > R_OUT) return vec4(0.0);
    float cycle = 9.0, phase = uTime / cycle;
    float f0 = fract(phase), f1 = fract(phase + 0.5);
    float blend = abs(f0 * 2.0 - 1.0);
    float fire = mix(swirl(p, R, floor(phase) * 0.37, f0 * cycle), swirl(p, R, floor(phase + 0.5) * 0.37 + 0.19, f1 * cycle), blend);
    float x = (R - R_IN) / (R_OUT - R_IN);
    float edge = smoothstep(0.0, 0.05, x) * smoothstep(1.0, 0.45, x);
    float heat = pow(R_IN / R, 1.6);
    // Un point chaud qui tourne avec le gaz, comme ceux que l'on observe
    float w = uTime * 0.55 * pow(R_IN / 0.17, 1.5) * 6.2831;
    vec2 spot = p.xz - 0.17 * vec2(cos(w), sin(w));
    heat += 0.9 * exp(-dot(spot, spot) * 900.0);
    // Le côté qui vient vers nous est plus vif et plus blanc, l'autre s'éteint
    vec3 v = normalize(vec3(-p.z, 0.0, p.x)) * sqrt(RS * 0.5 / R);
    float beam = 1.0 / (1.0 + dot(v, dir) * 1.05);
    beam *= beam * beam;
    float glow = (0.12 + 1.6 * fire) * heat * beam;
    glow = 1.5 * glow / (1.0 + 0.75 * glow); // garde du détail dans le côté le plus vif
    vec3 tint = mix(vec3(1.0, 0.22, 0.03), vec3(1.0, 0.62, 0.24), clamp(glow * 0.9, 0.0, 1.0));
    tint = mix(tint, vec3(1.0, 0.93, 0.82), clamp(glow * 0.45 - 0.35, 0.0, 1.0));
    return vec4(tint * glow * 1.9, clamp((0.25 + fire) * 1.3, 0.0, 0.94)) * edge;
  }

  vec4 march(vec3 rd, float t, float end, float dither){
    vec3 p = uCam + rd * t, v = rd;
    if (dot(p, p) > 0.25){ // la région est une boule inscrite dans la boîte
      float b = dot(p, rd), c = dot(p, p) - 0.249;
      float h = b * b - c;
      if (h < 0.0 || -b < 0.0) return vec4(0.0);
      p += rd * (-b - sqrt(h));
    }
    vec3 cross_ = cross(p, v);
    float h2 = dot(cross_, cross_);
    float miss = sqrt(h2); // distance à laquelle le rayon frôlerait le centre
    vec3 sum = vec3(0.0);
    float through = 1.0;
    bool fallen = false;
    float r = length(p);
    for (int i = 0; i < STEPS; i++){
      if (r < RS) { fallen = true; break; }
      if (r > 0.505 || through < 0.02) break;
      float ds = clamp(r * 0.13 * (96.0 / float(STEPS)) * 0.75, 0.003, 0.035 * (96.0 / float(STEPS)));
      if (i == 0) ds *= 0.4 + 0.6 * dither;
      // La lumière suit l'espace courbé (métrique de Schwarzschild)
      v += -1.5 * RS * h2 * p / (r * r * r * r * r) * ds;
      vec3 next = p + v * ds;
      if (p.y * next.y < 0.0){
        vec3 hit = mix(p, next, p.y / (p.y - next.y));
        vec4 d = disk(hit, normalize(v));
        sum += through * d.rgb;
        through *= 1.0 - d.a;
      }
      // Jet : deux faisceaux étroits, celui qui vient vers nous est bien plus visible
      float y = abs(next.y);
      float wide = 0.007 + y * 0.055;
      float ray = exp(-dot(next.xz, next.xz) / (wide * wide)) * smoothstep(0.04, 0.09, y) * smoothstep(0.49, 0.2, y);
      if (ray > 0.002){
        float puff = 0.4 + 1.2 * noise(vec3(next.xz * 4.0, y * 5.0 - uTime * 0.35)).x;
        float toward = 1.0 / (1.0 + 0.75 * dot(vec3(0.0, sign(next.y), 0.0), normalize(v)));
        sum += through * vec3(0.32, 0.55, 1.0) * ray * puff * min(toward * toward, 2.2) * ds * 3.6 * (0.35 + 0.65 * (1.0 - v.y * v.y / dot(v, v)));
      }
      p = next;
      r = length(p);
    }
    if (r < RS * 1.6) fallen = true;
    if (fallen) return vec4(sum, 1.0);
    // Le ciel derrière est lui aussi dévié ; l'effet s'efface au bord de la boule
    float bend = (1.0 - smoothstep(0.24, 0.46, miss)) * uSkyOn;
    vec3 d = normalize(uToSky * v);
    vec2 uv = vec2(atan(d.z, -d.x) / 6.2831853, 1.0 - acos(clamp(d.y, -1.0, 1.0)) / 3.14159265);
    vec3 sky = textureLod(uSky, uv, 0.0).rgb * uSkyTint;
    return vec4(sum + sky * bend * through, 1.0 - through * (1.0 - bend));
  }`;

/** `sky` : la voûte étoilée de la scène, dont l'image est déviée autour du trou noir. */
export function createBlackHole(r, sky, onGiveUp) {
  const toSky = new THREE.Matrix3();
  const m = new THREE.Matrix4();
  const uniforms = { uSky: { value: null }, uSkyOn: { value: 0 }, uSkyTint: { value: new THREE.Color() }, uToSky: { value: toSky } };
  return createVolume({
    half: new THREE.Vector3(0.5, 0.5, 0.5),
    width: r * 3.3, march: HOLE, stepScale: { high: 1.5, light: 2.4 }, onGiveUp, uniforms,
    onFrame: ({ mesh }) => {
      const map = sky?.material.map;
      uniforms.uSky.value = map || null;
      uniforms.uSkyOn.value = map ? 1 : 0;
      if (map) uniforms.uSkyTint.value.copy(sky.material.color);
      if (sky) toSky.setFromMatrix4(m.copy(sky.matrixWorld).invert().multiply(mesh.matrixWorld));
    },
  });
}

/* ---------- Comète ---------- */

// L'axe X s'éloigne du Soleil ; le noyau est à gauche de la boîte
const COMET = /* glsl */ `
  const float HEAD = -0.38;
  vec4 march(vec3 rd, float t, float end, float dither){
    vec3 sum = vec3(0.0);
    float through = 1.0;
    float ds = max((end - t) / float(STEPS), 0.004);
    t += ds * dither;
    for (int i = 0; i < STEPS; i++, t += ds){
      if (t > end) break;
      vec3 q = uCam + rd * t;
      vec3 c = q - vec3(HEAD, 0.0, 0.0);
      float s = c.x; // distance parcourue dans la queue
      vec2 n = noise(vec3(q.x * 2.2 - uTime * 0.05, q.yz * 6.0));
      // Chevelure : gaz verdâtre qui s'échappe tout autour du noyau
      float d = length(c * vec3(s > 0.0 ? 0.6 : 1.15, 1.0, 1.0));
      float coma = exp(-d * d * 900.0) * 3.2 + exp(-d * 27.0) * 1.7;
      vec3 light = mix(vec3(0.5, 1.0, 0.82), vec3(0.85, 0.95, 1.0), exp(-d * 30.0)) * coma * (0.6 + 0.8 * n.x);
      if (s > 0.0){
        // Queue de gaz : droite, bleue, tressée par le vent solaire
        float wide = 0.012 + s * 0.05;
        vec2 wave = 0.006 * s * vec2(sin(s * 24.0 - uTime * 1.3), cos(s * 19.0 - uTime * 1.1));
        vec2 y = (c.yz - wave) / wide;
        float strands = 0.25 + 1.9 * smoothstep(0.45, 0.85, noise(vec3(s * 0.9 - uTime * 0.09, c.yz / (0.1 + s) * 1.6)).g);
        light += vec3(0.25, 0.55, 1.0) * exp(-dot(y, y)) * strands * exp(-s * 1.9) * 2.8;
        // Queue de poussière : large, dorée, courbée par l'orbite
        float wideD = 0.02 + s * 0.17;
        vec2 z = vec2(c.y - s * s * 0.27 - s * 0.05, c.z * 2.2) / wideD;
        light += vec3(1.0, 0.84, 0.6) * exp(-dot(z, z)) * (0.45 + 0.95 * n.x) * exp(-s * 2.2) * 2.3 * smoothstep(0.0, 0.05, s);
      }
      vec3 wall = smoothstep(uHalf, uHalf * 0.7, abs(q));
      light *= wall.x * wall.y * wall.z;
      sum += through * light * ds * 2.4;
      through *= exp(-ds * dot(light, vec3(0.12)));
    }
    return vec4(sum, 1.0 - through);
  }`;

export function createComet(r, onGiveUp) {
  const width = r * 11;
  const volume = createVolume({ half: new THREE.Vector3(0.5, 0.24, 0.14), width, march: COMET, onGiveUp });
  volume.object.children[0].position.x = 0.38; // le noyau tombe au centre du groupe
  return volume;
}
