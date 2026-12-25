import type * as THREE from 'three';
import {
  fetchCdnAssetBlob,
  initPlatform,
  reportPreloaderProgress,
  resolveCdnAssetUrls,
} from '../../sdk/rundot';
import { hydrateIconCache, type GameIconName } from '../../ui/PaperSvg';
import {
  decodeImageFromBlob,
  decodeTextureFromBlob,
  parseGlbFromBlob,
} from '../scene/AssetLoader';
import type { CustomerArchetypeId } from '../types';
import {
  ASSET_MANIFEST,
  TOTAL_ASSET_WEIGHT,
  type AssetManifestEntry,
} from './AssetManifest';

export interface PreloadProgress {
  progress: number; // 0..1
  loadedCount: number;
  totalCount: number;
  stageText: string;
}

export interface PreloadStats {
  total: number;
  loaded: number;
  failedRequired: string[];
  failedOptional: string[];
  durationMs: number;
}

export interface PreloadedAssetBundle {
  models: {
    shell: THREE.Object3D | null;
    boiler: THREE.Object3D | null;
    props: THREE.Object3D | null;
  };
  textures: {
    backdrop: THREE.Texture | null;
    midground: THREE.Texture | null;
    customers: Partial<Record<CustomerArchetypeId, THREE.Texture>>;
  };
  iconUrls: Partial<Record<GameIconName, string>>;
  audioBuffers: Map<string, ArrayBuffer>;
  stats: PreloadStats;
  disposeIcons: () => void;
}

const DEFAULT_CONCURRENCY = 6;
const MAX_RETRIES = 1;
const RETRY_DELAY_MS = 350;
const FONTS_READY_TIMEOUT_MS = 1500;

function stageTextForEntry(entry: AssetManifestEntry): string {
  switch (entry.kind) {
    case 'glb':
      if (entry.id === 'model:boiler') return 'Warming the copper boiler…';
      if (entry.id === 'model:shell') return 'Opening the kiosk shutters…';
      return 'Arranging the cocoa counter…';
    case 'texture':
      return entry.customerArchetypeId
        ? 'Welcoming chilly travelers…'
        : 'Painting the snowy street…';
    case 'icon':
      return 'Setting out pantry labels…';
    case 'audio':
      return 'Tuning the hearth & winter music…';
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => globalThis.setTimeout(resolve, ms));
}

async function waitForFontsReady(timeoutMs: number): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  const fonts = (document as Document & { fonts?: { ready?: Promise<unknown> } }).fonts;
  if (!fonts?.ready) return;

  let timer: ReturnType<typeof globalThis.setTimeout> | null = null;
  try {
    await Promise.race([
      fonts.ready,
      new Promise<void>((resolve) => {
        timer = globalThis.setTimeout(resolve, timeoutMs);
      }),
    ]);
  } catch {
    // Ignore font readiness errors in offline mode
  } finally {
    if (timer !== null) globalThis.clearTimeout(timer);
  }
}

export interface PreloadOptions {
  concurrency?: number;
  retries?: number;
  onProgress?: (state: PreloadProgress) => void;
  isCancelled?: () => boolean;
}

export async function preloadAllAssets(
  options: PreloadOptions = {},
): Promise<PreloadedAssetBundle> {
  const startMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const concurrency = Math.max(1, options.concurrency ?? DEFAULT_CONCURRENCY);
  const retries = Math.max(0, options.retries ?? MAX_RETRIES);
  const totalCount = ASSET_MANIFEST.length;

  let lastProgress = 0;
  const emitProgress = (rawProgress: number, loadedCount: number, stageText: string) => {
    const clamped = Math.max(lastProgress, Math.min(1, rawProgress));
    lastProgress = clamped;
    options.onProgress?.({
      progress: clamped,
      loadedCount,
      totalCount,
      stageText,
    });
    void reportPreloaderProgress(clamped, stageText);
  };

  emitProgress(0.02, 0, 'Connecting to kiosk…');
  await initPlatform();

  emitProgress(0.08, 0, 'Locating workshop supplies…');
  const resolvedUrls = await resolveCdnAssetUrls(ASSET_MANIFEST.map((e) => e.path));

  const models: PreloadedAssetBundle['models'] = {
    shell: null,
    boiler: null,
    props: null,
  };
  const textures: PreloadedAssetBundle['textures'] = {
    backdrop: null,
    midground: null,
    customers: {},
  };
  const iconUrls: Partial<Record<GameIconName, string>> = {};
  const audioBuffers = new Map<string, ArrayBuffer>();
  const createdIconBlobUrls: string[] = [];
  const failedRequired: string[] = [];
  const failedOptional: string[] = [];

  let completedCount = 0;
  let completedWeight = 0;
  let nextIndex = 0;

  const loadSingleEntry = async (entry: AssetManifestEntry): Promise<boolean> => {
    const resolvedUrl = resolvedUrls[entry.path];

    for (let attempt = 0; attempt <= retries; attempt++) {
      if (options.isCancelled?.()) return false;
      try {
        const blob = await fetchCdnAssetBlob(entry.path, resolvedUrl);

        if (entry.kind === 'glb') {
          const scene = await parseGlbFromBlob(blob);
          if (entry.id === 'model:shell') models.shell = scene;
          else if (entry.id === 'model:boiler') models.boiler = scene;
          else if (entry.id === 'model:props') models.props = scene;
        } else if (entry.kind === 'texture') {
          const tex = await decodeTextureFromBlob(blob, true);
          if (entry.id === 'tex:backdrop') textures.backdrop = tex;
          else if (entry.id === 'tex:midground') textures.midground = tex;
          else if (entry.customerArchetypeId) {
            textures.customers[entry.customerArchetypeId] = tex;
          }
        } else if (entry.kind === 'icon' && entry.iconName) {
          const { blobUrl } = await decodeImageFromBlob(blob);
          createdIconBlobUrls.push(blobUrl);
          iconUrls[entry.iconName] = blobUrl;
        } else if (entry.kind === 'audio') {
          const buf = await blob.arrayBuffer();
          audioBuffers.set(entry.path, buf);
        }

        return true;
      } catch (err) {
        if (attempt < retries) {
          await sleep(RETRY_DELAY_MS * (attempt + 1));
          continue;
        }
        console.warn(
          `[AssetPreloader] Failed ${entry.required ? 'required' : 'optional'} asset "${entry.path}":`,
          err,
        );
        return false;
      }
    }
    return false;
  };

  const runWorker = async () => {
    while (nextIndex < totalCount && !options.isCancelled?.()) {
      const idx = nextIndex++;
      const entry = ASSET_MANIFEST[idx];
      const ok = await loadSingleEntry(entry);

      completedCount += 1;
      completedWeight += entry.weight;
      if (!ok) {
        if (entry.required) failedRequired.push(entry.path);
        else failedOptional.push(entry.path);
      }

      // Reserve 0.08..0.94 for asset downloads/decoding, 0.94..1.0 for fonts & GPU warm-up
      const weightedFraction = TOTAL_ASSET_WEIGHT > 0 ? completedWeight / TOTAL_ASSET_WEIGHT : 1;
      emitProgress(0.08 + weightedFraction * 0.86, completedCount, stageTextForEntry(entry));
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, totalCount) }, () => runWorker()));

  // Hydrate UI icon cache so GameIcon renders pre-decoded blob URLs immediately with zero 404s
  hydrateIconCache(iconUrls);

  emitProgress(0.96, completedCount, 'Finishing storybook lettering…');
  await waitForFontsReady(FONTS_READY_TIMEOUT_MS);

  const durationMs = Math.round(
    (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startMs,
  );

  return {
    models,
    textures,
    iconUrls,
    audioBuffers,
    stats: {
      total: totalCount,
      loaded: completedCount - failedRequired.length - failedOptional.length,
      failedRequired,
      failedOptional,
      durationMs,
    },
    disposeIcons: () => {
      for (const url of createdIconBlobUrls) {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // Ignore revoke errors
        }
      }
      createdIconBlobUrls.length = 0;
    },
  };
}
