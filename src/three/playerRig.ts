import * as THREE from 'three';

export interface PlayerRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  leftShoe: THREE.Mesh;
  rightShoe: THREE.Mesh;
  armPivot: THREE.Group;
  hitRing: THREE.Mesh;
  hitRingMat: THREE.MeshBasicMaterial;
  dispose: () => void;
}

function createStringbedTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 128);
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.78)';
  ctx.lineWidth = 2;

  for (let i = 8; i < 128; i += 10) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 128);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(128, i);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createPlayerRig(isPlayer: boolean): PlayerRig {
  const disposables: Array<{dispose: () => void}> = [];
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const jerseyColor = isPlayer ? 0xf8fafc : 0x1e293b;
  const trimColor = isPlayer ? 0x15803d : 0xe11d48;
  const shortsColor = isPlayer ? 0x0f172a : 0x334155;
  const racketAccent = isPlayer ? 0xbef264 : 0xf43f5e;

  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xfdba74,
    roughness: 0.72,
    metalness: 0.0,
  });
  const jerseyMat = new THREE.MeshStandardMaterial({
    color: jerseyColor,
    roughness: 0.78,
    metalness: 0.02,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: trimColor,
    roughness: 0.65,
    metalness: 0.05,
  });
  const shortsMat = new THREE.MeshStandardMaterial({
    color: shortsColor,
    roughness: 0.82,
    metalness: 0.02,
  });
  const shoeMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.55,
    metalness: 0.08,
  });
  const gripMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.9,
    metalness: 0.0,
  });
  const frameMat = new THREE.MeshStandardMaterial({
    color: racketAccent,
    roughness: 0.24,
    metalness: 0.68,
  });
  const stringTex = createStringbedTexture();
  const stringMat = new THREE.MeshStandardMaterial({
    map: stringTex,
    transparent: true,
    alphaTest: 0.2,
    side: THREE.DoubleSide,
    roughness: 0.5,
  });
  disposables.push(
    skinMat,
    jerseyMat,
    trimMat,
    shortsMat,
    shoeMat,
    gripMat,
    frameMat,
    stringTex,
    stringMat
  );

  // 1 & 2. Sneakers (bottom at y = 0)
  const shoeGeo = new THREE.BoxGeometry(0.16, 0.1, 0.28);
  const leftShoe = new THREE.Mesh(shoeGeo, shoeMat);
  leftShoe.position.set(-0.14, 0.05, 0);
  leftShoe.castShadow = true;
  bodyGroup.add(leftShoe);

  const rightShoe = new THREE.Mesh(shoeGeo, shoeMat);
  rightShoe.position.set(0.14, 0.05, 0);
  rightShoe.castShadow = true;
  bodyGroup.add(rightShoe);
  disposables.push(shoeGeo);

  // 3 & 4. Calves / Legs
  const legGeo = new THREE.CylinderGeometry(0.065, 0.055, 0.55, 10);
  const leftLeg = new THREE.Mesh(legGeo, skinMat);
  leftLeg.position.set(-0.14, 0.37, 0);
  leftLeg.castShadow = true;
  bodyGroup.add(leftLeg);

  const rightLeg = new THREE.Mesh(legGeo, skinMat);
  rightLeg.position.set(0.14, 0.37, 0);
  rightLeg.castShadow = true;
  bodyGroup.add(rightLeg);
  disposables.push(legGeo);

  // 5. Shorts / Pelvis
  const shortsGeo = new THREE.CylinderGeometry(0.22, 0.25, 0.34, 14);
  const shorts = new THREE.Mesh(shortsGeo, shortsMat);
  shorts.position.set(0, 0.78, 0);
  shorts.castShadow = true;
  bodyGroup.add(shorts);
  disposables.push(shortsGeo);

  // 6. Jersey Torso + Collar Trim
  const torsoGeo = new THREE.CylinderGeometry(0.24, 0.2, 0.56, 14);
  const torso = new THREE.Mesh(torsoGeo, jerseyMat);
  torso.position.set(0, 1.22, 0);
  torso.castShadow = true;
  bodyGroup.add(torso);

  const stripeGeo = new THREE.CylinderGeometry(0.245, 0.205, 0.12, 14);
  const stripe = new THREE.Mesh(stripeGeo, trimMat);
  stripe.position.set(0, 1.38, 0);
  bodyGroup.add(stripe);
  disposables.push(torsoGeo, stripeGeo);

  // 7. Off-hand balancing arm
  const offArmGeo = new THREE.CylinderGeometry(0.052, 0.045, 0.44, 10);
  const offArm = new THREE.Mesh(offArmGeo, skinMat);
  offArm.position.set(-0.29, 1.25, 0.08);
  offArm.rotation.z = 0.35;
  offArm.rotation.x = -0.35;
  offArm.castShadow = true;
  bodyGroup.add(offArm);
  disposables.push(offArmGeo);

  // 8. Head + Cap/Visor
  const headGeo = new THREE.SphereGeometry(0.17, 16, 16);
  const head = new THREE.Mesh(headGeo, skinMat);
  head.position.set(0, 1.69, 0);
  head.castShadow = true;
  bodyGroup.add(head);

  const capDomeGeo = new THREE.SphereGeometry(
    0.178,
    16,
    12,
    0,
    Math.PI * 2,
    0,
    Math.PI * 0.55
  );
  const capMat = isPlayer ? jerseyMat : shortsMat;
  const capDome = new THREE.Mesh(capDomeGeo, capMat);
  capDome.position.set(0, 1.71, 0);
  bodyGroup.add(capDome);

  const visorGeo = new THREE.BoxGeometry(0.24, 0.03, 0.18);
  const visor = new THREE.Mesh(visorGeo, trimMat);
  visor.position.set(0, 1.73, isPlayer ? -0.16 : 0.16);
  bodyGroup.add(visor);
  disposables.push(headGeo, capDomeGeo, visorGeo);

  // 9. Racket Arm Pivot + Composite 3D Tennis Racket
  const armPivot = new THREE.Group();
  armPivot.position.set(0.28, 1.38, 0);
  bodyGroup.add(armPivot);

  const swingArmGeo = new THREE.CylinderGeometry(0.055, 0.045, 0.46, 10);
  const swingArm = new THREE.Mesh(swingArmGeo, skinMat);
  swingArm.position.set(0.08, -0.14, isPlayer ? -0.14 : 0.14);
  swingArm.rotation.x = isPlayer ? -0.7 : 0.7;
  swingArm.rotation.z = -0.25;
  swingArm.castShadow = true;
  armPivot.add(swingArm);
  disposables.push(swingArmGeo);

  const racketGroup = new THREE.Group();
  racketGroup.position.set(0.18, -0.25, isPlayer ? -0.32 : 0.32);
  racketGroup.rotation.x = isPlayer ? -Math.PI * 0.42 : Math.PI * 0.42;
  armPivot.add(racketGroup);

  const handleGeo = new THREE.CylinderGeometry(0.025, 0.03, 0.24, 10);
  const handle = new THREE.Mesh(handleGeo, gripMat);
  handle.position.y = 0.12;
  racketGroup.add(handle);

  const throatGeo = new THREE.CylinderGeometry(0.018, 0.022, 0.16, 8);
  const throatL = new THREE.Mesh(throatGeo, frameMat);
  throatL.position.set(-0.045, 0.3, 0);
  throatL.rotation.z = 0.28;
  racketGroup.add(throatL);

  const throatR = new THREE.Mesh(throatGeo, frameMat);
  throatR.position.set(0.045, 0.3, 0);
  throatR.rotation.z = -0.28;
  racketGroup.add(throatR);

  const hoopGeo = new THREE.TorusGeometry(0.21, 0.022, 10, 28);
  const hoop = new THREE.Mesh(hoopGeo, frameMat);
  hoop.scale.set(0.84, 1.15, 1);
  hoop.position.y = 0.58;
  hoop.castShadow = true;
  racketGroup.add(hoop);

  const stringsGeo = new THREE.CircleGeometry(0.2, 24);
  const strings = new THREE.Mesh(stringsGeo, stringMat);
  strings.scale.set(0.84, 1.15, 1);
  strings.position.y = 0.58;
  racketGroup.add(strings);
  disposables.push(handleGeo, throatGeo, hoopGeo, stringsGeo);

  // 10. Ground Hit-Window Arc Ring (subtle visual indicator on turf for player)
  const hitRingGeo = new THREE.RingGeometry(1.15, 1.28, 36, 1, 0, Math.PI);
  const hitRingMat = new THREE.MeshBasicMaterial({
    color: 0xbef264,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const hitRing = new THREE.Mesh(hitRingGeo, hitRingMat);
  hitRing.rotation.x = -Math.PI / 2;
  hitRing.position.y = 0.025;
  root.add(hitRing);
  disposables.push(hitRingGeo, hitRingMat);

  return {
    root,
    bodyGroup,
    leftShoe,
    rightShoe,
    armPivot,
    hitRing,
    hitRingMat,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
