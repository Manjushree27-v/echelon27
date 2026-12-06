/* ============================================================
   ECHELON'27 — Three.js ambience layer
   ------------------------------------------------------------
   One WebGL renderer, one canvas. The canvas is reparented into
   whichever section is most visible, so the page never holds a
   pile of live WebGL contexts.

   Every scene uses only the locked ECHELON palette. If WebGL is
   missing or the visitor asks for reduced motion, this file does
   nothing and the existing CSS artwork stays as the fallback.
   ============================================================ */

import * as THREE from './assets/vendor/three.module.min.js';

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const smallScreen = window.matchMedia('(max-width: 900px)');

const COL = {
  deep: 0x050608,
  midnight: 0x0a1a2f,
  tech: 0x0f4c75,
  cyan: 0x00c8ff,
  neon: 0x4dd8ff,
  silver: 0xd9dde3,
  gold: 0xc9a24a,
};

function hasWebGL() {
  try {
    const canvas = document.createElement('canvas');
    return !!(
      window.WebGLRenderingContext &&
      (canvas.getContext('webgl2') || canvas.getContext('webgl'))
    );
  } catch (err) {
    return false;
  }
}

/* ============================================================
   Shared helpers
   ============================================================ */

function makeDotTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  const gradient = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.35, 'rgba(255,255,255,0.85)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gradient;
  g.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

let DOT_TEXTURE = null;

function wire(geometry, color, opacity) {
  return new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({
      color,
      wireframe: true,
      transparent: true,
      opacity,
      depthWrite: false,
    })
  );
}

function lineMaterial(color, opacity) {
  return new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

function ring(radius, tube, color, opacity, arc = Math.PI * 2) {
  return new THREE.Mesh(
    new THREE.TorusGeometry(radius, tube, 3, 96, arc),
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
}

function cloud(count, spread, size, color, opacity, depth) {
  const total = Math.max(20, Math.round(count * (smallScreen.matches ? 0.42 : 1)));
  const positions = new Float32Array(total * 3);
  for (let i = 0; i < total; i++) {
    positions[i * 3] = (Math.random() - 0.5) * spread;
    positions[i * 3 + 1] = (Math.random() - 0.5) * (spread * 0.62);
    positions[i * 3 + 2] = (Math.random() - 0.5) * depth;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  return new THREE.Points(
    geometry,
    new THREE.PointsMaterial({
      size,
      map: DOT_TEXTURE,
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      sizeAttenuation: true,
      blending: THREE.AdditiveBlending,
    })
  );
}

/* ============================================================
   Scenes — each returns { root, update(dt, t, ctx) }
   ============================================================ */

function buildHero() {
  const root = new THREE.Group();

  const dust = cloud(520, 11, 0.05, COL.neon, 0.5, 8);

  const halos = new THREE.Group();
  const haloA = ring(2.5, 0.006, COL.cyan, 0.22);
  haloA.rotation.set(1.22, 0.35, 0);
  const haloB = ring(2.05, 0.005, COL.neon, 0.15);
  haloB.rotation.set(1.42, 0, 0.6);
  halos.add(haloA, haloB);
  halos.position.z = -2;

  const core = new THREE.Group();
  core.add(wire(new THREE.IcosahedronGeometry(0.62, 1), COL.cyan, 0.45));
  core.add(wire(new THREE.OctahedronGeometry(0.3, 0), COL.neon, 0.8));

  const shard = new THREE.Group();
  shard.add(wire(new THREE.OctahedronGeometry(0.46, 0), COL.neon, 0.45));
  const shardRing = ring(0.74, 0.006, COL.cyan, 0.4);
  shardRing.rotation.x = 1.2;
  shard.add(shardRing);

  root.add(dust, halos, core, shard);

  return {
    root,
    update(dt, t, ctx) {
      dust.rotation.y += dt * 0.018;
      halos.rotation.z += dt * 0.04;
      haloB.rotation.z -= dt * 0.07;
      core.rotation.y += dt * 0.24;
      core.rotation.x += dt * 0.09;
      shard.rotation.y -= dt * 0.32;
      shard.rotation.x += dt * 0.11;

      const scale = Math.min(1, Math.max(0.5, ctx.halfW / 4.6));
      core.scale.setScalar(scale);
      shard.scale.setScalar(scale);

      if (ctx.aspect < 0.95) {
        core.position.set(-ctx.halfW * 0.72, -ctx.halfH * 0.52 + Math.sin(t * 0.6) * 0.05, -0.6);
        shard.position.set(ctx.halfW * 0.72, -ctx.halfH * 0.68, -1.1);
      } else {
        const side = Math.min(3.2, ctx.halfW * 0.8);
        core.position.set(-side, 0.72 + Math.sin(t * 0.6) * 0.08, -0.6);
        shard.position.set(side, -0.2 + Math.cos(t * 0.45) * 0.1, -1.1);
      }

      root.rotation.y = ctx.pointerX * 0.06;
      root.rotation.x = ctx.pointerY * 0.04;
      root.position.y = ctx.offset * -0.35;
    },
  };
}

function buildAbout() {
  const root = new THREE.Group();
  const dust = cloud(360, 10, 0.042, COL.neon, 0.42, 7);

  // Circuit-like lattice: nodes connected to their two nearest neighbours.
  const nodes = [];
  const cols = 9;
  const rows = 5;
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      nodes.push(
        new THREE.Vector3(
          (i / (cols - 1) - 0.5) * 7 + (Math.random() - 0.5) * 0.4,
          (j / (rows - 1) - 0.5) * 3.4 + (Math.random() - 0.5) * 0.3,
          (Math.random() - 0.5) * 2.6
        )
      );
    }
  }
  const segments = [];
  nodes.forEach((a, index) => {
    const nearest = nodes
      .map((b, j) => ({ j, d: a.distanceTo(b) }))
      .filter((o) => o.j !== index)
      .sort((x, y) => x.d - y.d)
      .slice(0, 2);
    nearest.forEach((o) => {
      const b = nodes[o.j];
      segments.push(a.x, a.y, a.z, b.x, b.y, b.z);
    });
  });
  const latticeGeo = new THREE.BufferGeometry();
  latticeGeo.setAttribute('position', new THREE.Float32BufferAttribute(segments, 3));
  const lattice = new THREE.LineSegments(latticeGeo, lineMaterial(COL.cyan, 0.13));

  const nodeGeo = new THREE.BufferGeometry().setFromPoints(nodes);
  const nodePoints = new THREE.Points(
    nodeGeo,
    new THREE.PointsMaterial({
      size: 0.075,
      map: DOT_TEXTURE,
      color: COL.neon,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );

  const octa = wire(new THREE.OctahedronGeometry(0.44, 0), COL.cyan, 0.2);

  root.add(dust, lattice, nodePoints, octa);

  return {
    root,
    update(dt, t, ctx) {
      dust.rotation.y += dt * 0.014;
      const sway = Math.sin(t * 0.1) * 0.1;
      lattice.rotation.y = sway;
      nodePoints.rotation.y = sway;
      octa.rotation.y += dt * 0.2;
      octa.rotation.x += dt * 0.09;
      octa.position.set(Math.min(3.1, ctx.halfW * 0.72), -1.45, -1.6);
      root.position.y = ctx.offset * 0.28;
    },
  };
}

function buildDomains() {
  const root = new THREE.Group();
  const field = cloud(420, 13, 0.045, COL.neon, 0.38, 9);

  // Faint vertical filaments — depth behind the card arena.
  const segments = [];
  for (let i = 0; i < 14; i++) {
    const x = (Math.random() - 0.5) * 12;
    const z = -2 - Math.random() * 3;
    segments.push(x, -4, z, x, 4, z);
  }
  const filamentsGeo = new THREE.BufferGeometry();
  filamentsGeo.setAttribute('position', new THREE.Float32BufferAttribute(segments, 3));
  const filaments = new THREE.LineSegments(filamentsGeo, lineMaterial(COL.cyan, 0.07));

  const accent = ring(1.7, 0.005, COL.cyan, 0.12);
  accent.position.z = -4;
  accent.rotation.x = 1.1;

  root.add(field, filaments, accent);

  return {
    root,
    update(dt, t, ctx) {
      field.rotation.y += dt * 0.008;
      filaments.position.x = -ctx.offset * 0.55;
      accent.rotation.z += dt * 0.05;
      accent.position.y = ctx.offset * 0.6;
    },
  };
}

function buildPrizes() {
  const root = new THREE.Group();

  const profile = [
    [0.0, 0.0],
    [0.62, 0.02],
    [0.6, 0.1],
    [0.3, 0.16],
    [0.24, 0.26],
    [0.34, 0.42],
    [0.44, 0.56],
    [0.46, 0.68],
    [0.4, 0.7],
  ].map((p) => new THREE.Vector2(p[0], p[1]));

  const cup = wire(new THREE.LatheGeometry(profile, 40), COL.gold, 0.34);
  cup.position.y = -0.62;

  const baseRing = ring(0.72, 0.007, COL.gold, 0.45);
  baseRing.rotation.x = Math.PI / 2;
  baseRing.position.y = -0.62;

  const halo = ring(1.18, 0.005, COL.gold, 0.24);
  halo.rotation.x = Math.PI / 2;
  halo.position.y = -0.5;

  const dust = cloud(220, 7, 0.04, COL.gold, 0.5, 4);

  root.add(cup, baseRing, halo, dust);

  return {
    root,
    update(dt, t, ctx) {
      cup.rotation.y += dt * 0.16;
      dust.rotation.y -= dt * 0.04;
      halo.rotation.z += dt * 0.08;
      root.rotation.y = Math.sin(t * 0.22) * 0.16 + ctx.pointerX * 0.1;
      root.scale.setScalar(Math.min(0.88, Math.max(0.55, ctx.halfW / 4.4)));
      root.position.set(
        Math.min(2.6, ctx.halfW * 0.66),
        0.82 + Math.sin(t * 0.4) * 0.04,
        -0.6
      );
    },
  };
}

function buildDomain(variant) {
  const root = new THREE.Group();
  let spin = () => {};

  if (variant === 'ai') {
    // Neural lattice.
    const nodes = [];
    for (let i = 0; i < 26; i++) {
      nodes.push(
        new THREE.Vector3(
          (Math.random() - 0.5) * 2.2,
          (Math.random() - 0.5) * 2.2,
          (Math.random() - 0.5) * 2.0
        )
      );
    }
    const segments = [];
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        if (nodes[i].distanceTo(nodes[j]) < 0.78) {
          segments.push(
            nodes[i].x, nodes[i].y, nodes[i].z,
            nodes[j].x, nodes[j].y, nodes[j].z
          );
        }
      }
    }
    const netGeo = new THREE.BufferGeometry();
    netGeo.setAttribute('position', new THREE.Float32BufferAttribute(segments, 3));
    root.add(new THREE.LineSegments(netGeo, lineMaterial(COL.cyan, 0.28)));
    root.add(
      new THREE.Points(
        new THREE.BufferGeometry().setFromPoints(nodes),
        new THREE.PointsMaterial({
          size: 0.11,
          map: DOT_TEXTURE,
          color: COL.neon,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      )
    );
    const seed = wire(new THREE.IcosahedronGeometry(0.42, 0), COL.cyan, 0.5);
    root.add(seed);
    spin = (dt, t) => {
      root.rotation.y += dt * 0.18;
      root.rotation.x = Math.sin(t * 0.3) * 0.18;
      seed.scale.setScalar(1 + Math.sin(t * 1.6) * 0.08);
    };
  } else if (variant === 'vlsi') {
    // Die array.
    const geometry = new THREE.BoxGeometry(0.52, 0.52, 0.52);
    const material = new THREE.MeshBasicMaterial({
      color: COL.cyan,
      wireframe: true,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    for (let x = -1; x <= 1; x++) {
      for (let y = -1; y <= 1; y++) {
        const cell = new THREE.Mesh(geometry, material);
        cell.position.set(x * 0.8, y * 0.8, (x * y) * 0.35);
        root.add(cell);
      }
    }
    root.add(ring(1.75, 0.006, COL.neon, 0.3));
    spin = (dt, t) => {
      root.rotation.y = Math.sin(t * 0.35) * 0.5;
      root.rotation.x = Math.sin(t * 0.22) * 0.28;
    };
  } else if (variant === 'defence') {
    // Shield shell with a radar sweep.
    const shell = wire(new THREE.OctahedronGeometry(1.12, 0), COL.cyan, 0.34);
    const inner = wire(new THREE.OctahedronGeometry(0.66, 0), COL.neon, 0.22);
    const sweep = new THREE.Mesh(
      new THREE.TorusGeometry(1.4, 0.009, 3, 96, Math.PI * 0.55),
      new THREE.MeshBasicMaterial({
        color: COL.neon,
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    sweep.rotation.x = 1.25;
    root.add(shell, inner, sweep);
    root.add(cloud(120, 4, 0.04, COL.neon, 0.4, 3));
    spin = (dt) => {
      shell.rotation.y += dt * 0.12;
      inner.rotation.y -= dt * 0.2;
      sweep.rotation.z += dt * 0.55;
    };
  } else if (variant === 'healthcare') {
    const sphere = wire(new THREE.SphereGeometry(1, 18, 12), COL.cyan, 0.26);
    const orbitA = ring(1.35, 0.007, COL.neon, 0.4);
    orbitA.rotation.x = 1.35;
    const orbitB = ring(1.2, 0.006, COL.cyan, 0.3);
    orbitB.rotation.set(1.1, 0.5, 0.3);
    const pulse = wire(new THREE.IcosahedronGeometry(0.36, 1), COL.neon, 0.6);
    root.add(sphere, orbitA, orbitB, pulse);
    spin = (dt, t) => {
      orbitA.rotation.z += dt * 0.25;
      orbitB.rotation.y -= dt * 0.2;
      pulse.scale.setScalar(1 + Math.sin(t * 1.9) * 0.12);
      sphere.rotation.y += dt * 0.1;
    };
  } else if (variant === 'communication') {
    const rings = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const r = ring(0.5 + i * 0.32, 0.008, i % 2 ? COL.neon : COL.cyan, 0.34 - i * 0.05);
      r.rotation.x = 1.25;
      rings.add(r);
    }
    const beacon = wire(new THREE.OctahedronGeometry(0.24, 0), COL.neon, 0.8);
    root.add(rings, beacon);
    root.add(cloud(120, 5, 0.05, COL.neon, 0.4, 3));
    spin = (dt, t) => {
      rings.rotation.z += dt * 0.12;
      rings.scale.setScalar(1 + Math.sin(t * 1.2) * 0.05);
      beacon.rotation.y += dt * 0.6;
    };
  } else if (variant === 'innovation') {
    const core = wire(new THREE.IcosahedronGeometry(0.78, 1), COL.cyan, 0.34);
    const satellite = wire(new THREE.OctahedronGeometry(0.26, 0), COL.neon, 0.7);
    const orbit = ring(1.32, 0.006, COL.neon, 0.32);
    orbit.rotation.set(1.2, 0.3, 0);
    root.add(core, satellite, orbit);
    root.add(cloud(110, 5, 0.05, COL.neon, 0.35, 3));
    spin = (dt) => {
      core.rotation.y += dt * 0.16;
      core.rotation.x += dt * 0.08;
      orbit.rotation.z += dt * 0.3;
      satellite.rotation.y += dt * 0.4;
    };
  } else {
    const core = wire(new THREE.IcosahedronGeometry(1, 1), COL.cyan, 0.3);
    root.add(core);
    spin = (dt) => {
      core.rotation.y += dt * 0.15;
      core.rotation.x += dt * 0.06;
    };
  }

  return {
    root,
    update(dt, t, ctx) {
      spin(dt, t, ctx);
      if (ctx.aspect < 0.95) {
        root.scale.setScalar(0.55);
        root.position.set(0, 1.3, -1.4);
      } else {
        const scale = Math.min(0.95, Math.max(0.6, ctx.halfW / 3.9));
        root.scale.setScalar(scale);
        root.position.set(Math.min(2.4, ctx.halfW * 0.6), 0.88, -1.2);
      }
      root.rotation.z = ctx.pointerX * 0.05;
    },
  };
}

/* ============================================================
   Engine — one renderer, canvas follows the visible section
   ============================================================ */

function init() {
  DOT_TEXTURE = makeDotTexture();

  const hosts = Array.from(document.querySelectorAll('.scene-host[data-scene]')).map((el) => {
    const scene = new THREE.Scene();
    const variant = el.dataset.variant || '';
    const api =
      el.dataset.scene === 'hero'
        ? buildHero()
      : el.dataset.scene === 'about'
        ? buildAbout()
      : el.dataset.scene === 'domains'
        ? buildDomains()
      : el.dataset.scene === 'prizes'
        ? buildPrizes()
      : buildDomain(variant);

    scene.add(api.root);

    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 60);
    camera.position.z = 6;

    return { el, scene, camera, api, rect: null };
  });

  if (!hosts.length) return;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: !smallScreen.matches,
      powerPreference: 'high-performance',
    });
  } catch (err) {
    return;
  }

  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(1);
  renderer.setSize(1, 1, false);

  const canvas = renderer.domElement;
  canvas.className = 'fx-canvas';
  canvas.setAttribute('aria-hidden', 'true');

  let active = null;
  let raf = 0;
  let lastFrame = performance.now();
  let px = 0;
  let py = 0;
  let targetPx = 0;
  let targetPy = 0;

  if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
    window.addEventListener(
      'pointermove',
      (e) => {
        targetPx = (e.clientX / window.innerWidth) * 2 - 1;
        targetPy = (e.clientY / window.innerHeight) * 2 - 1;
      },
      { passive: true }
    );
  }

  function resize() {
    if (!active) return;
    const width = Math.max(1, active.el.clientWidth);
    const height = Math.max(1, active.el.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, smallScreen.matches ? 1.35 : 1.8));
    renderer.setSize(width, height, false);
    active.camera.aspect = width / height;
    active.camera.updateProjectionMatrix();
  }

  function visibleArea(host) {
    const rect = host.el.getBoundingClientRect();
    host.rect = rect;
    const height = Math.max(0, Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0));
    const width = Math.max(0, Math.min(rect.right, window.innerWidth) - Math.max(rect.left, 0));
    return height * width;
  }

  function pickActive() {
    let best = null;
    let bestArea = 0;
    for (const host of hosts) {
      const area = visibleArea(host);
      if (area > bestArea) {
        bestArea = area;
        best = host;
      }
    }
    if (!bestArea) return null;
    // Hysteresis: avoid flapping between two adjacent sections.
    if (active && best !== active) {
      const activeArea = visibleArea(active);
      if (activeArea > bestArea * 0.55) return active;
    }
    return best;
  }

  function attach(host) {
    active = host;
    host.el.appendChild(canvas);
    resize();
    canvas.classList.remove('is-live');
    requestAnimationFrame(() => canvas.classList.add('is-live'));
  }

  function loop(now) {
    raf = 0;
    if (document.hidden) return;

    const host = pickActive();
    if (!host) return;

    if (host !== active) attach(host);

    const dt = Math.min(0.05, Math.max(0, (now - lastFrame) / 1000));
    lastFrame = now;
    const time = now / 1000;

    px += (targetPx - px) * 0.06;
    py += (targetPy - py) * 0.06;

    const width = Math.max(1, host.el.clientWidth);
    const height = Math.max(1, host.el.clientHeight);
    const viewHeight = 2 * Math.tan(THREE.MathUtils.degToRad(22.5)) * host.camera.position.z;

    const rect = host.rect || host.el.getBoundingClientRect();
    const offset = Math.max(
      -1,
      Math.min(1, (rect.top + rect.height / 2 - window.innerHeight / 2) / (window.innerHeight / 2 + rect.height / 2))
    );

    host.api.update(dt, time, {
      halfW: (viewHeight * (width / height)) / 2,
      halfH: viewHeight / 2,
      aspect: width / height,
      pointerX: px,
      pointerY: py,
      offset,
      progress: 1 - Math.min(1, Math.max(0, rect.top / window.innerHeight)),
      mobile: smallScreen.matches,
    });

    renderer.render(host.scene, host.camera);
    raf = requestAnimationFrame(loop);
  }

  function kick() {
    if (raf) return;
    lastFrame = performance.now();
    raf = requestAnimationFrame(loop);
  }

  const ro = new ResizeObserver(() => {
    resize();
    kick();
  });
  hosts.forEach((host) => ro.observe(host.el));

  window.addEventListener('scroll', kick, { passive: true });
  window.addEventListener('resize', kick, { passive: true });
  document.addEventListener('visibilitychange', kick);

  kick();
}

if (!reducedMotion.matches && hasWebGL()) {
  init();
}
