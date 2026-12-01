import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
for (const f of process.argv.slice(2)) {
  const doc = await io.read(f); const root = doc.getRoot();
  let tris = 0, verts = 0; const bb = [[1e9,1e9,1e9],[-1e9,-1e9,-1e9]];
  for (const m of root.listMeshes()) for (const p of m.listPrimitives()) { const pos = p.getAttribute('POSITION'); verts += pos.getCount(); tris += (p.getIndices() ? p.getIndices().getCount() : pos.getCount()) / 3; const mn = pos.getMin([]), mx = pos.getMax([]); for (let i = 0; i < 3; i++) { bb[0][i] = Math.min(bb[0][i], mn[i]); bb[1][i] = Math.max(bb[1][i], mx[i]); } }
  console.log(f.split('/').slice(-2).join('/'), 'tris', tris, 'verts', verts, 'bbox', bb[0].map(v => v.toFixed(2)).join(','), '..', bb[1].map(v => v.toFixed(2)).join(','));
  console.log('  meshes', root.listMeshes().length, 'nodes', root.listNodes().length, 'skins', root.listSkins().length, 'anims', root.listAnimations().map(a => a.getName() + ':' + a.listChannels().length).join(' '));
  console.log('  textures', root.listTextures().map(t => (t.getName() || '?') + ' ' + t.getMimeType() + ' ' + (t.getSize() || []).join('x') + ' ' + (t.getImage().length / 1024 | 0) + 'KB').join(' | '));
  for (const mat of root.listMaterials()) console.log('  mat', mat.getName(), 'base', !!mat.getBaseColorTexture(), 'nrm', !!mat.getNormalTexture(), 'mr', !!mat.getMetallicRoughnessTexture(), 'em', !!mat.getEmissiveTexture(), 'rough', mat.getRoughnessFactor(), 'metal', mat.getMetallicFactor());
}
