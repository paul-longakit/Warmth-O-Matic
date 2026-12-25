import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { resolveCdnAssetUrl } from '../../sdk/rundot';

export interface LoadedModels {
  shell: THREE.Object3D | null;
  boiler: THREE.Object3D | null;
  props: THREE.Object3D | null;
}

const loader = new GLTFLoader();
const texLoader = new THREE.TextureLoader();

function enforceMaterialColorSpaces(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      const std = mat as THREE.MeshStandardMaterial;
      if (std.map) {
        std.map.colorSpace = THREE.SRGBColorSpace;
        std.map.needsUpdate = true;
      }
      if (std.emissiveMap) {
        std.emissiveMap.colorSpace = THREE.SRGBColorSpace;
        std.emissiveMap.needsUpdate = true;
      }
      // Keep data/lighting maps strictly linear
      for (const linearTex of [std.normalMap, std.roughnessMap, std.metalnessMap, std.bumpMap, std.aoMap]) {
        if (linearTex && linearTex.colorSpace !== THREE.NoColorSpace) {
          linearTex.colorSpace = THREE.NoColorSpace;
          linearTex.needsUpdate = true;
        }
      }
    }
  });
}

export async function loadGlbSafe(relativeCdnPath: string): Promise<THREE.Object3D | null> {
  let url = relativeCdnPath;
  try {
    url = await resolveCdnAssetUrl(relativeCdnPath);
    const gltf = await loader.loadAsync(url);
    enforceMaterialColorSpaces(gltf.scene);
    return gltf.scene;
  } catch (err) {
    console.warn(`[AssetLoader] Could not load ${url}:`, err);
    return null;
  }
}

export async function loadTextureSafe(
  relativeCdnPath: string,
  isColorMap = true,
): Promise<THREE.Texture | null> {
  let url = relativeCdnPath;
  try {
    url = await resolveCdnAssetUrl(relativeCdnPath);
    const tex = await texLoader.loadAsync(url);
    tex.colorSpace = isColorMap ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.needsUpdate = true;
    return tex;
  } catch (err) {
    console.warn(`[AssetLoader] Could not load texture ${url}:`, err);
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
