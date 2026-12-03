import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GAME_WORLD, SOLFEGE_SCALE } from '../config/constants';
import { GameSimState, GateEntity, getNextUpcomingGate } from '../game/rules';
import { createProceduralTextures, ProceduralTextureSet } from './textures';

export interface SceneHooks {
  getSimState: () => GameSimState;
  stepSimulation: (dt: number) => void;
  onFrameRendered?: (canvas: HTMLCanvasElement) => void;
}

interface ParticleState {
  active: boolean;
  life: number;
  maxLife: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  scale: number;
  r: number;
  g: number;
  b: number;
}

interface GateMeshBundle {
  group: THREE.Group;
  lowerWall: THREE.Mesh;
  upperWall: THREE.Mesh;
  ringMesh: THREE.Mesh;
  ringMaterial: THREE.MeshStandardMaterial;
  labelMesh: THREE.Mesh;
  labelMaterial: THREE.MeshBasicMaterial;
  lastKey: string;
}

// Pre-allocated scratch math helpers (zero GC inside animation loop)
const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _color = new THREE.Color();
const _euler = new THREE.Euler();

const PARTICLE_COUNT = 72;
const WALL_TOP_Y = 7.45;
const GATE_WIDTH = 4.0;

export function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class PitchRollScene {
  private readonly container: HTMLElement;
  private readonly hooks: SceneHooks;
  private readonly isSoftwareGl: boolean;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly textures: ProceduralTextureSet;

  private readonly ballGroup: THREE.Group;
  private readonly ballSpinGroup: THREE.Group;
  private readonly ballCoreMat: THREE.MeshPhysicalMaterial;
  private readonly shadowDisc: THREE.Mesh;

  private readonly roadMesh: THREE.Mesh;
  private readonly leftCurb: THREE.Mesh;
  private readonly rightCurb: THREE.Mesh;

  private readonly woodWallMat: THREE.MeshStandardMaterial;
  private readonly unitBoxGeo: THREE.BoxGeometry;
  private readonly gateBundles: GateMeshBundle[] = [];

  private readonly particleMesh: THREE.InstancedMesh;
  private readonly particles: ParticleState[] = [];
  private particleCursor = 0;

  private readonly resizeObserver: ResizeObserver;
  private frameId = 0;
  private disposed = false;
  private lastTimestamp = 0;
  private ballSpinAngle = 0;
  private flashTimer = 0;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;

  constructor(container: HTMLElement, hooks: SceneHooks) {
    this.container = container;
    this.hooks = hooks;
    this.isSoftwareGl = detectSoftwareWebGL();

    this.renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvas = this.renderer.domElement;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.setAttribute('data-testid', 'pitchroll-canvas');
    container.appendChild(canvas);

    this.scene = new THREE.Scene();

    // Studio environment reflection for tactile orange ball & warm wood highlights
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.envRenderTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    pmremGenerator.dispose();

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(56, width / height, 0.2, 160);
    this.camera.position.set(1.15, 2.55, 7.6);
    this.camera.lookAt(-2.35, 2.45, -10.0);
    this.renderer.setSize(width, height, false);

    // 3-point warm/cool studio lighting rig
    const hemiLight = new THREE.HemisphereLight(0xf1f5f9, 0x78350f, 0.82);
    this.scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff5e4, 1.55);
    keyLight.position.set(5, 13, 11);
    if (!this.isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 45;
      keyLight.shadow.camera.left = -8;
      keyLight.shadow.camera.right = 8;
      keyLight.shadow.camera.top = 12;
      keyLight.shadow.camera.bottom = -4;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xbfdbfe, 0.75);
    rimLight.position.set(-7, 8, -10);
    this.scene.add(rimLight);

    this.textures = createProceduralTextures(this.renderer, SOLFEGE_SCALE);

    // Build continuous diagonal-viewed 3D asphalt road with crisp white segmented curbs
    const roadLength = 132;
    const roadW = 4.0;
    const roadGeo = new THREE.PlaneGeometry(roadW, roadLength, 1, 1);
    const roadMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.textures.roadAlbedo,
      bumpMap: this.textures.roadBump,
      bumpScale: 0.03,
      roughness: 0.85,
      metalness: 0.04,
      envMapIntensity: 0.35,
    });
    this.roadMesh = new THREE.Mesh(roadGeo, roadMat);
    this.roadMesh.rotation.x = -Math.PI / 2;
    this.roadMesh.position.set(0, 0, -roadLength / 2 + 12);
    this.roadMesh.receiveShadow = !this.isSoftwareGl;
    this.scene.add(this.roadMesh);

    const curbGeo = new THREE.BoxGeometry(0.38, 0.24, roadLength);
    const curbMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.textures.curbAlbedo,
      roughness: 0.62,
      metalness: 0.04,
      envMapIntensity: 0.35,
    });
    this.leftCurb = new THREE.Mesh(curbGeo, curbMat);
    this.leftCurb.position.set(-roadW / 2 - 0.19, 0.12, -roadLength / 2 + 12);
    this.leftCurb.receiveShadow = !this.isSoftwareGl;
    this.scene.add(this.leftCurb);

    this.rightCurb = new THREE.Mesh(curbGeo, curbMat);
    this.rightCurb.position.set(roadW / 2 + 0.19, 0.12, -roadLength / 2 + 12);
    this.rightCurb.receiveShadow = !this.isSoftwareGl;
    this.scene.add(this.rightCurb);

    // Composite hero orange ball (textured orange sphere + subtle inner rim accents)
    this.ballGroup = new THREE.Group();
    this.ballSpinGroup = new THREE.Group();
    this.ballGroup.add(this.ballSpinGroup);

    const ballGeo = new THREE.SphereGeometry(GAME_WORLD.BALL_RADIUS, 28, 22);
    this.ballCoreMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: this.textures.orangeBallAlbedo,
      bumpMap: this.textures.orangeBallBump,
      bumpScale: 0.042,
      roughness: 0.58,
      metalness: 0.02,
      clearcoat: 0.12,
      clearcoatRoughness: 0.4,
      envMapIntensity: 0.35,
    });
    const ballMesh = new THREE.Mesh(ballGeo, this.ballCoreMat);
    ballMesh.castShadow = !this.isSoftwareGl;
    this.ballSpinGroup.add(ballMesh);

    const seamMat = new THREE.MeshStandardMaterial({
      color: 0xc2410c,
      roughness: 0.72,
      metalness: 0.05,
    });
    const bandGeo = new THREE.TorusGeometry(GAME_WORLD.BALL_RADIUS * 1.004, 0.016, 8, 28);
    const band1 = new THREE.Mesh(bandGeo, seamMat);
    this.ballSpinGroup.add(band1);
    const band2 = new THREE.Mesh(bandGeo, seamMat);
    band2.rotation.y = Math.PI / 2;
    this.ballSpinGroup.add(band2);

    this.ballGroup.position.set(0, GAME_WORLD.MIN_BALL_Y, GAME_WORLD.BALL_Z);
    this.scene.add(this.ballGroup);

    // Soft contact shadow disc grounded on the asphalt directly beneath the ball
    const shadowGeo = new THREE.CircleGeometry(GAME_WORLD.BALL_RADIUS * 1.45, 24);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: this.textures.contactShadow,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });
    this.shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
    this.shadowDisc.rotation.x = -Math.PI / 2;
    this.shadowDisc.position.set(0, 0.025, GAME_WORLD.BALL_Z);
    this.scene.add(this.shadowDisc);

    // Shared warm honey-oak wood material & unit box geometry for clean horizontal-gap gates
    this.woodWallMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.textures.woodPlankAlbedo,
      bumpMap: this.textures.woodPlankBump,
      bumpScale: 0.032,
      roughness: 0.76,
      metalness: 0.02,
      envMapIntensity: 0.32,
    });
    this.unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);

    // Pre-create 8 reusable wooden gates matching the reference screenshot:
    // Lower wooden sill + horizontal opening gap + tall upper wooden board with bold "Do/Re/Mi..." decal
    for (let i = 0; i < 8; i++) {
      const bundle = this.createGateBundle();
      this.gateBundles.push(bundle);
      this.scene.add(bundle.group);
    }

    // Pooled InstancedMesh particle burst system (zero per-frame GC)
    const particleGeo = new THREE.OctahedronGeometry(0.11, 0);
    const particleMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.3,
      metalness: 0.4,
      emissive: 0x332200,
      emissiveIntensity: 0.35,
    });
    this.particleMesh = new THREE.InstancedMesh(particleGeo, particleMat, PARTICLE_COUNT);
    this.particleMesh.frustumCulled = false;
    this.scene.add(this.particleMesh);

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      this.particles.push({
        active: false,
        life: 0,
        maxLife: 0.6,
        x: 0,
        y: -20,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        scale: 0,
        r: 1,
        g: 0.8,
        b: 0.2,
      });
      _mat4.makeScale(0, 0, 0);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, _color.setRGB(1, 0.8, 0.2));
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    canvas.addEventListener('webglcontextlost', this.handleContextLost, false);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);
    this.handleResize();

    this.lastTimestamp = performance.now();
    this.tick();
  }

  private handleContextLost = (event: Event) => {
    event.preventDefault();
  };

  private createGateBundle(): GateMeshBundle {
    const group = new THREE.Group();

    // 1. Lower wooden barrier sill below the horizontal pitch gap
    const lowerWall = new THREE.Mesh(this.unitBoxGeo, this.woodWallMat);
    lowerWall.castShadow = !this.isSoftwareGl;
    lowerWall.receiveShadow = !this.isSoftwareGl;
    group.add(lowerWall);

    // 2. Tall upper wooden barrier slab above the horizontal pitch gap
    const upperWall = new THREE.Mesh(this.unitBoxGeo, this.woodWallMat);
    upperWall.castShadow = !this.isSoftwareGl;
    upperWall.receiveShadow = !this.isSoftwareGl;
    group.add(upperWall);

    // 3. Subtle glowing circular target ring floating inside the horizontal cutout gap
    const ringGeo = new THREE.TorusGeometry(GAME_WORLD.CUTOUT_RADIUS * 0.78, 0.055, 10, 28);
    const ringMaterial = new THREE.MeshStandardMaterial({
      color: 0xfde68a,
      roughness: 0.3,
      metalness: 0.5,
      transparent: true,
      opacity: 0.85,
      emissive: 0x000000,
      emissiveIntensity: 0,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMaterial);
    ringMesh.position.set(0, 1.0, 0);
    group.add(ringMesh);

    // 4. Bold white-with-dark-outline "Do", "Re", "Mi"... label printed directly on the wooden wall right above the gap
    const labelGeo = new THREE.PlaneGeometry(2.6, 1.3);
    const labelMaterial = new THREE.MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const labelMesh = new THREE.Mesh(labelGeo, labelMaterial);
    group.add(labelMesh);

    return {
      group,
      lowerWall,
      upperWall,
      ringMesh,
      ringMaterial,
      labelMesh,
      labelMaterial,
      lastKey: '',
    };
  }

  private spawnBurst(x: number, y: number, z: number, count: number, hexColor: number, speedScale: number) {
    _color.setHex(hexColor);
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % PARTICLE_COUNT;

      const angle = (i / count) * Math.PI * 2 + (i % 3) * 0.22;
      const radial = (1.8 + (i % 5) * 0.65) * speedScale;

      p.active = true;
      p.life = 0;
      p.maxLife = 0.45 + (i % 4) * 0.12;
      p.x = x + Math.cos(angle) * 0.35;
      p.y = y + Math.sin(angle) * 0.35;
      p.z = z;
      p.vx = Math.cos(angle) * radial;
      p.vy = Math.sin(angle) * radial + 1.4;
      p.vz = ((i % 3) - 1) * 1.6;
      p.scale = 0.75 + (i % 3) * 0.32;
      p.r = _color.r;
      p.g = _color.g;
      p.b = _color.b;
    }
  }

  private updateParticles(dt: number): void {
    let anyChanged = false;
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const p = this.particles[i];
      if (!p.active) continue;

      anyChanged = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        _mat4.makeScale(0, 0, 0);
        this.particleMesh.setMatrixAt(i, _mat4);
        continue;
      }

      p.vy -= 9.2 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      const t = 1 - p.life / p.maxLife;
      const s = p.scale * t;

      _pos.set(p.x, p.y, p.z);
      _euler.set(p.life * 6, p.life * 4, 0);
      _quat.setFromEuler(_euler);
      _scale.set(s, s, s);
      _mat4.compose(_pos, _quat, _scale);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, _color.setRGB(p.r, p.g, p.b));
    }

    if (anyChanged) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) {
        this.particleMesh.instanceColor.needsUpdate = true;
      }
    }
  }

  private syncSceneFromSim(sim: GameSimState, dt: number): void {
    if (sim.lastEvent === 'pass') {
      this.spawnBurst(0, sim.ballWorldY, GAME_WORLD.BALL_Z, 18, 0x34d399, 1.0);
    } else if (sim.lastEvent === 'octave') {
      this.spawnBurst(0, sim.ballWorldY, GAME_WORLD.BALL_Z, 30, 0xfbbf24, 1.35);
    } else if (sim.lastEvent === 'block-knock') {
      this.flashTimer = 0.16;
      this.spawnBurst(0, sim.ballWorldY, GAME_WORLD.BALL_Z - 0.35, 10, 0xd97706, 0.75);
    }

    // Road UV scroll synchronized to roadOffset
    const roadTexRepeatPerMeter = 14 / 132;
    this.textures.roadAlbedo.offset.y = -(sim.roadOffset * roadTexRepeatPerMeter) % 1;
    this.textures.roadBump.offset.y = this.textures.roadAlbedo.offset.y;
    this.textures.curbAlbedo.offset.y = -(sim.roadOffset * (16 / 132)) % 1;

    // Hero orange ball position, forward roll spin, and subtle block wobble
    const rollSpeed =
      sim.phase === 'title'
        ? 3.8
        : sim.phase === 'playing' && !sim.isBlocked
          ? sim.speed
          : 0;
    this.ballSpinAngle -= (rollSpeed * dt) / GAME_WORLD.BALL_RADIUS;
    this.ballSpinGroup.rotation.x = this.ballSpinAngle;

    const wobbleX = sim.isBlocked ? Math.sin(performance.now() * 0.028) * 0.07 : 0;
    this.ballGroup.position.set(wobbleX, sim.ballWorldY, GAME_WORLD.BALL_Z);
    const stretch = THREE.MathUtils.clamp(sim.ballVelocityY * 0.016, -0.1, 0.14);
    const blockSquash = sim.isBlocked ? 0.05 : 0;
    const sy = 1 + stretch + blockSquash;
    const sxz = 1 - stretch * 0.45;
    this.ballGroup.scale.set(sxz, sy, sxz - blockSquash);

    if (this.flashTimer > 0) {
      this.flashTimer = Math.max(0, this.flashTimer - dt);
      this.ballCoreMat.emissive.setHex(0xd97706);
      this.ballCoreMat.emissiveIntensity = 0.45;
    } else if (sim.isBlocked && sim.phase === 'playing') {
      this.ballCoreMat.emissive.setHex(0xb45309);
      this.ballCoreMat.emissiveIntensity = 0.2;
    } else {
      this.ballCoreMat.emissive.setHex(0x000000);
      this.ballCoreMat.emissiveIntensity = 0;
    }

    // Ground contact shadow beneath the orange ball
    const altitude = Math.max(0, sim.ballWorldY - GAME_WORLD.MIN_BALL_Y);
    const shadowScale = THREE.MathUtils.clamp(1.08 - altitude * 0.12, 0.42, 1.08);
    this.shadowDisc.scale.set(shadowScale, shadowScale, 1);
    (this.shadowDisc.material as THREE.MeshBasicMaterial).opacity = THREE.MathUtils.clamp(
      0.54 - altitude * 0.08,
      0.14,
      0.54,
    );

    // Sync sequential wooden gates (horizontal cutout gap + bold "Do/Re/Mi..." label right above gap)
    const nextGate = getNextUpcomingGate(sim);
    const thickness = GAME_WORLD.WALL_THICKNESS;

    for (let i = 0; i < this.gateBundles.length; i++) {
      const gate: GateEntity | undefined = sim.gates[i];
      const bundle = this.gateBundles[i];
      if (!gate) {
        bundle.group.visible = false;
        continue;
      }

      // Hide passed gates once they get very close behind the ball so they never block the player's face
      if (gate.z > 2.2) {
        bundle.group.visible = false;
        continue;
      }

      bundle.group.visible = true;
      bundle.group.position.set(0, 0, gate.z);

      const key = `${gate.id}_${gate.noteIndex}_${gate.cutoutWorldY.toFixed(2)}_${gate.cutoutRadius.toFixed(2)}`;
      if (bundle.lastKey !== key) {
        bundle.lastKey = key;

        const gapHalf = gate.cutoutRadius * 0.86;
        const gapBottom = Math.max(0.24, gate.cutoutWorldY - gapHalf);
        const gapTop = gate.cutoutWorldY + gapHalf;
        const upperH = Math.max(1.85, WALL_TOP_Y - gapTop);

        // Lower wooden sill bar below the horizontal gap (just like the reference bottom bar)
        bundle.lowerWall.visible = gapBottom > 0.08;
        bundle.lowerWall.scale.set(GATE_WIDTH, gapBottom, thickness);
        bundle.lowerWall.position.set(0, gapBottom / 2, 0);

        // Tall upper wooden board above the horizontal gap
        bundle.upperWall.scale.set(GATE_WIDTH, upperH, thickness);
        bundle.upperWall.position.set(0, gapTop + upperH / 2, 0);

        // Position bold white-outlined "Do/Re/Mi..." decal directly on front face of upper wooden board just above the gap
        const labelKey = `${gate.noteIndex}_${gate.syllable}`;
        const labelTex = this.textures.noteLabels.get(labelKey) ?? null;
        bundle.labelMaterial.map = labelTex;
        bundle.labelMaterial.needsUpdate = true;
        bundle.labelMesh.position.set(0, gapTop + 0.82, thickness / 2 + 0.03);

        // Translucent target circle ring centered inside the horizontal opening
        const scaleFactor = gate.cutoutRadius / GAME_WORLD.CUTOUT_RADIUS;
        bundle.ringMesh.scale.set(scaleFactor, scaleFactor, 1);
        bundle.ringMesh.position.set(0, gate.cutoutWorldY, 0);
      }

      // Dynamic ring state feedback
      if (gate.status === 'passed') {
        bundle.ringMaterial.color.setHex(0x34d399);
        bundle.ringMaterial.emissive.setHex(0x10b981);
        bundle.ringMaterial.emissiveIntensity = 0.75;
      } else if (nextGate && nextGate.id === gate.id) {
        const aligned =
          Math.abs(sim.ballWorldY - gate.cutoutWorldY) <=
          gate.cutoutRadius - GAME_WORLD.BALL_RADIUS * 0.52;
        if (aligned) {
          bundle.ringMaterial.color.setHex(0x4ade80);
          bundle.ringMaterial.emissive.setHex(0x16a34a);
          bundle.ringMaterial.emissiveIntensity = 0.6;
        } else if (sim.isBlocked) {
          bundle.ringMaterial.color.setHex(0xfb923c);
          bundle.ringMaterial.emissive.setHex(0xea580c);
          bundle.ringMaterial.emissiveIntensity = 0.55;
        } else {
          bundle.ringMaterial.color.setHex(0xfde68a);
          bundle.ringMaterial.emissive.setHex(0xd97706);
          bundle.ringMaterial.emissiveIntensity = 0.18;
        }
      } else {
        bundle.ringMaterial.color.setHex(0xfde68a);
        bundle.ringMaterial.emissive.setHex(0x000000);
        bundle.ringMaterial.emissiveIntensity = 0;
      }
    }

    // Exact diagonal AR camera alignment matching the reference screenshot:
    // Left half of screen stays wide open for the player's face, road sweeps diagonally
    // from bottom-left/center up-right, rolling orange ball sits at bottom-center,
    // and tall wooden Do-Re-Mi walls stand cleanly on the right side!
    const aspect = this.camera.aspect;
    const isPortrait = aspect < 0.85;
    const camX = isPortrait ? 1.25 : 1.75;
    const camY = isPortrait ? 2.65 : 2.85;
    const camZ = isPortrait ? 7.65 : 7.4;

    const lookX = isPortrait ? -2.55 : -5.65;
    const lookY = isPortrait ? 2.55 : 2.55;
    const lookZ = -10.0;

    const targetCamY = camY + (sim.phase === 'title' ? 0 : (sim.ballWorldY - 1.4) * 0.1);
    const dampFactor = 1 - Math.exp(-5.5 * dt);
    this.camera.position.x += (camX - this.camera.position.x) * dampFactor;
    this.camera.position.y += (targetCamY - this.camera.position.y) * dampFactor;
    this.camera.position.z += (camZ - this.camera.position.z) * dampFactor;

    const shake = sim.cameraTrauma * sim.cameraTrauma;
    const shakeX = shake * Math.sin(performance.now() * 0.055) * 0.2;
    const shakeY = shake * Math.cos(performance.now() * 0.072) * 0.15;
    this.camera.lookAt(lookX + shakeX, lookY + shakeY, lookZ);

    this.updateParticles(dt);
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (status === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = (now - this.lastTimestamp) / 1000;
    this.lastTimestamp = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    this.hooks.stepSimulation(dt);
    const sim = this.hooks.getSimState();
    this.syncSceneFromSim(sim, dt);

    this.renderer.render(this.scene, this.camera);
    this.hooks.onFrameRendered?.(this.renderer.domElement);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public handleResize(): void {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    const aspect = width / height;
    this.camera.aspect = aspect;
    this.camera.fov = aspect < 0.72 ? 58 : aspect < 1.0 ? 54 : 50;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  public getCanvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);

    this.textures.dispose();
    this.unitBoxGeo.dispose();
    this.envRenderTarget?.dispose();

    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
