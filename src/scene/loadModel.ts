// Loads a GLB once per page and hands every caller its own parsed copy: the
// hero scene swaps the materials on the meshes it gets, so the AR view cannot
// share its objects, only the downloaded bytes.
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const buffers = new Map<string, Promise<ArrayBuffer>>();

export async function loadModel(url: string): Promise<GLTF> {
  let buf = buffers.get(url);
  if (!buf) {
    buf = fetch(url).then((r) => {
      if (!r.ok) throw new Error(`model ${url}: HTTP ${r.status}`);
      return r.arrayBuffer();
    });
    buffers.set(url, buf);
    buf.catch(() => buffers.delete(url)); // a failed download may be tried again
  }
  const data = await buf;
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(data.slice(0), '');
}
