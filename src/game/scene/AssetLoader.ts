import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { fetchCdnAssetBlob } from '../../sdk/rundot';

export interface LoadedModels {
  shell: THREE.Object3D | null;
  boiler: THREE.Object3D | null;
  props: THREE.Object3D | null;
}

const loader = new GLTFLoader();

function configureTextureFiltering(tex: THREE.Texture, isColorMap: boolean, maxAnisotropy = 4): void {
  tex.colorSpace = isColorMap ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.needsUpdate = true;
}

export function enforceMaterialColorSpaces(root: THREE.Object3D, maxAnisotropy = 4): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      const std = mat as THREE.MeshStandardMaterial;
      if (std.map) {
        configureTextureFiltering(std.map, true, maxAnisotropy);
      }
      if (std.emissiveMap) {
        configureTextureFiltering(std.emissiveMap, true, maxAnisotropy);
      }
      // Keep data/lighting maps strictly linear while upgrading anisotropic sharpness
      for (const linearTex of [
        std.normalMap,
        std.roughnessMap,
        std.metalnessMap,
        std.bumpMap,
        std.aoMap,
      ]) {
        if (linearTex) {
          configureTextureFiltering(linearTex, false, maxAnisotropy);
        }
      }
    }
  });
}

export async function parseGlbFromBlob(blob: Blob): Promise<THREE.Object3D> {
  const buffer = await blob.arrayBuffer();
  const gltf = await loader.parseAsync(buffer, '');
  enforceMaterialColorSpaces(gltf.scene, 4);
  return gltf.scene;
}

export async function decodeImageFromBlob(blob: Blob): Promise<{ img: HTMLImageElement; blobUrl: string }> {
  const blobUrl = URL.createObjectURL(blob);
  const img = new Image();
  img.decoding = 'async';
  img.src = blobUrl;

  try {
    if (typeof img.decode === 'function') {
      await img.decode();
    } else {
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Image decode failed'));
      });
    }
    return { img, blobUrl };
  } catch (err) {
    URL.revokeObjectURL(blobUrl);
    throw err;
  }
}

export async function decodeTextureFromBlob(
  blob: Blob,
  isColorMap = true,
  maxAnisotropy = 4,
): Promise<THREE.Texture> {
  const { img, blobUrl } = await decodeImageFromBlob(blob);
  try {
    const tex = new THREE.Texture(img);
    configureTextureFiltering(tex, isColorMap, maxAnisotropy);
    return tex;
  } finally {
    // Once decoded into the HTMLImageElement backing the texture, safe to revoke blob URL
    URL.revokeObjectURL(blobUrl);
  }
}

export async function loadGlbSafe(
  relativeCdnPath: string,
  resolvedUrl?: string,
): Promise<THREE.Object3D | null> {
  try {
    const blob = await fetchCdnAssetBlob(relativeCdnPath, resolvedUrl);
    return await parseGlbFromBlob(blob);
  } catch (err) {
    console.warn(`[AssetLoader] Could not load ${relativeCdnPath}:`, err);
    return null;
  }
}

export async function loadTextureSafe(
  relativeCdnPath: string,
  isColorMap = true,
  resolvedUrl?: string,
): Promise<THREE.Texture | null> {
  try {
    const blob = await fetchCdnAssetBlob(relativeCdnPath, resolvedUrl);
    return await decodeTextureFromBlob(blob, isColorMap);
  } catch (err) {
    console.warn(`[AssetLoader] Could not load texture ${relativeCdnPath}:`, err);
    return null;
  }
}

export async function loadKioskModels(): Promise<LoadedModels> {
  const [shell, boiler, props] = await Promise.all([
    loadGlbSafe('models/kiosk_shell.glb'),
    loadGlbSafe('models/copper_boiler.glb'),
    loadGlbSafe('models/counter_props.glb'),
  ]);
  return { shell, boiler, props };
}
