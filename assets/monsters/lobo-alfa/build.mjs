import fs from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
const require=createRequire(import.meta.url);
const threeRoot=process.env.THREE_ROOT || path.dirname(path.dirname(require.resolve('three')));
const T=await import(pathToFileURL(path.join(threeRoot,'build/three.module.js')));
const {GLTFExporter}=await import(pathToFileURL(path.join(threeRoot,'examples/jsm/exporters/GLTFExporter.js')));
const {GLTFLoader}=await import(pathToFileURL(path.join(threeRoot,'examples/jsm/loaders/GLTFLoader.js')));
globalThis.FileReader=class{readAsArrayBuffer(blob){blob.arrayBuffer().then(value=>{this.result=value;this.onloadend()})}};
const mat=(name,color,opts={})=>new T.MeshStandardMaterial({name,color,roughness:.87,flatShading:true,...opts});
function grp(p,n,x=0,y=0,z=0){const o=new T.Group();o.name=n;o.position.set(x,y,z);p.add(o);return o}
function mesh(p,n,g,m,x=0,y=0,z=0){const o=new T.Mesh(g,m);o.name=n;o.position.set(x,y,z);p.add(o);return o}
function ell(p,n,v,s,m,k=10){
 return mesh(p,n,new T.SphereGeometry(1,k,Math.max(5,Math.floor(k*.65))).scale(...s),m,...v);
}
function rod(p,n,av,bv,r1,r2,m,k=7){
 const a=new T.Vector3(...av),b=new T.Vector3(...bv),d=b.clone().sub(a);
 const o=mesh(p,n,new T.CylinderGeometry(r2,r1,d.length(),k),m,...a.addScaledVector(d,.5).toArray());
 o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.normalize());return o;
}
function facets(p,n,verts,triangles,m){
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(triangles.flatMap(f=>f.flatMap(i=>verts[i])),3));g.computeVertexNormals();return mesh(p,n,g,m);
}
const ivory=mat('Marfim gasto',0xe7d1a5), pupil=mat('Obsidiana',0x1c1720), dark=mat('Boca',0x3d1520), gum=mat('Língua',0x9a5360);
const amber=mat('Íris âmbar',0xf8b65a,{emissive:0x402000,emissiveIntensity:.6});
const eq=(o,x=0,y=0,z=0)=>o.rotation.set(x,y,z);
function bake(name,seconds,nodes,pose,fps=26) {
 const count=Math.max(2,Math.ceil(fps*seconds)), times=[], states=nodes.map(()=>({r:[],p:[]}));
 for(let i=0;i<=count;i++){
   const t=i/count;times.push(seconds*t);pose(t);
   nodes.forEach((o,j)=>{states[j].r.push(...o.quaternion.toArray());states[j].p.push(...o.position.toArray())});
 }
 const tracks=nodes.flatMap((o,j)=>[
   new T.VectorKeyframeTrack(o.name+'.position',times,states[j].p),
   new T.QuaternionKeyframeTrack(o.name+'.quaternion',times,states[j].r)
 ]);
 return new T.AnimationClip(name,seconds,tracks);
}
const mix=T.MathUtils.lerp;
function envelope(q,keys){
 for(let i=0;i<keys.length-1;i++)if(q<=keys[i+1][0]){
  const a=keys[i], b=keys[i+1];return mix(a[1],b[1],(q-a[0])/(b[0]-a[0]));
 }
 return keys.at(-1)[1];
}
function makeWolf(){
 const root=new T.Scene();root.name='Lobo_Alfa_da_Estrada';
 const framing=grp(root,'Alpha_Framing');framing.scale.set(.92,1,.665);
 const core=grp(framing,'Wolf_Core',0,.47,0), head=grp(core,'Wolf_Head',0,.143,.289);
 const jaw=grp(head,'Wolf_Jaw',0,-.033,.079);
 const tail=grp(core,'Wolf_Tail',0,.025,-.348), tailTip=grp(tail,'Wolf_TailTip',0,-.07,-.227);
 const wolf=mat('Pelo frio',0xdadfe3), dusk=mat('Cinza glacial',0xa0afb9),
    cheek=mat('Pelo prateado',0xdbe4eb), light=mat('Pelo creme',0xfff5e3), ear=mat('Orelha rosada',0x917b79), ink=mat('Nariz grafite',0x252e3c);
 ell(core,'Lombo',[0,.055,-.012],[.184,.177,.382],wolf,14);
 ell(core,'Sela escura',[0,.147,-.02],[.163,.098,.31],dusk,12);
 ell(core,'Peito forte',[0,.005,.209],[.223,.215,.218],wolf,14);
 ell(core,'Peito prateado',[0,-.027,.266],[.153,.194,.165],cheek,12);
 ell(core,'Anca estreita',[0,-.007,-.276],[.145,.159,.151],dusk,12);
 ell(core,'Pescoço',[0,.073,.278],[.184,.208,.189],wolf,13).rotation.x=.43;
 const frost=mat('Juba de marfim',0xf3f0e9), shadowMane=mat('Juba sombra azul',0xb8c9d5);
 // Silhueta: leque de mechas planas em dois níveis, seguindo o ombro.
 for (const side of [-1,1]) {
  for (const [index,y,z] of [[0,.187,.288],[1,.123,.313],[2,.048,.328]]) {
   rod(core,'Juba lateral '+index,[side*(.126+index*.024), y,z],[side*(.209+index*.023),y-.105,z-.175],.085,.003,index===1?frost:shadowMane,5);
   rod(core,'Juba interna '+index,[side*(.089+index*.006),y+.019,z+.034],[side*(.164+index*.021),y-.089,z-.201],.073,.002,frost,5);
  }
 }
 for (const [i,z] of [.29,.19,.07,-.055].entries()) {
  rod(core,'Crista da nuca '+i,[0,.176,z+.03],[0,.32-i*.029,z-.12],.097-i*.009,.002,i%2===0?frost:cheek,5);
 }
 ell(head,'Crânio',[0,.039,.015],[.128,.123,.139],wolf,13);
 ell(head,'Máscara cinza',[0,.02,.077],[.124,.079,.105],dusk,13);
 ell(head,'Focinho comprido',[0,.015,.166],[.081,.058,.109],cheek,11);
 ell(head,'Nariz',[0,.031,.255],[.058,.035,.043],ink,11);
 ell(head,'Sombra da gengiva',[0,-.034,.178],[.057,.012,.091],dark,11);
 ell(jaw,'Mandíbula móvel',[0,-.016,.095],[.06,.029,.108],light,11);
 ell(jaw,'Língua',[0,.001,.104],[.034,.009,.07],gum,9);
 for(const s of [-1,1]){
  ell(head,'Bochecha',[s*.08,-.019,.044],[.066,.071,.088],cheek,9);
  rod(head,'Costeleta angular',[s*.093,.015,.036],[s*.183,-.065,-.106],.049,.001,frost,5);
  rod(head,'Barba angular',[s*.072,-.018,.054],[s*.134,-.098,-.056],.034,.001,cheek,5);
  ell(head,'Sobrancelha',[s*.093,.085,.135],[.049,.016,.02],frost,7).rotation.z=s*.23;
  const eye=ell(head,'Órbita',[s*.081,.046,.125],[.038,.026,.021],pupil,10);eye.rotation.y=s*.59;
  const eye2=ell(head,'Olho âmbar',[s*.09,.049,.139],[.025,.014,.012],amber,10);eye2.rotation.y=s*.59;
  ell(head,'Pupila',[s*.097,.049,.148],[.008,.01,.004],pupil,7).rotation.y=s*.59;
  rod(head,'Presa superior',[s*.045,-.032,.205],[s*.041,-.063,.212],.011,.001,ivory);
  rod(jaw,'Presa inferior',[s*.036,.002,.127],[s*.036,.024,.133],.008,.001,ivory);
  facets(head,'Orelha pontuda',[[s*.025,.097,-.019],[s*.11,.083,-.01],[s*.106,.247,-.065],[s*.069,.12,-.068]],[[0,1,2],[2,1,3],[3,1,0],[0,2,3]],wolf);
  facets(head,'Interior da orelha',[[s*.045,.109,-.012],[s*.095,.104,-.008],[s*.095,.218,-.051]],s>0?[[0,1,2]]:[[0,2,1]],ear);
 }
 rod(tail,'Cauda espessa',[0,.014,.013],[0,-.07,-.237],.055,.086,wolf);
 rod(tailTip,'Cauda cônica',[0,.002,.017],[0,-.08,-.2],.085,.015,dusk);
 rod(tailTip,'Ponta da cauda',[0,-.069,-.184],[0,-.079,-.231],.031,.001,cheek);
 const L=.24, M=.233, legs=[];
 for(const fore of [true,false])for(const side of [-1,1]){
   const tag=(fore?'Front':'Back')+(side===1?'R':'L'), hip=grp(core,'Wolf_'+tag+'Hip',side*(fore?.108:.092),-.023,fore?.244:-.275),
    knee=grp(hip,'Wolf_'+tag+'Knee',0,-L,0), toe=grp(knee,'Wolf_'+tag+'Paw',0,-M,0);
   const upper=fore?.075:.092;
   ell(hip,'Músculo',[0,-.055,0],[upper,.117,upper*1.24],fore?wolf:dusk,10);
   rod(hip,'Perna alta',[0,-.037,0],[0,-L,0],upper,.036,fore?wolf:dusk);
   ell(knee,'Articulação',[0,0,0],[.038,.046,.043],dusk,9);
   rod(knee,'Perna baixa',[0,0,0],[0,-M,0],.035,.022,cheek);
   ell(toe,'Pata',[0,0,.034],[.061,.035,.071],dusk,9);
   for(let i=-1;i<=1;i++)rod(toe,'Garra',[i*.022,-.002,.076],[i*.025,-.007,.109],.010,.002,ivory,5);
   legs.push({hip,knee,toe,fore,side});
 }
 const nodes=[core,head,jaw,tail,tailTip,...legs.flatMap(l=>[l.hip,l.knee,l.toe])];
 function pose(mode,t){
  const p=2*Math.PI*t, walk=mode==='walk', idle=mode==='idle', atk=mode==='attack';
  const bite=atk?envelope(t,[[0,0],[.21,-.24],[.37,1],[.51,.58],[.75,.14],[1,0]]):0;
  const mouth=atk?envelope(t,[[0,.05],[.17,.14],[.32,.78],[.41,.07],[.55,.18],[1,.05]]):.06;
  const hit=mode==='hit'?Math.sin(Math.PI*t)**2:0;
  const fall=mode==='death'?T.MathUtils.smoothstep(t,.08,.72):0;
  core.position.set(0,.47+(walk?.013*Math.cos(2*p):.009*Math.sin(p))+.055*bite-.04*hit-.32*fall,
    .195*bite-.08*hit);
  eq(core,.07*walk*Math.sin(p)+.09*bite-.24*hit,.055*(walk?Math.sin(p):0),-.10*hit-1.46*fall);
  eq(head,(walk?-.07*Math.sin(p):.025*Math.sin(p))-.3*bite+.31*hit,.085*Math.sin(p)*idle,0);
  eq(jaw,mouth,0,0);
  eq(tail, walk?-.06*Math.sin(2*p):-.12, .28*Math.sin(p*(walk?1:2)),.045*Math.cos(p));
  eq(tailTip,.16+.09*Math.cos(p),.22*Math.sin(p-.4),0);
  for(const {hip,knee,toe,side,fore} of legs){
   const phase=(t+(fore?0:.48)+(side===1?.5:0))%1;
   const z=walk?(phase<.61?mix(.14,-.14,phase/.61):mix(-.14,.14,(phase-.61)/.39)):((fore?.075:-.053)*bite);
   const lift=walk&&phase>.61?.115*Math.sin(Math.PI*(phase-.61)/.39):Math.max(0,bite)*(fore?.065:.025);
   const y=-(core.position.y-.023-.033-lift);
   const a=Math.atan2(-z,-y), d=T.MathUtils.clamp(Math.hypot(y,z),.03,L+M-.002);
   const n=Math.acos(T.MathUtils.clamp((d*d+L*L-M*M)/(2*d*L),-1,1));
   const inner=Math.acos(T.MathUtils.clamp((L*L+M*M-d*d)/(2*L*M),-1,1));
   const dir=fore?1:-1, q=a+dir*n, bend=-dir*(Math.PI-inner);
   eq(hip,q+.42*fall,0,.1*side*fall);
   eq(knee,bend+.45*fall,0,0);eq(toe,-q-bend+lift*.8,0,0);
  }
 }
 const clips=[['Idle',2,'idle'],['Walk',.94,'walk'],['Attack',.93,'attack'],['Hit',.45,'hit'],['Death',1.18,'death']].map(([n,s,p])=>bake(n,s,nodes,t=>pose(p,t)));
 pose('idle',0);
 return {root,clips};
}

const trackedKeys={
 'lobo-alfa.glb':{node:'Wolf_Core',stride:['Wolf_FrontLHip','Wolf_FrontRHip','Wolf_BackLHip','Wolf_BackRHip'],jaw:'Wolf_Jaw'},
 'morcego-atroz.glb':{node:'Bat_Core',stride:['Bat_Wing_L','Bat_Wing_R','Bat_OuterWing_L','Bat_OuterWing_R'],jaw:'Bat_Jaw'}
};
for (const [file, factory] of [['lobo-alfa.glb',makeWolf]]){
 const {root,clips}=factory(), raw=await new GLTFExporter().parseAsync(root,{binary:true,animations:clips,trs:true});
 const model=await (new GLTFLoader()).parseAsync(raw,'');
 const keys=trackedKeys[file];
 const assert=(ok,message)=>{if(!ok)throw Error(file+' '+message)};
 const moving=model.scene.getObjectByName(keys.node), anim=new T.AnimationMixer(model.scene);
 const sample=(clip,seconds)=>{
  anim.stopAllAction();
  const match=model.animations.find(c=>c.name===clip);assert(match,'missing animation '+clip);
  const a=anim.clipAction(match).setLoop(T.LoopOnce,1);
  a.clampWhenFinished=true;a.reset().play();anim.setTime(seconds);
  return {position:moving.position.clone(), parts:keys.stride.map(n=>model.scene.getObjectByName(n).quaternion.clone()),
    jaw:model.scene.getObjectByName(keys.jaw).quaternion.clone()};
 };
 const walk=model.animations.find(a=>a.name==='Walk'), a=sample('Walk',0), b=sample('Walk',walk.duration*.27);
 assert(a.parts.every((q,i)=>q.angleTo(b.parts[i])>.1),'movement is missing in one or more limbs');
 const span=new T.Vector3(), box=new T.Box3().setFromObject(model.scene);
 const atk=model.animations.find(a=>a.name==='Attack'), start=sample('Attack',0), mid=sample('Attack',atk.duration*.37), end=sample('Attack',atk.duration*.995);
 assert(mid.jaw.angleTo(start.jaw)>.24,'attack mouth not opening');assert(mid.position.z-start.position.z>.09,'attack should lunge forward');
 assert(end.position.distanceTo(start.position)<.03,'attack did not return');assert(a.position.distanceTo(sample('Walk',walk.duration*.999).position)<.015,'walk must be in-place');
 sample('Idle',0);
 const bounds=new T.Box3().setFromObject(model.scene).getSize(span);
 const poseBounds = new T.Box3();
 let silhouette = 0;
 for(const theta of Array.from({length:24},(_,i)=>i*Math.PI/12)){
   model.scene.rotation.y=theta;
   poseBounds.setFromObject(model.scene,true).getSize(span);
   silhouette=Math.max(silhouette,span.x,span.z);
 }
 assert(silhouette * (.87 / .862) < 1,'idle silhouette exceeds tile');
 model.scene.rotation.y=0;

 await fs.writeFile(new URL(file,import.meta.url),new Uint8Array(raw));
 console.log(JSON.stringify({file,bytes:raw.byteLength,clips:model.animations.map(c=>[c.name,c.duration]),bounds:bounds.toArray(),maxYawIdleWidth:silhouette,initialCore:start.position.toArray(),movementJointDeltas:a.parts.map((q,i)=>q.angleTo(b.parts[i])),lunge:[start.position.toArray(),mid.position.toArray(),end.position.toArray()]}));
}
