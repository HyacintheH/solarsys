/**
 * Trajectoires des voyages commentés.
 * planRoute : contourne les astres par une courbe calculée d'avance, sans à-coup au dernier moment.
 * spline : passage continu d'un point de vue à l'autre, sans s'arrêter à chacun ni dépasser.
 */
import * as THREE from "three";

/**
 * base(m) : chemin voulu, m de 0 à 1 (positions autour de la destination).
 * obstacles : [{ c, r }] dans le même repère. Rend sample(m, out).
 */
export function planRoute(base, obstacles, count = 120) {
  const line = Array.from({ length: count }, (_, i) => base(i / (count - 1), new THREE.Vector3()).clone());
  const ends = [line[0], line[count - 1]];
  // Un départ ou une arrivée tout près d'un astre réduit d'autant la zone interdite
  const spheres = obstacles.map(({ c, r }) => ({ c, r: Math.min(r, ...ends.map((p) => p.distanceTo(c) * 0.97)) }));
  const offsets = line.map(() => new THREE.Vector3());
  const p = new THREE.Vector3();
  const push = (i) => {
    let moved = false;
    for (const { c, r } of spheres) {
      p.copy(line[i]).add(offsets[i]).sub(c);
      const d = p.length();
      if (d >= r) continue;
      // En plein centre, on passe par-dessus
      if (d < r * 0.05) p.set(0, 1, 0); else p.divideScalar(d);
      offsets[i].copy(p).multiplyScalar(r).add(c).sub(line[i]);
      moved = true;
    }
    return moved;
  };
  // On lisse les écarts (pas la courbe : le rythme d'approche reste le même), puis on repousse
  for (let k = 0; k < 400; k++) {
    for (let i = 1; i < count - 1; i++) {
      offsets[i].copy(offsets[i - 1]).add(offsets[i + 1]).multiplyScalar(0.5);
      push(i);
    }
  }
  const points = line.map((v, i) => v.add(offsets[i]));
  const at = (i) => points[Math.min(count - 1, Math.max(0, i))];
  return (m, out) => {
    const x = Math.min(1, Math.max(0, m)) * (count - 1);
    const i = Math.min(count - 2, Math.floor(x));
    const t = x - i;
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const cr = (k) => {
      const [p0, p1, p2, p3] = [a[k], b[k], c[k], d[k]];
      return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
    };
    return out.set(cr("x"), cr("y"), cr("z"));
  };
}

/**
 * Courbe de Hermite monotone (Fritsch-Carlson) : times croissants, values[i] tableau de nombres.
 * Vitesse continue d'une clé à l'autre, départ et arrivée en douceur, jamais de dépassement.
 */
export function spline(times, values, at, out = []) {
  const n = times.length;
  if (at <= times[0] || n === 1) return values[0].map((v, k) => (out[k] = v)), out;
  if (at >= times[n - 1]) return values[n - 1].map((v, k) => (out[k] = v)), out;
  let i = 0;
  while (at > times[i + 1]) i++;
  const h = times[i + 1] - times[i];
  const t = (at - times[i]) / h;
  const slope = (j, k) => (values[j + 1][k] - values[j][k]) / (times[j + 1] - times[j]);
  const tangent = (j, k) => {
    if (j === 0 || j === n - 1) return 0;
    const a = slope(j - 1, k);
    const b = slope(j, k);
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  const t2 = t * t;
  const t3 = t2 * t;
  for (let k = 0; k < values[i].length; k++) {
    out[k] = (2 * t3 - 3 * t2 + 1) * values[i][k] + (t3 - 2 * t2 + t) * h * tangent(i, k)
      + (-2 * t3 + 3 * t2) * values[i + 1][k] + (t3 - t2) * h * tangent(i + 1, k);
  }
  return out;
}
