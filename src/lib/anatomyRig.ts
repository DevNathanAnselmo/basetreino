import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import type { Exercise3DSpec } from '../data/exerciseSpecs3D';

THREE.Cache.enabled = true;

let sharedDraco: DRACOLoader | null = null;
const rawSceneCache = new Map<string, Promise<THREE.Group>>();

function getLoader(): GLTFLoader {
  if (!sharedDraco) {
    sharedDraco = new DRACOLoader();
    sharedDraco.setDecoderPath('./draco/');
  }
  const loader = new GLTFLoader();
  loader.setDRACOLoader(sharedDraco);
  return loader;
}

function loadGlbTemplate(url: string): Promise<THREE.Group> {
  const cached = rawSceneCache.get(url);
  if (cached) return cached;

  const promise = new Promise<THREE.Group>((resolve, reject) => {
    const loader = getLoader();
    loader.load(url, (gltf) => resolve(gltf.scene), undefined, reject);
  });
  rawSceneCache.set(url, promise);
  return promise;
}

/**
 * Builds a static standing 3D anatomical figure with primary and assisting
 * muscles highlighted for the given exercise specification.
 */
export async function createStaticMuscleModel(spec: Exercise3DSpec): Promise<THREE.Group> {
  const [musclesTemplate, skeletonTemplate] = await Promise.all([
    loadGlbTemplate('./models/muscles.glb'),
    loadGlbTemplate('./models/skeleton.glb'),
  ]);

  const musclesScene = musclesTemplate.clone(true);
  const skeletonScene = skeletonTemplate.clone(true);

  const mats = {
    primary: new THREE.MeshStandardMaterial({
      color: '#a31630',
      emissive: '#3b0712',
      emissiveIntensity: 0.45,
      roughness: 0.56,
    }),
    assist: new THREE.MeshStandardMaterial({
      color: '#e0837d',
      emissive: '#330b09',
      emissiveIntensity: 0.2,
      roughness: 0.65,
    }),
    tendon: new THREE.MeshStandardMaterial({ color: '#ddd6c7', roughness: 0.78 }),
    neutral: new THREE.MeshStandardMaterial({ color: '#dfe3e8', roughness: 0.84 }),
    bone: new THREE.MeshStandardMaterial({ color: '#e6decb', roughness: 0.75 }),
  };

  const paintLayer = (layerGroup: THREE.Group, isSkeletonLayer: boolean) => {
    layerGroup.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      const ud = Object.keys(mesh.userData).length ? mesh.userData : mesh.parent?.userData || {};
      const zname = String(ud.zname || mesh.name || '');
      const zmat = String(ud.zmat || '');

      if (isSkeletonLayer) {
        mesh.material = mats.bone;
      } else if (zmat === 'Tendon') {
        mesh.material = mats.tendon;
      } else if (spec.primaryRegex.test(zname)) {
        mesh.material = mats.primary;
      } else if (spec.assistRegex.test(zname)) {
        mesh.material = mats.assist;
      } else {
        mesh.material = mats.neutral;
      }
    });
  };

  paintLayer(musclesScene, false);
  paintLayer(skeletonScene, true);

  const root = new THREE.Group();
  root.add(musclesScene);
  root.add(skeletonScene);
  root.updateMatrixWorld(true);
  return root;
}
