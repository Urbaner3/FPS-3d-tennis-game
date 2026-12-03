import * as THREE from 'three';

export const COURT_HALF_W = 4.115;
export const DOUBLES_HALF_W = 5.485;
export const COURT_HALF_L = 11.885;
export const SERVICE_L = 6.4;
export const NET_H = 0.914;

export interface CourtResources {
  group: THREE.Group;
  netMesh: THREE.Mesh;
  netTapeMat: THREE.MeshStandardMaterial;
  dispose: () => void;
}

function createGrassCourtTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 2048;
  const ctx = canvas.getContext('2d')!;

  // Apron base turf
  ctx.fillStyle = '#0F4732';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle grass grain noise
  for (let i = 0; i < 18000; i++) {
    const gx = Math.random() * canvas.width;
    const gy = Math.random() * canvas.height;
    ctx.fillStyle =
      Math.random() > 0.5 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.035)';
    ctx.fillRect(gx, gy, 2, 4);
  }

  // Map meters -> texture pixels
  // Total texture covers X: [-8.5, 8.5] (17m), Z: [-16, 16] (32m)
  const mapX = (mx: number) => ((mx + 8.5) / 17) * canvas.width;
  const mapZ = (mz: number) => ((mz + 16) / 32) * canvas.height;

  // Alternating mowed grass stripes inside doubles court
  const stripeCount = 12;
  const courtLeft = mapX(-DOUBLES_HALF_W);
  const courtRight = mapX(DOUBLES_HALF_W);
  const courtW = courtRight - courtLeft;
  for (let i = 0; i < stripeCount; i++) {
    const z0 = -COURT_HALF_L + (i / stripeCount) * (COURT_HALF_L * 2);
    const z1 = -COURT_HALF_L + ((i + 1) / stripeCount) * (COURT_HALF_L * 2);
    const y0 = mapZ(z0);
    const y1 = mapZ(z1);
    ctx.fillStyle = i % 2 === 0 ? '#156143' : '#196F4D';
    ctx.fillRect(courtLeft, y0, courtW, y1 - y0 + 1);
  }

  // Subtle grass mowing direction sheen & baseline wear patches
  const drawWear = (mz: number) => {
    const cx = mapX(0);
    const cy = mapZ(mz);
    const grad = ctx.createRadialGradient(cx, cy, 8, cx, cy, 115);
    grad.addColorStop(0, 'rgba(138, 116, 70, 0.24)');
    grad.addColorStop(0.6, 'rgba(138, 116, 70, 0.08)');
    grad.addColorStop(1, 'rgba(138, 116, 70, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 120, 48, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  drawWear(-COURT_HALF_L);
  drawWear(COURT_HALF_L);

  // Chalk white court markings
  const drawLine = (x1: number, z1: number, x2: number, z2: number, pxWidth = 6) => {
    ctx.strokeStyle = '#F8FAFC';
    ctx.lineWidth = pxWidth;
    ctx.lineCap = 'square';
    ctx.beginPath();
    ctx.moveTo(mapX(x1), mapZ(z1));
    ctx.lineTo(mapX(x2), mapZ(z2));
    ctx.stroke();
  };

  // Doubles outer box
  drawLine(-DOUBLES_HALF_W, -COURT_HALF_L, DOUBLES_HALF_W, -COURT_HALF_L, 7);
  drawLine(-DOUBLES_HALF_W, COURT_HALF_L, DOUBLES_HALF_W, COURT_HALF_L, 7);
  drawLine(-DOUBLES_HALF_W, -COURT_HALF_L, -DOUBLES_HALF_W, COURT_HALF_L, 6);
  drawLine(DOUBLES_HALF_W, -COURT_HALF_L, DOUBLES_HALF_W, COURT_HALF_L, 6);

  // Singles sidelines
  drawLine(-COURT_HALF_W, -COURT_HALF_L, -COURT_HALF_W, COURT_HALF_L, 6);
  drawLine(COURT_HALF_W, -COURT_HALF_L, COURT_HALF_W, COURT_HALF_L, 6);

  // Service lines & center service line
  drawLine(-COURT_HALF_W, -SERVICE_L, COURT_HALF_W, -SERVICE_L, 5.5);
  drawLine(-COURT_HALF_W, SERVICE_L, COURT_HALF_W, SERVICE_L, 5.5);
  drawLine(0, -SERVICE_L, 0, SERVICE_L, 5.5);

  // Center baseline marks
  drawLine(0, -COURT_HALF_L, 0, -COURT_HALF_L + 0.35, 5.5);
  drawLine(0, COURT_HALF_L, 0, COURT_HALF_L - 0.35, 5.5);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createNetMeshTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.72)';
  ctx.lineWidth = 2;

  const cols = 48;
  const rows = 10;
  for (let c = 0; c <= cols; c++) {
    const x = (c / cols) * canvas.width;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, canvas.height);
    ctx.stroke();
  }
  for (let r = 0; r <= rows; r++) {
    const y = (r / rows) * canvas.height;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(canvas.width, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function buildTennisStadium(maxAnisotropy: number): CourtResources {
  const group = new THREE.Group();
  const disposables: Array<{dispose: () => void}> = [];

  // 1. Vast outer lawn horizon ground so there is never an empty void edge
  const outerGroundGeo = new THREE.PlaneGeometry(140, 140);
  const outerGroundMat = new THREE.MeshStandardMaterial({
    color: 0x0a2e20,
    roughness: 0.95,
    metalness: 0.0,
  });
  const outerGround = new THREE.Mesh(outerGroundGeo, outerGroundMat);
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.y = -0.02;
  outerGround.receiveShadow = true;
  group.add(outerGround);
  disposables.push(outerGroundGeo, outerGroundMat);

  // 2. Main grass court slab (17m x 32m)
  const courtTex = createGrassCourtTexture(maxAnisotropy);
  const courtGeo = new THREE.PlaneGeometry(17, 32);
  const courtMat = new THREE.MeshStandardMaterial({
    map: courtTex,
    roughness: 0.88,
    metalness: 0.0,
  });
  const courtMesh = new THREE.Mesh(courtGeo, courtMat);
  courtMesh.rotation.x = -Math.PI / 2;
  courtMesh.position.y = 0;
  courtMesh.receiveShadow = true;
  group.add(courtMesh);
  disposables.push(courtTex, courtGeo, courtMat);

  // 3. Low tournament perimeter barrier walls (deep pine + timber rail) around apron
  const barrierMat = new THREE.MeshStandardMaterial({
    color: 0x0c3424,
    roughness: 0.78,
    metalness: 0.05,
  });
  const railMat = new THREE.MeshStandardMaterial({
    color: 0x3f2e21,
    roughness: 0.55,
    metalness: 0.1,
  });
  disposables.push(barrierMat, railMat);

  const wallConfigs = [
    {x: 0, z: -16.2, w: 17.6, d: 0.35},
    {x: 0, z: 16.2, w: 17.6, d: 0.35},
    {x: -8.7, z: 0, w: 0.35, d: 32.6},
    {x: 8.7, z: 0, w: 0.35, d: 32.6},
  ];
  for (const cfg of wallConfigs) {
    const wallGeo = new THREE.BoxGeometry(cfg.w, 0.85, cfg.d);
    const wall = new THREE.Mesh(wallGeo, barrierMat);
    wall.position.set(cfg.x, 0.425, cfg.z);
    wall.castShadow = true;
    wall.receiveShadow = true;
    group.add(wall);

    const railGeo = new THREE.BoxGeometry(cfg.w + 0.06, 0.08, cfg.d + 0.08);
    const rail = new THREE.Mesh(railGeo, railMat);
    rail.position.set(cfg.x, 0.89, cfg.z);
    rail.castShadow = true;
    group.add(rail);
    disposables.push(wallGeo, railGeo);
  }

  // 4. Composite 3D Tennis Net Assembly
  const netGroup = new THREE.Group();
  const postMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.3,
    metalness: 0.78,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    roughness: 0.25,
    metalness: 0.88,
  });
  const netTapeMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.65,
    metalness: 0.05,
  });
  disposables.push(postMat, brassMat, netTapeMat);

  const postOffsetX = DOUBLES_HALF_W + 0.55;
  const postGeo = new THREE.CylinderGeometry(0.055, 0.06, 1.07, 16);
  const capGeo = new THREE.CylinderGeometry(0.065, 0.065, 0.05, 16);
  const basePlateGeo = new THREE.CylinderGeometry(0.11, 0.12, 0.04, 16);
  disposables.push(postGeo, capGeo, basePlateGeo);

  for (const sx of [-postOffsetX, postOffsetX]) {
    const post = new THREE.Mesh(postGeo, postMat);
    post.position.set(sx, 0.535, 0);
    post.castShadow = true;
    netGroup.add(post);

    const cap = new THREE.Mesh(capGeo, brassMat);
    cap.position.set(sx, 1.09, 0);
    netGroup.add(cap);

    const plate = new THREE.Mesh(basePlateGeo, postMat);
    plate.position.set(sx, 0.02, 0);
    netGroup.add(plate);
  }

  // Curved top net cable & white tape (higher at posts 1.07m, 0.914m at center)
  const netSpan = postOffsetX * 2;
  const netTex = createNetMeshTexture(maxAnisotropy);
  const netMat = new THREE.MeshStandardMaterial({
    map: netTex,
    transparent: true,
    alphaTest: 0.15,
    side: THREE.DoubleSide,
    roughness: 0.8,
  });
  const netGeo = new THREE.PlaneGeometry(netSpan, NET_H, 24, 4);
  // Subtle parabolic sag along top vertices
  const posAttr = netGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vy = posAttr.getY(i);
    if (vy > 0) {
      const ratio = Math.abs(vx) / postOffsetX;
      const sagOffset = ratio * ratio * 0.14;
      posAttr.setY(i, vy + sagOffset);
    }
  }
  netGeo.computeVertexNormals();
  const netMesh = new THREE.Mesh(netGeo, netMat);
  netMesh.position.set(0, NET_H / 2 + 0.03, 0);
  netMesh.castShadow = true;
  netGroup.add(netMesh);
  disposables.push(netTex, netMat, netGeo);

  // Curved white top tape using TubeGeometry
  const tapePoints: THREE.Vector3[] = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    const tx = -postOffsetX + t * netSpan;
    const ratio = Math.abs(tx) / postOffsetX;
    const ty = NET_H + ratio * ratio * 0.14 + 0.02;
    tapePoints.push(new THREE.Vector3(tx, ty, 0));
  }
  const tapeCurve = new THREE.CatmullRomCurve3(tapePoints);
  const tapeGeo = new THREE.TubeGeometry(tapeCurve, 32, 0.032, 8, false);
  const tapeMesh = new THREE.Mesh(tapeGeo, netTapeMat);
  tapeMesh.castShadow = true;
  netGroup.add(tapeMesh);
  disposables.push(tapeGeo);

  // Center strap
  const strapGeo = new THREE.BoxGeometry(0.05, NET_H + 0.03, 0.055);
  const strapMesh = new THREE.Mesh(strapGeo, netTapeMat);
  strapMesh.position.set(0, (NET_H + 0.03) / 2, 0);
  netGroup.add(strapMesh);
  disposables.push(strapGeo);

  group.add(netGroup);

  // 5. Umpire High Chair (sideline composite prop for authentic 3D depth)
  const umpireGroup = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x0f3b2a,
    roughness: 0.45,
    metalness: 0.35,
  });
  const seatMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.6,
    metalness: 0.05,
  });
  disposables.push(frameMat, seatMat);

  const legGeo = new THREE.CylinderGeometry(0.03, 0.035, 2.05, 8);
  const seatGeo = new THREE.BoxGeometry(0.55, 0.07, 0.5);
  const backGeo = new THREE.BoxGeometry(0.55, 0.48, 0.06);
  const canopyGeo = new THREE.BoxGeometry(0.85, 0.05, 0.78);
  disposables.push(legGeo, seatGeo, backGeo, canopyGeo);

  const legPositions = [
    [-0.26, -0.22],
    [0.26, -0.22],
    [-0.26, 0.22],
    [0.26, 0.22],
  ];
  for (const [lx, lz] of legPositions) {
    const leg = new THREE.Mesh(legGeo, frameMat);
    leg.position.set(lx, 1.0, lz);
    leg.castShadow = true;
    umpireGroup.add(leg);
  }
  const seat = new THREE.Mesh(seatGeo, seatMat);
  seat.position.set(0, 1.95, 0);
  seat.castShadow = true;
  umpireGroup.add(seat);

  const back = new THREE.Mesh(backGeo, seatMat);
  back.position.set(0, 2.22, 0.23);
  umpireGroup.add(back);

  const canopy = new THREE.Mesh(canopyGeo, frameMat);
  canopy.position.set(0, 2.75, 0);
  canopy.castShadow = true;
  umpireGroup.add(canopy);

  umpireGroup.rotation.y = -Math.PI / 2;
  umpireGroup.position.set(-(DOUBLES_HALF_W + 1.55), 0, 0);
  group.add(umpireGroup);

  // 6. Stadium Perimeter Hedge Rows & Corner Floodlight Towers (Instanced / Composite)
  const hedgeMat = new THREE.MeshStandardMaterial({
    color: 0x0b3a27,
    roughness: 0.92,
    metalness: 0.0,
  });
  const towerPoleMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.35,
    metalness: 0.82,
  });
  const lampHeadMat = new THREE.MeshStandardMaterial({
    color: 0xfef9c3,
    emissive: 0xfef08a,
    emissiveIntensity: 1.4,
    roughness: 0.2,
  });
  disposables.push(hedgeMat, towerPoleMat, lampHeadMat);

  // Instanced cypress/hedge bushes around the outer stadium apron
  const bushGeo = new THREE.DodecahedronGeometry(1.05, 1);
  const bushCount = 44;
  const bushes = new THREE.InstancedMesh(bushGeo, hedgeMat, bushCount);
  bushes.receiveShadow = true;
  const dummy = new THREE.Object3D();
  const tintColor = new THREE.Color();
  let bi = 0;
  for (let i = 0; i < 14 && bi < bushCount; i++) {
    const bx = -11 + (i / 13) * 22;
    dummy.position.set(bx, 0.75, -18.2);
    const sc = 0.85 + (i % 3) * 0.16;
    dummy.scale.set(sc * 1.15, sc * 0.95, sc);
    dummy.rotation.y = i * 0.7;
    dummy.updateMatrix();
    bushes.setMatrixAt(bi, dummy.matrix);
    tintColor.setHSL(0.42, 0.55, 0.12 + (i % 4) * 0.02);
    bushes.setColorAt(bi, tintColor);
    bi++;
  }
  for (let i = 0; i < 15 && bi < bushCount; i++) {
    const bz = -15.5 + (i / 14) * 31;
    dummy.position.set(-10.5, 0.75, bz);
    const sc = 0.85 + ((i + 1) % 3) * 0.15;
    dummy.scale.set(sc, sc, sc * 1.15);
    dummy.rotation.y = i * 0.5;
    dummy.updateMatrix();
    bushes.setMatrixAt(bi, dummy.matrix);
    tintColor.setHSL(0.42, 0.52, 0.11 + (i % 3) * 0.02);
    bushes.setColorAt(bi, tintColor);
    bi++;

    if (bi < bushCount) {
      dummy.position.set(10.5, 0.75, bz);
      dummy.updateMatrix();
      bushes.setMatrixAt(bi, dummy.matrix);
      bushes.setColorAt(bi, tintColor);
      bi++;
    }
  }
  bushes.instanceMatrix.needsUpdate = true;
  if (bushes.instanceColor) bushes.instanceColor.needsUpdate = true;
  bushes.computeBoundingSphere();
  group.add(bushes);
  disposables.push(bushGeo);

  // Corner stadium floodlight towers
  const poleGeo = new THREE.CylinderGeometry(0.14, 0.22, 11.5, 10);
  const crossArmGeo = new THREE.BoxGeometry(2.1, 0.16, 0.22);
  const lampGeo = new THREE.BoxGeometry(0.42, 0.28, 0.18);
  disposables.push(poleGeo, crossArmGeo, lampGeo);

  const towerCoords = [
    [-11.8, -18.2],
    [11.8, -18.2],
    [-11.8, 17.6],
    [11.8, 17.6],
  ];
  for (const [tx, tz] of towerCoords) {
    const tower = new THREE.Group();
    const pole = new THREE.Mesh(poleGeo, towerPoleMat);
    pole.position.y = 5.75;
    tower.add(pole);

    const arm = new THREE.Mesh(crossArmGeo, towerPoleMat);
    arm.position.y = 11.4;
    tower.add(arm);

    for (let li = -1; li <= 1; li++) {
      const lamp = new THREE.Mesh(lampGeo, lampHeadMat);
      lamp.position.set(li * 0.65, 11.4, 0.16);
      tower.add(lamp);
    }

    tower.position.set(tx, 0, tz);
    tower.lookAt(0, 0, 0);
    group.add(tower);
  }

  return {
    group,
    netMesh,
    netTapeMat,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
