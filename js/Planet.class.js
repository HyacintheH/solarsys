import * as THREE from "three";
import { loadGen, upgrade, loadWithFallback } from "./TextureLibrary.js";
import { createSunActivity } from "./SunActivity.js";

// Palette orbitale discrète pour chaque planète
const ORBIT_COLORS = {
  mercury: 0x9aa5b1,
  venus: 0xe6b97a,
  earth: 0x38bdf8,
  mars: 0xe07a5f,
  jupiter: 0xd4a373,
  saturn: 0xe9c46a,
  uranus: 0x67e8f9,
  neptune: 0x60a5fa,
  pluto: 0xc4b5fd,
};

// Cartes HD (img/gen/planets/), les anciennes servent de repli
const HD_MAPS = ["earth", "mars", "jupiter", "saturn", "moon", "mercury", "venus", "uranus", "neptune"];

// Éclairage indirect réduit : terminateur net, côté nuit encore lisible
function darkenNight(material) {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <lights_fragment_end>",
      "#include <lights_fragment_end>\nreflectedLight.indirectDiffuse *= 0.28;"
    );
  };
  material.emissiveIntensity = 0.03;
}

// Pose la carte d'un matériau créé sans texture : version légère, sinon l'ancienne
function applyMap(material, name, oldFile, { emissive, bump, bumpScale }) {
  const oldPath = `img/planisphere/${oldFile}`;
  const hd = HD_MAPS.includes(name);
  const genName = hd ? `planets/low/${name}` : `sat/${oldFile.replace(/\.\w+$/, "")}`;
  loadWithFallback(genName, oldPath).then((result) => {
    if (!result) return;
    material.map = material.emissiveMap = result.tex;
    material.color.setHex(0xffffff);
    material.emissive.setHex(0xffffff);
    material.emissiveIntensity = emissive;
    if (hd && !result.old) {
      darkenNight(material);
    } else if (bump) {
      material.bumpMap = new THREE.TextureLoader().load(`img/planisphere/${bump}`);
      material.bumpScale = bumpScale;
    }
    material.needsUpdate = true;
  });
}

// Carte 4K, demandée seulement à l'approche
function applyDetail(material, name) {
  upgrade(material, "map", `planets/${name}`, {}, (tex) => (material.emissiveMap = tex));
}

// Terre : jour, lumières des villes la nuit, reflet du Soleil sur les océans
const EARTH_VERTEX_SHADER = `
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vPosW = wp.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const EARTH_FRAGMENT_SHADER = `
  uniform sampler2D uDay;
  uniform sampler2D uNight;
  uniform sampler2D uOcean;
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  void main() {
    vec3 n = normalize(vNormalW);
    vec3 sun = normalize(-vPosW);
    float d = dot(n, sun);
    float day = smoothstep(-0.12, 0.25, d);
    vec3 surface = texture2D(uDay, vUv).rgb;
    vec3 col = surface * (0.04 + 1.25 * max(d, 0.0));
    vec3 city = max(texture2D(uNight, vUv).rgb - 0.012, 0.0);
    col += city * 5.0 * (1.0 - day);
    col += vec3(0.18, 0.06, 0.01) * surface * (1.0 - smoothstep(0.0, 0.3, abs(d))) * 2.0;
    vec3 view = normalize(cameraPosition - vPosW);
    float spec = pow(max(dot(n, normalize(sun + view)), 0.0), 60.0);
    col += vec3(1.0, 0.9, 0.7) * spec * texture2D(uOcean, vUv).r * 0.5 * day;
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const EARTH_CLOUDS_FRAGMENT_SHADER = `
  uniform sampler2D uClouds;
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  void main() {
    float d = dot(normalize(vNormalW), normalize(-vPosW));
    float a = texture2D(uClouds, vUv).r;
    float light = 0.03 + 1.1 * smoothstep(-0.1, 0.6, d);
    gl_FragColor = vec4(vec3(light), a * 0.9);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// Shader GLSL de plasma solaire animé (granulation + convection)
const SUN_VERTEX_SHADER = `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vPosition;
  varying vec3 vViewDir;

  void main() {
    vUv = uv;
    vPosition = position;
    vNormal = normalize(normalMatrix * normal);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const SUN_FRAGMENT_SHADER = `
  uniform float uTime;
  uniform sampler2D uMap;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vPosition;
  varying vec3 vViewDir;

  // Hash & 3D noise légers pour animer la photosphère
  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  float noise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
          mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
          mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
      f.z
    );
  }

  float fbm(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = p * 2.04 + vec3(13.1, 7.7, 3.3);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 p = normalize(vPosition) * 4.8;
    float t = uTime * 0.18;
    float n1 = fbm(p + vec3(t, -t * 0.6, t * 0.4));
    float n2 = fbm(p * 1.9 - vec3(t * 0.7, t * 0.5, -t * 0.3) + n1 * 1.3);

    // La texture porte le détail, le bruit la déforme doucement (convection)
    vec2 warp = vec2(n1 - 0.5, n2 - 0.5) * 0.035;
    vec3 texCol = texture2D(uMap, vUv + vec2(uTime * 0.0015, 0.0) + warp).rgb;

    float ndv = clamp(dot(normalize(vNormal), normalize(vViewDir)), 0.0, 1.0);
    vec3 col = texCol * (0.9 + 0.75 * n2);
    col += vec3(0.5, 0.25, 0.04) * smoothstep(0.62, 0.9, n2) * texCol.r;

    // Assombrissement centre-bord : le bord est plus rouge et plus sombre
    col *= mix(vec3(0.55, 0.26, 0.14), vec3(1.0), pow(ndv, 0.55));

    gl_FragColor = vec4(col * 1.05, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// Couronne solaire : la plus lumineuse au ras de la surface, puis elle s'éteint en jets irréguliers
const CORONA_FRAGMENT_SHADER = `
  uniform float uTime;
  uniform vec3 uColor;
  varying vec3 vNormal;
  varying vec3 vPosition;
  varying vec3 vViewDir;

  void main() {
    // Face arrière d'une sphère 1,35 fois plus grande : 0 sur son bord, environ 0,67 au limbe du Soleil
    float d = clamp(dot(-normalize(vNormal), normalize(vViewDir)) / 0.67, 0.0, 1.0);
    vec3 p = normalize(vPosition);
    float jets = sin(p.x * 9.0 + uTime * 0.31) * sin(p.y * 11.0 - uTime * 0.23) * sin(p.z * 10.0 + uTime * 0.27)
               + 0.6 * sin(p.x * 23.0 - uTime * 0.5) * sin(p.y * 19.0 + p.z * 17.0 + uTime * 0.4);
    float intensity = pow(d, 3.0 - 1.4 * clamp(jets, -0.6, 1.0));
    float pulse = 0.94 + 0.06 * sin(uTime * 2.1);
    gl_FragColor = vec4(uColor * (1.2 + 0.8 * d), intensity * 0.7 * pulse);
  }
`;

// Shader d'atmosphère réaliste (réagit à la direction du Soleil à l'origine 0,0,0)
const ATMO_VERTEX_SHADER = `
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const ATMO_FRAGMENT_SHADER = `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    vec3 sunDir = normalize(-vWorldPos); // Le Soleil est à l'origine (0, 0, 0)

    // BackSide : le limbe apparaît là où dot(-N, V) est proche de 0
    float rim = 1.0 - clamp(dot(-normalize(vWorldNormal), viewDir), 0.0, 1.0);
    float glow = pow(rim, 2.8);

    // Éclairage côté jour + fin crépuscule sur le terminateur
    float sunFactor = smoothstep(-0.35, 0.55, dot(normalize(vWorldNormal), sunDir));
    float alpha = glow * uOpacity * (0.28 + 0.95 * sunFactor);

    gl_FragColor = vec4(uColor * (1.0 + sunFactor * 0.55), alpha);
  }
`;

export class Planet {
  constructor(data, scalingSystem) {
    this.data = data;
    this.scales = scalingSystem;
    this.mesh = new THREE.Group();
    this.shaderTime = Math.random() * 100;
    this.sunMaterial = null;
    this.coronaMaterial = null;

    if (!this.data.radius_km || isNaN(this.data.radius_km)) {
      this.data.radius_km = 1188;
    }
    if (isNaN(this.data.distance_from_sun_km)) {
      this.data.distance_from_sun_km = 5900000000;
    }

    this.visualRadius = this.scales.radius(Number(this.data.radius_km));
    this.semiMajorAxisKm = Number(this.data.distance_from_sun_km);
    if (isNaN(this.visualRadius)) this.visualRadius = 1;

    this.orbitDistance = this.scales.distance(this.data.distance_from_sun_km);
    this.orbitSpeed = this.scales.orbitalSpeed(this.data.orbital_period_days);
    this.rotationSpeed = this.scales.rotationSpeed(
      this.data.rotation_period_hours
    );

    // Position réelle approximative (référence J2000)
    const J2000_TIMESTAMP = 946728000000;
    const now = Date.now();
    const daysSinceJ2000 = (now - J2000_TIMESTAMP) / 86400000;
    const startDeg = this.data.mean_anomaly_deg || Math.random() * 360;
    const totalDegrees =
      startDeg + (daysSinceJ2000 / this.data.orbital_period_days) * 360;
    this.angle = (totalDegrees % 360) * (Math.PI / 180);

    this.mesh.rotation.z = (this.data.axial_tilt_deg || 0) * (Math.PI / 180);
    this.eccentricity = this.data.eccentricity || 0;
    this.tilt = Math.tan(((this.data.inclination_deg || 0) * Math.PI) / 180);
    this.node = ((this.data.ascending_node_deg || 0) * Math.PI) / 180;

    // Position initiale immédiate pour éviter tout flash à (0,0,0)
    if (this.semiMajorAxisKm > 0) {
      const e = this.eccentricity;
      const r =
        (this.orbitDistance * (1 - e * e)) / (1 + e * Math.cos(this.angle));
      this.placeAt(this.mesh.position, this.angle, r);
    }

    // Construction 3D
    this.detailTargets = [];
    this.createSurface();

    if (this.data.features) {
      if (this.data.features.atmosphere && this.data.type !== "star") {
        this.createAtmosphere();
      }
      if (this.data.features.clouds) this.createClouds();
      if (this.data.features.rings) this.createRings();
    }

    this.satellites = [];
    if (this.data.satellites) {
      this.createSatellites();
    }

    // Orbite elliptique képlérienne pré-calculée et colorée
    this.orbitLine = this.createOrbitEllipse();
    this.isTracing = false;
  }

  // Charge les cartes 4K quand le point de vue s'approche
  requestDetail(position) {
    if (!this.detailTargets.length) return;
    if (position.distanceTo(this.mesh.position) > Math.max(this.visualRadius * 30, 250)) return;
    this.detailTargets.splice(0).forEach((load) => load());
  }

  createSurface() {
    const loader = new THREE.TextureLoader();
    const geometry = new THREE.SphereGeometry(this.visualRadius, 96, 96);
    let material;

    if (!this.data.texture || !this.data.texture.map) {
      material = new THREE.MeshBasicMaterial({
        color: 0xff0000,
        wireframe: true,
      });
    } else if (this.data.type === "star") {
      // Soleil animé par shader GLSL de plasma
      const sunTex = loader.load(`img/planisphere/${this.data.texture.map}`);
      sunTex.wrapS = THREE.RepeatWrapping;
      sunTex.wrapT = THREE.ClampToEdgeWrapping;
      sunTex.colorSpace = THREE.SRGBColorSpace;

      sunTex.anisotropy = 8;
      this.sunMaterial = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uMap: { value: sunTex },
        },
        vertexShader: SUN_VERTEX_SHADER,
        fragmentShader: SUN_FRAGMENT_SHADER,
      });
      material = this.sunMaterial;
      loadGen("sun").then((tex) => {
        if (!tex) return;
        tex.wrapS = THREE.RepeatWrapping;
        tex.needsUpdate = true;
        this.sunMaterial.uniforms.uMap.value = tex;
      });

      // Couronne solaire externe
      const coronaGeo = new THREE.SphereGeometry(
        this.visualRadius * 1.35,
        64,
        64
      );
      this.coronaMaterial = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uColor: { value: new THREE.Color(0xff9b26) },
        },
        vertexShader: SUN_VERTEX_SHADER,
        fragmentShader: CORONA_FRAGMENT_SHADER,
        side: THREE.BackSide,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const corona = new THREE.Mesh(coronaGeo, this.coronaMaterial);
      this.mesh.add(corona);

      this.sunActivity = createSunActivity(this.visualRadius);
      this.mesh.add(this.sunActivity.group);

      // Lumière solaire principale (couvrant tout le système, sans ombres buggées à grande distance)
      const sunLight = new THREE.PointLight(0xfff8ec, 3.6, 0, 0);
      sunLight.castShadow = false;
      this.mesh.add(sunLight);
    } else if (this.data.name === "earth") {
      // Terre : reflet des océans et lumières des villes la nuit
      const specMap = loader.load("img/planisphere/earthspec1k.jpg");
      material = new THREE.MeshPhongMaterial({
        color: 0x1d3a5f,
        specular: new THREE.Color(0x3a6ea5),
        shininess: 22,
      });
      Promise.all([
        loadGen("planets/low/earth"),
        loadGen("planets/low/earth-night"),
      ]).then(([day, night]) => {
        if (day && night) {
          const earth = new THREE.ShaderMaterial({
            uniforms: {
              uDay: { value: day },
              uNight: { value: night },
              uOcean: { value: specMap },
            },
            vertexShader: EARTH_VERTEX_SHADER,
            fragmentShader: EARTH_FRAGMENT_SHADER,
          });
          this.surfaceMesh.material = earth;
          this.detailTargets.push(() => {
            Promise.all([loadGen("planets/earth"), loadGen("planets/earth-night")]).then(([d, n]) => {
              if (d) earth.uniforms.uDay.value = d;
              if (n) earth.uniforms.uNight.value = n;
            });
          });
          return;
        }
        // Repli sur les anciennes cartes
        const old = loader.load(`img/planisphere/${this.data.texture.map}`);
        old.colorSpace = THREE.SRGBColorSpace;
        material.map = material.emissiveMap = old;
        material.color.setHex(0xffffff);
        material.emissive.setHex(0xffffff);
        material.emissiveIntensity = 0.14;
        material.bumpMap = loader.load("img/planisphere/earthbump.jpg");
        material.bumpScale = 0.35;
        material.specularMap = specMap;
        material.needsUpdate = true;
      });
    } else {
      const isGas =
        this.data.type === "gas_giant" || this.data.type === "ice_giant";
      material = new THREE.MeshStandardMaterial({
        color: 0x6b6259,
        roughness: isGas ? 0.85 : 0.9,
        metalness: isGas ? 0.02 : 0.04,
      });
      applyMap(material, this.data.name, this.data.texture.map, {
        emissive: isGas ? 0.18 : 0.14,
        bump: this.data.texture.bump,
        bumpScale: this.data.name === "mars" ? 0.35 : 0.2,
      });
      if (HD_MAPS.includes(this.data.name)) {
        this.detailTargets.push(() => applyDetail(material, this.data.name));
      }
    }

    this.surfaceMesh = new THREE.Mesh(geometry, material);
    // Important : pas d'auto-ombrage PointLight à grande échelle (évite les planètes noires)
    this.surfaceMesh.castShadow = false;
    this.surfaceMesh.receiveShadow = false;
    this.mesh.add(this.surfaceMesh);
  }

  createAtmosphere() {
    const params = this.data.features.atmosphere;
    const baseColor = new THREE.Color(parseInt(params.color, 16));
    const scaleMult = this.data.name === "venus" ? 1.09 : 1.065;

    const geometry = new THREE.SphereGeometry(
      this.visualRadius * scaleMult,
      64,
      64
    );
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: baseColor },
        uOpacity: { value: Math.max(0.45, Math.min(1.0, params.opacity * 2.2)) },
      },
      vertexShader: ATMO_VERTEX_SHADER,
      fragmentShader: ATMO_FRAGMENT_SHADER,
      side: THREE.BackSide,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.atmosphereMesh = new THREE.Mesh(geometry, material);
    this.mesh.add(this.atmosphereMesh);
  }

  createClouds() {
    const params = this.data.features.clouds;
    const loader = new THREE.TextureLoader();
    const geometry = new THREE.SphereGeometry(
      this.visualRadius * 1.018,
      64,
      64
    );
    const isEarth = this.data.name === "earth";
    const material = new THREE.MeshStandardMaterial({
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
      roughness: 0.9,
      metalness: 0,
      blending: THREE.AdditiveBlending,
    });
    this.cloudsMesh = new THREE.Mesh(geometry, material);
    this.cloudsMesh.visible = false;
    this.mesh.add(this.cloudsMesh);

    const useOldMaps = () => {
      const cloudMap = loader.load(`img/planisphere/${params.map}`);
      cloudMap.colorSpace = THREE.SRGBColorSpace;
      material.map = material.emissiveMap = cloudMap;
      material.emissive.setHex(0xffffff);
      material.emissiveIntensity = 0.12;
      if (isEarth) material.alphaMap = loader.load("img/planisphere/earthcloudmaptrans.jpg");
      material.needsUpdate = true;
      this.cloudsMesh.visible = true;
    };

    if (!isEarth) return useOldMaps();

    loadGen("planets/earth-clouds", { color: false }).then((tex) => {
      if (!tex) return useOldMaps();
      this.cloudsMesh.material = new THREE.ShaderMaterial({
        uniforms: { uClouds: { value: tex } },
        vertexShader: EARTH_VERTEX_SHADER,
        fragmentShader: EARTH_CLOUDS_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
      });
      this.cloudsMesh.visible = true;
    });
  }

  createRings() {
    const params = this.data.features.rings;
    const loader = new THREE.TextureLoader();

    const inner = this.scales.radius(params.inner_radius_km);
    const outer = this.scales.radius(params.outer_radius_km);

    const geometry = new THREE.RingGeometry(inner, outer, 192, 2);

    // CORRECTION CRITIQUE DES UVs : mapping radial pour des anneaux nets (Division de Cassini !)
    const pos = geometry.attributes.position;
    const uv = geometry.attributes.uv;
    const v3 = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v3.fromBufferAttribute(pos, i);
      const dist = v3.length();
      const u = THREE.MathUtils.clamp((dist - inner) / (outer - inner), 0, 1);
      uv.setXY(i, u, 0.5);
    }
    uv.needsUpdate = true;

    const colorMap = loader.load(`img/planisphere/${params.map}`);
    colorMap.colorSpace = THREE.SRGBColorSpace;
    colorMap.anisotropy = 8;

    const material = new THREE.MeshStandardMaterial({
      map: colorMap,
      color: 0xffffff,
      emissive: 0xd9cbb0,
      emissiveMap: colorMap,
      emissiveIntensity: this.data.name === "saturn" ? 0.65 : 0.45,
      roughness: 0.82,
      metalness: 0.04,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: this.data.name === "saturn" ? 0.94 : 0.52,
      depthWrite: false,
    });

    if (params.alpha) {
      const alphaMap = loader.load(`img/planisphere/${params.alpha}`);
      material.alphaMap = alphaMap;
      material.alphaTest = 0.05;
    }

    this.ringsMesh = new THREE.Mesh(geometry, material);
    this.ringsMesh.rotation.x = -Math.PI / 2;
    this.ringsMesh.castShadow = false;
    this.ringsMesh.receiveShadow = false;

    this.mesh.add(this.ringsMesh);

    if (this.data.name === "saturn") {
      upgrade(material, "map", "planets/saturn-ring", {}, (tex) => {
        material.alphaMap = null;
        material.alphaTest = 0.01;
        material.emissiveMap = tex;
        material.emissiveIntensity = 0.12;
        material.opacity = 1;
        const radius = this.visualRadius.toFixed(3);
        material.onBeforeCompile = (shader) => {
          shader.vertexShader = shader.vertexShader
            .replace("#include <common>", "#include <common>\nvarying vec3 vRingW;\nvarying vec3 vCenterW;")
            .replace(
              "#include <begin_vertex>",
              "#include <begin_vertex>\nvRingW = (modelMatrix * vec4(position, 1.0)).xyz;\nvCenterW = modelMatrix[3].xyz;"
            );
          shader.fragmentShader = shader.fragmentShader
            .replace("#include <common>", "#include <common>\nvarying vec3 vRingW;\nvarying vec3 vCenterW;")
            .replace(
              "#include <opaque_fragment>",
              `vec3 toSun = normalize(-vRingW);
              vec3 rel = vCenterW - vRingW;
              float along = dot(rel, toSun);
              float off = length(rel - toSun * along);
              float shade = along > 0.0 ? smoothstep(${radius} * 0.96, ${radius} * 1.04, off) : 1.0;
              outgoingLight *= 0.18 + 0.82 * shade;
              #include <opaque_fragment>`
            );
        };
        material.needsUpdate = true;
      });
    }
  }

  createSatellites() {
    const loader = new THREE.TextureLoader();
    let safeZoneRadius = this.visualRadius;

    if (this.data.features && this.data.features.rings) {
      const outerRingVisual = this.scales.radius(
        this.data.features.rings.outer_radius_km
      );
      safeZoneRadius = Math.max(safeZoneRadius, outerRingVisual);
    }
    safeZoneRadius *= 1.12;

    // De la plus proche à la plus lointaine, avec un écart visible entre deux lunes
    const gap = Math.max(this.visualRadius * 0.2, 5);
    let previous = safeZoneRadius;
    [...this.data.satellites]
      .sort((a, b) => a.distance_from_parent_km - b.distance_from_parent_km)
      .forEach((satData) => {
      const safeRadiusKm = satData.radius_km || 200;
      const pivot = new THREE.Group();
      let rad = this.scales.radius(safeRadiusKm);
      if (isNaN(rad)) rad = 0.5;

      const dist = Math.max(
        previous + rad + gap * (previous > safeZoneRadius ? 1 : 0),
        this.scales.satelliteDistance(satData.distance_from_parent_km, Number(this.data.radius_km), this.visualRadius)
      );
      previous = dist + rad;

      const geo = new THREE.SphereGeometry(rad, 32, 32);
      const mat = new THREE.MeshStandardMaterial({
        color: 0x888888,
        roughness: 0.88,
        metalness: 0.04,
      });
      if (satData.texture && satData.texture.map) {
        applyMap(mat, satData.name, satData.texture.map, {
          emissive: 0.16,
          bump: satData.texture.bump,
          bumpScale: 0.15,
        });
        if (HD_MAPS.includes(satData.name)) {
          this.detailTargets.push(() => applyDetail(mat, satData.name));
        }
      }

      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.x = dist;
      mesh.castShadow = false;
      mesh.receiveShadow = false;

      pivot.add(mesh);
      this.mesh.add(pivot);

      this.satellites.push({
        data: satData,
        pivot,
        mesh,
        angle: Math.random() * Math.PI * 2,
        speed: this.scales.orbitalSpeed(satData.orbital_period_days) * 10,
        rotSpeed: this.scales.rotationSpeed(
          satData.rotation_period_hours || 100
        ),
      });
    });
  }

  // Point de l'orbite : l'inclinaison soulève le plan de part et d'autre du nœud
  placeAt(target, angle, radius) {
    return target.set(
      Math.cos(angle) * radius,
      Math.sin(angle - this.node) * radius * this.tilt,
      Math.sin(angle) * radius
    );
  }

  // Change l'échelle des distances (vue « échelle réelle »)
  setOrbitDistance(distance) {
    this.orbitDistance = distance;
    const positions = this.orbitLine.geometry.attributes.position;
    if (!positions) return;
    const point = new THREE.Vector3();
    const e = this.eccentricity;
    for (let i = 0; i < positions.count; i++) {
      const theta = (i / (positions.count - 1)) * Math.PI * 2;
      const r = (distance * (1 - e * e)) / (1 + e * Math.cos(theta));
      this.placeAt(point, theta, r);
      positions.setXYZ(i, point.x, point.y, point.z);
    }
    positions.needsUpdate = true;
    this.update(0, 0);
  }

  createOrbitEllipse() {
    if (this.semiMajorAxisKm <= 0) {
      const empty = new THREE.Line(
        new THREE.BufferGeometry(),
        new THREE.LineBasicMaterial({ visible: false })
      );
      empty.visible = false;
      return empty;
    }

    const segments = 256;
    const point = new THREE.Vector3();
    const positions = new Float32Array((segments + 1) * 3);
    const e = this.eccentricity;

    for (let i = 0; i <= segments; i++) {
      const theta = (i / segments) * Math.PI * 2;
      const r = (this.orbitDistance * (1 - e * e)) / (1 + e * Math.cos(theta));
      this.placeAt(point, theta, r).toArray(positions, i * 3);
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));

    const color = ORBIT_COLORS[this.data.name] || 0x88aacc;
    const material = new THREE.LineBasicMaterial({
      color,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const line = new THREE.Line(geometry, material);
    line.frustumCulled = false;
    return line;
  }

  update(timeScale = 1, dt = 0.016) {
    this.shaderTime += dt;

    // Animation shaders du Soleil
    if (this.sunMaterial) {
      this.sunMaterial.uniforms.uTime.value = this.shaderTime;
    }
    if (this.coronaMaterial) {
      this.coronaMaterial.uniforms.uTime.value = this.shaderTime;
    }
    this.sunActivity?.update(dt);

    // 1. Position orbitale képlérienne
    if (this.semiMajorAxisKm > 0) {
      const e = this.eccentricity;
      const rKm =
        (this.semiMajorAxisKm * (1 - e * e)) / (1 + e * Math.cos(this.angle));
      const instantSpeed =
        this.orbitSpeed *
        ((this.semiMajorAxisKm * this.semiMajorAxisKm) / (rKm * rKm));

      this.angle += instantSpeed * timeScale;

      const finalRadius =
        (this.orbitDistance * (1 - e * e)) / (1 + e * Math.cos(this.angle));
      this.placeAt(this.mesh.position, this.angle, finalRadius);
    }

    // 2. Rotation sur soi-même
    if (this.surfaceMesh) {
      this.surfaceMesh.rotation.y += this.rotationSpeed * timeScale;
    }
    if (this.cloudsMesh) {
      this.cloudsMesh.rotation.y += this.rotationSpeed * 1.25 * timeScale;
    }

    // 3. Satellites
    if (this.satellites.length > 0) {
      this.satellites.forEach((sat) => {
        sat.angle += sat.speed * timeScale;
        sat.pivot.rotation.y = sat.angle;
        sat.mesh.rotation.y += sat.rotSpeed * timeScale;
      });
    }

    // 4. Rotation subtile des anneaux
    if (this.ringsMesh) {
      this.ringsMesh.rotation.z -= 0.0006 * timeScale;
    }
  }

  toggleOrbit(isActive) {
    this.isTracing = isActive;
    if (this.orbitLine && this.semiMajorAxisKm > 0) {
      this.orbitLine.visible = isActive;
    }
  }
}
