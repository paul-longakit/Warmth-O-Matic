import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ASSET_MANIFEST, AUDIO_FILES } from '../src/game/assets/AssetManifest';
import { CUSTOMER_LIST } from '../src/game/content/customers';
import { ICON_NAMES } from '../src/ui/iconManifest';

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetModules();
  delete (window as unknown as { __rundotConfig?: unknown }).__rundotConfig;
});

describe('AssetManifest integrity', () => {
  it('contains all required models, textures, icons, and audio cues with unique clean CDN paths', () => {
    const paths = new Set<string>();
    for (const entry of ASSET_MANIFEST) {
      expect(entry.path.startsWith('./')).toBe(false);
      expect(entry.path.startsWith('/')).toBe(false);
      expect(entry.path.startsWith('cdn-assets/')).toBe(false);
      expect(entry.weight).toBeGreaterThan(0);
      expect(paths.has(entry.path)).toBe(false);
      paths.add(entry.path);

      // Verify every declared file actually exists on disk inside public/cdn-assets/
      const fullPath = path.resolve(process.cwd(), 'public', 'cdn-assets', entry.path);
      expect(fs.existsSync(fullPath), `Missing asset file: ${fullPath}`).toBe(true);
    }

    // Check counts match the 45 active runtime assets
    expect(ASSET_MANIFEST.filter((e) => e.kind === 'glb').length).toBe(3);
    expect(ASSET_MANIFEST.filter((e) => e.kind === 'texture').length).toBe(5);
    expect(ASSET_MANIFEST.filter((e) => e.kind === 'icon').length).toBe(ICON_NAMES.length);
    const totalAudio = Object.values(AUDIO_FILES).reduce((sum, list) => sum + list.length, 0);
    expect(ASSET_MANIFEST.filter((e) => e.kind === 'audio').length).toBe(totalAudio);
    expect(ASSET_MANIFEST.length).toBe(3 + 5 + ICON_NAMES.length + totalAudio);
  });

  it('uses clean relative CDN paths for customer archetypes', () => {
    for (const customer of CUSTOMER_LIST) {
      expect(customer.texturePath.startsWith('textures/')).toBe(true);
      expect(customer.texturePath.includes('cdn-assets')).toBe(false);
    }
  });
});

describe('RUN.world SDK adapter sequencing & batch resolution', () => {
  it('awaits SDK initialization before resolving CDN URLs and uses batch resolveAssetUrls when hosted', async () => {
    let sdkInitialized = false;
    const resolveAssetUrls = vi.fn(async (paths: string[]) => {
      expect(sdkInitialized).toBe(true);
      return paths.map((p) => ({
        path: p,
        status: 'ok' as const,
        url: `https://cdn.rundot.test/hashed/${p}`,
      }));
    });

    const initializeAsync = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 15));
      sdkInitialized = true;
    });

    vi.doMock('@series-inc/rundot-game-sdk/api', () => ({
      default: {
        initializeAsync,
        cdn: {
          resolveAssetUrls,
          resolveAssetUrl: vi.fn(async (p: string) => `https://cdn.rundot.test/single/${p}`),
          fetchAsset: vi.fn(async () => new Blob(['ok'])),
        },
        system: {
          isMobile: () => false,
          getSafeArea: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
        },
        preloader: {
          setLoaderProgress: vi.fn(async () => {}),
          setLoaderText: vi.fn(async () => {}),
        },
      },
    }));

    // Simulate RUN.world bootstrap config present on window
    (window as unknown as { __rundotConfig?: unknown }).__rundotConfig = { pid: 'test-pool' };

    const rundot = await import('../src/sdk/rundot');

    // Race test: call resolveCdnAssetUrls BEFORE explicitly awaiting initPlatform()
    const resolved = await rundot.resolveCdnAssetUrls([
      'models/kiosk_shell.glb',
      './cdn-assets/icons/cocoa.webp',
    ]);

    expect(initializeAsync).toHaveBeenCalledTimes(1);
    expect(resolveAssetUrls).toHaveBeenCalledTimes(1);
    expect(resolved['models/kiosk_shell.glb']).toBe(
      'https://cdn.rundot.test/hashed/models/kiosk_shell.glb',
    );
    expect(resolved['icons/cocoa.webp']).toBe('https://cdn.rundot.test/hashed/icons/cocoa.webp');
  });

  it('falls back to ./cdn-assets/ locally when not running inside a RUN.world host', async () => {
    const rundot = await import('../src/sdk/rundot');
    const resolved = await rundot.resolveCdnAssetUrls(['models/copper_boiler.glb', 'icons/cup.webp']);
    expect(resolved['models/copper_boiler.glb']).toBe('./cdn-assets/models/copper_boiler.glb');
    expect(resolved['icons/cup.webp']).toBe('./cdn-assets/icons/cup.webp');
  });
});

describe('AssetPreloader progress monotonicity & retry recovery', () => {
  it('retries transient failures, reports monotonic progress 0 -> 1, and hydrates GameIcon cache', async () => {
    const attempts = new Map<string, number>();

    const mockFetch = vi.fn(async (url: string) => {
      const count = (attempts.get(url) ?? 0) + 1;
      attempts.set(url, count);
      // Fail first attempt for cocoa icon to verify retry recovery
      if (url.includes('icons/cocoa.webp') && count === 1) {
        return { ok: false, status: 503, statusText: 'Service Unavailable' } as Response;
      }
      return {
        ok: true,
        status: 200,
        statusText: 'OK',
        blob: async () => ({
          size: 4,
          type: 'application/octet-stream',
          arrayBuffer: async () => new Uint8Array([1, 2, 3, 4]).buffer,
        }),
      } as unknown as Response;
    });
    vi.stubGlobal('fetch', mockFetch);

    // Mock URL.createObjectURL / revokeObjectURL for jsdom
    let blobSeq = 0;
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: vi.fn(() => `blob:test/${++blobSeq}`),
      revokeObjectURL: vi.fn(),
    });

    // Mock Image.decode in jsdom so image assets complete cleanly
    vi.stubGlobal(
      'Image',
      class {
        public decoding = 'async';
        public src = '';
        public async decode() {
          return undefined;
        }
      },
    );

    vi.doMock('../src/game/scene/AssetLoader', () => ({
      parseGlbFromBlob: vi.fn(async () => ({ isObject3D: true })),
      decodeTextureFromBlob: vi.fn(async () => ({ isTexture: true })),
      decodeImageFromBlob: vi.fn(async () => ({ img: {}, blobUrl: `blob:icon/${++blobSeq}` })),
      enforceMaterialColorSpaces: vi.fn(),
      loadKioskModels: vi.fn(),
      loadTextureSafe: vi.fn(),
    }));

    const { preloadAllAssets } = await import('../src/game/assets/AssetPreloader');
    const seenProgress: number[] = [];

    const bundle = await preloadAllAssets({
      concurrency: 4,
      retries: 1,
      onProgress: (p) => seenProgress.push(p.progress),
    });

    expect(bundle.stats.failedRequired).toEqual([]);
    expect(bundle.stats.failedOptional).toEqual([]);
    expect(bundle.stats.loaded).toBe(ASSET_MANIFEST.length);
    expect(bundle.models.shell).not.toBeNull();
    expect(bundle.models.boiler).not.toBeNull();
    expect(bundle.models.props).not.toBeNull();
    expect(bundle.textures.backdrop).not.toBeNull();
    expect(bundle.textures.midground).not.toBeNull();
    expect(bundle.textures.customers['regular-commuter']).toBeDefined();
    expect(bundle.iconUrls.cocoa?.startsWith('blob:')).toBe(true);
    expect(bundle.audioBuffers.size).toBe(
      ASSET_MANIFEST.filter((e) => e.kind === 'audio').length,
    );

    // Ensure progress is strictly non-decreasing within [0, 1]
    expect(seenProgress.length).toBeGreaterThan(5);
    for (let i = 1; i < seenProgress.length; i++) {
      expect(seenProgress[i]).toBeGreaterThanOrEqual(seenProgress[i - 1]);
      expect(seenProgress[i]).toBeLessThanOrEqual(1);
    }

    // Verify retry happened for cocoa icon
    const cocoaEntry = Array.from(attempts.entries()).find(([u]) => u.includes('icons/cocoa.webp'));
    expect(cocoaEntry?.[1]).toBe(2);

    bundle.disposeIcons();
  });
});
