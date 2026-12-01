// Reads the files embedded in the page (base64 script tags) and turns them into images and models.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const tags = new Map();
for (const el of document.querySelectorAll('script[data-a]')) tags.set(el.dataset.a, el);
export const hasAsset = n => tags.has(n);

function bytes(name) {
  const el = tags.get(name); if (!el) return null;
  const s = atob(el.textContent.trim()), n = s.length, u = new Uint8Array(n);
  for (let i = 0; i < n; i++) u[i] = s.charCodeAt(i);
  el.textContent = ''; // free the text once it has been decoded
  return { u, mime: el.dataset.m };
}

export function assetURL(name) { const b = bytes(name); return b ? URL.createObjectURL(new Blob([b.u], { type: b.mime })) : null; }
export function assetBytes(name) { const b = bytes(name); return b ? b.u : null; }

export async function loadImageData(name, size) {
  const b = bytes(name); if (!b) return null;
  const bmp = await createImageBitmap(new Blob([b.u], { type: b.mime }));
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0, size, size); bmp.close && bmp.close();
  return g.getImageData(0, 0, size, size);
}

const loader = new GLTFLoader();
export function loadGLB(name) {
  const b = bytes(name); if (!b) return Promise.resolve(null);
  return new Promise((res) => loader.parse(b.u.buffer, '', g => res(g), e => { console.warn('glb failed', name, e); res(null); }));
}

// Copies a loaded (possibly quantized) mesh into plain float buffers, with the node's transform applied.
export function bakeMesh(gltf) {
  let mesh = null; gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse(o => { if (o.isMesh && !mesh) mesh = o; });
  if (!mesh) return null;
  const src = mesh.geometry, n = src.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  const v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
  const P = src.attributes.position, N = src.attributes.normal, U = src.attributes.uv;
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(P, i).applyMatrix4(mesh.matrixWorld); pos[i * 3] = v.x; pos[i * 3 + 1] = v.y; pos[i * 3 + 2] = v.z;
    if (N) { v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); nor[i * 3] = v.x; nor[i * 3 + 1] = v.y; nor[i * 3 + 2] = v.z; }
    if (U) { uv[i * 2] = U.getX(i); uv[i * 2 + 1] = U.getY(i); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (src.index) g.setIndex(new THREE.BufferAttribute(new (n > 65535 ? Uint32Array : Uint16Array)(src.index.array), 1));
  if (!N) g.computeVertexNormals();
  return { geometry: g, material: mesh.material };
}

// Re-centres a baked geometry: feet on y=0, centred on x/z, turned by `yaw`, and scaled so its longest
// horizontal side is `size` (or its height, when `byHeight`). Returns the half extents after scaling.
export function fitGeometry(g, { size = 1, yaw = 0, byHeight = false, pitch = 0, roll = 0 } = {}) {
  if (pitch) g.rotateX(pitch); if (roll) g.rotateZ(roll); if (yaw) g.rotateY(yaw);
  g.computeBoundingBox(); const b = g.boundingBox;
  const sx = b.max.x - b.min.x, sy = b.max.y - b.min.y, sz = b.max.z - b.min.z;
  const k = size / (byHeight ? sy : Math.max(sx, sz));
  g.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2); g.scale(k, k, k);
  g.computeBoundingBox(); g.computeBoundingSphere();
  return { hx: sx * k / 2, hy: sy * k, hz: sz * k / 2 };
}
