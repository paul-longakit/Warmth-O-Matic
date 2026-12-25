import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { CustomerArchetypeId, GameState, StationId } from '../types';
import { getNextStep } from '../domain/OrderSystem';
import { feedbackSystem } from '../feel/FeedbackSystem';
import type { PreloadedAssetBundle, PreloadStats } from '../assets/AssetPreloader';
import { enforceMaterialColorSpaces, loadKioskModels, loadTextureSafe } from './AssetLoader';
import {
  addStorybookOutline,
  makeDialTexture,
  makeKnitPatternTexture,
  makeLabelTexture,
  makeRecipeBoardTexture,
  makeSignTexture,
  makeSoftCircleTexture,
  makeSpecialBoardTexture,
  makeWoodTexture,
} from './ProceduralTextures';

interface StationHitbox {
  stationId: StationId;
  mesh: THREE.Mesh;
  ring: THREE.Mesh | null;
  baseY: number;
}

interface SteamParticle {
  mesh: THREE.Sprite;
  age: number;
  life: number;
  vx: number;
  vy: number;
  startX: number;
  startZ: number;
}

interface SparkleParticle {
  mesh: THREE.Sprite;
  age: number;
  life: number;
  vx: number;
  vy: number;
  vz: number;
}

interface ArcParticle {
  mesh: THREE.Mesh;
  age: number;
  life: number;
  start: THREE.Vector3;
  end: THREE.Vector3;
  arcHeight: number;
  spinSpeed: number;
}

interface DustParticle {
  mesh: THREE.Sprite;
  age: number;
  life: number;
  vx: number;
  vy: number;
  vz: number;
}

interface SideWindowGlassEntry {
  mat: THREE.MeshStandardMaterial;
  baseColor: THREE.Color;
  baseEmissive: THREE.Color;
  baseEmissiveIntensity: number;
}

// Keep inverted-hull warm-ink outlines focused on primary hero silhouettes so total scene tris stay comfortably < 25,000
const OUTLINE_HERO_PATTERNS = [
  /^BoilerCopperStatic$/i,
  /^CopperBoiler$/i,
  /^MugBody$/i,
  /^HeaterHousingStatic$/i,
  /^HeaterUnit$/i,
];

// Strictly cap shadow-casting hero meshes to <= 16 for lean mobile GPU cost (matched to Blender v3 merged manifest)
const SHADOW_HERO_PATTERNS = [
  /^BoilerCopperStatic$/i,
  /^BoilerBrassStatic$/i,
  /^MugBody$/i,
  /^HeaterHousingStatic$/i,
  /^BrewLeverStationStatic$/i,
  /^BrewLever$/i,
  /^SleeveBasketBox$/i,
  /^JarsCorksStatic$/i,
  /^CoinJarRim$/i,
  /^CoinStackMesh$/i,
  /^CupSlot_0$/i,
  /^MallowTier_0$/i,
  /^CinnTier_0$/i,
  /^CiderTier_0$/i,
];
const MAX_SHADOW_CASTERS = 16;

const POP_NODE_NAMES = [
  'DrinkMug',
  'CoinJar',
  'HeaterUnit',
  'BrewLever',
  'CupDispenser',
  'CupRack',
  'JarMarshmallows',
  'JarCinnamon',
  'JarSpicedApple',
  'SleeveBasket',
];

function isOutlineHero(name: string): boolean {
  if (!name) return false;
  if (/Glass|Label|Face|Needle|Liquid|Stream|Dust|Lights|Bulb|Cord|Socket|Plane|Board|SideWindow|Scroll|Plaque/i.test(name)) {
    return false;
  }
  return OUTLINE_HERO_PATTERNS.some((re) => re.test(name));
}

function isShadowHero(name: string): boolean {
  if (!name) return false;
  if (/Glass|Label|Face|Needle|Liquid|Stream|Dust|Lights|Bulb|Cord|Socket|Plane|Board|SideWindow|Scroll|Plaque|Wall|Floor|Ceiling|Counter|Apron|Sill|Shell/i.test(name)) {
    return false;
  }
  return SHADOW_HERO_PATTERNS.some((re) => re.test(name));
}

function isClearJarGlass(name: string): boolean {
  if (/SideWindow/i.test(name)) return false;
  return /^Jar.*_Glass$/i.test(name) || name === 'CoinJarGlass' || /SightTube|SightGlass/i.test(name);
}

function collectIndexedNodes(nodes: Record<string, THREE.Object3D>, prefix: string): THREE.Object3D[] {
  const re = new RegExp(`^${prefix}(\\d+)$`);
  const matches: Array<{ idx: number; obj: THREE.Object3D }> = [];
  for (const [name, obj] of Object.entries(nodes)) {
    const m = re.exec(name);
    if (m) {
      matches.push({ idx: Number(m[1]), obj });
    }
  }
  matches.sort((a, b) => a.idx - b.idx);
  return matches.map((m) => m.obj);
}

export class KioskScene {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private timer: THREE.Timer;
  private onTick: (deltaMs: number) => void;
  private getState: () => GameState;
  private onInteractStation: (stationId: StationId) => void;
  private isMobile: boolean;

  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2(0, 0);
  private parallaxTarget = new THREE.Vector2(0, 0);
  private parallaxCurrent = new THREE.Vector2(0, 0);
  private hoveredStation: StationId | null = null;
  private hitboxes: StationHitbox[] = [];
  private recipeBoardHitbox: THREE.Mesh | null = null;

  // Depth layers
  private backdropMesh: THREE.Mesh | null = null;
  private midgroundMesh: THREE.Mesh | null = null;
  private customerMesh: THREE.Mesh | null = null;
  private customerTextures: Partial<Record<CustomerArchetypeId, THREE.Texture>> = {};
  private sideWindowGlassEntries: SideWindowGlassEntry[] = [];
  private specialBoardMat: THREE.MeshBasicMaterial | null = null;
  private specialBoardCalmTex: THREE.CanvasTexture | null = null;
  private specialBoardGustTex: THREE.CanvasTexture | null = null;

  // Dynamic lights
  private keyWarmLight!: THREE.PointLight;
  private heaterGlowLight!: THREE.PointLight;
  private fairyGlowLight!: THREE.PointLight;
  private sunKeyLight!: THREE.DirectionalLight;
  private outdoorLight!: THREE.DirectionalLight;

  // Named GLB nodes & baseline transforms (prevents drift on squash/stretch & choreography)
  private nodes: Record<string, THREE.Object3D> = {};
  private baseScales = new Map<string, THREE.Vector3>();
  private basePositions = new Map<string, THREE.Vector3>();
  private baseRotations = new Map<string, THREE.Euler>();
  private signMesh: THREE.Mesh | null = null;
  private fairyBulbMaterials: THREE.MeshStandardMaterial[] = [];

  // Visual depletion node arrays (populated from Blender v3 GLB manifest)
  private cupSlots: THREE.Object3D[] = [];
  private tallCupSlots: THREE.Object3D[] = [];
  private mallowTiers: THREE.Object3D[] = [];
  private cinnTiers: THREE.Object3D[] = [];
  private ciderTiers: THREE.Object3D[] = [];
  private shadowCasterCount = 0;

  // Dirty-only shadow tracking
  private shadowDirty = true;
  private shadowUpdatesCount = 0;
  private lastShadowSignature = '';
  private lastDepletionCupCount = -1;
  private lastMallowTierCount = -1;
  private lastCinnTierCount = -1;
  private lastCiderTierCount = -1;
  private lastFuelRatioQ = -1;
  private lastCoinRatioQ = -1;
  private lastUpgradeMask = -1;

  // Key choreography anchors (matched to Blender v2/v3 manifest; auto-updated from GLB nodes once loaded)
  private mugAnchor = new THREE.Vector3(0.0, 0.28, 0.22);
  private spigotAnchor = new THREE.Vector3(-0.64, 0.49, 0.10);
  private coinJarAnchor = new THREE.Vector3(2.58, 0.52, 0.22);
  private mallowJarAnchor = new THREE.Vector3(-2.28, 0.46, 0.44);
  private boilerVentAnchor = new THREE.Vector3(-1.52, 1.32, -0.05);
  private hasGlbPourStream = false;

  // Asset readiness & GPU capability tracking
  private maxAnisotropy = 4;
  private assetsReady = false;
  private modelsLoaded = 0;
  private assetStats: PreloadStats | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private ownedCanvasParent: HTMLElement | null = null;

  // Pre-allocated scratch vectors/colors (ZERO per-frame GC in loop/syncVisuals)
  private tmpVecA = new THREE.Vector3();
  private tmpColorA = new THREE.Color();
  private whiteColor = new THREE.Color('#ffffff');
  private portraitWarmColor = new THREE.Color('#ffe8cb');
  private portraitFrostColor = new THREE.Color('#cde2f7');
  private frostTintColor = new THREE.Color('#c8e6ff');
  private frostEmissiveColor = new THREE.Color('#7eb9e8');
  private warmServeColor = new THREE.Color('#ffcf8f');
  private warmBaseColor = new THREE.Color('#ffbd6e');
  private ringNextColor = new THREE.Color('#ffd260');
  private ringSleeveColor = new THREE.Color('#ff9e7d');
  private ringLowColor = new THREE.Color('#e86a42');
  private ringHoverColor = new THREE.Color('#fff1c7');
  private pourCiderColor = new THREE.Color('#d48228');
  private pourCiderEmissive = new THREE.Color('#63350a');
  private pourCocoaColor = new THREE.Color('#4e2712');
  private pourCocoaEmissive = new THREE.Color('#261006');
  private mugRestFallback = new THREE.Vector3(0, 0.044, 0.22);

  // Procedural fallback pour stream (used only if GLB doesn't ship BrewPourStream)
  private fallbackPourStream: THREE.Mesh | null = null;

  // Snow, interior lantern motes & VFX pools
  private snowPoints!: THREE.Points;
  private snowPositions!: Float32Array;
  private snowCount = 240;
  private motePoints!: THREE.Points;
  private motePositions!: Float32Array;
  private motePhases!: Float32Array;
  private moteCount = 28;
  private boilerSteamPool: SteamParticle[] = [];
  private steamPool: SteamParticle[] = [];
  private sparklePool: SparkleParticle[] = [];
  private mallowPool: ArcParticle[] = [];
  private coinPool: ArcParticle[] = [];
  private cinnamonPool: DustParticle[] = [];

  // Camera base framing (kept separate from shake offset so shake always rests cleanly)
  private camBaseY = 1.44;
  private camBaseZ = 5.15;
  private camBaseFov = 48;

  // Animation states
  private leverAnim = 0;
  private crankAnim = 0;
  private scoopAnim = 0;
  private servePulse = 0;
  private mugSlide = 0; // 0 = centered on ServeTray, 1 = slid under SpigotTip
  private lastSlideQuant = -1;
  private coinHeightCurrent = 0.25;
  private fuelRatioCurrent = 0.8;
  private elapsedSec = 0;
  private frostIntensity = 0.14;

  // State edge-detection for juicy Game Feel triggers
  private lastServedCount = 0;
  private lastExpiredCount = 0;
  private lastCoins = 0;
  private lastHasCup = false;
  private lastIsBrewing = false;
  private lastBrewCompleted = false;
  private lastBaseType: 'cocoa' | 'cider' | null = null;
  private lastMallowCount = 0;
  private lastHasCinnamon = false;
  private lastHasSleeve = false;
  private lastGustActive = false;
  private lastHeaterPct = 0;
  private statePrimed = false;

  private disposed = false;

  // Owned disposable resources
  private disposables: Array<{ dispose: () => void }> = [];
  private unsubBursts: (() => void) | null = null;

  private boundPointerMove: (e: PointerEvent) => void;
  private boundPointerDown: (e: PointerEvent) => void;
  private boundResize: () => void;
  private boundContextLost: (e: Event) => void;
  private boundContextRestored: () => void;

  constructor(options: {
    canvas: HTMLCanvasElement;
    isMobile: boolean;
    getState: () => GameState;
    onTick: (deltaMs: number) => void;
    onInteractStation: (stationId: StationId) => void;
    preloadedAssets?: PreloadedAssetBundle | null;
  }) {
    this.isMobile = options.isMobile;
    this.getState = options.getState;
    this.onTick = options.onTick;
    this.onInteractStation = options.onInteractStation;
    this.snowCount = this.isMobile ? 140 : 240;
    this.moteCount = this.isMobile ? 16 : 28;
    this.ownedCanvasParent = options.canvas.parentElement;

    const initialSize = this.getViewportSize();

    this.renderer = new THREE.WebGLRenderer({
      canvas: options.canvas,
      antialias: !this.isMobile,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.isMobile ? 1.5 : 2));
    this.renderer.setSize(initialSize.w, initialSize.h, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.maxAnisotropy = Math.min(
      this.renderer.capabilities.getMaxAnisotropy(),
      this.isMobile ? 4 : 8,
    );

    // Disable shadow maps on Android WebView to avoid Pixel 10 Pro / Android 17 WebGL context loss
    const isAndroidDevice =
      typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
    const glMaxTexSize = this.renderer.capabilities.maxTextureSize ?? 2048;
    this.renderer.shadowMap.enabled = !isAndroidDevice && glMaxTexSize >= 2048;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#223447');
    this.scene.fog = new THREE.Fog('#25394d', 11, 22);

    // Tightened near/far planes (12x depth precision to eliminate z-fighting)
    this.camera = new THREE.PerspectiveCamera(48, initialSize.w / initialSize.h, 1.2, 20.0);
    this.camera.position.set(0, this.camBaseY, this.camBaseZ);
    this.camera.lookAt(0, 0.80, -0.35);

    this.timer = new THREE.Timer();
    this.timer.connect(document);

    this.setupEnvironmentIBL();
    this.setupLights();
    this.buildDepthPlanes();
    this.buildSnowSystem();
    this.buildLanternMotes();
    this.buildVfxPools();
    this.buildHitboxes();
    this.adjustCameraForAspect(initialSize.w, initialSize.h);

    // Sync FeedbackSystem bursts to particle sparkle pool
    this.unsubBursts = feedbackSystem.subscribeBursts((tier) => {
      if (tier === 'large') {
        this.spawnSparkleBurst(this.sparklePool.length, 1.0);
      } else if (tier === 'medium') {
        this.spawnSparkleBurst(Math.min(10, this.sparklePool.length), 0.65);
      }
    });

    // Debug/QA probes
    if (typeof window !== 'undefined') {
      const win = window as unknown as Record<string, unknown>;
      win.__warmthRenderer = this.renderer;
      win.__warmthScene = this.scene;
      win.__warmthPerfProbe = {
        getSnapshot: () => ({
          drawCalls: this.renderer.info.render.calls,
          triangles: this.renderer.info.render.triangles,
          geometries: this.renderer.info.memory.geometries,
          textures: this.renderer.info.memory.textures,
          shadowCasters: this.shadowCasterCount,
          shadowAutoUpdate: this.renderer.shadowMap.autoUpdate,
          shadowUpdatesCount: this.shadowUpdatesCount,
          cameraNear: this.camera.near,
          cameraFar: this.camera.far,
          assetsReady: this.assetsReady,
          modelsLoaded: this.modelsLoaded,
          maxAnisotropy: this.maxAnisotropy,
          assetStats: this.assetStats,
        }),
      };
    }

    this.boundPointerMove = this.handlePointerMove.bind(this);
    this.boundPointerDown = this.handlePointerDown.bind(this);
    this.boundResize = this.handleResize.bind(this);
    this.boundContextLost = (e: Event) => {
      e.preventDefault();
    };
    this.boundContextRestored = () => {
      const size = this.getViewportSize();
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.isMobile ? 1.5 : 2));
      this.renderer.setSize(size.w, size.h, false);
      this.shadowDirty = true;
    };

    const dom = this.renderer.domElement;
    dom.addEventListener('pointermove', this.boundPointerMove);
    dom.addEventListener('pointerdown', this.boundPointerDown);
    dom.addEventListener('webglcontextlost', this.boundContextLost);
    dom.addEventListener('webglcontextrestored', this.boundContextRestored);
    window.addEventListener('resize', this.boundResize);

    if (typeof ResizeObserver !== 'undefined' && this.ownedCanvasParent) {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(this.ownedCanvasParent);
    }

    // Mount preloaded assets synchronously (zero pop-in!), or fallback to async load
    if (options.preloadedAssets) {
      this.assetStats = options.preloadedAssets.stats;
      this.mountAssets(
        options.preloadedAssets.models,
        options.preloadedAssets.textures.backdrop,
        options.preloadedAssets.textures.midground,
        options.preloadedAssets.textures.customers['regular-commuter'] ?? null,
        options.preloadedAssets.textures.customers['busy-commuter'] ?? null,
        options.preloadedAssets.textures.customers['sweet-tooth'] ?? null,
      );
    } else {
      void this.loadAssets();
    }

    this.renderer.setAnimationLoop(() => this.loop());
  }

  private getViewportSize(): { w: number; h: number } {
    const w = this.ownedCanvasParent?.clientWidth || window.innerWidth || 1280;
    const h = this.ownedCanvasParent?.clientHeight || window.innerHeight || 720;
    return { w: Math.max(1, w), h: Math.max(1, h) };
  }

  /**
   * Pre-compiles WebGL shaders, bakes the initial fitted shadow map, and renders one clean frame
   * while the loading screen is still covering the canvas so the reveal has zero stutter or flash.
   */
  public async warmUpGpu(): Promise<void> {
    if (this.disposed) return;
    try {
      if (typeof this.renderer.compileAsync === 'function') {
        await this.renderer.compileAsync(this.scene, this.camera);
      } else {
        this.renderer.compile(this.scene, this.camera);
      }
    } catch {
      try {
        this.renderer.compile(this.scene, this.camera);
      } catch {
        // Proceed with first render below
      }
    }
    if (this.disposed) return;

    this.syncVisuals(0, typeof performance !== 'undefined' ? performance.now() : Date.now());
    if (this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.needsUpdate = true;
      this.shadowDirty = false;
      this.shadowUpdatesCount++;
    }
    this.renderer.render(this.scene, this.camera);
  }

  private setupEnvironmentIBL(): void {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();

    const envScene = new RoomEnvironment();
    const warmTint = new THREE.Color('#ffdfb0');
    const warmPanelTint = new THREE.Color('#ffd394');
    envScene.traverse((obj) => {
      if ((obj as THREE.Light).isLight) {
        (obj as THREE.Light).color.multiply(warmTint);
      }
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh && mesh.material) {
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          const std = m as THREE.MeshStandardMaterial;
          if (std.color) std.color.multiply(warmTint);
          if (std.emissive && std.emissiveIntensity > 0) {
            std.emissive.multiply(warmPanelTint);
          }
        }
      }
    });

    const envRT = pmrem.fromScene(envScene, 0.04);
    this.scene.environment = envRT.texture;
    this.scene.environmentIntensity = 0.78;

    envScene.dispose();
    pmrem.dispose();
    this.disposables.push(envRT);
  }

  private setupLights(): void {
    const hemi = new THREE.HemisphereLight('#ffe4c4', '#4d2b16', 0.78);
    this.scene.add(hemi);

    // Single fitted warm shadow-casting DirectionalLight (crisp 2048 desktop / 1024 mobile)
    const shadowRes = this.isMobile ? 1024 : 2048;
    this.sunKeyLight = new THREE.DirectionalLight('#ffdfb0', 1.82);
    this.sunKeyLight.position.set(-1.8, 4.6, 3.8);
    this.sunKeyLight.target.position.set(0, 0.35, 0.15);
    this.sunKeyLight.castShadow = this.renderer.shadowMap.enabled;
    this.sunKeyLight.shadow.mapSize.set(shadowRes, shadowRes);
    this.sunKeyLight.shadow.radius = 2.5;
    this.sunKeyLight.shadow.bias = -0.00035;
    this.sunKeyLight.shadow.normalBias = 0.018;
    const sc = this.sunKeyLight.shadow.camera;
    sc.near = 1.0;
    sc.far = 14.0;
    sc.left = -3.8;
    sc.right = 3.8;
    sc.top = 3.4;
    sc.bottom = -1.6;
    this.scene.add(this.sunKeyLight);
    this.scene.add(this.sunKeyLight.target);

    // Non-shadow point lights for localized cozy copper/brass glow
    this.keyWarmLight = new THREE.PointLight('#ffbd6e', 8.2, 14, 1.4);
    this.keyWarmLight.position.set(-0.6, 2.2, 2.0);
    this.scene.add(this.keyWarmLight);

    this.heaterGlowLight = new THREE.PointLight('#ff9b42', 7, 9, 1.5);
    this.heaterGlowLight.position.set(1.8, 1.25, 1.4);
    this.scene.add(this.heaterGlowLight);

    this.fairyGlowLight = new THREE.PointLight('#ffd27d', 0, 8, 1.6);
    this.fairyGlowLight.position.set(0, 2.15, -0.35);
    this.scene.add(this.fairyGlowLight);

    // Cool winter fill/rim light from outside the kiosk window (no shadows)
    this.outdoorLight = new THREE.DirectionalLight('#9bc4ec', 0.95);
    this.outdoorLight.position.set(-1.5, 4.0, -5.0);
    this.scene.add(this.outdoorLight);
  }

  private buildDepthPlanes(): void {
    // Backdrop snowy street (z = -6.2) — no overlapping runtime apron or side-window frost planes!
    const backGeo = new THREE.PlaneGeometry(16.5, 9.2);
    const backMat = new THREE.MeshBasicMaterial({ color: '#395572' });
    this.backdropMesh = new THREE.Mesh(backGeo, backMat);
    this.backdropMesh.position.set(0, 1.55, -6.2);
    this.backdropMesh.renderOrder = 0;
    this.scene.add(this.backdropMesh);
    this.disposables.push(backGeo, backMat);

    // Midground glowing patio heater + winter dog (z = -3.4, left side outside window)
    const midGeo = new THREE.PlaneGeometry(2.35, 2.78);
    const midMat = new THREE.MeshBasicMaterial({
      transparent: true,
      alphaTest: 0.05,
      visible: false,
    });
    this.midgroundMesh = new THREE.Mesh(midGeo, midMat);
    this.midgroundMesh.position.set(-1.55, 0.90, -3.4);
    this.midgroundMesh.renderOrder = 0;
    this.scene.add(this.midgroundMesh);
    this.disposables.push(midGeo, midMat);

    // Customer 2.5D mushroom-folk portrait plane just behind the window opening (z = -1.65)
    const custGeo = new THREE.PlaneGeometry(1.75, 2.25);
    const custMat = new THREE.MeshBasicMaterial({
      transparent: true,
      alphaTest: 0.05,
      depthWrite: true,
    });
    this.customerMesh = new THREE.Mesh(custGeo, custMat);
    this.customerMesh.position.set(0.0, 0.92, -1.65);
    this.customerMesh.visible = false;
    this.customerMesh.renderOrder = 0;
    this.scene.add(this.customerMesh);
    this.disposables.push(custGeo, custMat);

    // Procedural fallback brew pour stream (hidden unless GLB lacks BrewPourStream)
    const pourGeo = new THREE.CylinderGeometry(0.022, 0.028, 0.44, 12);
    const pourMat = new THREE.MeshStandardMaterial({
      color: '#522914',
      emissive: '#3b1808',
      emissiveIntensity: 0.25,
      roughness: 0.2,
      metalness: 0.05,
    });
    this.fallbackPourStream = new THREE.Mesh(pourGeo, pourMat);
    this.fallbackPourStream.visible = false;
    this.fallbackPourStream.position.set(-0.64, 0.26, 0.10);
    this.fallbackPourStream.renderOrder = 0;
    this.scene.add(this.fallbackPourStream);
    this.disposables.push(pourGeo, pourMat);
  }

  private buildSnowSystem(): void {
    const geo = new THREE.BufferGeometry();
    this.snowPositions = new Float32Array(this.snowCount * 3);
    const colors = new Float32Array(this.snowCount * 3);
    for (let i = 0; i < this.snowCount; i++) {
      const z = -5.5 + Math.random() * 4.4;
      const depthNorm = (z + 5.5) / 4.4; // 0 = far, 1 = near
      this.snowPositions[i * 3] = (Math.random() - 0.5) * 10;
      this.snowPositions[i * 3 + 1] = Math.random() * 6.0 - 0.5;
      this.snowPositions[i * 3 + 2] = z;
      // Subtle cool-far to bright-near snowflake luminance for depth without extra draw calls
      const brightness = 0.62 + depthNorm * 0.38;
      colors[i * 3] = brightness * 0.9;
      colors[i * 3 + 1] = brightness * 0.95;
      colors[i * 3 + 2] = brightness;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(this.snowPositions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const snowTex = makeSoftCircleTexture('rgba(244,250,255,0.96)', 'rgba(220,238,255,0)');
    const mat = new THREE.PointsMaterial({
      size: 0.145,
      map: snowTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    this.snowPoints = new THREE.Points(geo, mat);
    this.snowPoints.renderOrder = 2;
    this.scene.add(this.snowPoints);
    this.disposables.push(geo, snowTex, mat);
  }

  private buildLanternMotes(): void {
    const geo = new THREE.BufferGeometry();
    this.motePositions = new Float32Array(this.moteCount * 3);
    this.motePhases = new Float32Array(this.moteCount);
    for (let i = 0; i < this.moteCount; i++) {
      this.motePositions[i * 3] = (Math.random() - 0.5) * 4.4;
      this.motePositions[i * 3 + 1] = 0.35 + Math.random() * 1.95;
      this.motePositions[i * 3 + 2] = -0.75 + Math.random() * 1.65;
      this.motePhases[i] = Math.random() * Math.PI * 2;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(this.motePositions, 3));
    const moteTex = makeSoftCircleTexture('rgba(255,226,150,0.9)', 'rgba(255,190,90,0)');
    const mat = new THREE.PointsMaterial({
      color: '#ffdf96',
      size: 0.065,
      map: moteTex,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.motePoints = new THREE.Points(geo, mat);
    this.motePoints.renderOrder = 2;
    this.scene.add(this.motePoints);
    this.disposables.push(geo, moteTex, mat);
  }

  private buildVfxPools(): void {
    const steamTex = makeSoftCircleTexture('rgba(255,248,238,0.65)', 'rgba(255,248,238,0)');
    const sparkTex = makeSoftCircleTexture('rgba(255,220,120,0.95)', 'rgba(255,180,60,0)');
    const cinnTex = makeSoftCircleTexture('rgba(168,94,42,0.88)', 'rgba(130,62,24,0)');
    this.disposables.push(steamTex, sparkTex, cinnTex);

    for (let i = 0; i < 16; i++) {
      const mat = new THREE.SpriteMaterial({
        map: steamTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(mat);
      sp.scale.set(0.24, 0.24, 1);
      sp.renderOrder = 2;
      this.scene.add(sp);
      this.disposables.push(mat);
      this.steamPool.push({
        mesh: sp,
        age: Math.random() * 2,
        life: 1.6 + Math.random() * 0.9,
        vx: (Math.random() - 0.5) * 0.08,
        vy: 0.36 + Math.random() * 0.16,
        startX: 0,
        startZ: 0.22,
      });
    }

    // Gentle warm steam wisps from the copper boiler upper valve
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.SpriteMaterial({
        map: steamTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(mat);
      sp.scale.set(0.18, 0.18, 1);
      sp.renderOrder = 2;
      this.scene.add(sp);
      this.disposables.push(mat);
      this.boilerSteamPool.push({
        mesh: sp,
        age: (i / 6) * 2.1,
        life: 1.9 + Math.random() * 0.7,
        vx: 0.02 + (Math.random() - 0.5) * 0.05,
        vy: 0.26 + Math.random() * 0.1,
        startX: this.boilerVentAnchor.x,
        startZ: this.boilerVentAnchor.z,
      });
    }

    for (let i = 0; i < 24; i++) {
      const mat = new THREE.SpriteMaterial({
        map: sparkTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const sp = new THREE.Sprite(mat);
      sp.scale.set(0.16, 0.16, 1);
      sp.renderOrder = 2;
      this.scene.add(sp);
      this.disposables.push(mat);
      this.sparklePool.push({
        mesh: sp,
        age: 99,
        life: 0.85,
        vx: 0,
        vy: 0,
        vz: 0,
      });
    }

    // Arcing marshmallow puff pool
    const mallowGeo = new THREE.SphereGeometry(0.048, 10, 8);
    const mallowMat = new THREE.MeshStandardMaterial({
      color: '#fff9ed',
      roughness: 0.85,
      metalness: 0.0,
    });
    this.disposables.push(mallowGeo, mallowMat);
    for (let i = 0; i < 8; i++) {
      const mesh = new THREE.Mesh(mallowGeo, mallowMat);
      mesh.visible = false;
      mesh.scale.set(1.0, 0.82, 1.0);
      mesh.renderOrder = 2;
      this.scene.add(mesh);
      this.mallowPool.push({
        mesh,
        age: 99,
        life: 0.48,
        start: new THREE.Vector3(),
        end: new THREE.Vector3(),
        arcHeight: 0.38,
        spinSpeed: 5.5,
      });
    }

    // Parabolic gold coin arc pool (serve tray -> CoinJar)
    const coinGeo = new THREE.CylinderGeometry(0.068, 0.068, 0.022, 16);
    const coinMat = new THREE.MeshStandardMaterial({
      color: '#f2c14e',
      emissive: '#8f5d12',
      emissiveIntensity: 0.3,
      roughness: 0.25,
      metalness: 0.88,
    });
    this.disposables.push(coinGeo, coinMat);
    for (let i = 0; i < 10; i++) {
      const mesh = new THREE.Mesh(coinGeo, coinMat);
      mesh.visible = false;
      mesh.renderOrder = 2;
      this.scene.add(mesh);
      this.coinPool.push({
        mesh,
        age: 99,
        life: 0.68,
        start: new THREE.Vector3(),
        end: new THREE.Vector3(),
        arcHeight: 0.95,
        spinSpeed: 10,
      });
    }

    // Cinnamon dust burst sprites
    for (let i = 0; i < 14; i++) {
      const mat = new THREE.SpriteMaterial({
        map: cinnTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(mat);
      sp.scale.set(0.11, 0.11, 1);
      sp.renderOrder = 2;
      this.scene.add(sp);
      this.disposables.push(mat);
      this.cinnamonPool.push({
        mesh: sp,
        age: 99,
        life: 0.65,
        vx: 0,
        vy: 0,
        vz: 0,
      });
    }
  }

  private buildHitboxes(): void {
    // Coordinates match exported Blender v2/v3 GLB manifest (Three.js Y-up, Z = -Blender Y)
    const defs: Array<{
      id: StationId;
      pos: [number, number, number];
      size: [number, number, number];
      ringY?: number;
      ringR?: number;
    }> = [
      { id: 'cup-dispenser', pos: [-2.74, 0.58, -0.18], size: [0.76, 1.35, 0.65], ringY: 0.04, ringR: 0.36 },
      { id: 'jar-marshmallows', pos: [-2.28, 0.28, 0.44], size: [0.50, 0.68, 0.50], ringY: 0.04, ringR: 0.28 },
      { id: 'jar-cinnamon', pos: [-1.78, 0.26, 0.46], size: [0.44, 0.62, 0.46], ringY: 0.04, ringR: 0.24 },
      { id: 'jar-cider', pos: [-1.30, 0.26, 0.46], size: [0.44, 0.62, 0.46], ringY: 0.04, ringR: 0.24 },
      { id: 'brew-lever', pos: [-0.92, 0.32, 0.26], size: [0.64, 0.82, 0.62], ringY: 0.04, ringR: 0.31 },
      { id: 'serve-tray', pos: [0.0, 0.26, 0.22], size: [1.18, 0.68, 0.72], ringY: 0.05, ringR: 0.46 },
      { id: 'sleeve-basket', pos: [1.02, 0.22, 0.44], size: [0.62, 0.50, 0.50], ringY: 0.04, ringR: 0.32 },
      { id: 'heater-crank', pos: [1.80, 0.34, 0.06], size: [0.98, 0.76, 0.74], ringY: 0.04, ringR: 0.44 },
      { id: 'coin-jar', pos: [2.58, 0.32, 0.22], size: [0.62, 0.74, 0.58], ringY: 0.04, ringR: 0.31 },
      { id: 'recipe-board', pos: [-2.28, 1.44, -0.57], size: [0.76, 0.96, 0.20] },
    ];

    const boxMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
    this.disposables.push(boxMat);

    for (const d of defs) {
      const geo = new THREE.BoxGeometry(d.size[0], d.size[1], d.size[2]);
      const mesh = new THREE.Mesh(geo, boxMat);
      mesh.position.set(d.pos[0], d.pos[1], d.pos[2]);
      mesh.userData.stationId = d.id;
      this.scene.add(mesh);
      this.disposables.push(geo);

      if (d.id === 'recipe-board') {
        this.recipeBoardHitbox = mesh;
      }

      let ring: THREE.Mesh | null = null;
      if (d.ringR && d.ringY !== undefined) {
        const ringGeo = new THREE.RingGeometry(d.ringR * 0.78, d.ringR, 32);
        ringGeo.rotateX(-Math.PI / 2);
        const ringMat = new THREE.MeshBasicMaterial({
          color: '#ffd06b',
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        });
        ring = new THREE.Mesh(ringGeo, ringMat);
        ring.position.set(d.pos[0], d.ringY, d.pos[2]);
        ring.renderOrder = 2;
        this.scene.add(ring);
        this.disposables.push(ringGeo, ringMat);
      }

      this.hitboxes.push({ stationId: d.id, mesh, ring, baseY: d.ringY ?? 0 });
    }
  }

  private async loadAssets(): Promise<void> {
    const [models, backdropTex, midTex, regTex, busyTex, sweetTex] = await Promise.all([
      loadKioskModels(),
      loadTextureSafe('textures/street_backdrop.jpg', true),
      loadTextureSafe('textures/street_midground.webp', true),
      loadTextureSafe('textures/customer_regular.webp', true),
      loadTextureSafe('textures/customer_busy.webp', true),
      loadTextureSafe('textures/customer_sweet.webp', true),
    ]);

    if (this.disposed) return;
    this.mountAssets(models, backdropTex, midTex, regTex, busyTex, sweetTex);
  }

  private mountAssets(
    models: { shell: THREE.Object3D | null; boiler: THREE.Object3D | null; props: THREE.Object3D | null },
    backdropTex: THREE.Texture | null,
    midTex: THREE.Texture | null,
    regTex: THREE.Texture | null,
    busyTex: THREE.Texture | null,
    sweetTex: THREE.Texture | null,
  ): void {
    const applyTexQuality = (tex: THREE.Texture | null): THREE.Texture | null => {
      if (!tex) return null;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.anisotropy = this.maxAnisotropy;
      tex.needsUpdate = true;
      return tex;
    };

    if (applyTexQuality(backdropTex) && this.backdropMesh) {
      const mat = this.backdropMesh.material as THREE.MeshBasicMaterial;
      mat.map = backdropTex;
      mat.color.set('#ffffff');
      mat.needsUpdate = true;
      this.disposables.push(backdropTex!);
    }

    if (applyTexQuality(midTex) && this.midgroundMesh) {
      const mat = this.midgroundMesh.material as THREE.MeshBasicMaterial;
      mat.map = midTex;
      mat.visible = true;
      mat.needsUpdate = true;
      this.disposables.push(midTex!);
    }

    if (applyTexQuality(regTex)) this.customerTextures['regular-commuter'] = regTex!;
    if (applyTexQuality(busyTex)) this.customerTextures['busy-commuter'] = busyTex!;
    if (applyTexQuality(sweetTex)) this.customerTextures['sweet-tooth'] = sweetTex!;

    // Fallback procedural textures (only used when GLB lacks embedded PBR map)
    const woodTex = makeWoodTexture();
    const knitTex = makeKnitPatternTexture('#b43d2c', '#f5e6c8');
    const signTex = makeSignTexture();
    const heaterDialTex = makeDialTexture('HEATER', true);
    const boilerDialTex = makeDialTexture('TEMP', false);
    const mallowLabel = makeLabelTexture('MALLOWS', 'TOPPING', '#7c3c1e');
    const cinnLabel = makeLabelTexture('CINNAMON', 'SPICE', '#7b3112');
    const ciderLabel = makeLabelTexture('CIDER', 'APPLE BASE', '#a35612');
    const coinLabel = makeLabelTexture('COINS', 'UPGRADES', '#9e7013');
    const recipeBoardTex = makeRecipeBoardTexture();
    this.specialBoardCalmTex = makeSpecialBoardTexture(false);
    this.specialBoardGustTex = makeSpecialBoardTexture(true);

    this.disposables.push(
      woodTex,
      knitTex,
      signTex,
      heaterDialTex,
      boilerDialTex,
      mallowLabel,
      cinnLabel,
      ciderLabel,
      coinLabel,
      recipeBoardTex,
      this.specialBoardCalmTex,
      this.specialBoardGustTex,
    );

    let shadowCastersAssigned = 0;
    let mountedModelCount = 0;

    const register = (root: THREE.Object3D | null) => {
      if (!root) return;
      mountedModelCount++;
      enforceMaterialColorSpaces(root, this.maxAnisotropy);
      this.scene.add(root);
      root.updateMatrixWorld(true);
      root.traverse((obj) => {
        if (obj.name) {
          this.nodes[obj.name] = obj;
          this.baseScales.set(obj.name, obj.scale.clone());
          this.basePositions.set(obj.name, obj.position.clone());
          this.baseRotations.set(obj.name, obj.rotation.clone());
        }

        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          if (m.userData.__isOutline) return;

          const clearGlass = isClearJarGlass(m.name);
          const frostedSideWindow = /SideWindow.*_Glass/i.test(m.name);
          const isTransparentGlass = clearGlass || frostedSideWindow;

          // Explicit renderOrder: opaque = 0, transparent glass = 1
          m.renderOrder = isTransparentGlass ? 1 : 0;

          // Hero-only shadow casters (<= 16 total for mobile GPU budget)
          const parentName = m.parent?.name ?? '';
          const wantsShadow =
            !isTransparentGlass &&
            shadowCastersAssigned < MAX_SHADOW_CASTERS &&
            (isShadowHero(m.name) || (isShadowHero(parentName) && /Body|Dome|Static|Core/i.test(m.name)));
          if (wantsShadow) {
            m.castShadow = true;
            shadowCastersAssigned++;
          } else {
            m.castShadow = false;
          }
          m.receiveShadow = !isTransparentGlass && !/Bulb|Glow|Steam/i.test(m.name);

          // Preserve packed PBR textures from Blender GLBs; only apply fallbacks when missing
          const existingStd = m.material as THREE.MeshStandardMaterial;
          const hasPbrMap = Boolean(existingStd && existingStd.map);

          // Track Blender SideWindow*_Glass materials for zero-overlap frost gust tinting
          if (frostedSideWindow && existingStd?.isMeshStandardMaterial) {
            this.sideWindowGlassEntries.push({
              mat: existingStd,
              baseColor: existingStd.color.clone(),
              baseEmissive: existingStd.emissive ? existingStd.emissive.clone() : new THREE.Color('#000000'),
              baseEmissiveIntensity: existingStd.emissiveIntensity ?? 0,
            });
          }

          // Anti-z-fighting polygonOffset on coplanar labels, dials, wall boards, plaques & grates
          if (hasPbrMap && !isTransparentGlass && /Label|DialFace|HeaterDial|Board|Plaque|Grate|SignFace/i.test(m.name)) {
            existingStd.polygonOffset = true;
            existingStd.polygonOffsetFactor = -1;
            existingStd.polygonOffsetUnits = -1;
          }

          // Matte paper/printed label lookdev polish: cut glare so baked serif text reads crisp
          if (
            hasPbrMap &&
            !isTransparentGlass &&
            !/SignPlaque/i.test(m.name) &&
            /Label|DialFace|HeaterDial|Board|Plaque|SignFace/i.test(m.name)
          ) {
            existingStd.roughness = Math.max(existingStd.roughness ?? 0.8, 0.94);
            existingStd.metalness = 0.0;
            existingStd.envMapIntensity = 0.22;
            if (existingStd.color) {
              existingStd.color.setRGB(0.84, 0.80, 0.76);
            }
            existingStd.needsUpdate = true;
          }

          // Rich metallic specular response on copper/brass hero fittings under warm RoomEnvironment IBL
          if (
            !isTransparentGlass &&
            existingStd?.isMeshStandardMaterial &&
            (/Boiler|Brass|Copper|Coin|Bell|Lever|Crank/i.test(m.name) || existingStd.metalness >= 0.5) &&
            !/Label|DialFace|HeaterDial|Board|Plaque|SignFace/i.test(m.name)
          ) {
            existingStd.envMapIntensity = Math.max(existingStd.envMapIntensity ?? 1, 1.18);
            if (typeof existingStd.roughness === 'number' && existingStd.metalness >= 0.5) {
              existingStd.roughness = Math.min(existingStd.roughness, 0.42);
            }
            existingStd.needsUpdate = true;
          }

          if ((m.name === 'CounterTop' || m.name === 'WindowSill' || m.name.startsWith('Trim')) && !hasPbrMap) {
            m.material = new THREE.MeshStandardMaterial({
              map: woodTex,
              roughness: 0.62,
              metalness: 0.04,
            });
          } else if (clearGlass) {
            // Lightweight MeshStandardMaterial glass with crisp specular highlight
            const glassMat = new THREE.MeshStandardMaterial({
              color: '#eef7fc',
              roughness: 0.09,
              metalness: 0.08,
              envMapIntensity: 1.35,
              transparent: true,
              opacity: 0.22,
              depthWrite: false,
            });
            m.material = glassMat;
            this.disposables.push(glassMat);
          } else if (m.name === 'KnitSleeve' && !hasPbrMap) {
            m.material = new THREE.MeshStandardMaterial({
              map: knitTex,
              roughness: 0.9,
            });
          } else if (m.name === 'SignPlaqueFace') {
            this.signMesh = m;
          } else if (m.name === 'JarMarshmallows_Label' && !hasPbrMap) {
            m.visible = false;
            this.addDecalOnNode(m, mallowLabel, 0.27, 0.14);
          } else if (m.name === 'JarCinnamon_Label' && !hasPbrMap) {
            m.visible = false;
            this.addDecalOnNode(m, cinnLabel, 0.22, 0.12);
          } else if (m.name === 'JarSpicedApple_Label' && !hasPbrMap) {
            m.visible = false;
            this.addDecalOnNode(m, ciderLabel, 0.22, 0.12);
          } else if ((m.name === 'CoinJarLabel' || m.name === 'CoinJar_Label') && !hasPbrMap) {
            m.visible = false;
            this.addDecalOnNode(m, coinLabel, 0.26, 0.14);
          } else if (/FairyBulb|FairyLights/i.test(m.name) && existingStd?.isMeshStandardMaterial) {
            if (!existingStd.emissive || existingStd.emissive.getHex() === 0) {
              existingStd.emissive = new THREE.Color('#ffcf75');
              existingStd.emissiveIntensity = 0.95;
            }
            this.fairyBulbMaterials.push(existingStd);
          }

          // Subtle storybook warm-ink outline on hero props
          if (isOutlineHero(m.name)) {
            const outline = addStorybookOutline(m, 1.028, '#2c160c', 0.68);
            if (outline) {
              this.disposables.push(outline.material as THREE.Material);
            }
          }
        }
      });
    };

    register(models.shell);
    register(models.boiler);
    register(models.props);

    this.shadowCasterCount = shadowCastersAssigned;

    // Collect visual depletion tiers from loaded GLB hierarchy (v3 manifest)
    this.cupSlots = collectIndexedNodes(this.nodes, 'CupSlot_');
    this.tallCupSlots = collectIndexedNodes(this.nodes, 'TallCupSlot_');
    this.mallowTiers = collectIndexedNodes(this.nodes, 'MallowTier_');
    this.cinnTiers = collectIndexedNodes(this.nodes, 'CinnTier_');
    this.ciderTiers = collectIndexedNodes(this.nodes, 'CiderTier_');

    // Align WallRecipeBoard hitbox directly to loaded node position
    if (this.nodes.WallRecipeBoard && this.recipeBoardHitbox) {
      this.nodes.WallRecipeBoard.getWorldPosition(this.tmpVecA);
      this.recipeBoardHitbox.position.set(this.tmpVecA.x, this.tmpVecA.y, this.tmpVecA.z + 0.04);
    }

    // Refresh key anchors from actual loaded GLB node world positions
    this.syncAnchorsFromNodes();

    // Hide fallback pour stream if Blender GLB ships its own BrewPourStream
    if (this.nodes.BrewPourStream) {
      this.hasGlbPourStream = true;
      this.nodes.BrewPourStream.visible = false;
      if (this.fallbackPourStream) this.fallbackPourStream.visible = false;
    }

    // Only mount flat procedural fallback overlays when a GLB node (or its child meshes) lacks an embedded PBR texture map
    const hasEmbeddedMap = (node?: THREE.Object3D): boolean => {
      if (!node) return false;
      let found = false;
      node.traverse((child) => {
        if (found) return;
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh) return;
        const mat = mesh.material as THREE.MeshStandardMaterial;
        if (mat && mat.map) found = true;
      });
      return found;
    };

    if (!hasEmbeddedMap(this.signMesh ?? this.nodes.SignPlaqueFace)) {
      const signGeo = new THREE.PlaneGeometry(2.58, 0.36);
      const signMat = new THREE.MeshBasicMaterial({ map: signTex });
      const signPlane = new THREE.Mesh(signGeo, signMat);
      signPlane.position.set(0, 2.52, -0.51);
      this.scene.add(signPlane);
      this.disposables.push(signGeo, signMat);
    }

    if (!hasEmbeddedMap(this.nodes.BoilerDialFace)) {
      const bDialGeo = new THREE.CircleGeometry(0.115, 28);
      const bDialMat = new THREE.MeshBasicMaterial({ map: boilerDialTex });
      const bDial = new THREE.Mesh(bDialGeo, bDialMat);
      bDial.position.set(-1.52, 0.525, 0.21);
      this.scene.add(bDial);
      this.disposables.push(bDialGeo, bDialMat);
    }

    if (!hasEmbeddedMap(this.nodes.HeaterDial)) {
      const hDialGeo = new THREE.CircleGeometry(0.228, 32);
      const hDialMat = new THREE.MeshBasicMaterial({ map: heaterDialTex });
      const hDial = new THREE.Mesh(hDialGeo, hDialMat);
      hDial.position.set(1.55, 0.42, 0.14);
      this.scene.add(hDial);
      this.disposables.push(hDialGeo, hDialMat);
    }

    if (this.nodes.WallRecipeBoard && !hasEmbeddedMap(this.nodes.WallRecipeBoard_Face ?? this.nodes.WallRecipeBoard)) {
      this.addBoardDecal(this.nodes.WallRecipeBoard, recipeBoardTex, 0.58, 0.72);
    }
    if (this.nodes.WallSpecialBoard && !hasEmbeddedMap(this.nodes.WallSpecialBoard_Face ?? this.nodes.WallSpecialBoard)) {
      this.specialBoardMat = this.addBoardDecal(
        this.nodes.WallSpecialBoard,
        this.specialBoardCalmTex,
        0.58,
        0.72,
      );
    }

    // Trigger one clean shadow bake after models mount
    this.modelsLoaded = mountedModelCount;
    this.assetsReady = true;
    this.shadowDirty = true;
  }

  private syncAnchorsFromNodes(): void {
    if (this.nodes.DrinkMug) {
      this.nodes.DrinkMug.getWorldPosition(this.tmpVecA);
      this.mugAnchor.set(this.tmpVecA.x, this.tmpVecA.y + 0.24, this.tmpVecA.z);
    }
    const spigotNode = this.nodes.SpigotTip ?? this.nodes.BoilerSpigot;
    if (spigotNode) {
      spigotNode.getWorldPosition(this.tmpVecA);
      this.spigotAnchor.copy(this.tmpVecA);
    }
    if (this.nodes.BoilerCopperStatic ?? this.nodes.CopperBoiler) {
      const bNode = this.nodes.BoilerCopperStatic ?? this.nodes.CopperBoiler;
      bNode.getWorldPosition(this.tmpVecA);
      this.boilerVentAnchor.set(this.tmpVecA.x + 0.14, this.tmpVecA.y + 0.96, this.tmpVecA.z - 0.05);
    }
    if (this.nodes.CoinJar) {
      this.nodes.CoinJar.getWorldPosition(this.tmpVecA);
      this.coinJarAnchor.set(this.tmpVecA.x, this.tmpVecA.y + 0.34, this.tmpVecA.z);
    }
    if (this.nodes.JarMarshmallows) {
      this.nodes.JarMarshmallows.getWorldPosition(this.tmpVecA);
      this.mallowJarAnchor.set(this.tmpVecA.x, this.tmpVecA.y + 0.28, this.tmpVecA.z);
    }
  }

  private addBoardDecal(
    target: THREE.Object3D,
    tex: THREE.Texture,
    w: number,
    h: number,
  ): THREE.MeshBasicMaterial {
    target.updateWorldMatrix(true, false);
    target.getWorldPosition(this.tmpVecA);
    const geo = new THREE.PlaneGeometry(w, h);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const plane = new THREE.Mesh(geo, mat);
    plane.position.set(this.tmpVecA.x, this.tmpVecA.y, this.tmpVecA.z + 0.032);
    this.scene.add(plane);
    this.disposables.push(geo, mat);
    return mat;
  }

  private addDecalOnNode(target: THREE.Mesh, tex: THREE.Texture, w: number, h: number): void {
    target.updateWorldMatrix(true, false);
    target.getWorldPosition(this.tmpVecA);
    const geo = new THREE.PlaneGeometry(w, h);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const plane = new THREE.Mesh(geo, mat);
    plane.position.set(this.tmpVecA.x, this.tmpVecA.y + 0.04, this.tmpVecA.z + 0.04);
    this.scene.add(plane);
    this.disposables.push(geo, mat);
  }

  public triggerLeverAnim(): void {
    this.leverAnim = 1.0;
    feedbackSystem.popObject('BrewLever', 0.16);
    this.shadowDirty = true;
  }

  public triggerCrankAnim(): void {
    this.crankAnim = 1.0;
    feedbackSystem.popObject('HeaterUnit', 0.14);
    this.shadowDirty = true;
  }

  public triggerServeBurst(): void {
    this.servePulse = 1.0;
    this.spawnSparkleBurst(this.sparklePool.length, 1.0);
  }

  private spawnSparkleBurst(count: number, scale = 1.0): void {
    let spawned = 0;
    for (let i = 0; i < this.sparklePool.length && spawned < count; i++) {
      const p = this.sparklePool[i];
      const angle = (spawned / Math.max(1, count)) * Math.PI * 2 + Math.random() * 0.25;
      const spd = (0.65 + Math.random() * 0.85) * scale;
      p.age = 0;
      p.life = 0.65 + Math.random() * 0.4;
      p.vx = Math.cos(angle) * spd * 0.72;
      p.vy = (0.85 + Math.random() * 1.1) * scale;
      p.vz = Math.sin(angle) * spd * 0.4;
      p.mesh.position.set(this.mugAnchor.x, this.mugAnchor.y + 0.18, this.mugAnchor.z);
      spawned++;
    }
  }

  private spawnMarshmallowArcs(count = 4): void {
    this.scoopAnim = 1.0;
    let spawned = 0;
    for (let i = 0; i < this.mallowPool.length && spawned < count; i++) {
      const p = this.mallowPool[i];
      if (p.age < p.life) continue;
      p.age = -spawned * 0.05;
      p.life = 0.44 + Math.random() * 0.1;
      p.start.set(this.mallowJarAnchor.x + 0.08, this.mallowJarAnchor.y + 0.16, this.mallowJarAnchor.z);
      p.end.set(
        this.mugAnchor.x + (Math.random() - 0.5) * 0.14,
        this.mugAnchor.y + 0.08,
        this.mugAnchor.z + (Math.random() - 0.5) * 0.12,
      );
      p.arcHeight = 0.34 + Math.random() * 0.16;
      p.mesh.visible = true;
      spawned++;
    }
  }

  private spawnCinnamonBurst(): void {
    for (let i = 0; i < this.cinnamonPool.length; i++) {
      const p = this.cinnamonPool[i];
      const ang = (i / this.cinnamonPool.length) * Math.PI * 2;
      p.age = 0;
      p.life = 0.52 + Math.random() * 0.25;
      p.vx = Math.cos(ang) * (0.22 + Math.random() * 0.25);
      p.vy = 0.38 + Math.random() * 0.42;
      p.vz = Math.sin(ang) * (0.14 + Math.random() * 0.18);
      p.mesh.position.set(this.mugAnchor.x, this.mugAnchor.y + 0.26, this.mugAnchor.z);
    }
  }

  private spawnCoinArcs(count = 5): void {
    let spawned = 0;
    for (let i = 0; i < this.coinPool.length && spawned < count; i++) {
      const p = this.coinPool[i];
      p.age = -spawned * 0.065;
      p.life = 0.62 + Math.random() * 0.12;
      p.start.set(
        this.mugAnchor.x + (Math.random() - 0.5) * 0.25,
        this.mugAnchor.y + 0.12,
        this.mugAnchor.z,
      );
      p.end.set(
        this.coinJarAnchor.x + (Math.random() - 0.5) * 0.08,
        this.coinJarAnchor.y + 0.05,
        this.coinJarAnchor.z,
      );
      p.arcHeight = 0.85 + Math.random() * 0.32;
      p.mesh.visible = false;
      spawned++;
    }
  }

  public setMobile(isMobile: boolean): void {
    this.isMobile = isMobile;
    this.maxAnisotropy = Math.min(
      this.renderer.capabilities.getMaxAnisotropy(),
      this.isMobile ? 4 : 8,
    );
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.isMobile ? 1.5 : 2));
    const size = this.getViewportSize();
    this.adjustCameraForAspect(size.w, size.h);
  }

  public handleResize(): void {
    const { w, h } = this.getViewportSize();
    this.camera.aspect = w / h;
    this.adjustCameraForAspect(w, h);
    this.renderer.setSize(w, h, false);
  }

  private adjustCameraForAspect(width?: number, height?: number): void {
    const size = width && height ? { w: width, h: height } : this.getViewportSize();
    const aspect = size.w / Math.max(1, size.h);
    if (aspect < 1.55) {
      this.camBaseFov = 54;
      this.camBaseZ = 5.55;
    } else if (aspect > 2.0) {
      this.camBaseFov = 44;
      this.camBaseZ = 5.15;
    } else {
      this.camBaseFov = 48;
      this.camBaseZ = 5.15;
    }
    this.camera.fov = this.camBaseFov;
    this.camera.updateProjectionMatrix();
  }

  private updatePointerNdc(e: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  private handlePointerMove(e: PointerEvent): void {
    this.updatePointerNdc(e);
    this.parallaxTarget.set(this.pointerNdc.x * 0.22, this.pointerNdc.y * 0.08);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.hitboxes.map((h) => h.mesh), false);
    const nextHover = hits.length > 0 ? (hits[0].object.userData.stationId as StationId) : null;
    if (nextHover !== this.hoveredStation) {
      this.hoveredStation = nextHover;
      this.renderer.domElement.style.cursor = nextHover ? 'pointer' : 'default';
    }
  }

  private handlePointerDown(e: PointerEvent): void {
    this.updatePointerNdc(e);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.hitboxes.map((h) => h.mesh), false);
    if (hits.length > 0) {
      const stationId = hits[0].object.userData.stationId as StationId;
      if (stationId === 'brew-lever') this.triggerLeverAnim();
      if (stationId === 'heater-crank') this.triggerCrankAnim();
      this.onInteractStation(stationId);
    }
  }

  private loop(): void {
    if (this.disposed) return;
    this.timer.update();
    const dtSec = Math.min(Math.max(this.timer.getDelta(), 0), 0.1);
    const dtMs = dtSec * 1000;
    this.elapsedSec += dtSec;

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const stateBefore = this.getState();

    // Keep FeedbackSystem settings synced with player accessibility toggles
    feedbackSystem.updateSettings({
      shakeStrength: stateBefore.settings.shakeStrength,
      reducedMotion: stateBefore.settings.reducedMotion,
      reduceFlashing: stateBefore.settings.reduceFlashing,
    });

    // Apply single-owner hit-stop scaling ONLY while actively playing
    const simScale =
      stateBefore.phase === 'playing' && !stateBefore.isPaused
        ? feedbackSystem.getTimeScale(nowMs)
        : 1.0;

    this.onTick(dtMs * simScale);
    this.syncVisuals(dtSec, nowMs);

    // Dirty-only shadow baking (0 shadow passes during steady idle frames!)
    if (this.renderer.shadowMap.enabled && this.shadowDirty) {
      this.renderer.shadowMap.needsUpdate = true;
      this.shadowDirty = false;
      this.shadowUpdatesCount++;
    }

    this.renderer.render(this.scene, this.camera);
  }

  private detectFeelTransitions(s: GameState, nowMs: number): void {
    const drink = s.activeOrder?.drink;
    const hasCup = Boolean(drink?.hasCup);
    const isBrewing = Boolean(drink?.isBrewing);
    const brewCompleted = Boolean(drink?.brewCompleted);
    const baseType = drink?.baseType ?? null;
    const mallowCount = drink?.marshmallowCount ?? 0;
    const hasCinnamon = Boolean(drink?.hasCinnamon);
    const hasSleeve = Boolean(drink?.hasSleeve);

    if (!this.statePrimed) {
      this.statePrimed = true;
      this.lastServedCount = s.travelersServedToday;
      this.lastExpiredCount = s.travelersExpiredToday;
      this.lastCoins = s.profile.coins;
      this.lastHasCup = hasCup;
      this.lastIsBrewing = isBrewing;
      this.lastBrewCompleted = brewCompleted;
      this.lastBaseType = baseType;
      this.lastMallowCount = mallowCount;
      this.lastHasCinnamon = hasCinnamon;
      this.lastHasSleeve = hasSleeve;
      this.lastGustActive = s.isGustActive;
      this.lastHeaterPct = s.streetHeaterPct;
      return;
    }

    if (s.travelersServedToday > this.lastServedCount) {
      const ev = s.lastEvaluation;
      const band = ev?.band ?? 'Good';
      const payout = ev?.totalPayout ?? 10;
      const xp = ev?.comfortXp ?? 20;

      if (band === 'Excellent') {
        feedbackSystem.feedback('large', {
          popKey: 'CoinJar',
          floatingPop: {
            xPct: 50,
            yPct: 40,
            text: `EXCELLENT! ★★★`,
            subtext: `+${payout} · +${xp} XP`,
            kind: 'combo',
          },
          nowMs,
        });
        this.spawnCoinArcs(6);
      } else if (band === 'Good' || band === 'Okay') {
        feedbackSystem.feedback('medium', {
          popKey: 'CoinJar',
          floatingPop: {
            xPct: 50,
            yPct: 42,
            text: `+${payout}`,
            subtext: `${band} · +${xp} XP`,
            kind: 'reward',
          },
          nowMs,
        });
        this.spawnCoinArcs(4);
      } else {
        feedbackSystem.feedback('small', {
          floatingPop: {
            xPct: 50,
            yPct: 42,
            text: `+${payout}`,
            subtext: band,
            kind: 'warn',
          },
          nowMs,
        });
        this.spawnCoinArcs(2);
      }
      this.servePulse = 1.0;
      this.shadowDirty = true;
    } else if (s.profile.coins > this.lastCoins && s.travelersServedToday === this.lastServedCount) {
      feedbackSystem.popObject('CoinJar', 0.16, nowMs);
      this.shadowDirty = true;
    }

    if (s.travelersExpiredToday > this.lastExpiredCount) {
      feedbackSystem.feedback('small', {
        floatingPop: {
          xPct: 52,
          yPct: 36,
          text: 'Chilly miss!',
          kind: 'warn',
        },
        nowMs,
      });
    }

    if (hasCup !== this.lastHasCup) {
      this.shadowDirty = true;
      if (hasCup) {
        feedbackSystem.feedback('small', { popKey: 'DrinkMug', nowMs });
      }
    }

    if (baseType === 'cider' && this.lastBaseType !== 'cider') {
      feedbackSystem.feedback('small', { popKey: 'JarSpicedApple', nowMs });
    }

    if (isBrewing && !this.lastIsBrewing) {
      this.leverAnim = 1.0;
      this.shadowDirty = true;
      feedbackSystem.feedback('small', { popKey: 'BrewLever', nowMs });
    }

    if (brewCompleted && !this.lastBrewCompleted) {
      this.shadowDirty = true;
      feedbackSystem.feedback('medium', {
        popKey: 'DrinkMug',
        hitStopMs: 0,
        floatingPop: { xPct: 50, yPct: 56, text: 'Hot & Ready!', kind: 'info' },
        nowMs,
      });
    }

    if (mallowCount > this.lastMallowCount) {
      this.spawnMarshmallowArcs(4);
      feedbackSystem.feedback('small', {
        popKey: 'JarMarshmallows',
        floatingPop: { xPct: 44, yPct: 54, text: '+Mallows', kind: 'info' },
        nowMs,
      });
    }

    if (hasCinnamon && !this.lastHasCinnamon) {
      this.spawnCinnamonBurst();
      feedbackSystem.feedback('small', {
        popKey: 'JarCinnamon',
        floatingPop: { xPct: 48, yPct: 54, text: '+Spice', kind: 'info' },
        nowMs,
      });
    }

    if (hasSleeve && !this.lastHasSleeve) {
      feedbackSystem.feedback('small', {
        popKey: 'SleeveBasket',
        floatingPop: { xPct: 54, yPct: 56, text: '+Sleeve', kind: 'reward' },
        nowMs,
      });
    }

    if (s.streetHeaterPct - this.lastHeaterPct >= 8) {
      this.shadowDirty = true;
      feedbackSystem.feedback('small', {
        popKey: 'HeaterUnit',
        floatingPop: { xPct: 76, yPct: 58, text: 'Warmer!', kind: 'info' },
        nowMs,
      });
    }

    if (s.isGustActive !== this.lastGustActive && this.specialBoardMat) {
      const nextTex = s.isGustActive ? this.specialBoardGustTex : this.specialBoardCalmTex;
      if (nextTex) {
        this.specialBoardMat.map = nextTex;
        this.specialBoardMat.needsUpdate = true;
      }
    }

    this.lastServedCount = s.travelersServedToday;
    this.lastExpiredCount = s.travelersExpiredToday;
    this.lastCoins = s.profile.coins;
    this.lastHasCup = hasCup;
    this.lastIsBrewing = isBrewing;
    this.lastBrewCompleted = brewCompleted;
    this.lastBaseType = baseType;
    this.lastMallowCount = mallowCount;
    this.lastHasCinnamon = hasCinnamon;
    this.lastHasSleeve = hasSleeve;
    this.lastGustActive = s.isGustActive;
    this.lastHeaterPct = s.streetHeaterPct;
  }

  private applyPopScale(nodeName: string, nowMs: number, yMultiplier = 1): boolean {
    const node = this.nodes[nodeName];
    const base = this.baseScales.get(nodeName);
    if (!node || !base) return false;
    const sc = feedbackSystem.sampleScale(nodeName, nowMs);
    node.scale.set(base.x * sc.x, base.y * sc.y * yMultiplier, base.z * sc.z);
    return Math.abs(sc.x - 1) > 0.002 || Math.abs(sc.y - 1) > 0.002;
  }

  private isStationLowStock(stationId: StationId, s: GameState): boolean {
    const low = (id: keyof GameState['inventory']) => {
      const entry = s.inventory[id];
      return entry.amount / Math.max(1, entry.capacity) <= 0.25;
    };
    switch (stationId) {
      case 'cup-dispenser':
        return low('cups');
      case 'jar-marshmallows':
        return low('marshmallows');
      case 'jar-cinnamon':
        return low('cinnamon');
      case 'jar-cider':
        return low('cider');
      case 'heater-crank':
        return low('fuel');
      case 'brew-lever':
        return low('cocoa') || low('milk');
      default:
        return false;
    }
  }

  private updateDepletionVisuals(s: GameState, dtSec: number, hasTallCups: boolean): void {
    // 1. Stacked cups: CupSlot_0..7 (+ TallCupSlot_0..3 when upgrade owned)
    const cupsRatio = Math.max(0, Math.min(1, s.inventory.cups.amount / Math.max(1, s.inventory.cups.capacity)));
    const activeSlots = this.cupSlots.length + (hasTallCups ? this.tallCupSlots.length : 0);
    if (activeSlots > 0) {
      const visibleCount = s.inventory.cups.amount <= 0 ? 0 : Math.min(activeSlots, Math.ceil(cupsRatio * activeSlots));
      for (let i = 0; i < this.cupSlots.length; i++) {
        this.cupSlots[i].visible = i < visibleCount;
      }
      for (let i = 0; i < this.tallCupSlots.length; i++) {
        this.tallCupSlots[i].visible = hasTallCups && this.cupSlots.length + i < visibleCount;
      }
      if (visibleCount !== this.lastDepletionCupCount) {
        this.lastDepletionCupCount = visibleCount;
        this.shadowDirty = true;
      }
    }

    // 2. Marshmallow tiers (bottom-to-top) or *_Contents scale fallback
    const mallowRatio = Math.max(
      0,
      Math.min(1, s.inventory.marshmallows.amount / Math.max(1, s.inventory.marshmallows.capacity)),
    );
    if (this.mallowTiers.length > 0) {
      const n = s.inventory.marshmallows.amount <= 0 ? 0 : Math.ceil(mallowRatio * this.mallowTiers.length);
      for (let i = 0; i < this.mallowTiers.length; i++) {
        this.mallowTiers[i].visible = i < n;
      }
      if (n !== this.lastMallowTierCount) {
        this.lastMallowTierCount = n;
        this.shadowDirty = true;
      }
    } else if (this.nodes.JarMarshmallows_Contents) {
      const base = this.baseScales.get('JarMarshmallows_Contents');
      this.nodes.JarMarshmallows_Contents.visible = mallowRatio > 0;
      if (base) this.nodes.JarMarshmallows_Contents.scale.y = base.y * Math.max(0.05, mallowRatio);
    }

    // 3. Cinnamon tiers (bottom-to-top) or *_Contents scale fallback
    const cinnRatio = Math.max(
      0,
      Math.min(1, s.inventory.cinnamon.amount / Math.max(1, s.inventory.cinnamon.capacity)),
    );
    if (this.cinnTiers.length > 0) {
      const n = s.inventory.cinnamon.amount <= 0 ? 0 : Math.ceil(cinnRatio * this.cinnTiers.length);
      for (let i = 0; i < this.cinnTiers.length; i++) {
        this.cinnTiers[i].visible = i < n;
      }
      if (n !== this.lastCinnTierCount) {
        this.lastCinnTierCount = n;
        this.shadowDirty = true;
      }
    } else if (this.nodes.JarCinnamon_Contents) {
      const base = this.baseScales.get('JarCinnamon_Contents');
      this.nodes.JarCinnamon_Contents.visible = cinnRatio > 0;
      if (base) this.nodes.JarCinnamon_Contents.scale.y = base.y * Math.max(0.05, cinnRatio);
    }

    // 4. Spiced Apple Cider tiers (bottom-to-top) or *_Contents scale fallback
    const ciderRatio = Math.max(
      0,
      Math.min(1, s.inventory.cider.amount / Math.max(1, s.inventory.cider.capacity)),
    );
    if (this.ciderTiers.length > 0) {
      const n = s.inventory.cider.amount <= 0 ? 0 : Math.ceil(ciderRatio * this.ciderTiers.length);
      for (let i = 0; i < this.ciderTiers.length; i++) {
        this.ciderTiers[i].visible = i < n;
      }
      if (n !== this.lastCiderTierCount) {
        this.lastCiderTierCount = n;
        this.shadowDirty = true;
      }
    } else if (this.nodes.JarSpicedApple_Contents) {
      const base = this.baseScales.get('JarSpicedApple_Contents');
      this.nodes.JarSpicedApple_Contents.visible = ciderRatio > 0;
      if (base) this.nodes.JarSpicedApple_Contents.scale.y = base.y * Math.max(0.05, ciderRatio);
    }

    // 5. BoilerSightLiquid (bottom-pivoted fuel level inside glass sight tube)
    const targetFuelRatio = Math.max(
      0.04,
      Math.min(1.0, s.inventory.fuel.amount / Math.max(1, s.inventory.fuel.capacity)),
    );
    this.fuelRatioCurrent = THREE.MathUtils.lerp(this.fuelRatioCurrent, targetFuelRatio, Math.min(1, dtSec * 6));
    if (this.nodes.BoilerSightLiquid) {
      const base = this.baseScales.get('BoilerSightLiquid');
      if (base) {
        this.nodes.BoilerSightLiquid.scale.y = base.y * this.fuelRatioCurrent;
      } else {
        this.nodes.BoilerSightLiquid.scale.y = this.fuelRatioCurrent;
      }
      this.nodes.BoilerSightLiquid.visible = s.inventory.fuel.amount > 0;
      const fuelQ = Math.round(this.fuelRatioCurrent * 20);
      if (fuelQ !== this.lastFuelRatioQ) {
        this.lastFuelRatioQ = fuelQ;
        this.shadowDirty = true;
      }
    }

    // 6. CoinStack smooth height reflecting coins earned
    const targetCoinHeight = Math.max(0.15, Math.min(1.4, s.profile.coins / 250));
    this.coinHeightCurrent = THREE.MathUtils.lerp(this.coinHeightCurrent, targetCoinHeight, Math.min(1, dtSec * 5));
    if (this.nodes.CoinStack) {
      const base = this.baseScales.get('CoinStack');
      if (base) {
        this.nodes.CoinStack.scale.set(base.x, base.y * this.coinHeightCurrent, base.z);
      } else {
        this.nodes.CoinStack.scale.y = this.coinHeightCurrent;
      }
      const coinQ = Math.round(this.coinHeightCurrent * 20);
      if (coinQ !== this.lastCoinRatioQ) {
        this.lastCoinRatioQ = coinQ;
        this.shadowDirty = true;
      }
    }
  }

  private syncVisuals(dtSec: number, nowMs: number): void {
    const s = this.getState();
    this.detectFeelTransitions(s, nowMs);

    // Smooth parallax + unscaled trauma micro-shake (snaps cleanly to 0,0,0 when settled)
    const targetX = s.settings.reducedMotion ? 0 : this.parallaxTarget.x;
    const targetY = s.settings.reducedMotion ? 0 : this.parallaxTarget.y;
    this.parallaxCurrent.x += (targetX - this.parallaxCurrent.x) * Math.min(1, dtSec * 5);
    this.parallaxCurrent.y += (targetY - this.parallaxCurrent.y) * Math.min(1, dtSec * 5);

    const shake = feedbackSystem.sampleShake(nowMs);
    this.camera.position.x = this.parallaxCurrent.x * 0.45 + shake.x;
    this.camera.position.y = this.camBaseY + this.parallaxCurrent.y * 0.26 + shake.y;
    this.camera.position.z = this.camBaseZ - shake.zoom * 1.4;
    this.camera.lookAt(0, 0.80, -0.35);
    this.camera.rotation.z += shake.roll;

    if (this.backdropMesh) {
      this.backdropMesh.position.x = -this.parallaxCurrent.x * 0.65;
    }

    // Upgrades visual toggles
    const hasCoil = s.profile.purchasedUpgradeIds.includes('copper-boiler-coil');
    const hasTallCups = s.profile.purchasedUpgradeIds.includes('tall-cup-stack');
    const hasSleeveUpgrade = s.profile.purchasedUpgradeIds.includes('knit-sleeve-basket');
    const hasFairy = s.profile.purchasedUpgradeIds.includes('fairy-lights');
    const hasAutoFeeder = s.profile.purchasedUpgradeIds.includes('auto-cup-feeder');
    const upgradeMask =
      (hasCoil ? 1 : 0) |
      (hasTallCups ? 2 : 0) |
      (hasSleeveUpgrade ? 4 : 0) |
      (hasFairy ? 8 : 0) |
      (hasAutoFeeder ? 16 : 0);
    if (upgradeMask !== this.lastUpgradeMask) {
      this.lastUpgradeMask = upgradeMask;
      this.shadowDirty = true;
    }

    if (this.nodes.BoilerCoil) this.nodes.BoilerCoil.visible = hasCoil;
    if (this.nodes.TallCupBonus) this.nodes.TallCupBonus.visible = hasTallCups;
    if (this.nodes.SleeveBasket) this.nodes.SleeveBasket.visible = hasSleeveUpgrade;
    if (this.nodes.FairyLights) this.nodes.FairyLights.visible = hasFairy;
    if (this.nodes.AutoFeederArm) this.nodes.AutoFeederArm.visible = hasAutoFeeder;

    // Visual depletion updates (cups, jar tiers, boiler sight fuel, coin stack)
    this.updateDepletionVisuals(s, dtSec, hasTallCups);

    // Drink mug progressive visual state + cozy slide under SpigotTip while brewing + squash/stretch pop
    const drink = s.activeOrder?.drink;
    const targetSlide = drink?.hasCup && drink.isBrewing ? 1 : 0;
    if (s.settings.reducedMotion) {
      this.mugSlide = targetSlide;
    } else {
      this.mugSlide = THREE.MathUtils.lerp(this.mugSlide, targetSlide, Math.min(1, dtSec * 8.5));
      if (Math.abs(this.mugSlide - targetSlide) < 0.002) this.mugSlide = targetSlide;
    }
    const slideQ = Math.round(this.mugSlide * 100);
    if (slideQ !== this.lastSlideQuant) {
      this.lastSlideQuant = slideQ;
      this.shadowDirty = true;
    }

    const mugRestPos = this.basePositions.get('DrinkMug') ?? this.mugRestFallback;
    const mugSlideX = THREE.MathUtils.lerp(0, this.spigotAnchor.x - mugRestPos.x, this.mugSlide);
    const mugSlideZ = THREE.MathUtils.lerp(0, this.spigotAnchor.z - mugRestPos.z, this.mugSlide);
    this.mugAnchor.set(mugRestPos.x + mugSlideX, mugRestPos.y + 0.24, mugRestPos.z + mugSlideZ);

    const isChildOfMug = (obj?: THREE.Object3D): boolean => {
      let cur = obj?.parent ?? null;
      while (cur) {
        if (cur === this.nodes.DrinkMug) return true;
        cur = cur.parent;
      }
      return false;
    };

    const applyMugFollowXZ = (name: string): void => {
      const node = this.nodes[name];
      const base = this.basePositions.get(name);
      if (!node || !base || isChildOfMug(node)) return;
      node.position.x = base.x + mugSlideX;
      node.position.z = base.z + mugSlideZ;
    };

    if (this.nodes.DrinkMug) {
      this.nodes.DrinkMug.visible = Boolean(drink?.hasCup);
      this.nodes.DrinkMug.position.set(mugRestPos.x + mugSlideX, mugRestPos.y, mugRestPos.z + mugSlideZ);
      if (this.applyPopScale('DrinkMug', nowMs, drink?.hasCup ? 1 : 0.05)) {
        this.shadowDirty = true;
      }
    }

    // Animated BrewPourStream (GLB node if available, else procedural fallback cylinder)
    const isPouring = Boolean(drink?.hasCup && drink.isBrewing && this.mugSlide > 0.35);
    const streamObj = this.hasGlbPourStream ? this.nodes.BrewPourStream : this.fallbackPourStream;
    if (streamObj) {
      streamObj.visible = isPouring;
      if (isPouring && drink) {
        const pulse = s.settings.reducedMotion ? 1 : 0.86 + Math.sin(this.elapsedSec * 28) * 0.14;
        if (this.hasGlbPourStream) {
          const base = this.baseScales.get('BrewPourStream');
          streamObj.scale.set((base?.x ?? 1) * pulse, base?.y ?? 1, (base?.z ?? 1) * pulse);
        } else {
          streamObj.scale.set(pulse, 1, pulse);
        }
        const mat = (streamObj as THREE.Mesh).material as THREE.MeshStandardMaterial;
        if (mat?.color) {
          mat.color.copy(drink.baseType === 'cider' ? this.pourCiderColor : this.pourCocoaColor);
          if (mat.emissive) {
            mat.emissive.copy(drink.baseType === 'cider' ? this.pourCiderEmissive : this.pourCocoaEmissive);
          }
        }
      }
    }

    // Liquid rise in mug (rests full at baseY ~ 0.397)
    if (this.nodes.LiquidCocoa) {
      const showCocoa = Boolean(drink?.hasCup && drink.baseType === 'cocoa' && (drink.isBrewing || drink.brewCompleted));
      this.nodes.LiquidCocoa.visible = showCocoa;
      applyMugFollowXZ('LiquidCocoa');
      if (showCocoa && drink) {
        const baseY = this.basePositions.get('LiquidCocoa')?.y ?? 0.397;
        const fill = drink.brewCompleted ? 1 : Math.max(0.15, drink.brewProgress);
        this.nodes.LiquidCocoa.position.y = baseY - (1 - fill) * 0.16;
      }
    }
    if (this.nodes.LiquidCider) {
      const showCider = Boolean(drink?.hasCup && drink.baseType === 'cider' && (drink.baseAdded || drink.isBrewing || drink.brewCompleted));
      this.nodes.LiquidCider.visible = showCider;
      applyMugFollowXZ('LiquidCider');
      if (showCider && drink) {
        const baseY = this.basePositions.get('LiquidCider')?.y ?? 0.397;
        const fill = drink.brewCompleted ? 1 : drink.isBrewing ? 0.55 + drink.brewProgress * 0.45 : 0.45;
        this.nodes.LiquidCider.position.y = baseY - (1 - fill) * 0.16;
      }
    }
    if (this.nodes.MarshmallowsLayer) {
      this.nodes.MarshmallowsLayer.visible = Boolean(drink && drink.marshmallowCount > 0);
      applyMugFollowXZ('MarshmallowsLayer');
    }
    if (this.nodes.CinnamonDust) {
      this.nodes.CinnamonDust.visible = Boolean(drink?.hasCinnamon);
      applyMugFollowXZ('CinnamonDust');
    }
    if (this.nodes.KnitSleeve) {
      this.nodes.KnitSleeve.visible = Boolean(drink?.hasSleeve);
      applyMugFollowXZ('KnitSleeve');
    }

    // Dipping MarshmallowScoop choreography (hidden at rest, sweeps in during add-topping)
    if (this.scoopAnim > 0) {
      this.scoopAnim = Math.max(0, this.scoopAnim - dtSec * 2.2);
    }
    if (this.nodes.MarshmallowScoop) {
      const basePos = this.basePositions.get('MarshmallowScoop');
      const baseRot = this.baseRotations.get('MarshmallowScoop');
      const active = this.scoopAnim > 0.01 && !s.settings.reducedMotion;
      this.nodes.MarshmallowScoop.visible = active;
      if (basePos && baseRot && active) {
        const dip = Math.sin(this.scoopAnim * Math.PI);
        const sweepIn = 1 - dip;
        this.nodes.MarshmallowScoop.position.set(
          basePos.x + sweepIn * 0.36,
          basePos.y - dip * 0.11 + sweepIn * 0.08,
          basePos.z + dip * 0.04,
        );
        this.nodes.MarshmallowScoop.rotation.set(
          baseRot.x + dip * 0.28,
          baseRot.y,
          baseRot.z - dip * 0.48,
        );
      }
    }

    // Apply squash-and-stretch pops to interactive counter props (only dirty shadows while animating)
    let anyPopActive = false;
    for (const nodeName of POP_NODE_NAMES) {
      if (nodeName === 'DrinkMug') continue;
      if (this.applyPopScale(nodeName, nowMs, 1)) {
        anyPopActive = true;
      }
    }
    if (anyPopActive) {
      this.shadowDirty = true;
    }

    // Gauge needles
    if (this.nodes.BoilerNeedle) {
      const norm = THREE.MathUtils.clamp((s.boilerTempC - 60) / 40, 0, 1);
      this.nodes.BoilerNeedle.rotation.z = THREE.MathUtils.lerp(1.9, -1.9, norm);
    }
    if (this.nodes.HeaterNeedle) {
      const norm = THREE.MathUtils.clamp(s.streetHeaterPct / 100, 0, 1);
      this.nodes.HeaterNeedle.rotation.z = THREE.MathUtils.lerp(1.95, -1.95, norm);
    }

    // Animations for lever pull & crank turn
    if (this.leverAnim > 0) {
      this.leverAnim = Math.max(0, this.leverAnim - dtSec * 3.0);
      this.shadowDirty = true;
    }
    if (this.nodes.BrewLever) {
      const baseRot = this.baseRotations.get('BrewLever');
      const offset = Math.sin(this.leverAnim * Math.PI) * 0.65;
      this.nodes.BrewLever.rotation.x = (baseRot?.x ?? 0) + offset;
    }

    if (this.crankAnim > 0) {
      this.crankAnim = Math.max(0, this.crankAnim - dtSec * 2.5);
      this.shadowDirty = true;
    }
    if (this.nodes.HeaterCrank) {
      const baseRot = this.baseRotations.get('HeaterCrank');
      const offset = Math.sin(this.crankAnim * Math.PI) * 0.72;
      this.nodes.HeaterCrank.rotation.x = (baseRot?.x ?? 0) + offset;
    }

    // Dynamic warm lights reacting to heater output, fairy lights, and reduceFlashing
    const heaterFactor = s.streetHeaterPct / 100;
    this.heaterGlowLight.intensity = 3.2 + heaterFactor * 8.2 + Math.sin(this.elapsedSec * 5.2) * 0.4;
    const fairyPulse = s.settings.reducedMotion ? 1.0 : 0.88 + Math.sin(this.elapsedSec * 3.1) * 0.16;
    this.fairyGlowLight.intensity = hasFairy ? 4.2 * fairyPulse : 0;
    for (const fMat of this.fairyBulbMaterials) {
      fMat.emissiveIntensity = hasFairy ? 1.3 * fairyPulse : 0.2;
    }

    if (this.servePulse > 0) {
      const decayRate = s.settings.reduceFlashing ? 1.15 : 1.8;
      this.servePulse = Math.max(0, this.servePulse - dtSec * decayRate);
      const pulseGain = s.settings.reduceFlashing ? 2.0 : 6.5;
      this.keyWarmLight.intensity = 8.2 + this.servePulse * pulseGain;
      this.keyWarmLight.color.copy(s.settings.reduceFlashing ? this.warmServeColor : this.warmBaseColor);
    } else {
      this.keyWarmLight.intensity = 8.2 + Math.sin(this.elapsedSec * 2.1) * 0.35;
      this.keyWarmLight.color.copy(this.warmBaseColor);
    }

    // Modulate Blender's SideWindow*_Glass directly during Blizzard Gusts (ZERO overlapping frost planes!)
    const targetFrost = s.isGustActive ? 0.65 : 0.0;
    this.frostIntensity = THREE.MathUtils.lerp(this.frostIntensity, targetFrost, Math.min(1, dtSec * 3.0));
    const frostShimmer = s.settings.reducedMotion ? 0 : Math.sin(this.elapsedSec * 2.2) * 0.04;
    const tintAmt = Math.max(0, Math.min(1, this.frostIntensity + frostShimmer * this.frostIntensity));
    for (const entry of this.sideWindowGlassEntries) {
      this.tmpColorA.copy(entry.baseColor).lerp(this.frostTintColor, tintAmt * 0.55);
      entry.mat.color.copy(this.tmpColorA);
      entry.mat.emissive.copy(entry.baseEmissive).lerp(this.frostEmissiveColor, tintAmt * 0.45);
      entry.mat.emissiveIntensity = entry.baseEmissiveIntensity + tintAmt * 0.38;
    }

    // Heater-reactive atmospheric tinting for illustrated 2.5D midground & customer planes
    const warmBlend = Math.max(0, Math.min(1, (s.streetHeaterPct - 35) / 65)) * 0.22;
    const frostBlend = s.isGustActive ? 0.16 : 0;
    this.tmpColorA
      .copy(this.whiteColor)
      .lerp(this.portraitWarmColor, warmBlend)
      .lerp(this.portraitFrostColor, frostBlend);

    if (this.midgroundMesh) {
      const mMat = this.midgroundMesh.material as THREE.MeshBasicMaterial;
      mMat.color.copy(this.tmpColorA);
    }

    // Customer 2.5D portrait shifts slightly right (+0.28) so the patio heater & terrier stay clearly visible on the left!
    const cust = s.activeCustomer;
    if (this.customerMesh) {
      if (cust && this.customerTextures[cust.archetypeId]) {
        const mat = this.customerMesh.material as THREE.MeshBasicMaterial;
        const tex = this.customerTextures[cust.archetypeId]!;
        if (mat.map !== tex) {
          mat.map = tex;
          mat.needsUpdate = true;
        }
        mat.color.copy(this.tmpColorA);
        this.customerMesh.visible = true;
        const eased = 1 - Math.pow(1 - cust.positionProgress, 3);
        const startX = -2.6;
        const baseX = THREE.MathUtils.lerp(startX, 0.28, eased);
        const bob = s.settings.reducedMotion ? 0 : Math.sin(this.elapsedSec * 2.8) * 0.025;
        const hop =
          cust.reactionMood === 'happy' && !s.settings.reducedMotion
            ? Math.abs(Math.sin(this.elapsedSec * 8)) * 0.08
            : 0;
        const patienceRatio =
          s.activeOrder && s.activeOrder.patienceMaxMs > 0
            ? s.activeOrder.patienceRemainingMs / s.activeOrder.patienceMaxMs
            : 1;
        const shiver =
          cust.state !== 'reacting' && patienceRatio < 0.25 && !s.settings.reducedMotion
            ? Math.sin(this.elapsedSec * 34) * 0.018
            : 0;
        this.customerMesh.position.x = baseX + shiver;
        this.customerMesh.position.y = 0.90 + bob + hop;
      } else {
        this.customerMesh.visible = false;
      }
    }

    // Next-step, optional sleeve, hover, AND low-stock 3D counter rings
    const nextStep = getNextStep(s.activeOrder);
    for (const hb of this.hitboxes) {
      if (!hb.ring) continue;
      const mat = hb.ring.material as THREE.MeshBasicMaterial;
      const isNext = s.phase === 'playing' && nextStep?.stationId === hb.stationId;
      const isHover = this.hoveredStation === hb.stationId && s.phase === 'playing';
      const isOptionalSleeve =
        s.phase === 'playing' &&
        hb.stationId === 'sleeve-basket' &&
        hasSleeveUpgrade &&
        s.activeOrder?.steps.some(
          (st) => st.type === 'add-sleeve' && !s.activeOrder?.completedStepIds.includes(st.id),
        );
      const isLow = s.phase === 'playing' && this.isStationLowStock(hb.stationId, s);

      if (isNext) {
        const pulse = s.settings.reducedMotion ? 0.78 : 0.62 + 0.32 * Math.sin(this.elapsedSec * 5.0);
        mat.color.copy(this.ringNextColor);
        mat.opacity = pulse;
        hb.ring.scale.setScalar(s.settings.reducedMotion ? 1.0 : 1 + Math.sin(this.elapsedSec * 5.0) * 0.08);
      } else if (isOptionalSleeve) {
        mat.color.copy(this.ringSleeveColor);
        mat.opacity = s.settings.reducedMotion ? 0.55 : 0.45 + 0.2 * Math.sin(this.elapsedSec * 3.8);
        hb.ring.scale.setScalar(1.0);
      } else if (isLow) {
        // Warm coral-amber pulse directly on low-stock counter station
        mat.color.copy(this.ringLowColor);
        mat.opacity = s.settings.reducedMotion ? 0.65 : 0.38 + 0.3 * Math.sin(this.elapsedSec * 3.2);
        hb.ring.scale.setScalar(s.settings.reducedMotion ? 1.0 : 1 + Math.sin(this.elapsedSec * 3.2) * 0.05);
      } else if (isHover) {
        mat.color.copy(this.ringHoverColor);
        mat.opacity = 0.55;
        hb.ring.scale.setScalar(1.05);
      } else {
        mat.opacity = 0;
      }
    }

    // Track coarse shadow signature to prevent redundant shadow bakes
    const sig = `${drink?.hasCup ? 1 : 0}:${Math.round(this.mugSlide * 100)}:${this.leverAnim > 0.01 ? 1 : 0}:${this.crankAnim > 0.01 ? 1 : 0}`;
    if (sig !== this.lastShadowSignature) {
      this.lastShadowSignature = sig;
      this.shadowDirty = true;
    }

    // Snowfall particles (intensify sideways & faster during Blizzard Gusts!)
    if (!s.isPaused) {
      const gustMult = s.isGustActive ? 2.4 : 1.0;
      const windX = (s.isGustActive ? 2.8 : 0.75) * (s.settings.reducedMotion ? 0.35 : 1);
      const fallY = (s.isGustActive ? 1.85 : 0.95) * (s.settings.reducedMotion ? 0.45 : 1);
      for (let i = 0; i < this.snowCount; i++) {
        const idx = i * 3;
        this.snowPositions[idx] += windX * dtSec * (0.7 + (i % 5) * 0.12);
        this.snowPositions[idx + 1] -= fallY * dtSec * (0.7 + (i % 4) * 0.15) * (0.8 + 0.2 * gustMult);
        if (this.snowPositions[idx + 1] < -0.5) {
          this.snowPositions[idx + 1] = 5.2;
          this.snowPositions[idx] = (Math.random() - 0.5) * 10;
        }
        if (this.snowPositions[idx] > 5.2) {
          this.snowPositions[idx] = -5.2;
        }
      }
      this.snowPoints.geometry.attributes.position.needsUpdate = true;
    }

    // Interior warm lantern dust motes drifting gently inside the kiosk
    if (this.motePoints && !s.isPaused && !s.settings.reducedMotion) {
      for (let i = 0; i < this.moteCount; i++) {
        const idx = i * 3;
        const ph = this.motePhases[i];
        this.motePositions[idx] += Math.sin(this.elapsedSec * 0.45 + ph) * 0.045 * dtSec;
        this.motePositions[idx + 1] += 0.035 * dtSec;
        if (this.motePositions[idx + 1] > 2.35) {
          this.motePositions[idx + 1] = 0.35;
          this.motePositions[idx] = (Math.random() - 0.5) * 4.4;
        }
      }
      this.motePoints.geometry.attributes.position.needsUpdate = true;
    }

    // Gentle warm steam wisps from the copper boiler upper valve
    const emitBoilerSteam = s.boilerTempC >= 70;
    for (const p of this.boilerSteamPool) {
      p.age += dtSec;
      if (p.age >= p.life) {
        if (emitBoilerSteam) {
          p.age = 0;
          p.startX = this.boilerVentAnchor.x + (Math.random() - 0.5) * 0.08;
          p.startZ = this.boilerVentAnchor.z + (Math.random() - 0.5) * 0.06;
        } else {
          (p.mesh.material as THREE.SpriteMaterial).opacity = 0;
          continue;
        }
      }
      const t = p.age / p.life;
      p.mesh.position.set(
        p.startX + Math.sin(t * 3.5 + p.startX * 8) * 0.05 + p.vx * p.age,
        this.boilerVentAnchor.y + p.vy * p.age,
        p.startZ,
      );
      const bScale = 0.14 + t * 0.28;
      p.mesh.scale.set(bScale, bScale, 1);
      (p.mesh.material as THREE.SpriteMaterial).opacity = emitBoilerSteam ? Math.sin(t * Math.PI) * 0.24 : 0;
    }

    // Steam particles rising above hot brew (unscaled so steam stays alive softly)
    const emitSteam = Boolean(drink?.hasCup && (drink.isBrewing || drink.brewCompleted) && drink.temperatureC >= 60);
    for (const p of this.steamPool) {
      p.age += dtSec;
      if (p.age >= p.life) {
        if (emitSteam) {
          p.age = 0;
          p.startX = this.mugAnchor.x + (Math.random() - 0.5) * 0.18;
          p.startZ = this.mugAnchor.z + (Math.random() - 0.5) * 0.12;
        } else {
          (p.mesh.material as THREE.SpriteMaterial).opacity = 0;
          continue;
        }
      }
      const t = p.age / p.life;
      p.mesh.position.set(
        p.startX + Math.sin(t * 4 + p.startX * 10) * 0.08 + p.vx * p.age,
        this.mugAnchor.y + 0.24 + p.vy * p.age,
        p.startZ,
      );
      const sScale = 0.18 + t * 0.34;
      p.mesh.scale.set(sScale, sScale, 1);
      (p.mesh.material as THREE.SpriteMaterial).opacity = emitSteam ? Math.sin(t * Math.PI) * 0.42 : 0;
    }

    // Serve sparkle bursts (unscaled real time)
    for (const p of this.sparklePool) {
      if (p.age >= p.life) {
        (p.mesh.material as THREE.SpriteMaterial).opacity = 0;
        continue;
      }
      p.age += dtSec;
      const t = p.age / p.life;
      p.mesh.position.x += p.vx * dtSec;
      p.mesh.position.y += (p.vy - t * 1.4) * dtSec;
      p.mesh.position.z += p.vz * dtSec;
      (p.mesh.material as THREE.SpriteMaterial).opacity = (1 - t) * (s.settings.reduceFlashing ? 0.55 : 1);
    }

    // Arcing marshmallow puffs (unscaled real time)
    this.updateArcPool(this.mallowPool, dtSec);
    // Arcing gold coins (unscaled real time)
    this.updateArcPool(this.coinPool, dtSec);

    // Cinnamon dust burst (unscaled real time)
    for (const p of this.cinnamonPool) {
      if (p.age >= p.life) {
        (p.mesh.material as THREE.SpriteMaterial).opacity = 0;
        continue;
      }
      p.age += dtSec;
      const t = p.age / p.life;
      p.mesh.position.x += p.vx * dtSec;
      p.mesh.position.y += (p.vy - t * 1.25) * dtSec;
      p.mesh.position.z += p.vz * dtSec;
      (p.mesh.material as THREE.SpriteMaterial).opacity = (1 - t) * 0.85;
    }
  }

  private updateArcPool(pool: ArcParticle[], dtSec: number): void {
    for (const p of pool) {
      if (p.age >= p.life) {
        p.mesh.visible = false;
        continue;
      }
      p.age += dtSec;
      if (p.age < 0) {
        p.mesh.visible = false;
        continue;
      }
      const t = Math.min(1, p.age / p.life);
      p.mesh.visible = true;
      p.mesh.position.lerpVectors(p.start, p.end, t);
      p.mesh.position.y += Math.sin(t * Math.PI) * p.arcHeight;
      p.mesh.rotation.x += p.spinSpeed * dtSec;
      p.mesh.rotation.y += p.spinSpeed * 0.7 * dtSec;
      if (t >= 1) {
        p.mesh.visible = false;
      }
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.renderer.setAnimationLoop(null);
    this.timer.dispose();
    this.unsubBursts?.();
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointermove', this.boundPointerMove);
    dom.removeEventListener('pointerdown', this.boundPointerDown);
    dom.removeEventListener('webglcontextlost', this.boundContextLost);
    dom.removeEventListener('webglcontextrestored', this.boundContextRestored);
    window.removeEventListener('resize', this.boundResize);

    for (const tex of Object.values(this.customerTextures)) {
      tex?.dispose();
    }
    for (const d of this.disposables) {
      d.dispose();
    }
    this.renderer.dispose();
  }
}
