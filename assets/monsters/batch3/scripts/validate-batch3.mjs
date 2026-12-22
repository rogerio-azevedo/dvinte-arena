import {readFile,stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
const root=new URL('../',import.meta.url);
const manifest=JSON.parse(await readFile(new URL('batch3-manifest.json',root),'utf8'));
assert.equal(manifest.models.length,4);assert.equal(new Set(manifest.models.map(m=>m.id)).size,4);
const expected=new Map([['guardiao-kobold',['small',3]],['capitao-orc',['medium',5]],['zumbi-humano',['medium',10]],['espectro',['medium',10]]]);
const loader=new GLTFLoader();
for(const m of manifest.models){
 const original=new URL(m.file,root);
 const f=await readFile(original);
 assert.equal(f.length,m.bytes);assert.equal(f.readUInt32LE(0),0x46546c67);assert.equal(f.readUInt32LE(4),2);assert.equal(f.readUInt32LE(8),f.length);
 const gltf=await loader.parseAsync(f.buffer.slice(f.byteOffset,f.byteOffset+f.byteLength),'');
 assert.deepEqual([m.size,m.chapter],expected.get(m.id));assert.equal(m.footprintCells,1);
 assert.deepEqual(gltf.animations.map(c=>c.name).sort(),['Attack','Death','Hit','Idle','Walk']);
 const nodeSet=new Set();gltf.scene.traverse(n=>nodeSet.add(n.name));
 const b=new T.Box3().setFromObject(gltf.scene,true);
 assert(b.getSize(new T.Vector3()).toArray().every(x=>Number.isFinite(x)&&x>.1));
 for(const clip of gltf.animations){
  assert(clip.validate(),m.id+' fadiga em '+clip.name);
  assert.equal(clip.tracks.length,m.clips[clip.name].tracks,m.id+' tracks after GLB roundtrip');
  assert(clip.tracks.every(t=>!t.name.startsWith('root.')&&nodeSet.has(t.name.split('.')[0])&&[...t.values].every(Number.isFinite)));
  const move=clip.tracks.reduce((sum,t)=>sum+(t.values.some((v,k)=>Math.abs(v-t.values[k%t.getValueSize()])>.003)?1:0),0);
  assert(move>=3,m.id+' sem articulação: '+clip.name);
 }
 const mix=new T.AnimationMixer(gltf.scene);
 const atk=gltf.animations.find(c=>c.name==='Attack');
 assert(m.impactCueMs>200&&m.impactCueMs<atk.duration*1000-100);
 mix.clipAction(atk).setLoop(T.LoopOnce,1).play();const anchor=gltf.scene.getObjectByName('handslotr'),hip=gltf.scene.getObjectByName('hips');
 assert(anchor&&hip);
 const p=(t)=>{mix.setTime(t);gltf.scene.updateMatrixWorld(true);return anchor.getWorldPosition(new T.Vector3()).sub(hip.getWorldPosition(new T.Vector3()));};
 const a=p(0),cue=p(m.impactCueMs/1000);assert(cue.distanceTo(a)>.12,m.id+' golpe sem trajetória');
 if(m.id==='espectro'){
  assert(m.elevation>0&&m.elevation<.5);assert(gltf.animations.find(a=>a.name==='Walk').tracks.some(t=>t.name==='Hover_Shell.position'));
  gltf.scene.traverse(n=>{if(n.name==='Hover_Shell')assert(n.isObject3D);});
 }
 console.log(m.id,'|',f.length,'B |',atk.duration.toFixed(3)+'s | cue',m.impactCueMs+'ms |',createHash('sha256').update(f).digest('hex'));
}
