/** Ce qui vit autour du vaisseau pendant le survol de Mars : cailloux, poussière, tourbillons, plasma, étoiles, confettis. */
import * as THREE from "three";
import { DEMI_FACE, RAYON, hasard, versDirection, versFace } from "./ReliefMars.js";

const rand = (a, b) => a + Math.random() * (b - a);

const POINTS_V = `
  attribute float aSize; attribute vec4 aColor; varying vec4 vColor; uniform float uScale;
  void main() {
    vColor = aColor;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = min(aSize * uScale / max(0.1, -mv.z), 600.0);
  }`;
const POINTS_F = `
  varying vec4 vColor; uniform float uNet;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    gl_FragColor = vec4(vColor.rgb, vColor.a * smoothstep(1.0, uNet, d));
  }`;

function nuee(scene, n, net = 0) {
  const g = new THREE.BufferGeometry();
  const position = new Float32Array(n * 3), size = new Float32Array(n), color = new Float32Array(n * 4);
  g.setAttribute("position", new THREE.BufferAttribute(position, 3));
  g.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
  g.setAttribute("aColor", new THREE.BufferAttribute(color, 4));
  const points = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { uScale: { value: 600 }, uNet: { value: net } }, vertexShader: POINTS_V, fragmentShader: POINTS_F, transparent: true, depthWrite: false }));
  points.frustumCulled = false;
  points.renderOrder = 20;
  scene.add(points);
  const velocity = new Float32Array(n * 3), life = new Float32Array(n).fill(1), span = new Float32Array(n).fill(1);
  return {
    n, position, size, color, velocity, life, span, points,
    push() { for (const k of ["position", "aSize", "aColor"]) g.attributes[k].needsUpdate = true; },
  };
}

function rocher(graine) {
  const g = new THREE.IcosahedronGeometry(1, 2);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = 1 + 0.24 * Math.sin(v.x * 3.1 + graine) * Math.sin(v.y * 3.7 + graine * 2) + 0.16 * Math.sin(v.z * 6.3 + graine * 3) * Math.sin(v.x * 5.2);
    p.setXYZ(i, v.x * k, v.y * k * 0.72, v.z * k);
  }
  g.computeVertexNormals();
  return g;
}

const CASE = 30; // mètres entre deux cailloux

export function creerEffets({ scene, terrain, leger }) {
  const { relief } = terrain;
  const up = new THREE.Vector3();
  const v = new THREE.Vector3();

  // --- Cailloux autour du vaisseau, toujours les mêmes au même endroit ---
  const reach = leger ? 9 : 15;
  const count = (reach * 2 + 1) ** 2;
  const stone = new THREE.MeshStandardMaterial({ color: 0x5e3726, roughness: 1, flatShading: true });
  const stones = [1, 2.3, 4.1].map((s) => {
    const m = new THREE.InstancedMesh(rocher(s), stone, count);
    m.frustumCulled = false;
    m.count = 0;
    scene.add(m);
    return m;
  });
  const anchor = [0, 0, 0];
  let cell = "";
  const matrix = new THREE.Matrix4(), q = new THREE.Quaternion(), turn = new THREE.Quaternion(), size = new THREE.Vector3();
  const Y = new THREE.Vector3(0, 1, 0);
  function semer(P, agl, robots) {
    const on = agl < 900;
    stones.forEach((m) => { m.visible = on; m.position.set(anchor[0] - P[0], anchor[1] - P[1], anchor[2] - P[2]); });
    if (!on) { cell = ""; return; }
    const r = Math.hypot(...P);
    const { face, a, b } = versFace(P[0] / r, P[1] / r, P[2] / r);
    const i = Math.round((a * DEMI_FACE) / CASE), j = Math.round((b * DEMI_FACE) / CASE);
    const key = `${face}/${Math.round(i / 2)}/${Math.round(j / 2)}`;
    if (key === cell) return;
    cell = key;
    anchor[0] = P[0]; anchor[1] = P[1]; anchor[2] = P[2];
    const d = [0, 0, 0];
    stones.forEach((m) => { m.count = 0; });
    for (let y = -reach; y <= reach; y++) {
      for (let x = -reach; x <= reach; x++) {
        const h = hasard(i + x, j + y, 131);
        if ((h & 7) > 4) continue;
        const far = Math.hypot(x, y) / reach;
        if (far > 1) continue;
        const aa = ((i + x + (((h >>> 3) & 255) / 255 - 0.5)) * CASE) / DEMI_FACE;
        const bb = ((j + y + (((h >>> 11) & 255) / 255 - 0.5)) * CASE) / DEMI_FACE;
        if (Math.abs(aa) > 1 || Math.abs(bb) > 1) continue;
        versDirection(face, aa, bb, d);
        const k = RAYON + relief.sous(d);
        const s = (0.18 + 2.1 * (((h >>> 19) & 255) / 255) ** 5) * Math.min(1, (1 - far) * 4);
        if (robots.some((o) => Math.hypot(d[0] * k - o[0], d[1] * k - o[1], d[2] * k - o[2]) < 9 + s)) continue;
        const m = stones[(h >>> 27) % 3];
        up.set(d[0], d[1], d[2]);
        q.setFromUnitVectors(Y, up).multiply(turn.setFromAxisAngle(Y, h % 6.28));
        matrix.compose(v.set(d[0] * k - P[0], d[1] * k - P[1], d[2] * k - P[2]).addScaledVector(up, -s * 0.16), q, size.set(s * 1.1, s, s * 0.9));
        m.setMatrixAt(m.count++, matrix);
      }
    }
    stones.forEach((m) => { m.instanceMatrix.needsUpdate = true; m.position.set(0, 0, 0); });
  }

  // Petites pierres au pied d'un robot : on les voit de tout près
  function gravier(robot) {
    const n = leger ? 130 : 260;
    const m = new THREE.InstancedMesh(stones[1].geometry, stone, n);
    const e = new THREE.Vector3(0, 1, 0).cross(robot.up).normalize(), f = new THREE.Vector3().crossVectors(robot.up, e);
    const G = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      const r = 1.9 + 15 * (i / n) ** 1.4, a = i * 2.39996;
      for (let k = 0; k < 3; k++) G[k] = robot.at[k] + (e.getComponent(k) * Math.cos(a) + f.getComponent(k) * Math.sin(a)) * r;
      const l = Math.hypot(...G), h = RAYON + relief.sous(G.map((x) => x / l));
      const s = 0.025 + 0.2 * ((hasard(i, 3, 9) & 1023) / 1023) ** 4;
      q.setFromUnitVectors(Y, robot.up).multiply(turn.setFromAxisAngle(Y, i));
      matrix.compose(v.set(...G).multiplyScalar(h / l).sub(new THREE.Vector3(...robot.at)), q, size.set(s * 1.2, s, s));
      m.setMatrixAt(i, matrix);
    }
    m.frustumCulled = false;
    scene.add(m);
    return m;
  }

  // --- Poussière soulevée par les moteurs, et confettis ---
  const dust = nuee(scene, leger ? 90 : 200);
  const party = nuee(scene, 180, 0.75);
  let next = 0, due = 0;
  function souffler(dt, moved, ship) {
    due += dt * ship.force * (leger ? 45 : 95);
    while (due > 1) {
      due -= 1;
      const o = (next = (next + 1) % dust.n);
      const side = rand(-1, 1);
      v.copy(ship.ground).addScaledVector(ship.right, side * 9).addScaledVector(ship.forward, rand(-4, 12));
      v.toArray(dust.position, o * 3);
      v.copy(ship.right).multiplyScalar(side * 13).addScaledVector(ship.up, rand(2, 9)).addScaledVector(ship.forward, ship.speed * 0.12);
      v.toArray(dust.velocity, o * 3);
      dust.life[o] = 0;
      dust.span[o] = rand(1.6, 3.4);
    }
    const tint = ship.tint;
    for (let i = 0; i < dust.n; i++) {
      dust.life[i] = Math.min(1, dust.life[i] + dt / dust.span[i]);
      const l = dust.life[i];
      for (let k = 0; k < 3; k++) {
        dust.velocity[i * 3 + k] *= 1 - dt * 1.1;
        dust.position[i * 3 + k] += dust.velocity[i * 3 + k] * dt - moved[k];
      }
      dust.size[i] = 5 + l * 26;
      dust.color.set([tint.r, tint.g, tint.b, l >= 1 ? 0 : 0.34 * (1 - l) * Math.min(1, l * 8)], i * 4);
    }
    dust.push();
  }
  const COLORS = [[1, 0.6, 0.02], [0.02, 0.6, 1], [1, 0.06, 0.16], [0.14, 0.85, 0.12], [0.55, 0.16, 1], [1, 1, 1]];
  let grosseur = 0.085;
  function feter(at, upward, echelle = 1) {
    grosseur = 0.085 * echelle;
    for (let i = 0; i < party.n; i++) {
      at.toArray(party.position, i * 3);
      v.randomDirection().multiplyScalar(rand(1.5, 4.6)).addScaledVector(upward, rand(2.5, 6.5)).toArray(party.velocity, i * 3);
      party.life[i] = 0;
      party.span[i] = rand(2, 4.2);
      party.color.set([...COLORS[i % COLORS.length].map((c) => c * 1.1), 1], i * 4);
    }
    party.upward = upward.clone();
  }
  function tomber(dt, moved) {
    if (!party.upward) return;
    for (let i = 0; i < party.n; i++) {
      party.life[i] = Math.min(1, party.life[i] + dt / party.span[i]);
      for (let k = 0; k < 3; k++) {
        // Un tiers de la pesanteur terrestre : ils retombent lentement
        party.velocity[i * 3 + k] = party.velocity[i * 3 + k] * (1 - dt * 0.5) - party.upward.getComponent(k) * 3.7 * dt;
        party.position[i * 3 + k] += party.velocity[i * 3 + k] * dt - moved[k];
      }
      party.size[i] = party.life[i] >= 1 ? 0 : grosseur;
      party.color[i * 4 + 3] = 1 - party.life[i] ** 4;
    }
    party.push();
  }

  // --- Grains en suspension : ils font sentir la vitesse ---
  const nGrains = leger ? 110 : 240, B = 130;
  const grains = new Float32Array(nGrains * 6);
  const seeds = Float32Array.from({ length: nGrains * 3 }, () => rand(-B, B));
  const grainGeo = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(grains, 3));
  const lines = new THREE.LineSegments(grainGeo, new THREE.LineBasicMaterial({ color: 0xffd9b0, transparent: true, opacity: 0, depthWrite: false }));
  lines.frustumCulled = false;
  lines.renderOrder = 21;
  scene.add(lines);
  const wrap = (x) => ((((x + B) % (2 * B)) + 2 * B) % (2 * B)) - B;
  function defiler(moved, camera, streak, opacity) {
    lines.visible = opacity > 0.01;
    if (!lines.visible) return;
    lines.material.opacity = opacity;
    lines.position.copy(camera.position);
    for (let i = 0; i < nGrains; i++) {
      for (let k = 0; k < 3; k++) {
        const x = (seeds[i * 3 + k] = wrap(seeds[i * 3 + k] - moved[k]));
        grains[i * 6 + k] = x;
        grains[i * 6 + 3 + k] = x + streak.getComponent(k) + (k ? 0 : 0.06);
      }
    }
    grainGeo.attributes.position.needsUpdate = true;
  }

  // --- Tourbillons de poussière, au loin dans les plaines ---
  const devilMaterial = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uTint: { value: new THREE.Color() }, uFade: { value: 1 } },
    vertexShader: `varying vec2 vUv; varying float vRim; uniform float uTime;
      void main() {
        vUv = uv; vec3 p = position;
        float h = uv.y;
        p.x += sin(h * 5.0 + uTime * 0.6) * 42.0 * h; p.z += cos(h * 4.0 + uTime * 0.5) * 36.0 * h;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vRim = abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz)));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `varying vec2 vUv; varying float vRim; uniform float uTime; uniform vec3 uTint; uniform float uFade;
      float h2(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h2(vec2(mod(i.x, 12.0), i.y)), h2(vec2(mod(i.x + 1.0, 12.0), i.y)), f.x), mix(h2(vec2(mod(i.x, 12.0), i.y + 1.0)), h2(vec2(mod(i.x + 1.0, 12.0), i.y + 1.0)), f.x), f.y); }
      void main() {
        vec2 p = vec2(vUv.x * 12.0 + uTime * 1.6 + vUv.y * 7.0, vUv.y * 9.0 - uTime * 1.1);
        float n = n2(p) * 0.6 + n2(p * vec2(2.0, 2.3)) * 0.4;
        float a = smoothstep(0.1, 0.9, vRim) * (0.25 + 0.75 * n) * smoothstep(0.0, 0.03, vUv.y) * (1.0 - smoothstep(0.35, 1.0, vUv.y));
        gl_FragColor = vec4(uTint * (0.8 + n * 0.5), a * 0.72 * uFade);
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  const devilGeo = new THREE.CylinderGeometry(95, 16, 1100, 28, 24, true).translate(0, 540, 0);
  const devils = Array.from({ length: 3 }, () => {
    const m = new THREE.Mesh(devilGeo, devilMaterial);
    m.visible = false;
    m.renderOrder = 15;
    scene.add(m);
    return { m, at: null };
  });
  function tournoyer(dt, P, forward, right, agl, tint) {
    devilMaterial.uniforms.uTime.value += dt;
    devilMaterial.uniforms.uTint.value.copy(tint);
    for (const d of devils) {
      const far = d.at ? Math.hypot(d.at[0] - P[0], d.at[1] - P[1], d.at[2] - P[2]) : Infinity;
      if (far > 24000 && agl < 4000 && Math.random() < dt) {
        const ahead = rand(5000, 15000), side = rand(2200, 6500) * (Math.random() < 0.5 ? -1 : 1);
        const p = [0, 1, 2].map((k) => P[k] + forward.getComponent(k) * ahead + right.getComponent(k) * side);
        const r = Math.hypot(...p), e = p.map((x) => x / r), G = [0, 0, 0];
        const k = RAYON + relief.sous(e, 200);
        relief.sol(e[0], e[1], e[2], G);
        if (Math.hypot(...G) / RAYON < 0.03) {
          d.at = e.map((x) => x * k);
          d.m.quaternion.setFromUnitVectors(Y, v.set(...e));
          d.m.scale.setScalar(rand(0.6, 1.3));
        }
      }
      d.m.visible = far < 30000 && agl < 12000;
      if (d.m.visible) d.m.position.set(d.at[0] - P[0], d.at[1] - P[1], d.at[2] - P[2]);
    }
  }

  // --- Plasma de la rentrée dans l'atmosphère ---
  const plasma = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28), new THREE.ShaderMaterial({
    uniforms: { uHeat: { value: 0 }, uTime: { value: 0 } },
    vertexShader: `varying vec3 vP; varying float vRim; void main() { vP = position; vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vRim = 1.0 - abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz))); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec3 vP; varying float vRim; uniform float uHeat, uTime;
      void main() {
        // Des langues de feu qui filent du nez vers l'arrière
        float a = atan(vP.y, vP.x);
        float flow = vP.z * 5.0 - uTime * 22.0;
        float streak = 0.5 + 0.22 * sin(a * 11.0 + sin(flow) * 0.8) + 0.18 * sin(a * 23.0 + sin(flow * 0.7 + 2.0)) + 0.16 * sin(flow + a * 3.0);
        float tail = smoothstep(1.0, 0.1, vP.z);
        float axis = smoothstep(0.15, 0.7, length(vP.xy)); // rien au centre : on voit la route
        vec3 c = mix(vec3(1.0, 0.13, 0.01), vec3(1.0, 0.46, 0.14), streak * tail);
        gl_FragColor = vec4(c * 1.15, uHeat * pow(vRim, 2.2) * tail * axis * streak);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  }));
  plasma.scale.set(14, 7.5, 34);
  plasma.position.z = 16;
  plasma.visible = false;
  plasma.renderOrder = 30;

  // --- Étoiles, et la Terre vue de Mars ---
  const nStars = 1500;
  const starPos = new Float32Array(nStars * 3), starColor = new Float32Array(nStars * 3);
  for (let i = 0; i < nStars; i++) {
    v.randomDirection().toArray(starPos, i * 3);
    const b = 0.25 + 1.6 * Math.random() ** 5;
    starColor.set([b * rand(0.85, 1.1), b * 0.95, b * rand(0.9, 1.2)], i * 3);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute("color", new THREE.BufferAttribute(starColor, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ size: 2, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  stars.frustumCulled = false;
  stars.renderOrder = 11;
  stars.scale.setScalar(4e6);
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const pinceau = c.getContext("2d"), halo = pinceau.createRadialGradient(16, 16, 1, 16, 16, 16);
  halo.addColorStop(0, "#fff");
  halo.addColorStop(0.25, "rgba(255,255,255,.9)");
  halo.addColorStop(1, "rgba(255,255,255,0)");
  pinceau.fillStyle = halo;
  pinceau.fillRect(0, 0, 32, 32);
  const earth = new THREE.Points(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(3), 3)), new THREE.PointsMaterial({ map: new THREE.CanvasTexture(c), size: 6, sizeAttenuation: false, color: new THREE.Color(1.6, 2.4, 4), transparent: true, opacity: 0, depthWrite: false }));
  earth.frustumCulled = false;
  earth.renderOrder = 12;
  scene.add(stars, earth);

  return {
    plasma,
    earth,
    semer, gravier, souffler, feter, tomber, defiler, tournoyer,
    oublier() { devils.forEach((d) => { d.at = null; d.m.visible = false; }); dust.life.fill(1); cell = ""; },
    echelle(h, fov) { const s = h / (2 * Math.tan((fov * Math.PI) / 360)); dust.points.material.uniforms.uScale.value = party.points.material.uniforms.uScale.value = s; },
    ciel(camera, opacity, ratio) {
      stars.material.opacity = opacity;
      stars.visible = opacity > 0.01;
      stars.position.copy(camera.position);
      stars.material.size = 1.5 * ratio;
      earth.material.size = 11 * ratio;
    },
    chauffer(heat, dt) {
      plasma.visible = heat > 0.01;
      plasma.material.uniforms.uHeat.value = heat;
      plasma.material.uniforms.uTime.value += dt;
    },
    liberer() {
      scene.traverse((o) => { if (o.geometry && !o.userData.garder) o.geometry.dispose(); });
      [stone, devilMaterial, plasma.material, stars.material, earth.material, lines.material, dust.points.material, party.points.material].forEach((m) => m.dispose());
      plasma.removeFromParent();
    },
  };
}
