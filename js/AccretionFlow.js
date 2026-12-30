/**
 * Fait tourner le gaz d'une image de trou noir (vue d'artiste, image fixe).
 * L'image est étirée le long du courant, avec deux copies décalées fondues l'une dans l'autre
 * pour boucler sans saut ; des filets de lumière courent dessus, plus vite près de l'horizon.
 */
const FLOW = /* glsl */ `
#define CYCLE 3.5
#define CENTRE vec2(0.5, 0.497)
uniform float uFlowTime;

float bruit(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i + vec2(1.0, 0.0), vec2(127.1, 311.7)),
    dot(i + vec2(0.0, 1.0), vec2(127.1, 311.7)), dot(i + 1.0, vec2(127.1, 311.7)))) * 43758.5453);
  return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
}

// Un courant : gaz en orbite autour de c, dans un plan plus ou moins aplati vu de profil
vec4 courant(sampler2D image, vec2 p, vec2 c, vec2 squash, float moving) {
  vec2 q = (p - c) / squash;
  float orbit = length(q);
  float speed = 0.1 * pow(0.2 / max(orbit, 0.14), 1.5);
  vec4 color = vec4(0.0);
  float light = 0.0;
  for (int i = 0; i < 2; i++) {
    float phase = fract(uFlowTime / CYCLE + float(i) * 0.5);
    float weight = 1.0 - abs(2.0 * phase - 1.0);
    float turn = (phase - 0.5) * CYCLE * speed; // on remonte le courant
    float s = sin(turn * moving), k = cos(turn * moving);
    color += weight * texture2D(image, vec2(k * q.x + s * q.y, k * q.y - s * q.x) * squash + c + CENTRE);
    // Filets : bruit très allongé le long de l'orbite
    s = sin(turn * 7.0); k = cos(turn * 7.0);
    vec2 dir = vec2(k * q.x + s * q.y, k * q.y - s * q.x) / max(orbit, 1e-4);
    light += weight * (0.65 * bruit(vec2(orbit * 95.0, 0.0) + dir * 4.5 + float(i) * 17.0)
      + 0.35 * bruit(vec2(orbit * 210.0, 40.0) + dir * 10.0 + float(i) * 31.0));
  }
  color.rgb *= mix(1.0, 0.3 + 1.4 * smoothstep(0.2, 0.8, light), moving);
  return color;
}

vec4 gaz(sampler2D image, vec2 uv) {
  vec2 p = uv - CENTRE;
  float radius = length(p);
  // Bande du disque qui passe devant le trou ; ailleurs, le halo près du trou et le disque plus loin
  float band = smoothstep(-0.115, -0.075, p.y) * (1.0 - smoothstep(-0.045, -0.02, p.y));
  float halo = (1.0 - smoothstep(0.22, 0.32, radius)) * (1.0 - band);
  // Rien ne bouge dans l'ombre ni sur l'anneau de photons
  float ring = 1.0 - smoothstep(0.006, 0.016, abs(radius - 0.146));
  float moving = max(smoothstep(0.152, 0.175, radius), band) * (1.0 - ring);
  vec4 color = vec4(0.0);
  if (halo > 0.0) color += halo * courant(image, p, vec2(0.0), vec2(1.0), moving);
  if (halo < 1.0) color += (1.0 - halo) * courant(image, p, vec2(0.0, -0.03), vec2(1.0, 0.24), moving);
  return color;
}
`;

/** Branche le courant sur un SpriteMaterial ; renvoie la fonction à appeler à chaque image. */
export function animateAccretion(material) {
  const time = { value: 0 };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uFlowTime = time;
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", `${FLOW}\nvoid main() {`)
      .replace("#include <map_fragment>", "diffuseColor *= gaz(map, vMapUv);");
  };
  material.customProgramCacheKey = () => "accretion";
  return (dt) => { time.value = (time.value + dt) % 7000; };
}
