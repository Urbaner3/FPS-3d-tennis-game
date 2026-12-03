import React, {useEffect, useRef, useState} from 'react';
import * as THREE from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {tennisAudio} from '../audio/soundEffects';
import {awardPoint, createInitialScore} from '../game/scoring';
import {
  CameraPreset,
  Difficulty,
  GameState,
  HudSnapshot,
  MatchStats,
  MatchTargetGames,
  Participant,
  RallyPhase,
  ScoreState,
} from '../game/types';
import {createBallAndEffects} from '../three/ballAndEffects';
import {
  buildTennisStadium,
  COURT_HALF_L,
  COURT_HALF_W,
  DOUBLES_HALF_W,
  NET_H,
} from '../three/courtBuilder';
import {createPlayerRig} from '../three/playerRig';

interface TennisCanvasProps {
  gameState: GameState;
  difficulty: Difficulty;
  targetGames: MatchTargetGames;
  cameraPreset: CameraPreset;
  matchSeed: number;
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onMatchOver: (finalScore: ScoreState, finalStats: MatchStats) => void;
}

const GRAVITY = 15.2;

// Pre-allocated math helpers for zero GC inside render loop
const _camTargetPos = new THREE.Vector3();
const _camTargetLook = new THREE.Vector3();
const _camCurrentLook = new THREE.Vector3(0, 0.5, -2);

interface BallState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  lastHitter: Participant;
  bouncesOnSide: number;
  isServeShot: boolean;
  sweetTrail: boolean;
}

interface PlayerEntity {
  x: number;
  z: number;
  vx: number;
  swingTimer: number;
  swingSide: 'forehand' | 'backhand';
  swingCooldown: number;
  hitBufferTimer: number;
  hitUsedInSwing: boolean;
  stridePhase: number;
}

const DIFFICULTY_PARAMS: Record<
  Difficulty,
  {aiSpeed: number; aiReactionDelay: number; aiBaseSpeedFactor: number; aiErrorChance: number}
> = {
  easy: {
    aiSpeed: 4.5,
    aiReactionDelay: 0.16,
    aiBaseSpeedFactor: 0.88,
    aiErrorChance: 0.14,
  },
  normal: {
    aiSpeed: 6.1,
    aiReactionDelay: 0.08,
    aiBaseSpeedFactor: 1.0,
    aiErrorChance: 0.06,
  },
  hard: {
    aiSpeed: 7.7,
    aiReactionDelay: 0.02,
    aiBaseSpeedFactor: 1.12,
    aiErrorChance: 0.02,
  },
};

function solveBallisticShot(
  fromX: number,
  fromY: number,
  fromZ: number,
  targetX: number,
  targetZ: number,
  baseFlightTime: number
): {vx: number; vy: number; vz: number} {
  let T = baseFlightTime;
  for (let attempt = 0; attempt < 6; attempt++) {
    const vx = (targetX - fromX) / T;
    const vz = (targetZ - fromZ) / T;
    const vy = (-fromY + 0.5 * GRAVITY * T * T) / T;
    const tNet = -fromZ / vz;
    if (tNet > 0 && tNet < T) {
      const yNet = fromY + vy * tNet - 0.5 * GRAVITY * tNet * tNet;
      if (yNet >= NET_H + 0.24) {
        return {vx, vy, vz};
      }
      T += 0.06;
    } else {
      return {vx, vy, vz};
    }
  }
  const vx = (targetX - fromX) / T;
  const vz = (targetZ - fromZ) / T;
  const vy = (-fromY + 0.5 * GRAVITY * T * T) / T;
  return {vx, vy, vz};
}

function predictFirstBounce(ball: BallState): {x: number; z: number} | null {
  if (ball.bouncesOnSide > 0) return null;
  let x = ball.x;
  let y = ball.y;
  let z = ball.z;
  let vy = ball.vy;
  const dt = 1 / 120;
  for (let i = 0; i < 240; i++) {
    x += ball.vx * dt;
    z += ball.vz * dt;
    vy -= GRAVITY * dt;
    y += vy * dt;
    if (y <= 0) {
      return {x, z};
    }
  }
  return null;
}

export const TennisCanvas: React.FC<TennisCanvasProps> = ({
  gameState,
  difficulty,
  targetGames,
  cameraPreset,
  matchSeed,
  onHudUpdate,
  onMatchOver,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglError, setWebglError] = useState(false);

  const gameStateRef = useRef<GameState>(gameState);
  const difficultyRef = useRef<Difficulty>(difficulty);
  const targetGamesRef = useRef<MatchTargetGames>(targetGames);
  const cameraPresetRef = useRef<CameraPreset>(cameraPreset);
  const onHudUpdateRef = useRef(onHudUpdate);
  const onMatchOverRef = useRef(onMatchOver);

  gameStateRef.current = gameState;
  difficultyRef.current = difficulty;
  targetGamesRef.current = targetGames;
  cameraPresetRef.current = cameraPreset;
  onHudUpdateRef.current = onHudUpdate;
  onMatchOverRef.current = onMatchOver;

  const keysRef = useRef<{left: boolean; right: boolean}>({left: false, right: false});

  const simRef = useRef<{
    score: ScoreState;
    stats: MatchStats;
    phase: RallyPhase;
    phaseTimer: number;
    calloutText: string;
    calloutTimer: number;
    calloutAccent: 'lime' | 'white' | 'amber' | 'rose';
    player: PlayerEntity;
    ai: PlayerEntity;
    aiTargetX: number;
    aiReactionTimer: number;
    ball: BallState;
    netFlash: number;
    spawnRipple?: (x: number, z: number, colorHex: number) => void;
    spawnSparks?: (x: number, y: number, z: number, sweet: boolean) => void;
  } | null>(null);

  const setupServePositions = (sim: NonNullable<typeof simRef.current>) => {
    const totalPointsInGame = sim.score.playerPoints + sim.score.aiPoints;
    const isDeuceSide = totalPointsInGame % 2 === 0;
    const playerServeX = isDeuceSide ? 1.85 : -1.85;
    const aiServeX = isDeuceSide ? -1.85 : 1.85;

    sim.player.vx = 0;
    sim.player.swingTimer = 0;
    sim.player.swingCooldown = 0;
    sim.player.hitBufferTimer = 0;
    sim.player.hitUsedInSwing = false;

    sim.ai.vx = 0;
    sim.ai.swingTimer = 0;
    sim.ai.swingCooldown = 0;
    sim.ai.hitUsedInSwing = false;
    sim.aiReactionTimer = 0;

    if (sim.score.server === 'player') {
      sim.phase = 'PLAYER_SERVE';
      sim.player.x = playerServeX;
      sim.player.z = COURT_HALF_L + 0.25;
      sim.ai.x = isDeuceSide ? -2.1 : 2.1;
      sim.ai.z = -(COURT_HALF_L + 0.1);
      sim.aiTargetX = sim.ai.x;
      sim.ball = {
        x: sim.player.x + (isDeuceSide ? -0.25 : 0.25),
        y: 0.95,
        z: sim.player.z - 0.18,
        vx: 0,
        vy: 0,
        vz: 0,
        lastHitter: 'player',
        bouncesOnSide: 0,
        isServeShot: true,
        sweetTrail: false,
      };
    } else {
      sim.phase = 'AI_SERVE';
      sim.phaseTimer = 0.8;
      sim.ai.x = aiServeX;
      sim.ai.z = -(COURT_HALF_L + 0.25);
      sim.aiTargetX = aiServeX;
      sim.player.x = isDeuceSide ? 2.1 : -2.1;
      sim.player.z = COURT_HALF_L + 0.05;
      sim.ball = {
        x: sim.ai.x - 0.28,
        y: 0.95,
        z: sim.ai.z + 0.18,
        vx: 0,
        vy: 0,
        vz: 0,
        lastHitter: 'ai',
        bouncesOnSide: 0,
        isServeShot: true,
        sweetTrail: false,
      };
    }
    sim.stats.currentRally = 0;
  };

  const resetMatch = () => {
    const initialScore = createInitialScore('player');
    const prevHandlers = simRef.current;
    const fresh: NonNullable<typeof simRef.current> = {
      score: initialScore,
      stats: {
        playerTotalPoints: 0,
        aiTotalPoints: 0,
        sweetHits: 0,
        aces: 0,
        longestRally: 0,
        currentRally: 0,
      },
      phase: 'PLAYER_SERVE',
      phaseTimer: 0,
      calloutText: '準備發球',
      calloutTimer: 1.4,
      calloutAccent: 'white',
      player: {
        x: 1.85,
        z: COURT_HALF_L + 0.25,
        vx: 0,
        swingTimer: 0,
        swingSide: 'forehand',
        swingCooldown: 0,
        hitBufferTimer: 0,
        hitUsedInSwing: false,
        stridePhase: 0,
      },
      ai: {
        x: -2.1,
        z: -(COURT_HALF_L + 0.1),
        vx: 0,
        swingTimer: 0,
        swingSide: 'forehand',
        swingCooldown: 0,
        hitBufferTimer: 0,
        hitUsedInSwing: false,
        stridePhase: 0,
      },
      aiTargetX: -2.1,
      aiReactionTimer: 0,
      ball: {
        x: 1.6,
        y: 0.95,
        z: COURT_HALF_L,
        vx: 0,
        vy: 0,
        vz: 0,
        lastHitter: 'player',
        bouncesOnSide: 0,
        isServeShot: true,
        sweetTrail: false,
      },
      netFlash: 0,
      spawnRipple: prevHandlers?.spawnRipple,
      spawnSparks: prevHandlers?.spawnSparks,
    };
    setupServePositions(fresh);
    simRef.current = fresh;
    onHudUpdateRef.current({
      score: fresh.score,
      phase: fresh.phase,
      stats: {...fresh.stats},
      calloutText: fresh.calloutText,
      calloutAccent: fresh.calloutAccent,
      calloutVisible: true,
      inHitWindow: false,
    });
  };

  useEffect(() => {
    resetMatch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchSeed]);

  // Keyboard listeners: strictly Left, Right, Spacebar
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft') {
        e.preventDefault();
        keysRef.current.left = true;
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        keysRef.current.right = true;
      } else if (e.code === 'Space') {
        e.preventDefault();
        if (e.repeat) return;
        if (gameStateRef.current !== 'PLAYING') return;
        const sim = simRef.current;
        if (!sim) return;

        if (sim.phase === 'PLAYER_SERVE') {
          const isDeuceSide = (sim.score.playerPoints + sim.score.aiPoints) % 2 === 0;
          let targetX = isDeuceSide ? -2.25 : 2.25;
          if (keysRef.current.left) targetX -= 1.05;
          if (keysRef.current.right) targetX += 1.05;
          targetX = Math.max(-3.75, Math.min(3.75, targetX));
          const targetZ = -(4.2 + Math.random() * 1.4);

          sim.ball.x = sim.player.x + (sim.player.x >= 0 ? -0.15 : 0.15);
          sim.ball.y = 1.95;
          sim.ball.z = sim.player.z - 0.35;
          const shot = solveBallisticShot(
            sim.ball.x,
            sim.ball.y,
            sim.ball.z,
            targetX,
            targetZ,
            0.66
          );
          sim.ball.vx = shot.vx;
          sim.ball.vy = shot.vy;
          sim.ball.vz = shot.vz;
          sim.ball.lastHitter = 'player';
          sim.ball.bouncesOnSide = 0;
          sim.ball.isServeShot = true;
          sim.ball.sweetTrail = true;

          sim.player.swingTimer = 0.24;
          sim.player.swingSide = 'forehand';
          sim.player.hitUsedInSwing = true;
          sim.phase = 'RALLY';
          sim.stats.currentRally = 1;
          sim.calloutText = '發球!';
          sim.calloutTimer = 0.65;
          sim.calloutAccent = 'lime';

          tennisAudio.playHit(true);
          sim.spawnSparks?.(sim.ball.x, sim.ball.y, sim.ball.z, true);
        } else if (sim.phase === 'RALLY') {
          if (sim.player.swingCooldown <= 0) {
            sim.player.swingTimer = 0.24;
            sim.player.swingCooldown = 0.26;
            sim.player.hitBufferTimer = 0.13;
            sim.player.hitUsedInSwing = false;
            sim.player.swingSide = sim.ball.x >= sim.player.x ? 'forehand' : 'backhand';
            if (sim.ball.z < 7.2 || sim.ball.vz <= 0) {
              tennisAudio.playSwingMiss();
            }
          }
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft') keysRef.current.left = false;
      else if (e.code === 'ArrowRight') keysRef.current.right = false;
    };

    const handleBlur = () => {
      keysRef.current.left = false;
      keysRef.current.right = false;
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, []);

  // Three.js Scene & Simulation Lifecycle (mounted once)
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // 1. Software WebGL probe
    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';

    const initialW = container.clientWidth || 960;
    const initialH = container.clientHeight || 620;
    renderer.setSize(initialW, initialH, false);
    container.appendChild(renderer.domElement);

    const onContextLost = (ev: Event) => {
      ev.preventDefault();
      setWebglError(true);
    };
    const onContextRestored = () => {
      setWebglError(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    // 2. Scene, Fog & Studio Environment Reflection
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x071d15);
    scene.fog = new THREE.FogExp2(0x071d15, 0.014);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTexture;
    pmremGenerator.dispose();

    // 3. Camera
    const camera = new THREE.PerspectiveCamera(46, initialW / initialH, 0.1, 160);
    camera.position.set(0, 7.2, 18.8);
    camera.lookAt(_camCurrentLook);

    // 4. Three-point Outdoor Stadium Lighting Rig
    const hemiLight = new THREE.HemisphereLight(0xbae6fd, 0x0b3b28, 0.72);
    hemiLight.position.set(0, 30, 0);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfffbeb, 1.85);
    sunLight.position.set(14, 24, 16);
    sunLight.castShadow = !isSoftwareGl;
    sunLight.shadow.mapSize.width = 2048;
    sunLight.shadow.mapSize.height = 2048;
    sunLight.shadow.camera.near = 2;
    sunLight.shadow.camera.far = 65;
    sunLight.shadow.camera.left = -16;
    sunLight.shadow.camera.right = 16;
    sunLight.shadow.camera.top = 18;
    sunLight.shadow.camera.bottom = -18;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.02;
    scene.add(sunLight);

    const rimLight = new THREE.DirectionalLight(0xcffafe, 0.55);
    rimLight.position.set(-12, 14, -18);
    scene.add(rimLight);

    // 5. Build 3D Assets
    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
    const stadium = buildTennisStadium(maxAnisotropy);
    scene.add(stadium.group);

    const playerRig = createPlayerRig(true);
    scene.add(playerRig.root);

    const aiRig = createPlayerRig(false);
    aiRig.root.rotation.y = Math.PI;
    scene.add(aiRig.root);

    const ballVisuals = createBallAndEffects();
    scene.add(ballVisuals.group);

    if (simRef.current) {
      simRef.current.spawnRipple = ballVisuals.spawnBounceRipple;
      simRef.current.spawnSparks = ballVisuals.spawnImpactSparks;
    }

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Resize handling
    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w <= 0 || h <= 0) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);
    window.addEventListener('resize', handleResize);

    // Point resolution helper
    const finishPoint = (
      sim: NonNullable<typeof simRef.current>,
      winner: Participant,
      reasonLabel: string,
      accent: 'lime' | 'white' | 'amber' | 'rose'
    ) => {
      if (sim.phase === 'POINT_ENDED') return;
      sim.phase = 'POINT_ENDED';
      sim.phaseTimer = 1.25;

      if (winner === 'player') sim.stats.playerTotalPoints += 1;
      else sim.stats.aiTotalPoints += 1;

      if (sim.stats.currentRally === 1 && sim.ball.isServeShot && winner === sim.ball.lastHitter) {
        sim.stats.aces += 1;
        reasonLabel = 'ACE!';
      }

      if (sim.stats.currentRally > sim.stats.longestRally) {
        sim.stats.longestRally = sim.stats.currentRally;
      }

      const {nextScore, gameWonBy, matchWonBy} = awardPoint(
        sim.score,
        winner,
        targetGamesRef.current
      );
      sim.score = nextScore;

      if (matchWonBy) {
        sim.calloutText = matchWonBy === 'player' ? '贏得比賽!' : '比賽結束';
        sim.calloutAccent = matchWonBy === 'player' ? 'lime' : 'rose';
        sim.calloutTimer = 2.0;
        tennisAudio.playGameWon(matchWonBy === 'player');
      } else if (gameWonBy) {
        sim.calloutText = gameWonBy === 'player' ? '拿下此局!' : '對手保發';
        sim.calloutAccent = gameWonBy === 'player' ? 'lime' : 'amber';
        sim.calloutTimer = 1.4;
        sim.phaseTimer = 1.45;
        tennisAudio.playGameWon(gameWonBy === 'player');
      } else {
        sim.calloutText = reasonLabel || nextScore.lastCallout;
        sim.calloutAccent = accent;
        sim.calloutTimer = 1.2;
        tennisAudio.playPoint(winner === 'player');
      }

      onHudUpdateRef.current({
        score: sim.score,
        phase: sim.phase,
        stats: {...sim.stats},
        calloutText: sim.calloutText,
        calloutAccent: sim.calloutAccent,
        calloutVisible: true,
        inHitWindow: false,
      });

      if (matchWonBy) {
        window.setTimeout(() => {
          onMatchOverRef.current(sim.score, {...sim.stats});
        }, 700);
      }
    };

    const stepSimulation = (dt: number) => {
      const sim = simRef.current;
      if (!sim) return;

      sim.spawnRipple = ballVisuals.spawnBounceRipple;
      sim.spawnSparks = ballVisuals.spawnImpactSparks;

      if (sim.calloutTimer > 0) sim.calloutTimer = Math.max(0, sim.calloutTimer - dt);
      if (sim.netFlash > 0) sim.netFlash = Math.max(0, sim.netFlash - dt * 3);

      if (sim.player.swingTimer > 0) sim.player.swingTimer = Math.max(0, sim.player.swingTimer - dt);
      if (sim.player.swingCooldown > 0)
        sim.player.swingCooldown = Math.max(0, sim.player.swingCooldown - dt);
      if (sim.player.hitBufferTimer > 0)
        sim.player.hitBufferTimer = Math.max(0, sim.player.hitBufferTimer - dt);
      if (sim.ai.swingTimer > 0) sim.ai.swingTimer = Math.max(0, sim.ai.swingTimer - dt);
      if (sim.ai.swingCooldown > 0) sim.ai.swingCooldown = Math.max(0, sim.ai.swingCooldown - dt);

      const moveDir = (keysRef.current.right ? 1 : 0) - (keysRef.current.left ? 1 : 0);
      const playerSpeed = 8.4;
      sim.player.vx = moveDir * playerSpeed;

      if (sim.phase === 'PLAYER_SERVE') {
        const isDeuceSide = (sim.score.playerPoints + sim.score.aiPoints) % 2 === 0;
        const minX = isDeuceSide ? 0.35 : -3.95;
        const maxX = isDeuceSide ? 3.95 : -0.35;
        sim.player.x = Math.max(minX, Math.min(maxX, sim.player.x + sim.player.vx * dt));
        sim.ball.x = sim.player.x + (isDeuceSide ? -0.25 : 0.25);
        sim.ball.z = sim.player.z - 0.18;
        sim.ball.y = 0.92 + Math.sin(performance.now() * 0.005) * 0.06;
        return;
      }

      if (sim.phase === 'POINT_ENDED') {
        sim.ball.x += sim.ball.vx * dt;
        sim.ball.z += sim.ball.vz * dt;
        sim.ball.vy -= GRAVITY * dt;
        sim.ball.y += sim.ball.vy * dt;
        if (sim.ball.y <= 0.12) {
          sim.ball.y = 0.12;
          sim.ball.vy = Math.abs(sim.ball.vy) * 0.55;
          sim.ball.vx *= 0.8;
          sim.ball.vz *= 0.8;
        }
        sim.phaseTimer -= dt;
        if (sim.phaseTimer <= 0 && !sim.score.winner) {
          setupServePositions(sim);
        }
        return;
      }

      sim.player.x = Math.max(-5.25, Math.min(5.25, sim.player.x + sim.player.vx * dt));

      if (sim.phase === 'AI_SERVE') {
        sim.phaseTimer -= dt;
        sim.ball.y = 0.95 + Math.sin(performance.now() * 0.006) * 0.06;
        if (sim.phaseTimer <= 0) {
          const isDeuceSide = (sim.score.playerPoints + sim.score.aiPoints) % 2 === 0;
          const targetX = isDeuceSide
            ? 1.5 + Math.random() * 1.8
            : -(1.5 + Math.random() * 1.8);
          const targetZ = 3.6 + Math.random() * 2.0;
          const diffCfg = DIFFICULTY_PARAMS[difficultyRef.current];
          const flightTime = 0.72 / diffCfg.aiBaseSpeedFactor;

          sim.ball.x = sim.ai.x;
          sim.ball.y = 1.95;
          sim.ball.z = sim.ai.z + 0.35;
          const shot = solveBallisticShot(
            sim.ball.x,
            sim.ball.y,
            sim.ball.z,
            targetX,
            targetZ,
            flightTime
          );
          sim.ball.vx = shot.vx;
          sim.ball.vy = shot.vy;
          sim.ball.vz = shot.vz;
          sim.ball.lastHitter = 'ai';
          sim.ball.bouncesOnSide = 0;
          sim.ball.isServeShot = true;
          sim.ball.sweetTrail = false;

          sim.ai.swingTimer = 0.24;
          sim.ai.swingSide = 'forehand';
          sim.phase = 'RALLY';
          sim.stats.currentRally = 1;
          tennisAudio.playHit(false);
        }
        return;
      }

      // RALLY PHASE
      const diffCfg = DIFFICULTY_PARAMS[difficultyRef.current];
      const prevZ = sim.ball.z;
      sim.ball.x += sim.ball.vx * dt;
      sim.ball.z += sim.ball.vz * dt;
      sim.ball.vy -= GRAVITY * dt;
      sim.ball.y += sim.ball.vy * dt;

      // Net crossing check (z = 0)
      if ((prevZ > 0 && sim.ball.z <= 0) || (prevZ < 0 && sim.ball.z >= 0)) {
        if (sim.ball.y < NET_H - 0.05 && Math.abs(sim.ball.x) <= DOUBLES_HALF_W + 0.3) {
          sim.ball.z = prevZ > 0 ? 0.16 : -0.16;
          sim.ball.vz *= -0.22;
          sim.ball.vx *= 0.3;
          sim.ball.vy = 1.2;
          sim.netFlash = 1;
          tennisAudio.playNetTap();
          const pointWinner: Participant = sim.ball.lastHitter === 'player' ? 'ai' : 'player';
          finishPoint(sim, pointWinner, '掛網失分', pointWinner === 'player' ? 'lime' : 'rose');
          return;
        }
        sim.ball.bouncesOnSide = 0;
      }

      // Ground bounce check (y <= 0.12)
      if (sim.ball.y <= 0.12) {
        sim.ball.y = 0.12;
        sim.ball.vy = Math.abs(sim.ball.vy) * 0.74;
        sim.ball.vx *= 0.85;
        sim.ball.vz *= 0.79;
        sim.ball.bouncesOnSide += 1;
        tennisAudio.playBounce();

        ballVisuals.spawnBounceRipple(
          sim.ball.x,
          sim.ball.z,
          sim.ball.bouncesOnSide === 1 ? 0xf8fafc : 0xfb7185
        );

        if (sim.ball.bouncesOnSide === 1) {
          const inBoundsX = Math.abs(sim.ball.x) <= COURT_HALF_W + 0.08;
          const inBoundsZ = Math.abs(sim.ball.z) <= COURT_HALF_L + 0.08;
          if (!inBoundsX || !inBoundsZ) {
            const pointWinner: Participant = sim.ball.lastHitter === 'player' ? 'ai' : 'player';
            finishPoint(sim, pointWinner, 'OUT 界外!', pointWinner === 'player' ? 'lime' : 'rose');
            return;
          }
        } else if (sim.ball.bouncesOnSide >= 2) {
          const pointWinner = sim.ball.lastHitter;
          finishPoint(
            sim,
            pointWinner,
            pointWinner === 'player' ? '漂亮得分!' : '對手得分',
            pointWinner === 'player' ? 'lime' : 'amber'
          );
          return;
        }
      }

      // Out-of-apron safety boundary
      if (sim.ball.z > COURT_HALF_L + 5.2 || sim.ball.z < -(COURT_HALF_L + 5.2)) {
        if (sim.ball.bouncesOnSide >= 1) {
          const pointWinner = sim.ball.lastHitter;
          finishPoint(
            sim,
            pointWinner,
            pointWinner === 'player' ? '致勝球!' : '漏接失分',
            pointWinner === 'player' ? 'lime' : 'amber'
          );
        } else {
          const pointWinner: Participant = sim.ball.lastHitter === 'player' ? 'ai' : 'player';
          finishPoint(sim, pointWinner, 'OUT 出界!', pointWinner === 'player' ? 'lime' : 'rose');
        }
        return;
      }

      // Player hit check
      if (
        sim.ball.vz > 0 &&
        sim.ball.lastHitter === 'ai' &&
        (sim.player.hitBufferTimer > 0 || (sim.player.swingTimer > 0.08 && !sim.player.hitUsedInSwing))
      ) {
        const dx = Math.abs(sim.ball.x - sim.player.x);
        const inDepth = sim.ball.z >= 7.8 && sim.ball.z <= COURT_HALF_L + 2.4;
        const inHeight = sim.ball.y <= 2.55;

        if (dx <= 1.72 && inDepth && inHeight) {
          sim.player.hitUsedInSwing = true;
          sim.player.hitBufferTimer = 0;

          const sweetSpot =
            dx <= 1.05 && sim.ball.z >= 9.6 && sim.ball.z <= COURT_HALF_L + 1.15;

          let targetX = 0;
          if (keysRef.current.left && !keysRef.current.right) {
            targetX = -2.95 - Math.random() * 0.75;
          } else if (keysRef.current.right && !keysRef.current.left) {
            targetX = 2.95 + Math.random() * 0.75;
          } else {
            targetX = sim.ai.x >= 0 ? -1.85 - Math.random() * 1.1 : 1.85 + Math.random() * 1.1;
          }
          targetX = Math.max(-3.75, Math.min(3.75, targetX));

          const targetZ = sweetSpot
            ? -(8.6 + Math.random() * 2.1)
            : -(6.4 + Math.random() * 2.6);

          const rallySpeedBoost = Math.min(0.14, sim.stats.currentRally * 0.012);
          const baseFlight = (sweetSpot ? 0.62 : 0.74) - rallySpeedBoost;
          const shot = solveBallisticShot(
            sim.ball.x,
            Math.max(0.45, sim.ball.y),
            sim.ball.z,
            targetX,
            targetZ,
            Math.max(0.48, baseFlight)
          );

          sim.ball.vx = shot.vx;
          sim.ball.vy = shot.vy;
          sim.ball.vz = shot.vz;
          sim.ball.lastHitter = 'player';
          sim.ball.bouncesOnSide = 0;
          sim.ball.isServeShot = false;
          sim.ball.sweetTrail = sweetSpot;
          sim.stats.currentRally += 1;

          if (sweetSpot) {
            sim.stats.sweetHits += 1;
            sim.calloutText = '完美擊球!';
            sim.calloutAccent = 'lime';
            sim.calloutTimer = 0.65;
          }

          tennisAudio.playHit(sweetSpot);
          ballVisuals.spawnImpactSparks(sim.ball.x, sim.ball.y, sim.ball.z, sweetSpot);
        }
      }

      // AI tracking & return
      if (sim.ball.vz < 0 && sim.ball.lastHitter === 'player') {
        sim.aiReactionTimer += dt;
        if (sim.aiReactionTimer >= diffCfg.aiReactionDelay) {
          const timeToAi = Math.max(0.05, (sim.ai.z - sim.ball.z) / sim.ball.vz);
          const predictedX = sim.ball.x + sim.ball.vx * Math.min(timeToAi, 1.2);
          sim.aiTargetX = Math.max(-4.5, Math.min(4.5, predictedX));
        }
      } else {
        sim.aiReactionTimer = 0;
        sim.aiTargetX = 0;
      }

      const aiDiffX = sim.aiTargetX - sim.ai.x;
      const aiMaxStep = diffCfg.aiSpeed * dt;
      if (Math.abs(aiDiffX) > 0.06) {
        const move = Math.sign(aiDiffX) * Math.min(Math.abs(aiDiffX), aiMaxStep);
        sim.ai.vx = move / Math.max(dt, 0.001);
        sim.ai.x += move;
      } else {
        sim.ai.vx = 0;
      }

      if (
        sim.ball.vz < 0 &&
        sim.ball.lastHitter === 'player' &&
        sim.ai.swingCooldown <= 0 &&
        sim.ball.z <= -(COURT_HALF_L - 3.0) &&
        sim.ball.z >= -(COURT_HALF_L + 2.2) &&
        sim.ball.y <= 2.4
      ) {
        const dx = Math.abs(sim.ball.x - sim.ai.x);
        if (dx <= 1.48) {
          sim.ai.swingTimer = 0.24;
          sim.ai.swingCooldown = 0.35;
          sim.ai.swingSide = sim.ball.x <= sim.ai.x ? 'forehand' : 'backhand';

          const stretched = dx > 1.25;
          const willMissOut =
            Math.random() < (stretched ? diffCfg.aiErrorChance * 1.8 : diffCfg.aiErrorChance);

          let targetX =
            sim.player.x >= 0
              ? -(1.4 + Math.random() * 2.2)
              : 1.4 + Math.random() * 2.2;
          if (Math.random() < 0.25) {
            targetX = (Math.random() - 0.5) * 3.0;
          }
          let targetZ = 7.2 + Math.random() * 3.2;

          if (willMissOut) {
            targetX = Math.sign(targetX || 1) * (COURT_HALF_W + 0.65);
            targetZ = COURT_HALF_L - 1.5;
          }

          const rallyBoost = Math.min(0.12, sim.stats.currentRally * 0.01);
          const flightTime = Math.max(0.54, 0.84 / diffCfg.aiBaseSpeedFactor - rallyBoost);
          const shot = solveBallisticShot(
            sim.ball.x,
            Math.max(0.45, sim.ball.y),
            sim.ball.z,
            targetX,
            targetZ,
            flightTime
          );

          sim.ball.vx = shot.vx;
          sim.ball.vy = shot.vy;
          sim.ball.vz = shot.vz;
          sim.ball.lastHitter = 'ai';
          sim.ball.bouncesOnSide = 0;
          sim.ball.isServeShot = false;
          sim.ball.sweetTrail = false;
          sim.stats.currentRally += 1;

          tennisAudio.playHit(false);
          ballVisuals.spawnImpactSparks(sim.ball.x, sim.ball.y, sim.ball.z, false);
        }
      }
    };

    const syncThreeScene = (dt: number) => {
      const sim = simRef.current;
      if (!sim) return;

      // Update player & AI 3D transforms + animations
      const updateRig = (
        rig: ReturnType<typeof createPlayerRig>,
        entity: PlayerEntity,
        isPlayer: boolean,
        inHitWindow: boolean
      ) => {
        rig.root.position.set(entity.x, 0, entity.z);

        // Stride & subtle torso tilt while running
        const speedAbs = Math.abs(entity.vx);
        if (speedAbs > 0.2) {
          entity.stridePhase += dt * speedAbs * 2.1;
          rig.leftShoe.position.z = Math.sin(entity.stridePhase) * 0.16;
          rig.rightShoe.position.z = -Math.sin(entity.stridePhase) * 0.16;
          rig.bodyGroup.position.y = Math.abs(Math.sin(entity.stridePhase)) * 0.05;
        } else {
          rig.leftShoe.position.z = THREE.MathUtils.damp(rig.leftShoe.position.z, 0, 12, dt);
          rig.rightShoe.position.z = THREE.MathUtils.damp(rig.rightShoe.position.z, 0, 12, dt);
          rig.bodyGroup.position.y = THREE.MathUtils.damp(rig.bodyGroup.position.y, 0, 12, dt);
        }

        const tiltSign = isPlayer ? -1 : 1;
        rig.bodyGroup.rotation.z = THREE.MathUtils.damp(
          rig.bodyGroup.rotation.z,
          (entity.vx / 8.4) * 0.14 * tiltSign,
          10,
          dt
        );

        // Racket arm swing
        if (entity.swingTimer > 0) {
          const prog = 1 - entity.swingTimer / 0.24;
          const sideSign = entity.swingSide === 'forehand' ? 1 : -1;
          rig.armPivot.rotation.y = sideSign * (-0.9 + prog * 2.1);
          rig.armPivot.rotation.x = -0.35 + Math.sin(prog * Math.PI) * 0.65;
        } else {
          rig.armPivot.rotation.y = THREE.MathUtils.damp(rig.armPivot.rotation.y, 0.15, 14, dt);
          rig.armPivot.rotation.x = THREE.MathUtils.damp(rig.armPivot.rotation.x, 0.1, 14, dt);
        }

        if (isPlayer) {
          rig.hitRingMat.opacity = THREE.MathUtils.damp(
            rig.hitRingMat.opacity,
            inHitWindow ? 0.85 : 0,
            16,
            dt
          );
        }
      };

      const inHitWindow =
        sim.phase === 'RALLY' &&
        sim.ball.vz > 0 &&
        sim.ball.lastHitter === 'ai' &&
        Math.abs(sim.ball.x - sim.player.x) <= 1.72 &&
        sim.ball.z >= 7.8 &&
        sim.ball.z <= COURT_HALF_L + 2.4;

      updateRig(playerRig, sim.player, true, inHitWindow);
      updateRig(aiRig, sim.ai, false, false);

      // Update ball mesh, spin, and contact shadow
      ballVisuals.ballMesh.position.set(sim.ball.x, sim.ball.y, sim.ball.z);
      ballVisuals.ballMesh.rotation.x += sim.ball.vz * dt * 1.4;
      ballVisuals.ballMesh.rotation.z -= sim.ball.vx * dt * 1.4;

      ballVisuals.ballShadow.position.set(sim.ball.x, 0.016, sim.ball.z);
      const shadowScale = Math.max(0.42, 1.0 - sim.ball.y * 0.11);
      ballVisuals.ballShadow.scale.setScalar(shadowScale);

      // Update predicted landing ring
      if (sim.phase === 'RALLY' && sim.ball.vz > 0 && sim.ball.lastHitter === 'ai') {
        const bounce = predictFirstBounce(sim.ball);
        if (bounce && Math.abs(bounce.x) <= COURT_HALF_W + 0.5 && bounce.z > 0) {
          ballVisuals.landingMarker.position.set(bounce.x, 0.022, bounce.z);
          ballVisuals.landingMarkerMat.opacity = 0.72;
        } else {
          ballVisuals.landingMarkerMat.opacity = 0;
        }
      } else {
        ballVisuals.landingMarkerMat.opacity = 0;
      }

      // Net cord hit flash
      stadium.netTapeMat.emissive.setHex(sim.netFlash > 0 ? 0xfb7185 : 0x000000);
      stadium.netTapeMat.emissiveIntensity = sim.netFlash * 0.65;

      // Trail & pooled effects
      ballVisuals.updateTrail(
        sim.ball.x,
        sim.ball.y,
        sim.ball.z,
        sim.phase === 'RALLY' && sim.ball.sweetTrail,
        dt
      );
      ballVisuals.updateEffects(dt);

      // Smooth damped camera presets
      const preset = cameraPresetRef.current;
      const followX = sim.player.x * 0.28;
      if (preset === 'broadcast') {
        _camTargetPos.set(followX, 7.2, 18.8);
        _camTargetLook.set(followX * 0.35, 0.5, -2.2);
      } else if (preset === 'low') {
        _camTargetPos.set(followX * 1.25, 4.1, 16.5);
        _camTargetLook.set(followX * 0.4, 0.9, -3.8);
      } else {
        _camTargetPos.set(followX * 0.15, 16.8, 15.2);
        _camTargetLook.set(0, 0, -0.8);
      }

      camera.position.x = THREE.MathUtils.damp(camera.position.x, _camTargetPos.x, 6, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, _camTargetPos.y, 6, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, _camTargetPos.z, 6, dt);
      _camCurrentLook.x = THREE.MathUtils.damp(_camCurrentLook.x, _camTargetLook.x, 6, dt);
      _camCurrentLook.y = THREE.MathUtils.damp(_camCurrentLook.y, _camTargetLook.y, 6, dt);
      _camCurrentLook.z = THREE.MathUtils.damp(_camCurrentLook.z, _camTargetLook.z, 6, dt);
      camera.lookAt(_camCurrentLook);
    };

    // Main render loop with Software-WebGL pacing
    let frameId = 0;
    let disposed = false;
    const clock = new THREE.Clock();
    let hudSyncAcc = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const rawDt = clock.getDelta();
      const dt = Math.min(0.04, Math.max(0.001, rawDt));

      if (gameStateRef.current === 'PLAYING') {
        stepSimulation(dt);
        hudSyncAcc += dt;
        if (hudSyncAcc >= 0.08 && simRef.current) {
          hudSyncAcc = 0;
          const sim = simRef.current;
          const inHitWindow =
            sim.phase === 'RALLY' &&
            sim.ball.vz > 0 &&
            sim.ball.lastHitter === 'ai' &&
            Math.abs(sim.ball.x - sim.player.x) <= 1.72 &&
            sim.ball.z >= 7.8 &&
            sim.ball.z <= COURT_HALF_L + 2.4;

          onHudUpdateRef.current({
            score: sim.score,
            phase: sim.phase,
            stats: {...sim.stats},
            calloutText: sim.calloutText,
            calloutAccent: sim.calloutAccent,
            calloutVisible: sim.calloutTimer > 0,
            inHitWindow,
          });
        }
      }

      syncThreeScene(dt);
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      stadium.dispose();
      playerRig.dispose();
      aiRig.dispose();
      ballVisuals.dispose();
      envTexture.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (webglError) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center bg-[#09241B] rounded-xl border border-white/12 p-6 text-center">
        <p className="font-display text-lg font-bold text-white mb-1">
          3D 渲染環境暫時無法使用
        </p>
        <p className="text-sm text-[#94A3B8]">
          請確認瀏覽器已啟用 WebGL 或重新整理頁面再試一次。
        </p>
      </div>
    );
  }

  return (
    <div
      ref={mountRef}
      className="w-full h-full rounded-xl overflow-hidden border border-white/12 shadow-[0_24px_60px_rgba(0,0,0,0.55)] bg-[#071D15]"
    />
  );
};
