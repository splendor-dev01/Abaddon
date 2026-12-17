import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Merge compatible, opaque static meshes inside one identity-rooted scene subtree.
 * Dynamic subtrees, instanced meshes, transparent materials and multi-material meshes stay intact.
 * Returned geometries include replaced originals so mission cleanup releases both sets.
 */
export function batchStatic(root:T.Object3D, dynamic:T.Object3D[]): Set<T.BufferGeometry> {
  root.updateMatrixWorld(true);
  const excluded=new Set(dynamic), retained=new Set<T.BufferGeometry>();
  const groups=new Map<T.Material,Map<string,T.Mesh[]>>();
  const visit=(object:T.Object3D, moving:boolean)=>{
    moving ||= excluded.has(object);
    if (!moving && object instanceof T.Mesh && !(object instanceof T.InstancedMesh) && !Array.isArray(object.material)
        && !object.material.transparent && object.visible && !object.morphTargetInfluences
        && object.geometry.drawRange.start===0 && object.geometry.drawRange.count===Infinity) {
      const geometry=object.geometry;
      const attrs=(Object.entries(geometry.attributes) as [string,T.BufferAttribute][]).sort(([a],[b])=>a.localeCompare(b)).map(([key,a])=>`${key}:${a.itemSize}:${a.normalized}:${a.array.constructor.name}`).join(',');
      const key=`${attrs}|${!!geometry.index}|${object.castShadow}|${object.receiveShadow}`;
      let byKey=groups.get(object.material);if(!byKey){byKey=new Map();groups.set(object.material,byKey);}
      const group=byKey.get(key)||[];group.push(object);byKey.set(key,group);
    }
    for(const child of object.children)visit(child,moving);
  };
  visit(root,false);
  const inverse=new T.Matrix4().copy(root.matrixWorld).invert();
  for(const [material,byKey] of groups)for(const meshes of byKey.values()){
    if(meshes.length<2)continue;
    const baked=meshes.map(mesh=>mesh.geometry.clone().applyMatrix4(new T.Matrix4().multiplyMatrices(inverse,mesh.matrixWorld)));
    const merged=mergeGeometries(baked,false);baked.forEach(g=>g.dispose());
    if(!merged)continue;
    const mesh=new T.Mesh(merged,material);mesh.castShadow=meshes[0].castShadow;mesh.receiveShadow=meshes[0].receiveShadow;mesh.name='overwatch-static-batch';
    root.add(mesh);retained.add(merged);
    for(const original of meshes){retained.add(original.geometry);original.removeFromParent();}
  }
  return retained;
}
