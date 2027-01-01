/**
 * De temps en temps, deux rochers de la ceinture se percutent sous les yeux du visiteur : éclair, éclats, poussière.
 * La rencontre a lieu dans un endroit dégagé : ni astre ni autre rocher sur la trajectoire.
 * Distances en rayons de l'astre visité, comptées depuis son centre.
 */
import * as THREE from "three";

export const SHARDS = 110;
const DUST = 2200;
const APPROACH = 4.2; // secondes avant le choc
const LIFE = 9;
const GAP = [8, 14]; // secondes entre deux spectacles
const between = (a, b) => a + Math.random() * (b - a);

function makeDust() {
  const g = new THREE.BufferGeometry();
  const speed = new Float32Array(DUST * 3);
  const seed = new Float32Array(DUST);
  for (let i = 0; i < DUST; i++) {
    // Une nappe en travers du choc (l'axe du choc est z), et un halo plus lent autour
    const a = Math.random() * Math.PI * 2;
    const sheet = Math.random() < 0.6;
    // Des filaments plutôt qu'un disque uni
    const ray = 0.55 + 0.45 * Math.sin(a * 7 + Math.sin(a * 3) * 2) * Math.sin(a * 4 + 1);
    const v = sheet ? Math.pow(Math.random(), 0.7) * ray * 1.1 : Math.pow(Math.random(), 0.6) * 0.6;
    const z = sheet ? between(-0.16, 0.16) : between(-1, 1);
    const c = Math.sqrt(1 - z * z);
    speed.set([Math.cos(a) * c * v, Math.sin(a) * c * v, z * v], i * 3);
    seed[i] = Math.random();
  }
  g.setAttribute("position", new THREE.BufferAttribute(speed, 3));
  g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uT: { value: 0 }, uSize: { value: 1 }, uPixels: { value: 800 }, uTint: { value: new THREE.Color() } },
    vertexShader: `
      attribute float aSeed;
      uniform float uT, uSize, uPixels;
      varying float vHot, vFade, vSeed;
      void main() {
        bool spark = aSeed > 0.8;
        float t = spark ? uT : (1.0 - exp(-uT * 0.9)) / 0.9;
        vec4 mv = modelViewMatrix * vec4(position * t * uSize * (spark ? 5.5 : 3.4), 1.0);
        gl_Position = projectionMatrix * mv;
        vSeed = aSeed;
        vHot = spark ? exp(-uT * 1.1) : exp(-uT * 3.5);
        vFade = spark ? exp(-uT * 1.3) : (0.05 + 0.13 * fract(aSeed * 23.0)) * smoothstep(0.0, 0.12, uT) * exp(-uT * 0.48) * (1.0 - smoothstep(6.0, 8.5, uT));
        float grow = spark ? 0.045 : 0.1 + pow(fract(aSeed * 7.0), 3.0) * 0.5 + t * (0.12 + 0.5 * fract(aSeed * 11.0));
        gl_PointSize = clamp(grow * uSize * length(modelViewMatrix[0].xyz) * uPixels / -mv.z, spark ? 1.5 : 1.0, 90.0);
      }`,
    fragmentShader: `
      uniform vec3 uTint;
      varying float vHot, vFade, vSeed;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float a = (vSeed > 0.8 ? smoothstep(1.0, 0.2, d) : exp(-d * d * 3.5) - 0.03) * vFade;
        if (a < 0.003) discard;
        gl_FragColor = vec4(mix(uTint * (0.7 + vSeed * 0.5), vec3(1.0, 0.72, 0.36) * 1.5, clamp(vHot, 0.0, 1.0)), a);
        #include <colorspace_fragment>
      }`,
  });
  const points = new THREE.Points(g, material);
  points.frustumCulled = false;
  return points;
}

function makeFlash() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d");
  const glow = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (let i = 0; i <= 16; i++) {
    const d = i / 16;
    const a = Math.pow(1 - d, 3.2);
    glow.addColorStop(d, `rgba(255,${Math.round(255 - 95 * Math.min(1, d * 1.8))},${Math.round(250 - 170 * Math.min(1, d * 1.8))},${a.toFixed(3)})`);
  }
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 128, 128);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Sprite(new THREE.SpriteMaterial({ map, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
}

/**
 * big, small : maillages instanciés du champ (2 rochers détaillés, SHARDS éclats) ; clearance(point) : espace libre
 * autour d'un point, en tenant compte de tous les rochers du champ.
 */
export function makeCollisions({ group, big, small, tints, clearance }) {
  const dust = makeDust();
  const flash = makeFlash();
  group.add(big, small, dust, flash);
  const all = [big, small, dust, flash];
  all.forEach((o) => { o.visible = false; });
  let event = null;
  let wait = 4;
  const point = new THREE.Vector3();
  const axis = new THREE.Vector3();
  const v = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const m = new THREE.Matrix4();
  const Z = new THREE.Vector3(0, 0, 1);
  const ray = new THREE.Ray();
  const sphere = new THREE.Sphere();

  /** Un lieu bien visible, à côté de l'astre, où tout est libre. */
  function choose(camera, local, bodies) {
    for (let k = 0; k < 24; k++) {
      const side = Math.random() < 0.5 ? -1 : 1;
      const far = between(3, 5.6);
      // Après l'inversion de la projection, un point dans la direction choisie
      point.set(side * between(0.22, 0.6), between(-0.25, 0.6), 0.5).unproject(camera).sub(camera.position).normalize();
      ray.set(local, point.clone());
      if (bodies.some((b) => ray.intersectsSphere(sphere.set(b.at, b.r * 1.15 + 0.35)))) continue;
      point.multiplyScalar(far).add(local);
      if (bodies.some((b) => point.distanceTo(b.at) < b.r + 1.4)) continue;
      // Les deux rochers arrivent de part et d'autre, presque en travers du regard
      axis.set(between(-1, 1), between(-0.5, 0.5), between(-0.4, 0.4)).applyQuaternion(camera.quaternion).normalize();
      if (clearance(point) < 0.75) continue;
      let open = true;
      for (let s = -4; s <= 4 && open; s += 0.5) {
        v.copy(point).addScaledVector(axis, s);
        open = clearance(v) > 0.3 && !bodies.some((b) => v.distanceTo(b.at) < b.r * 1.3 + 0.4);
      }
      if (open) return true;
    }
    return false;
  }

  function begin() {
    const sizes = [between(0.17, 0.26), between(0.12, 0.21)];
    const tint = [0, 1].map(() => tints[Math.floor(Math.random() * 5)].map((c) => c * 1.15));
    event = {
      time: -APPROACH, at: point.clone(), axis: axis.clone(), sizes,
      // Point de contact : chacun s'arrête à sa surface
      speed: [1, 0.8], turns: [0, 1].map(() => new THREE.Vector3(between(-1, 1), between(-1, 1), between(-1, 1)).normalize()),
      shards: [],
    };
    sizes.forEach((s, i) => {
      big.instanceColor.setXYZ(i, ...tint[i]);
      big.geometry.attributes.aScale.setXYZ(i, s, s * between(0.7, 0.95), s * between(0.65, 0.9));
      big.geometry.attributes.aSeed.setX(i, Math.random());
    });
    for (let i = 0; i < SHARDS; i++) {
      const from = i % 2;
      const rank = i < 8 ? 0 : i < 30 ? 1 : 2; // gros morceaux lents, grenaille rapide
      const s = sizes[from] * [between(0.34, 0.52), between(0.14, 0.26), between(0.04, 0.11)][rank];
      const a = Math.random() * Math.PI * 2;
      const out = new THREE.Vector3(Math.cos(a), Math.sin(a), between(-0.75, 0.75)).normalize();
      event.shards.push({
        s, from, start: out.clone().multiplyScalar(sizes[from] * between(0.15, 0.6)),
        v: out.multiplyScalar([between(0.05, 0.13), between(0.14, 0.34), between(0.3, 0.8)][rank]),
        spin: new THREE.Vector3(between(-1, 1), between(-1, 1), between(-1, 1)).normalize(), rate: between(0.5, 3.2),
        life: [LIFE, LIFE - 1.5, between(2.5, 5)][rank],
      });
      const shade = between(0.9, 1.5);
      small.instanceColor.setXYZ(i, ...tint[from].map((c) => c * shade));
      small.geometry.attributes.aScale.setXYZ(i, s, s * between(0.5, 0.9), s * between(0.45, 0.9));
      small.geometry.attributes.aSeed.setX(i, Math.random());
    }
    [big, small].forEach((mesh) => {
      mesh.instanceColor.needsUpdate = true;
      mesh.geometry.attributes.aSeed.needsUpdate = true;
    });
    event.scales = [big, small].map((mesh) => mesh.geometry.attributes.aScale.array.slice());
    event.toAxis = new THREE.Quaternion().setFromUnitVectors(Z, axis);
    dust.material.uniforms.uTint.value.setRGB(...tint[0].map((c, i) => (c + tint[1][i]) * 0.55 + 0.03));
    dust.material.uniforms.uSize.value = (sizes[0] + sizes[1]) / 2;
    dust.quaternion.copy(event.toAxis);
  }

  const place = (mesh, i, at, local, grow, k) => {
    const { aHome, aScale } = mesh.geometry.attributes;
    aHome.setXYZ(i, at.x - local.x, at.y - local.y, at.z - local.z);
    const base = event.scales[k];
    const g = Math.max(grow, 1e-4);
    aScale.setXYZ(i, base[i * 3] * g, base[i * 3 + 1] * g, base[i * 3 + 2] * g);
  };
  const flush = (mesh) => {
    mesh.instanceMatrix.needsUpdate = mesh.geometry.attributes.aHome.needsUpdate = mesh.geometry.attributes.aScale.needsUpdate = true;
  };

  return {
    get event() { return event; },
    /** Provoque la prochaine rencontre sans attendre. */
    hurry() { wait = 0; },
    clear() { event = null; wait = 4; all.forEach((o) => { o.visible = false; }); },
    /** calm : on est à l'arrêt, les spectacles peuvent commencer. */
    update(dt, camera, local, bodies, calm) {
      if (!event) {
        if (!calm || (wait -= dt) > 0) return;
        wait = 1;
        if (!choose(camera, local, bodies)) return;
        begin();
      }
      event.time += dt;
      const t = event.time;
      if (t > LIFE) { event = null; wait = between(...GAP); all.forEach((o) => { o.visible = false; }); return; }
      const before = t < 0;
      big.visible = before;
      small.visible = dust.visible = !before;
      flash.visible = !before && t < 0.9;
      if (before) {
        const [a, b] = event.sizes;
        [-1, 1].forEach((sign, i) => {
          v.copy(event.at).addScaledVector(event.axis, sign * (event.speed[i] * -t + (i ? b : a) * 0.75));
          place(big, i, v, local, THREE.MathUtils.smoothstep(t + APPROACH, 0, 0.9), 0);
          big.setMatrixAt(i, m.makeRotationAxis(event.turns[i], t * (0.5 + i * 0.3)));
        });
        flush(big);
        return;
      }
      event.shards.forEach((o, i) => {
        v.copy(o.start).addScaledVector(o.v, t).applyQuaternion(event.toAxis).add(event.at).addScaledVector(event.axis, (o.from ? 1 : -1) * (event.sizes[o.from] * 0.4 + t * 0.03));
        place(small, i, v, local, 1 - THREE.MathUtils.smoothstep(t, o.life - 1.6, o.life), 1);
        small.setMatrixAt(i, m.makeRotationFromQuaternion(q.setFromAxisAngle(o.spin, t * o.rate)));
      });
      flush(small);
      dust.position.copy(event.at).sub(local);
      dust.material.uniforms.uT.value = t;
      dust.material.uniforms.uPixels.value = (innerHeight * Math.min(devicePixelRatio, 2)) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
      flash.position.copy(dust.position);
      flash.scale.setScalar(event.sizes[0] * (5 + 9 * (1 - Math.exp(-t * 7))));
      flash.material.opacity = Math.exp(-t * 5) * THREE.MathUtils.smoothstep(t, -0.01, 0.03);
    },
  };
}
