// Run with node --experimental-strip-types; tests static consolidation without WebGL.
import assert from 'node:assert/strict';
import * as T from 'three';
import {batchStatic} from '../src/solo-operations/overwatch/batch-static.ts';
const root=new T.Group(), mat=new T.MeshStandardMaterial(), geo=new T.BoxGeometry(1,1,1);
const a=new T.Mesh(geo,mat), b=new T.Mesh(geo,mat);a.position.set(-2,1,0);b.position.set(2,1,0);a.castShadow=b.castShadow=true;root.add(a,b);
const moving=new T.Group(), child=new T.Mesh(geo,mat);child.position.set(0,2,0);moving.add(child);root.add(moving);
const before=new T.Box3().setFromObject(root);const owned=batchStatic(root,[moving]);root.updateMatrixWorld(true);
assert.equal(root.children.filter(o=>o.name==='overwatch-static-batch').length,1);assert.equal(moving.children[0],child);
const after=new T.Box3().setFromObject(root);assert.ok(before.min.distanceTo(after.min)<1e-6 && before.max.distanceTo(after.max)<1e-6);
const ray=new T.Raycaster(new T.Vector3(-2,1,4),new T.Vector3(0,0,-1));assert.ok(ray.intersectObjects(root.children,true).length,'merged objects remain raycastable');
assert.ok(owned.has(geo));owned.forEach(g=>g.dispose());mat.dispose();console.log('Static batching preserves bounds, dynamic nodes and raycasting.');
