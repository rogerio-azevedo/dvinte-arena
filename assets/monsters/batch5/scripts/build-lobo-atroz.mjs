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
const amber=mat( 'Íris dourada',0xffb14f,{emissive:0x402000,emissiveIntensity:.6});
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
 const root=new T.Scene();root.name='Lobo_Atroz';
 const core=grp(root,'Wolf_Core',0,.47,0), head=grp(core,'Wolf_Head',0,.143,.289);
 const jaw=grp(head,'Wolf_Jaw',0,-.033,.079);
 const tail=grp(core,'Wolf_Tail',0,.025,-.348), tailTip=grp(tail,'Wolf_TailTip',0,-.07,-.227);
 const wolf=mat('Pelo obsidiana',0x322932), dusk=mat('Carvão e ferro',0x534149),
    cheek=mat('Mechas ferrugem',0x986449), light=mat('Mandíbula grisalha',0xa78376), ear=mat('Orelha escura',0x624044), ink=mat('Nariz grafite',0x302d35);
 ell(core,'Lombo',[0,.068,-.005],[.207,.177,.43],wolf,14);
 ell(core,'Sela escura',[0,.147,-.02],[.185,.105,.36],dusk,12);
 ell(core,'Peito forte',[0,.005,.209],[.276,.255,.204],wolf,14);
 ell(core,'Peito prateado',[0,-.027,.266],[.173,.191,.138],cheek,12);
 ell(core,'Anca estreita',[0,-.007,-.276],[.153,.159,.158],dusk,12);
 ell(core,'Pescoço',[0,.073,.278],[.187,.226,.174],wolf,13).rotation.x=.43;
 // Nuca encurvada e pêlo arrepiado quebram a silhueta do lobo comum.
 for (const [i,z] of [.33,.22,.096,-.028,-.151].entries()) {
  rod(core,'Cerdas eriçadas '+i,[0,.164,z],[0,.383-i*.030,z-.119],.096-i*.014,.006,i%3===0?cheek:dusk,5);
 }
 for (const side of [-1,1]) {
  for (const [i,y,z] of [[0,.202,.307],[1,.122,.311],[2,.042,.331]]) {
   rod(core,'Pelo serrilhado no ombro '+i,[side*(.138+i*.022),y,z],[side*(.227+i*.02),y-.141,z-.132],.082,.004,i===1?cheek:dusk,5);
  }
  ell(core,'Pelo de ferrugem',[side*.175,-.018,.277],[.064,.111,.111],cheek,8).rotation.z=side*.44;
 }
 ell(head,'Crânio',[0,.039,.015],[.153,.132,.147],wolf,13);
 ell(head,'Máscara cinza',[0,.02,.077],[.118,.089,.105],dusk,13);
 ell(head,'Focinho comprido',[0,.015,.166],[.093,.068,.114],cheek,11);
 ell(head,'Nariz',[0,.031,.269],[.072,.049,.042],ink,11);
 ell(head,'Sombra da gengiva',[0,-.034,.178],[.057,.012,.091],dark,11);
 ell(jaw,'Mandíbula móvel',[0,-.016,.095],[.06,.029,.108],light,11);
 ell(jaw,'Língua',[0,.001,.104],[.034,.009,.07],gum,9);
 for(const s of [-1,1]){
  ell(head,'Bochecha',[s*.08,-.019,.044],[.066,.071,.088],cheek,9);
  rod(head,'Face serrilhada',[s*.086,.024,.039],[s*.189,-.034,-.074],.058,.001,dusk,6);
  ell(head,'Testa pesada',[s*.077,.101,.127],[.075,.035,.036],wolf,9).rotation.z=s*.32;
  const eye=ell(head,'Órbita',[s*.081,.046,.125],[.038,.026,.021],pupil,10);eye.rotation.y=s*.59;
  const eye2=ell(head,'Olho âmbar',[s*.09,.049,.139],[.025,.014,.012],amber,10);eye2.rotation.y=s*.59;
  ell(head,'Pupila',[s*.097,.049,.148],[.008,.01,.004],pupil,7).rotation.y=s*.59;
  rod(head,'Presa superior',[s*.07,-.032,.208],[s*.063,-.099,.218],.016,.001,ivory);
  rod(jaw,'Presa inferior',[s*.048,.002,.133],[s*.047,.059,.137],.013,.001,ivory);
  facets(head,'Orelha pontuda',[[s*.038,.09,-.023],[s*.149,.101,-.026],[s*.16,.193,-.088],[s*.072,.12,-.068]],[[0,1,2],[2,1,3],[3,1,0],[0,2,3]],wolf);
  facets(head,'Interior da orelha',[[s*.053,.111,-.023],[s*.136,.108,-.022],[s*.149,.175,-.075]],s>0?[[0,1,2]]:[[0,2,1]],ear);
 }
 rod(tail,'Cauda espessa',[0,.012,.015],[0,-.085,-.218],.075,.08,wolf);
 rod(tailTip,'Cauda cônica',[0,.002,.037],[0,-.14,-.17],.083,.016,dusk);
 rod(tailTip,'Ponta da cauda',[0,-.128,-.146],[0,-.147,-.193],.031,.001,cheek);
 const L=.24, M=.233, legs=[];
 for(const fore of [true,false])for(const side of [-1,1]){
   const tag=(fore?'Front':'Back')+(side===1?'R':'L'), hip=grp(core,'Wolf_'+tag+'Hip',side*(fore?.156:.11),-.023,fore?.244:-.275),
    knee=grp(hip,'Wolf_'+tag+'Knee',0,-L,0), toe=grp(knee,'Wolf_'+tag+'Paw',0,-M,0);
   const upper=fore?.083:.095;
   ell(hip,'Músculo',[0,-.055,0],[upper,.117,upper*1.24],fore?wolf:dusk,10);
   rod(hip,'Perna alta',[0,-.037,0],[0,-L,0],upper,.036,fore?wolf:dusk);
   ell(knee,'Articulação',[0,0,0],[.043,.046,.046],dusk,9);
   rod(knee,'Perna baixa',[0,0,0],[0,-M,0],.035,.022,cheek);
   ell(toe,'Pata',[0,0,.034],[.062,.035,.081],dusk,9);
   for(let i=-1;i<=1;i++)rod(toe,'Garra',[i*.022,-.002,.076],[i*.025,-.007,.109],.010,.002,ivory,5);
   legs.push({hip,knee,toe,fore,side});
 }
 const nodes=[core,head,jaw,tail,tailTip,...legs.flatMap(l=>[l.hip,l.knee,l.toe])];
 function pose(mode,t){
  const p=2*Math.PI*t, walk=mode==='walk', idle=mode==='idle', atk=mode==='attack';
  const bite=atk?envelope(t,[[0,0],[.26,-.24],[.4,1],[.55,.68],[.77,.14],[1,0]]):0;
  const mouth=atk?envelope(t,[[0,.05],[.2,.12],[.35,.77],[.42,.04],[.59,.17],[1,.05]]):.06;
  const hit=mode==='hit'?Math.sin(Math.PI*t)**2:0;
  const fall=mode==='death'?T.MathUtils.smoothstep(t,.08,.72):0;
  core.position.set(0,.47+(walk?.013*Math.cos(2*p):.009*Math.sin(p))+.055*bite-.06*hit-.32*fall,
    .195*bite-.08*hit);
  eq(core,.07*walk*Math.sin(p)+.09*bite-.24*hit,.055*(walk?Math.sin(p):0),-.19*hit-1.46*fall);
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
 const clips=[['Idle',2.3,'idle'],['Walk',1.08,'walk'],['Attack',1.23,'attack'],['Hit',.52,'hit'],['Death',1.29,'death']].map(([n,s,p])=>bake(n,s,nodes,t=>pose(p,t)));
 pose('idle',0);
 return {root,clips};
}
const trackedKeys={
 'lobo-atroz.glb':{node:'Wolf_Core',stride:['Wolf_FrontLHip','Wolf_FrontRHip','Wolf_BackLHip','Wolf_BackRHip'],jaw:'Wolf_Jaw'},
 'morcego-atroz.glb':{node:'Bat_Core',stride:['Bat_Wing_L','Bat_Wing_R','Bat_OuterWing_L','Bat_OuterWing_R'],jaw:'Bat_Jaw'}
};
for (const [file, factory] of [['lobo-atroz.glb',makeWolf]]){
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
 const atk=model.animations.find(a=>a.name==='Attack'), start=sample('Attack',0), mid=sample('Attack',atk.duration*.38), end=sample('Attack',atk.duration*.995);
 assert(mid.jaw.angleTo(start.jaw)>.24,'attack mouth not opening');assert(mid.position.z-start.position.z>.09,'attack should lunge forward');
 assert(end.position.distanceTo(start.position)<.03,'attack did not return');assert(a.position.distanceTo(sample('Walk',walk.duration*.999).position)<.015,'walk must be in-place');
 sample('Idle',0);
 const bounds=new T.Box3().setFromObject(model.scene).getSize(span);
 const output=process.argv[2]||new URL(file,import.meta.url);
 await fs.writeFile(output,new Uint8Array(raw));
 console.log(JSON.stringify({file,bytes:raw.byteLength,clips:model.animations.map(c=>[c.name,c.duration]),bounds:bounds.toArray(),initialCore:start.position.toArray(),movementJointDeltas:a.parts.map((q,i)=>q.angleTo(b.parts[i])),lunge:[start.position.toArray(),mid.position.toArray(),end.position.toArray()]}));
}
