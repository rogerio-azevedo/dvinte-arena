/* Original DVinte art: Predadora da Floresta; geometry & animation authored procedurally.
 * Run with Node in a checkout with installed Three.js, or set THREE_ROOT to the package root.
 * The existing Aranha Gigante is a reference for fantasy proportions only. No copied mesh/rig/texture.
 */
import fs from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
const require=createRequire(import.meta.url);
const threeRoot=process.env.THREE_ROOT || path.dirname(path.dirname(require.resolve('three')));
const T=await import(pathToFileURL(path.join(threeRoot,'build/three.module.js')));
const {GLTFExporter}=await import(pathToFileURL(path.join(threeRoot,'examples/jsm/exporters/GLTFExporter.js')));
const {GLTFLoader}=await import(pathToFileURL(path.join(threeRoot,'examples/jsm/loaders/GLTFLoader.js')));
globalThis.FileReader ??= class{readAsArrayBuffer(blob){blob.arrayBuffer().then(x=>{this.result=x;this.onloadend()})}};
const V=(...a)=>new T.Vector3(...a), R=(...a)=>new T.Euler(...a);
const M=(name,color,opts={})=>new T.MeshStandardMaterial({name,color,roughness:.84,flatShading:true,...opts});
const bark=M('Quitina verde pinho',0x273f3f), shadow=M('Quitina azul petrólea',0x15292c),
 moss=M('Musgo e carapaça antiga',0x687b43), olive=M('Placa verde oliva',0x48605a), brass=M('Bordas cobre oxidado',0x9a7651),
 thorn=M('Espinhos marfim envelhecido',0xd6be87), web=M('Linhas de seda',0xd9d3ac),
 eye=M('Olhos safira dourada',0xffd469,{emissive:0xeba23a,emissiveIntensity:.42}),
 fang=M('Presas osso pálido',0xe3d2a5), fangTip=M('Ponta de quitina',0xa1be58);
const scene=new T.Scene(); scene.name='Predadora_da_Floresta';
function group(parent,name,x=0,y=0,z=0){const n=new T.Group();n.name=name;n.position.set(x,y,z);parent.add(n);return n}
function mesh(p,name,g,m,v=[0,0,0],r=[0,0,0]){const o=new T.Mesh(g,m);o.name=name;o.position.set(...v);o.rotation.set(...r);p.add(o);return o}
function ell(p,n,v,s,m,k=10,r=[0,0,0]){return mesh(p,n,new T.SphereGeometry(1,k,Math.max(5,Math.round(k*.6))).scale(...s),m,v,r)}
function shaft(p,n,a,b,r1,r2,m,k=6){
 const av=V(...a),bv=V(...b), d=bv.clone().sub(av);
 const o=mesh(p,n,new T.CylinderGeometry(r2,r1,d.length(),k),m,av.addScaledVector(d,.5).toArray());
 o.quaternion.setFromUnitVectors(V(0,1,0),d.normalize());return o;
}
function horn(p,name,points,radii,m,k=7){
 // faceted tapered swept tube, normals and end caps
 const rings=points.map((v,i)=>{const x=V(...v),v0=V(...points[Math.max(0,i-1)]),v1=V(...points[Math.min(points.length-1,i+1)]),d=v1.sub(v0).normalize();
  const a=V(1,0,0).cross(d).normalize(),b=d.clone().cross(a),out=[];for(let j=0;j<k;j++){const th=2*Math.PI*j/k;out.push(x.clone().addScaledVector(a,Math.cos(th)*radii[i]).addScaledVector(b,Math.sin(th)*radii[i]));}return out});
 const pos=[],push=(...pts)=>pts.forEach(p=>pos.push(...p.toArray()));
 for(let i=1;i<rings.length;i++)for(let j=0;j<k;j++){const q=(j+1)%k;push(rings[i-1][j],rings[i-1][q],rings[i][j],rings[i][j],rings[i-1][q],rings[i][q]);}
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.computeVertexNormals();
 return mesh(p,name,g,m)
}
const core=group(scene,'Pred_Core',0,.48,0);
const belly=group(core,'Pred_Abdomen',0,.015,-.24);
ell(core,'Cefalotorax pesado',[0,.02,.075],[.265,.20,.30],bark,12);
ell(core,'Peitoral inferior',[0,-.09,.1],[.234,.137,.25],shadow,10);
// Angular, angular moss shell rather than smooth amber striped scout.
ell(core,'Elmo de quitina',[0,.122,.10],[.216,.13,.245],olive,8,[.08,0,0]);
ell(core,'Cresta frontal',[0,.175,.24],[.09,.095,.13],moss,7,[-.14,0,0]);
ell(belly,'Abdomen volumoso',[0,.11,-.22],[.36,.32,.48],bark,12,[.1,0,0]);
ell(belly,'Membrana ventral',[0,-.063,-.25],[.31,.16,.385],shadow,10);
ell(belly,'Placa dorsal central',[0,.29,-.25],[.32,.205,.425],olive,10,[.13,0,0]);
// Three shoulder-like pairs of interlocked, bevelled shell scales and forward swept thorns.
for(let i=0;i<4;i++){
 const z=-.05-i*.17, y=.29+(.09*Math.sin((i+1)*Math.PI/5));
 ell(belly,'Placa cervical '+i,[0,y,z],[.205+.04*Math.sin(i),.112,.16],i%2===0?moss:olive,7,[i*.05,0,0]);
 for(const s of [-1,1]){
  ell(belly,'Escama flanco '+i+':'+s,[s*(.235-.015*i),y-.135,z-.055],[.14,.11,.19],i%2===0?olive:moss,7,[.1,s*.3,s*.45]);
  horn(belly,'Espinho dorsal '+i+':'+s,[[s*.23,y-.06,z],[s*(.34-.025*i),y+.04,z-.055],[s*(.38-.025*i),y+.14,z-.12]],[.072,.045,.002],thorn,6);
  // creamy broken chevrons on the flank, readable from above
  shaft(belly,'Faixa clara '+i+':'+s,[s*.19,y+.055,z+.030],[s*.085,y+.115,z-.04],.017,.018,web,5);
 }
}
for(const s of [-1,1]){
 horn(core,'Chifre frontal '+s,[[s*.17,.125,.19],[s*.29,.23,.20],[s*.29,.28,.30]],[.06,.04,.002],thorn);
 ell(core,'Olheira '+s,[s*.09,.072,.306],[.062,.052,.036],shadow,9,[0,s*.22,0]);
 ell(core,'Olho principal '+s,[s*.095,.074,.332],[.043,.034,.026],eye,9,[0,s*.28,0]);
 for(let i=0;i<3;i++)ell(core,'Olho lateral '+s+'_'+i,[s*(.065+.054*i),.145-.014*i,.277-.026*i],[.022,.025,.017],eye,8,[0,s*.42,0]);
}
const fangs=[],palps=[];
for(const s of [-1,1]){
 const f=group(core,'Fang_'+(s<0?'R':'L'),s*.072,-.046,.27), p=group(core,'Palp_'+(s<0?'R':'L'),s*.18,-.05,.22);
 ell(f,'Musculo quelicera',[0,-.03,.052],[.077,.076,.092],olive,9);
 horn(f,'Presa curva',[[0,-.025,.11],[s*.044,-.075,.17],[s*.035,-.153,.18],[-s*.032,-.189,.135]],[.041,.037,.023,.003],fang,8);
 horn(f,'Ponta verde',[[s*.035,-.153,.18],[-s*.004,-.187,.16],[-s*.032,-.189,.135]],[.024,.012,.001],fangTip,7);
 horn(p,'Pedipalpo',[[0,0,0],[s*.075,-.035,.10],[s*.1,-.09,.18],[s*.052,-.16,.21]],[.045,.040,.029,.011],bark);
 ell(p,'Articulacao do palpo',[s*.075,-.035,.10],[.048,.048,.05],moss,7);
 fangs.push([s,f]);palps.push([s,p]);
}
for(const s of [-1,1])shaft(belly,'Fiandeira '+s,[s*.063,.02,-.61],[s*.07,-.045,-.74],.055,.024,shadow);
const legs=[];
const rest=[
 // hip x,z, base foot x,z, lengths -- extended front and rear, broad middle.
 [.18,.22,.67,.69,.48,.58],
 [.23,.10,.89,.30,.52,.60],
 [.24,-.07,.88,-.28,.52,.60],
 [.19,-.20,.65,-.78,.51,.60],
];
for(const s of [-1,1])for(let i=0;i<4;i++){
 const [hx,hz,fx,fz,L,Mlen]=rest[i], tag=(s<0?'R':'L')+(i+1), hip=group(core,'Leg_'+tag+'_Hip',s*hx,-.025,hz),
  knee=group(hip,'Leg_'+tag+'_Knee',0,L,0);
 ell(hip,'Placa trocanter '+tag,[0,.075,0],[.087,.125,.078],olive,8);
 shaft(hip,'Femur robusto '+tag,[0,.035,0],[0,L,0],.077,.049,bark,8);
 ell(hip,'Armadura femur '+tag,[0,L*.40,-.015],[.090,L*.29,.063],moss,7);
 ell(knee,'Patela '+tag,[0,.015,0],[.082,.077,.070],olive,8);
 // angled spikes run along chitin. Local neutral projection is deliberately small, avoiding extra limb look.
 shaft(knee,'Espinho de junta '+tag,[0,.013,-.045],[0,-.025,-.122],.038,.002,thorn,6);
 shaft(knee,'Tibia '+tag,[0,0,0],[0,Mlen*.78,0],.060,.033,shadow,8);
 shaft(knee,'Extremidade tibia '+tag,[0,Mlen*.60,0],[0,Mlen,0],.039,.013,bark,7);
 ell(knee,'Anel tibial '+tag,[0,Mlen*.45,0],[.059,.044,.054],brass,7);
 const foot=group(knee,'Leg_'+tag+'_Foot',0,Mlen,0);
 ell(foot,'Pata '+tag,[0,0,0],[.038,.038,.042],shadow,6);
 for(const off of [-1,1])horn(foot,'Garra '+tag+':'+off,[[off*.017,0,0],[off*.024,.029,.01],[off*.032,.042,.016]],[.013,.011,.002],thorn,5);
 legs.push({s,i,hx,hz,fx,fz,L,Mlen,hip,knee,foot});
}
const tracked=[core,belly,...fangs.map(x=>x[1]),...palps.map(x=>x[1]),...legs.flatMap(l=>[l.hip,l.knee,l.foot])];
function env(u,keys){for(let i=1;i<keys.length;i++)if(u<=keys[i][0]){const a=keys[i-1],b=keys[i],t=(u-a[0])/(b[0]-a[0]);return T.MathUtils.lerp(a[1],b[1],t*t*(3-2*t))}return keys.at(-1)[1];}
const PI=Math.PI, UP=V(0,1,0);
function pose(mode,u){
 const p=2*PI*u, walk=mode==='Walk', atk=mode==='Attack', hit=mode==='Hit', death=mode==='Death', idle=mode==='Idle';
 const rear=atk?env(u,[[0,0],[.16,.20],[.30,1],[.46,0],[1,0]]):0,
 lunge=atk?env(u,[[0,0],[.29,0],[.44,1],[.58,.64],[1,0]]):0,
 spread=atk?env(u,[[0,0],[.19,.25],[.33,1],[.45,0],[.58,.15],[1,0]]):0,
 snap=atk?env(u,[[0,0],[.37,0],[.44,1],[.56,.45],[1,0]]):0,
 recoil=hit?Math.sin(PI*u)**2:0, curl=death?T.MathUtils.smoothstep(u,.07,.86):0;
 core.position.set(.014*(walk?Math.sin(p):0), .48 + (idle?.012*Math.sin(p):0)+(walk?.020*Math.cos(p*2):0)+.115*rear-.055*lunge-.085*recoil-.25*curl,
 -.085*rear+.23*lunge-.12*recoil);
 core.rotation.set(-.22*rear+.15*lunge-.18*recoil+.10*curl, walk?.025*Math.sin(p):0, walk?.032*Math.sin(p):.07*recoil+.03*curl);
 belly.rotation.set(.055*Math.sin(p)*(idle||walk)+.20*rear-.17*lunge-.12*curl,(walk?.055*Math.sin(p):0),0);
 for(const [s,f] of fangs)f.rotation.set(-.2*spread+.24*snap+.03*Math.sin(2*p)*(idle||walk),s*(.08+.52*spread-.26*snap),0);
 for(const [s,palp]of palps)palp.rotation.set(-.38*rear+.17*lunge+.09*Math.sin(p+s)*(idle||walk)+.18*curl,s*(.1*rear-.17*curl),0);
 core.updateMatrixWorld(true);
 const invCore=core.matrixWorld.clone().invert();
 for(const l of legs){
  const phase=(u+((l.i+(l.s>0?0:1))%2)*.5)%1;
  const airborne=phase>.60;
  const stride=walk?(airborne?T.MathUtils.lerp(-.14,.14,(phase-.60)/.40):T.MathUtils.lerp(.14,-.14,phase/.60)):0;
  const rise=walk&&airborne?.13*Math.sin(PI*(phase-.60)/.40):0;
  const front=l.i===0; const rearish=l.i===3;
  const footWorld=V(l.s*(l.fx*(1-.6*curl)-.10*rear*(front?1:0)), .038+rise+(front?.30*rear: .045*rear)+.035*recoil+(death?.07*curl:0),
   l.fz+stride+(front?.20*lunge-.08*rear:rearish?-.03*lunge:.06*lunge));
  if(death){footWorld.z*=1-.60*curl;footWorld.y=.045+.08*curl;}
  const target=footWorld.applyMatrix4(invCore), start=l.hip.position.clone(), delta=target.clone().sub(start);
  const d=Math.min(l.L+l.Mlen-1e-4,Math.max(.03,delta.length())), unit=delta.normalize();
  const along=(l.L*l.L-l.Mlen*l.Mlen+d*d)/(2*d), altitude=Math.sqrt(Math.max(0,l.L*l.L-along*along));
  const bend=V(l.s*.36,1,0).addScaledVector(unit,-V(l.s*.36,1,0).dot(unit)).normalize();
  const joint=start.clone().addScaledVector(unit,along).addScaledVector(bend,altitude);
  const localUpper=joint.clone().sub(start).normalize();
  l.hip.quaternion.setFromUnitVectors(UP,localUpper);
  const lowerDir=target.clone().sub(joint).normalize();
  l.knee.position.set(0,l.L,0);
  l.knee.quaternion.setFromUnitVectors(UP,lowerDir.applyQuaternion(l.hip.quaternion.clone().invert()));
  const total=l.hip.quaternion.clone().multiply(l.knee.quaternion);
  l.foot.quaternion.copy(total.invert()).multiply(core.quaternion.clone().invert());
 }
}
function bake(name,seconds){
 const count=Math.ceil(seconds*36), times=[],values=tracked.map(()=>({p:[],q:[]}));
 for(let i=0;i<=count;i++){pose(name,i/count);times.push(i*seconds/count);tracked.forEach((o,j)=>{values[j].p.push(...o.position.toArray());values[j].q.push(...o.quaternion.toArray())})}
 return new T.AnimationClip(name,seconds,tracked.flatMap((o,j)=>[new T.VectorKeyframeTrack(o.name+'.position',times,values[j].p),new T.QuaternionKeyframeTrack(o.name+'.quaternion',times,values[j].q)]));
}
const clips=[['Idle',2.0],['Walk',1.08],['Attack',1.24],['Hit',.50],['Death',1.30]].map(([n,d])=>bake(n,d));
pose('Idle',0);
const binary=await new GLTFExporter().parseAsync(scene,{binary:true,animations:clips,trs:true});
const model=await new GLTFLoader().parseAsync(binary,'');const mixer=new T.AnimationMixer(model.scene);
const assert=(ok,m)=>{if(!ok)throw Error(m)};
function sample(name,t){
 mixer.stopAllAction();const clip=model.animations.find(c=>c.name===name);
 const action=mixer.clipAction(clip).reset().setLoop(T.LoopOnce,1);action.clampWhenFinished=true;action.play();mixer.setTime(t);
 model.scene.updateMatrixWorld(true);
 return {core:model.scene.getObjectByName('Pred_Core').position.clone(),legs:legs.map(l=>model.scene.getObjectByName(l.hip.name).quaternion.clone()),feet:legs.map(l=>model.scene.getObjectByName(l.foot.name).getWorldPosition(V())),fang:model.scene.getObjectByName('Fang_L').quaternion.clone(),box:new T.Box3().setFromObject(model.scene,true)};
}
const a=sample('Walk',0),b=sample('Walk',.22),c=sample('Walk',.60),d=sample('Walk',1.07999);
assert(a.legs.every((q,i)=>Math.max(q.angleTo(b.legs[i]),q.angleTo(c.legs[i]))>.12),'Every leg has to move');
assert(a.core.distanceTo(d.core)<1e-3,'Walk drift');
assert(a.feet.every((x,i)=>x.distanceTo(d.feet[i])<1e-3),'Foot loop discontinuity');
const atk0=sample('Attack',0), windup=sample('Attack',.40), bite=sample('Attack',.546), end=sample('Attack',1.23999);
assert(windup.fang.angleTo(atk0.fang)>.3,'Fangs should open');
assert(bite.fang.angleTo(windup.fang)>.48,'Fangs should close at cue');
assert(bite.core.z-atk0.core.z>.18,'Forward bite lunge');
assert(end.core.distanceTo(atk0.core)<1e-3,'Attack drift');
const idle=sample('Idle',0), size=idle.box.getSize(V());
const targetHeight=.985;
const ratio=targetHeight/size.y;
let maxSpan=0;
for(let k=0;k<36;k++){model.scene.rotation.y=k*Math.PI/18;sample('Idle',0);const s=new T.Box3().setFromObject(model.scene,true).getSize(V());maxSpan=Math.max(maxSpan,s.x*ratio,s.z*ratio)};
assert(maxSpan<=2.04,'Rest footprint too large: '+maxSpan);
model.scene.rotation.y=0;
const verts=Uint8Array.from(new Uint8Array(binary));
await fs.writeFile(new URL('predadora-da-floresta.glb',import.meta.url),verts);
const meta={id:'predadora-da-floresta',label:'Predadora da Floresta',monsterIds:['monstrous-spider-large'],bytes:verts.length,sha256:createHash('sha256').update(verts).digest('hex'),clips:model.animations.map(c=>[c.name,c.duration]),cue:546,footprint:'Grande 2×2',rawIdle:size.toArray(),minY:idle.box.min.y,targetHeight,maxSpan,scale:targetHeight/1.5,walkLegMotion:a.legs.map((q,i)=>Math.max(q.angleTo(b.legs[i]),q.angleTo(c.legs[i]))),biteLocalLunge:bite.core.z-atk0.core.z};
await fs.writeFile(new URL('manifest.json',import.meta.url),JSON.stringify(meta,null,2));
console.log(JSON.stringify(meta,null,2));
