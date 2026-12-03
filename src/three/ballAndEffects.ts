import * as THREE from 'three';

export interface BallVisualResources {
  ballMesh: THREE.Mesh;
  ballShadow: THREE.Mesh;
  landingMarker: THREE.Mesh;
  landingMarkerMat: THREE.MeshBasicMaterial;
  trailGroup: THREE.Group;
  updateTrail: (
    x: number,
    y: number,
    z: number,
    active: boolean,
    dt: number
  ) => void;
  spawnBounceRipple: (x: number, z: number, colorHex: number) => void;
  spawnImpactSparks: (x: number, y: number, z: number, sweet: boolean) => void;
  updateEffects: (dt: number) => void;
  group: THREE.Group;
  dispose: () => void;
}

function createTennisBallTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#D9F99D';
  ctx.fillRect(0, 0, 256, 128);

  // Subtle felt fuzz
  for (let i = 0; i < 2000; i++) {
    ctx.fillStyle =
      Math.random() > 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(101,163,13,0.14)';
    ctx.fillRect(Math.random() * 256, Math.random() * 128, 2, 2);
  }

  // White seam curves
  ctx.strokeStyle = '#F8FAFC';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(0, 64);
  ctx.bezierCurveTo(64, 16, 192, 112, 256, 64);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createBallAndEffects(): BallVisualResources {
  const group = new THREE.Group();
  const disposables: Array<{dispose: () => void}> = [];

  // 1. 3D Tennis Ball
  const ballTex = createTennisBallTexture();
  const ballGeo = new THREE.SphereGeometry(0.12, 20, 20);
  const ballMat = new THREE.MeshStandardMaterial({
    map: ballTex,
    roughness: 0.72,
    metalness: 0.0,
    emissive: 0x3f6212,
    emissiveIntensity: 0.16,
  });
  const ballMesh = new THREE.Mesh(ballGeo, ballMat);
  ballMesh.castShadow = true;
  group.add(ballMesh);
  disposables.push(ballTex, ballGeo, ballMat);

  // 2. Contact Shadow Plane directly under ball
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 64;
  shadowCanvas.height = 64;
  const sCtx = shadowCanvas.getContext('2d')!;
  const grad = sCtx.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.58)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  sCtx.fillStyle = grad;
  sCtx.fillRect(0, 0, 64, 64);
  const shadowTex = new THREE.CanvasTexture(shadowCanvas);

  const shadowGeo = new THREE.PlaneGeometry(0.55, 0.55);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
  });
  const ballShadow = new THREE.Mesh(shadowGeo, shadowMat);
  ballShadow.rotation.x = -Math.PI / 2;
  ballShadow.position.y = 0.015;
  group.add(ballShadow);
  disposables.push(shadowTex, shadowGeo, shadowMat);

  // 3. Predicted Bounce Target Ring
  const markerGeo = new THREE.RingGeometry(0.24, 0.34, 28);
  const landingMarkerMat = new THREE.MeshBasicMaterial({
    color: 0xbef264,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const landingMarker = new THREE.Mesh(markerGeo, landingMarkerMat);
  landingMarker.rotation.x = -Math.PI / 2;
  landingMarker.position.y = 0.02;
  group.add(landingMarker);
  disposables.push(markerGeo, landingMarkerMat);

  // 4. Pooled Sweet-Hit Trail Spheres (Zero GC)
  const trailGroup = new THREE.Group();
  const trailGeo = new THREE.SphereGeometry(0.085, 10, 10);
  disposables.push(trailGeo);
  const trailPool: Array<{
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    life: number;
  }> = [];
  for (let i = 0; i < 12; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xbef264,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(trailGeo, mat);
    mesh.visible = false;
    trailGroup.add(mesh);
    trailPool.push({mesh, mat, life: 0});
    disposables.push(mat);
  }
  group.add(trailGroup);
  let trailCursor = 0;
  let trailSpawnAcc = 0;

  // 5. Pooled Bounce Ripples (Zero GC)
  const rippleGeo = new THREE.RingGeometry(0.16, 0.24, 28);
  disposables.push(rippleGeo);
  const ripplePool: Array<{
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    age: number;
    maxAge: number;
    active: boolean;
  }> = [];
  for (let i = 0; i < 6; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xf8fafc,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(rippleGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    group.add(mesh);
    ripplePool.push({mesh, mat, age: 0, maxAge: 0.45, active: false});
    disposables.push(mat);
  }

  // 6. Pooled 3D Spark Particles (Zero GC)
  const sparkGeo = new THREE.SphereGeometry(0.045, 6, 6);
  disposables.push(sparkGeo);
  const sparkPool: Array<{
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    vx: number;
    vy: number;
    vz: number;
    age: number;
    maxAge: number;
    active: boolean;
  }> = [];
  for (let i = 0; i < 24; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xbef264,
      transparent: true,
      opacity: 0,
    });
    const mesh = new THREE.Mesh(sparkGeo, mat);
    mesh.visible = false;
    group.add(mesh);
    sparkPool.push({
      mesh,
      mat,
      vx: 0,
      vy: 0,
      vz: 0,
      age: 0,
      maxAge: 0.35,
      active: false,
    });
    disposables.push(mat);
  }

  return {
    ballMesh,
    ballShadow,
    landingMarker,
    landingMarkerMat,
    trailGroup,
    group,
    updateTrail: (x, y, z, active, dt) => {
      if (active) {
        trailSpawnAcc += dt;
        if (trailSpawnAcc >= 0.018) {
          trailSpawnAcc = 0;
          const slot = trailPool[trailCursor % trailPool.length];
          trailCursor++;
          slot.mesh.position.set(x, y, z);
          slot.mesh.scale.setScalar(1);
          slot.mesh.visible = true;
          slot.life = 1;
        }
      }
      for (const slot of trailPool) {
        if (!slot.mesh.visible) continue;
        slot.life -= dt * 4.5;
        if (slot.life <= 0) {
          slot.mesh.visible = false;
        } else {
          slot.mat.opacity = slot.life * 0.42;
          slot.mesh.scale.setScalar(0.35 + slot.life * 0.65);
        }
      }
    },
    spawnBounceRipple: (x, z, colorHex) => {
      const slot = ripplePool.find((r) => !r.active) || ripplePool[0];
      slot.active = true;
      slot.age = 0;
      slot.maxAge = 0.45;
      slot.mat.color.setHex(colorHex);
      slot.mesh.position.set(x, 0.025, z);
      slot.mesh.scale.setScalar(1);
      slot.mesh.visible = true;
    },
    spawnImpactSparks: (x, y, z, sweet) => {
      const count = sweet ? 14 : 6;
      let spawned = 0;
      for (const s of sparkPool) {
        if (s.active && spawned < count) continue;
        if (spawned >= count) break;
        s.active = true;
        s.age = 0;
        s.maxAge = sweet ? 0.36 : 0.22;
        s.mat.color.setHex(sweet ? 0xbef264 : 0xf8fafc);
        s.mesh.position.set(x, y, z);
        s.vx = (Math.random() - 0.5) * (sweet ? 5.2 : 3.2);
        s.vy = Math.random() * (sweet ? 3.5 : 2.2) + 0.6;
        s.vz = (Math.random() - 0.5) * (sweet ? 4.2 : 2.8);
        s.mesh.scale.setScalar(sweet ? 1.15 : 0.75);
        s.mesh.visible = true;
        spawned++;
      }
    },
    updateEffects: (dt) => {
      for (const r of ripplePool) {
        if (!r.active) continue;
        r.age += dt;
        const p = r.age / r.maxAge;
        if (p >= 1) {
          r.active = false;
          r.mesh.visible = false;
        } else {
          r.mat.opacity = (1 - p) * 0.75;
          r.mesh.scale.setScalar(1 + p * 2.8);
        }
      }
      for (const s of sparkPool) {
        if (!s.active) continue;
        s.age += dt;
        const p = s.age / s.maxAge;
        if (p >= 1) {
          s.active = false;
          s.mesh.visible = false;
        } else {
          s.vy -= 12 * dt;
          s.mesh.position.x += s.vx * dt;
          s.mesh.position.y = Math.max(0.03, s.mesh.position.y + s.vy * dt);
          s.mesh.position.z += s.vz * dt;
          s.mat.opacity = 1 - p;
        }
      }
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
