// Shrinks heavy generated GLBs for web and AR: welds and simplifies the mesh, scales textures down
// to JPEG (normal maps stay PNG) and quantizes vertex data (KHR_mesh_quantization, read by three.js and model-viewer).
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, simplify, textureCompress, quantize } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

export async function optimizeGlb(path, { triangles = 120000, texSize = 2048, baseSize = texSize, normalSize = texSize, normalFormat = 'png' } = {}) {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const doc = await io.read(path);
  let tris = 0;
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) tris += (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3;
  const ratio = Math.min(1, triangles / Math.max(tris, 1));
  await MeshoptSimplifier.ready;
  await doc.transform(
    dedup(), weld(),
    ...(ratio < 1 ? [simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.0005 })] : []),
    textureCompress({ encoder: sharp, targetFormat: 'jpeg', resize: [baseSize, baseSize], quality: 90, slots: /^baseColorTexture$/ }),
    textureCompress({ encoder: sharp, targetFormat: 'jpeg', resize: [texSize, texSize], quality: 88, slots: /^(?!normalTexture|baseColorTexture).*$/ }),
    textureCompress({ encoder: sharp, targetFormat: normalFormat, resize: [normalSize, normalSize], quality: 92, slots: /^normalTexture$/ }),
    quantize(), prune(),
  );
  await io.write(path, doc);
  return { before: Math.round(tris), ratio };
}
