import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const threeRoot=process.env.THREE_ROOT || path.dirname(path.dirname(require.resolve('three')));
const T=await import(pathToFileURL(path.join(threeRoot,'build/three.module.js')));
const {GLTFExporter}=await import(pathToFileURL(path.join(threeRoot,'examples/jsm/exporters/GLTFExporter.js')));
const {GLTFLoader}=await import(pathToFileURL(path.join(threeRoot,'examples/jsm/loaders/GLTFLoader.js')));
globalThis.FileReader=class{readAsArrayBuffer(b){b.arrayBuffer().then(v=>{this.result=v;this.onloadend()})}};
const mat=(name,color,extra={})=>new T.MeshStandardMaterial({name,color,flatShading:true,roughness:.8,...extra});
const bone=mat("Osso antigo",0xd7cbaa),boneShade=mat("Osso patinado",0x9a9179),teeth=mat("Marfim",0xf5e4c4),dark=mat("Fenda escura",0x25253a),
bronze=mat("Bronze da vigília",0x9c7143,{metalness:.55,roughness:.62}),gold=mat("Aresta de bronze",0xdeac65,{metalness:.52,roughness:.5}),
patina=mat("Pátina verde",0x466e64,{metalness:.38}),cloth=mat("Manto de cripta",0x334a51),shroud=mat("Tecido sombreado",0x242e38),
steel=mat("Aço escurecido",0x526678,{metalness:.65,roughness:.45}),edge=mat("Corte prateado",0xc5d1cf,{metalness:.52,roughness:.4}),
glow=mat("Centelha fria",0x83f2d6,{emissive:0x3a9e85,emissiveIntensity:1.4});
const root=new T.Scene();root.name="Esqueleto_da_Vigilia";
function grp(parent,name,x=0,y=0,z=0){const o=new T.Group();o.name=name;o.position.set(x,y,z);parent.add(o);return o}
function mesh(parent,name,geometry,material,x=0,y=0,z=0){const o=new T.Mesh(geometry,material);o.name=name;o.position.set(x,y,z);parent.add(o);return o}
const ell=(p,n,v,r,m,k=10)=>mesh(p,n,new T.SphereGeometry(1,k,Math.max(5,Math.floor(k*.65))).scale(...r),m,...v);
const cube=(p,n,v,r,m)=>mesh(p,n,new T.BoxGeometry(...r),m,...v);
function rod(p,n,av,bv,r1,r2,m,k=8){const a=new T.Vector3(...av),b=new T.Vector3(...bv),d=b.clone().sub(a);const o=mesh(p,n,new T.CylinderGeometry(r2,r1,d.length(),k),m,...a.addScaledVector(d,.5).toArray());o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.normalize());return o;}
function tube(p,n,points,r,m){return mesh(p,n,new T.TubeGeometry(new T.CatmullRomCurve3(points.map(v=>new T.Vector3(...v))),10,r,6,false),m);}
function plate(p,n,points,thick,m,z=0){const shape=new T.Shape();points.forEach(([x,y],i)=>i?shape.lineTo(x,y):shape.moveTo(x,y));shape.closePath();return mesh(p,n,new T.ExtrudeGeometry(shape,{depth:thick,bevelEnabled:true,bevelSegments:1,bevelSize:.008,bevelThickness:.006,steps:1}),m,0,0,z);}
const core=grp(root,"Rig_Core",0,.64,0),chest=grp(core,"Rig_Chest",0,.12,0),head=grp(chest,"Rig_Head",0,.393,.013),jaw=grp(head,"Rig_Jaw",0,-.105,.046);
ell(core,"Bacia", [0,.015,0],[.14,.085,.094],bone,12);
for(const s of [-1,1])ell(core,"Crista ilíaca",[s*.09,.058,0],[.081,.06,.085],boneShade);
rod(core,"Espinha baixa",[0,.045,0],[0,.15,0],.045,.039,boneShade);
for(let i=0;i<7;i++)ell(chest,"Vértebra "+i,[0,.02+i*.05,-.006],[.046,.026,.046],i%2?bone:boneShade);
for(let i=0;i<4;i++)for(const s of [-1,1]){
 const y=.105+i*.056, w=.122+i*.012;
 tube(chest,"Costela "+s+i,[[s*.018,y,-.035],[s*w,y-.018,-.01],[s*w,y-.035,.076],[s*.029,y-.065,.094]],.017,bone);
}
rod(chest,"Esterno",[0,.073,.105],[0,.31,.082],.029,.028,bone);
for(const s of [-1,1])rod(chest,"Clavícula",[0,.325,.045],[s*.169,.30,.006],.029,.038,bone);
ell(chest,"Pescoço",[0,.348,0],[.044,.075,.038],bone);
const skirt=grp(core,"Rig_Shard_Tabard",0,.02,.055);
plate(skirt,"Escápula de pano",[[ -.087,.014],[.08,.014],[.072,-.182],[.011,-.158],[-.037,-.199],[-.09,-.148]],.015,cloth,.012);
plate(skirt,"Borda do sudário",[[-.087,.014],[-.066,.014],[-.067,-.152],[-.09,-.148]],.012,patina,.034);
cube(core,"Cinto",[0,.00,.085],[.299,.07,.045],bronze);cube(core,"Fivela",[0,.00,.115],[.081,.068,.029],gold);
const cuirass=plate(chest,"Peitoral recortado",[[-.134,.318],[0,.346],[.137,.318],[.095,.217],[.052,.191],[-.052,.191],[-.095,.217]],.025,bronze,.096);
plate(chest,"Marca de vigília",[[-.025,.292],[0,.323],[.025,.292],[.017,.238],[-.017,.238]],.006,patina,.13);
for(const s of [-1,1])ell(chest,"Rebite do peito",[s*.111,.29,.142],[.014,.014,.008],gold,8);
// Crânio com cavidade de olhos e mandíbula articulada.
ell(head,"Crânio amplo",[0,.046,0],[.15,.145,.132],bone,14);
ell(head,"Face e arco zigomático",[0,-.045,.051],[.133,.079,.098],bone,12);
for(const s of [-1,1]){
 ell(head,"Órbita sombria",[s*.057,-.005,.119],[.048,.046,.018],dark,9).rotation.y=s*.18;
 ell(head,"Olho de sentinela",[s*.057,-.004,.136],[.014,.011,.008],glow,8);
 ell(head,"Maçã do rosto",[s*.107,-.051,.082],[.042,.033,.055],boneShade,8);
 for(let k=0;k<4;k++){cube(head,"Dente superior",[s*(.015+k*.022),-.093,.135],[.017,.031,.025],teeth);}
}
plate(head,"Abertura nasal",[[0,-.023],[-.02,-.065],[.02,-.065]],.01,dark,.138);
ell(jaw,"Mandíbula",[0,-.028,.018],[.115,.034,.075],boneShade,10);
for(let i=-3;i<=3;i++)cube(jaw,"Dente inferior",[i*.024,-.006,.08],[.016,.02,.022],teeth);
// Morrião facetado com crista e cobre envelhecido. Aberto para não esconder o crânio.
ell(head,"Calota de bronze",[0,.10,-.012],[.162,.129,.146],bronze,12);
ell(head,"Aba do morrião",[0,.054,-.008],[.191,.028,.173],gold,12);
plate(head,"Crista do morrião",[[ -.021,.152],[0,.274],[.026,.225],[.034,.152]],.118,patina,-.054);
for(const s of [-1,1]){
 plate(head,"Chapa lateral "+s,[[s*.126,.064],[s*.178,.054],[s*.166,-.07],[s*.123,-.108]],.043,bronze,-.047);
 ell(head,"Rebite lateral "+s,[s*.162,.007,-.007],[.02,.02,.013],gold,8);
}
const arms={},legs={};
for(const s of [-1,1]){
 const tag=s===-1?"R":"L";
 const shoulder=grp(chest,"Rig_Shoulder_"+tag,s*.17,.29,0),elbow=grp(shoulder,"Rig_Elbow_"+tag,0,-.235,0),hand=grp(elbow,"Rig_Hand_"+tag,0,-.205,0);
 ell(shoulder,"Ombro", [0,0,0],[.058,.056,.054],boneShade);
 ell(shoulder,"Ombreira assimétrica",[s*.008,.004,-.008],[s===-1?.102:.084,.073,.092],s===-1?bronze:patina,10);
 rod(shoulder,"Úmero",[0,-.027,0],[0,-.208,0],.028,.027,bone);
 ell(elbow,"Junta do cotovelo",[0,0,0],[.043,.045,.038],boneShade);
 for(const k of [-1,1])rod(elbow,k===1?"Rádio":"Ulna",[k*.022,-.015,0],[k*.018,-.192,0],.017,.013,bone,7);
 cube(hand,"Palma",[0,-.023,0],[.071,.066,.028],boneShade);
 for(let i=-1;i<=1;i++) {
   rod(hand,"Falange",[i*.024,-.042,.008],[i*.023,-.089,.019],.010,.009,bone);
   rod(hand,"Garra óssea",[i*.023,-.089,.019],[i*.018,-.098,.046],.009,.001,teeth,6);
 }
 const hip=grp(core,"Rig_Hip_"+tag,s*.087,-.02,0),knee=grp(hip,"Rig_Knee_"+tag,0,-.294,0),foot=grp(knee,"Rig_Foot_"+tag,0,-.281,0);
 ell(hip,"Cabeça do fêmur",[0,0,0],[.048,.046,.05],boneShade);
 rod(hip,"Fêmur",[0,-.025,0],[0,-.267,0],.032,.027,bone);
 ell(knee,"Rótula",[0,0,.005],[.05,.05,.048],boneShade);
 for(const k of [-1,1])rod(knee,"Tíbia e fíbula",[k*.021,-.019,0],[k*.015,-.263,0],.019,.015,bone,7);
 cube(knee,"Greva em bronze",[0,-.15,.026],[.087,.163,.044],bronze);
 plate(knee,"Aresta da greva",[[-.01,-.077],[.015,-.077],[.015,-.226],[-.01,-.226]],.011,gold,.048);
 ell(foot,"Tarso",[0,-.009,.025],[.054,.039,.067],boneShade,10);
 for(let i=-1;i<=1;i++)rod(foot,"Metatarso",[i*.026,-.012,.035],[i*.027,-.017,.091],.014,.011,bone);
 arms[tag]={shoulder,elbow,hand};legs[tag]={hip,knee,foot};
}
const bladeRoot=grp(arms.R.hand,"Scimitar",0,-.018,.029);
// Cimitarra curvada. Gume claro na parte externa e sulco escuro.
rod(bladeRoot,"Cabo",[0,-.072,0],[0,.065,0],.027,.024,shroud);
rod(bladeRoot,"Guarda transversal",[-.064,.062,0],[.064,.062,0],.017,.018,bronze);
ell(bladeRoot,"Pomo",[0,-.079,0],[.038,.028,.03],gold);
const blade=plate(bladeRoot,"Lâmina curva",[[-.028,.074],[.027,.074],[.055,.173],[.074,.277],[.07,.366],[.028,.452],[-.017,.495],[-.008,.386],[-.019,.246]],.014,steel,-.007);
plate(bladeRoot,"Gume curvo",[[.027,.074],[.055,.173],[.074,.277],[.07,.366],[.028,.452],[-.017,.495],[.012,.42],[.039,.348],[.044,.281],[.036,.185]],.009,edge,.008);
bladeRoot.rotation.set(1.28,-.72,-.18);
const shield=grp(arms.L.elbow,"Shield",.035,-.101,.046);
plate(shield,"Escudo de aço",[[ -.109,.122],[.109,.122],[.123,-.019],[.087,-.119],[0,-.171],[-.087,-.119],[-.123,-.019]],.026,bronze,.028);
plate(shield,"Centro de aço",[[ -.087,.091],[.087,.091],[.096,-.017],[.065,-.096],[0,-.132],[-.065,-.096],[-.096,-.017]],.018,steel,.059);
plate(shield,"Glifo da vigília",[[0,.073],[.033,.03],[.02,-.019],[0,-.048],[-.02,-.019],[-.033,.03]],.012,patina,.083);
for(const [x,y] of [[-.085,.097],[.085,.097],[.088,-.057],[-.088,-.057],[0,-.139]])ell(shield,"Rebite",[x,y,.089],[.014,.014,.01],gold,8);
const animated=[core,chest,head,jaw,skirt,...Object.values(arms).flatMap(Object.values),...Object.values(legs).flatMap(Object.values)];
const base=animated.map(o=>o.position.clone());
const rot=(o,x=0,y=0,z=0)=>o.rotation.set(x,y,z,'XYZ');
const clamp=T.MathUtils.clamp;
const pulse=(t,points)=>{for(let i=1;i<points.length;i++)if(t<=points[i][0]){const [a,b]=[points[i-1],points[i]];const u=clamp((t-a[0])/(b[0]-a[0]),0,1);return T.MathUtils.lerp(a[1],b[1],u*u*(3-2*u));}return points.at(-1)[1];};
function pose(mode,t){
 animated.forEach((o,i)=>{o.position.copy(base[i]);rot(o)});
 const wave=Math.sin(t*Math.PI*2),walk=mode==="Walk",attack=mode==="Attack",claw=mode==="Claw",hit=mode==="Hit",death=mode==="Death";
 const swing=attack?pulse(t,[[0,0],[.18,-.6],[.42,1],[.58,.48],[1,0]]):0;
 const reach=claw?pulse(t,[[0,0],[.15,-.4],[.42,1],[.64,.2],[1,0]]):0;
 const recoil=hit?Math.sin(Math.PI*t)**2:0,fall=death?T.MathUtils.smoothstep(t,.12,.9):0;
 core.position.y+=walk?.018*Math.cos(4*Math.PI*t):.007*wave;
 core.position.y-=.47*fall;core.position.z+=.16*Math.max(0,swing)+.15*Math.max(0,reach)-.07*recoil;
 rot(core,0,.14*swing-.14*reach,-1.43*fall+.06*recoil);
 rot(chest, .29*recoil-.18*Math.max(0,swing)-.13*Math.max(0,reach),.68*swing-.42*reach, -.05*swing);
 rot(head,.025*wave-.15*recoil,.05*wave-.12*swing,.03*wave);
 rot(jaw,.08+.26*Math.max(0,swing,reach)+.14*recoil,0,0);
 rot(skirt,.11*wave*(walk?1:0.15),0,.09*swing);
 for(const [i,tag] of ["R","L"].entries()){
  const {shoulder,elbow,hand}=arms[tag],{hip,knee,foot}=legs[tag],s=i===0?-1:1;
  const gait=walk?Math.sin(t*Math.PI*2+i*Math.PI):0,lift=walk?Math.max(0,-gait):0;
  rot(shoulder,-.21+.26*gait,-.025*s,s*.11);rot(elbow,-.34-.18*Math.max(0,gait),0,0);rot(hand,-.06,0,0);
  rot(hip,.43*gait+.19*fall,-.024*s,s*.024);
  rot(knee,.58*lift+.11*fall,0,0);rot(foot,-.27*gait-.23*lift,0,0);
 }
 if(attack){
  // Torso-driven swing; draw the blade back, then sweep it across the target.
  rot(arms.R.shoulder,-.36-1.39*Math.max(0,swing)+.70*Math.max(0,-swing),-.85*swing,-.29-.61*swing);
  rot(arms.R.elbow,-.57+ .28*Math.max(0,swing),-.22*swing,0);
  rot(arms.R.hand,-.14-.45*swing,.30*swing,.18*swing);
  rot(arms.L.shoulder,-.35-.25*Math.max(0,swing),0,.27);
  rot(legs.R.hip,-.22*Math.max(0,swing),0,-.08);rot(legs.R.knee,.32*Math.max(0,swing),0,0);
 }
 if(claw){
  rot(arms.L.shoulder,-.22-1.32*Math.max(0,reach)+.66*Math.max(0,-reach),.33*reach,.13+.26*Math.max(0,-reach));
  rot(arms.L.elbow,-.37+.30*Math.max(0,reach),.17*reach,0);
  rot(arms.L.hand,-.1+.28*reach,.12*reach,0);
  rot(arms.R.shoulder,-.21+.24*reach,0,-.1);
 }
 if(hit){rot(arms.R.shoulder,.25*recoil,0,-.25*recoil);rot(arms.L.shoulder,.20*recoil,0,.25*recoil);}
 if(death){rot(arms.R.shoulder,-.3*fall,0,-.8*fall);rot(arms.L.shoulder,-.12*fall,0,.7*fall);rot(head,-.35*fall,.28*fall,.27*fall);}
}
function bake(name,duration){const steps=Math.ceil(duration*30),times=[],values=animated.map(()=>({p:[],r:[]}));for(let i=0;i<=steps;i++){const t=i/steps;times.push(t*duration);pose(name,t);animated.forEach((o,j)=>{values[j].p.push(...o.position.toArray());values[j].r.push(...o.quaternion.toArray());});}return new T.AnimationClip(name,duration,animated.flatMap((o,j)=>[new T.VectorKeyframeTrack(o.name+".position",times,values[j].p),new T.QuaternionKeyframeTrack(o.name+".quaternion",times,values[j].r)]));}
const clips=[["Idle",2],["Walk",1.0],["Attack",1.0],["Claw",1.0],["Hit",.48],["Death",1.22]].map(([n,d])=>bake(n,d));
pose("Idle",0);
const raw=await new GLTFExporter().parseAsync(root,{binary:true,animations:clips,trs:true});
const loaded=await new GLTFLoader().parseAsync(raw,"");
const assert=(ok,msg)=>{if(!ok)throw Error(msg);};const mix=new T.AnimationMixer(loaded.scene);
function sample(name,t){mix.stopAllAction();const clip=loaded.animations.find(c=>c.name===name);assert(clip,"Missing "+name);mix.clipAction(clip).setLoop(T.LoopOnce,1).reset().play();mix.setTime(t);loaded.scene.updateMatrixWorld(true);return {at:(n)=>loaded.scene.getObjectByName(n).getWorldPosition(new T.Vector3()),rot:(n)=>loaded.scene.getObjectByName(n).quaternion.clone()};}
const start=sample("Attack",0).at("Rig_Core");const hitPos=sample("Attack",.42).at("Rig_Core");const end=sample("Attack",.999).at("Rig_Core");
assert(hitPos.z-start.z>.12&&end.distanceTo(start)<.015,"Sword motion not in-place/lunge");
for(const [clip,joint] of [["Walk","Rig_Hip_L"],["Walk","Rig_Hip_R"],["Attack","Rig_Shoulder_R"],["Claw","Rig_Shoulder_L"],["Hit","Rig_Chest"],["Death","Rig_Core"]]){
 const a=sample(clip,0).rot(joint),b=sample(clip,clip==="Death"?1.2:clip==="Hit"?.24:.42).rot(joint);
 assert(a.angleTo(b)>.13,"Missing movement "+clip+" "+joint);
}
sample("Idle",0);const b=new T.Box3().setFromObject(loaded.scene,true),size=b.getSize(new T.Vector3());
const out=path.join(path.dirname(fileURLToPath(import.meta.url)),"esqueleto-vigilia.glb");await fs.writeFile(out,new Uint8Array(raw));
console.log(JSON.stringify({out,bytes:raw.byteLength,bounds:size.toArray(),min:b.min.toArray(),clips:loaded.animations.map(c=>[c.name,c.duration]),cueMs:420,attackReturn:end.distanceTo(start)}));
