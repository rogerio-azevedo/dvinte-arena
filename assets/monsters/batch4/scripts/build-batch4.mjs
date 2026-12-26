import fs from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath,pathToFileURL} from 'node:url';
const rootDir=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const mode=process.argv[2];
const require=createRequire(import.meta.url);
const three=resolve(process.env.THREE_ROOT || dirname(dirname(require.resolve('three'))));
const T=await import(pathToFileURL(resolve(three,'build/three.module.js')));
const {GLTFExporter}=await import(pathToFileURL(resolve(three,'examples/jsm/exporters/GLTFExporter.js')));
const {GLTFLoader}=await import(pathToFileURL(resolve(three,'examples/jsm/loaders/GLTFLoader.js')));
globalThis.FileReader=class{readAsArrayBuffer(blob){blob.arrayBuffer().then(a=>{this.result=a;this.onloadend?.()})}};
const TAU=Math.PI*2;
const mat=(name,color,options={})=>new T.MeshStandardMaterial({name,color,roughness:.88,flatShading:true,...options});
const V=a=>new T.Vector3(...a);
const addname=(p,o,n,v=[0,0,0])=>{o.name=n;o.position.set(...v);p.add(o);return o};
const group=(p,n,v)=>addname(p,new T.Group(),n,v);
const mesh=(p,n,g,m,v)=>addname(p,new T.Mesh(g,m),n,v);
const ell=(p,n,v,s,m,k=10)=>mesh(p,n,new T.SphereGeometry(1,k,Math.max(5,Math.round(k*.63))).scale(...s),m,v);
const ico=(p,n,v,s,m)=>mesh(p,n,new T.IcosahedronGeometry(1,0).scale(...s),m,v);
const block=(p,n,v,s,m)=>mesh(p,n,new T.BoxGeometry(...s),m,v);
function rod(p,n,a,b,ra,rb,m,sides=8){
 const d=V(b).sub(V(a));const o=mesh(p,n,new T.CylinderGeometry(rb,ra,d.length(),sides),m,V(a).addScaledVector(d,.5).toArray());
 o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.normalize());return o;
}
function plane(p,n,points,faces,m) {
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(faces.flatMap(face=>face.flatMap(i=>points[i])),3));g.computeVertexNormals();return mesh(p,n,g,m);
}
const E=(o,x=0,y=0,z=0)=>o.rotation.set(x,y,z);
function env(t,pts){
 if(t<=pts[0][0])return pts[0][1];
 for(let i=1;i<pts.length;i++)if(t<=pts[i][0]){
  const [a,x]=pts[i-1],[b,y]=pts[i],u=(t-a)/(b-a);return T.MathUtils.lerp(x,y,u*u*(3-2*u));
 }
 return pts.at(-1)[1];
}
function baked(name,seconds,nodes,morphs,pose) {
 const count=Math.ceil(seconds*30),time=[], state=nodes.map(()=>({p:[],q:[],s:[]})), morphState=morphs.map(()=>[]);
 for(let i=0;i<=count;i++){
  const t=i/count;time.push(seconds*t);pose(t);
  nodes.forEach((n,j)=>{state[j].p.push(...n.position.toArray());state[j].q.push(...n.quaternion.toArray());state[j].s.push(...n.scale.toArray())});
  morphs.forEach((n,j)=>morphState[j].push(...n.morphTargetInfluences));
 }
 return new T.AnimationClip(name,seconds,[...nodes.flatMap((n,j)=>[
 new T.VectorKeyframeTrack(n.name+'.position',time,state[j].p),
 new T.QuaternionKeyframeTrack(n.name+'.quaternion',time,state[j].q),
 new T.VectorKeyframeTrack(n.name+'.scale',time,state[j].s)]),
 ...morphs.map((n,j)=>new T.NumberKeyframeTrack(n.name+'.morphTargetInfluences',time,morphState[j]))]);
}
const buildClips=(nodes,morphs,pose,seconds)=>['Idle','Walk','Attack','Hit','Death'].map((name,i)=>baked(name,seconds[i],nodes,morphs,t=>pose(name,t)));
function setMorphs(o, transforms){
 const pos=o.geometry.attributes.position;
 o.geometry.morphAttributes.position=transforms.map(([name,fn])=>{
  const a=new Float32Array(pos.count*3);
  for(let i=0;i<pos.count;i++)a.set(fn(pos.getX(i),pos.getY(i),pos.getZ(i)),i*3);
  const att=new T.BufferAttribute(a,3);att.name=name;return att;
 });
 o.updateMorphTargets();
}
const ws=resolve(process.env.KAYKIT_WORKSPACE||resolve(rootDir,'../../../..'));
const knight=resolve(ws,'KayKit_Adventurers_2.0_FREE/Characters/gltf/Knight.glb');
const animDir=resolve(ws,'KayKit_Character_Animations_1.1/Animations/gltf/Rig_Medium');
const names=new Set('root hips spine chest head upperarm.l lowerarm.l wrist.l hand.l handslot.l upperarm.r lowerarm.r wrist.r hand.r handslot.r upperleg.l lowerleg.l foot.l toes.l upperleg.r lowerleg.r foot.r toes.r'.split(' '));
const getDoc=async file=>{const b=await fs.readFile(file);return JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));};
const knightDoc=mode==='validate'?null:await getDoc(knight);
const loader=new GLTFLoader(),bank=new Map();
for(const bankKey of (mode==='validate'?[]:['General','MovementBasic'])){
 const b=await fs.readFile(resolve(animDir,'Rig_Medium_'+bankKey+'.glb'));
 const gltf=await loader.parseAsync(new Uint8Array(b).buffer,'');
 for(const clip of gltf.animations)bank.set(clip.name,clip);
}
const purple=mat('Púrpura escurecida',0x3e344e), purpleLight=mat('Efeitos no tecido violeta',0x5e4a69),
 velvet=mat('Veludo azul noite',0x222538), lining=mat('Forro de ameixa',0x713e55),
 clothEdge=mat('Fio desbotado',0xa08a76), black=mat('Junta carbonizada',0x292622),
 metal=(n,c,r=.58)=>mat(n,c,{metalness:.54,roughness:r}),
 bronze=metal('Bronze de Valdória',0x95643f), gold=metal('Bronze polido',0xd0a76b),
 old=metal('Bronze sob pátina',0x704d36), teal=metal('Pátina verde',0x446c66),
 copper=metal('Estanho envelhecido',0xc38d54), blackBronze=metal('Bronze negro',0x28252b),
 blackHighlight=metal('Aresta de bronze negro',0x514140),
 solidBlue=mat('Cristal glacial',0x8bd9ff,{roughness:.3,metalness:.18,emissive:0x218eb7,emissiveIntensity:.76}),
 lightBlue=mat('Luz do abismo',0xa3e7ff,{roughness:.35,emissive:0x34adfe,emissiveIntensity:.97}),
 blueEdge=mat('Energia azul interior',0x193749,{roughness:.35,emissive:0x14527e,emissiveIntensity:.43}),
 lamp=mat('Farol âmbar',0xffc16d,{emissive:0x9b4e16,emissiveIntensity:.68}),
 face=mat('Rosto pétreo escuro',0x6f6662), faceDark=mat('Sombra da face',0x4c4445);
function prism(p,n,points,depth,m,offset=[0,0,0],bevel=.013) {
 const s=new T.Shape();s.moveTo(...points[0]);points.slice(1).forEach(t=>s.lineTo(...t));s.closePath();
 return mesh(p,n,new T.ExtrudeGeometry(s,{depth,bevelEnabled:!!bevel,bevelSize:bevel,bevelThickness:bevel,bevelSegments:1,steps:1}),m,offset);
}
const plate=(p,n,w,h,depth,m,o=[0,0,0],v=.13)=>prism(p,n,[[-w*(.5-v),h/2],[w*(.5-v),h/2],[w/2,h*(.5-v)],[w/2,-h*(.5-v)],[w*(.5-v),-h/2],[-w*(.5-v),-h/2],[-w/2,-h*(.5-v)],[-w/2,h*(.5-v)]],depth,m,o);
const torus=(p,n,pos,r,t,m,k=16)=>mesh(p,n,new T.TorusGeometry(r,t,6,k),m,pos);
function octagonalCrystal(parent,name,center,r,h,material,sides=6) {
 const lower=[center[0],center[1]-h*.42,center[2]], widest=[center[0],center[1]+h*.04,center[2]], upper=[center[0],center[1]+h*.33,center[2]];
 rod(parent,name,lower,widest,r*.55,r,material,sides);
 rod(parent,name,widest,upper,r,r*.70,material,sides);
 rod(parent,name,upper,[center[0]+r*.14,center[1]+h*.64,center[2]-r*.11],r*.70,.001,material,sides);
}
function makeRig(name){
 const scene=new T.Scene();scene.name=name;
 const grounded=group(scene,name+'_Nivel'), rig=group(grounded,'Rig_Medium');
 function rec(i,p){const n=knightDoc.nodes[i], raw=n.name||'';let q=p;
  if(names.has(raw)){q=new T.Bone();q.name=raw.replaceAll('.','');if(n.translation)q.position.fromArray(n.translation);if(n.rotation)q.quaternion.fromArray(n.rotation);p.add(q);}
  for(const child of n.children??[])rec(child,q);
 }
 for(const i of knightDoc.scenes[0].nodes)rec(i,rig);
 const bones=Object.fromEntries([...names].map(n=>[n.replaceAll('.',''),rig.getObjectByName(n.replaceAll('.',''))]));
 const rest=new Map(Object.values(bones).map(b=>[b,{ p:b.position.clone(),q:b.quaternion.clone()}]));
 const clipTracks=new Map();for(const [k,v] of bank)clipTracks.set(k,v.tracks.flatMap(t=>{
   const dot=t.name.lastIndexOf('.'), bone=bones[t.name.slice(0,dot).replaceAll('.','')], field=t.name.slice(dot+1);
   return bone&&['position','quaternion'].includes(field)?[{bone,field,interp:t.createInterpolant()}]:[];
 }));
 function pose(source,time){
  for(const [b,r] of rest){b.position.copy(r.p);b.quaternion.copy(r.q);b.scale.setScalar(1);}
  const t=bank.get(source).duration*T.MathUtils.clamp(time,0,1);
  for(const {bone,field,interp} of clipTracks.get(source))bone[field].fromArray(interp.evaluate(t));
  bones.root.position.x=0;bones.root.position.z=0;
 }
 return {scene,grounded,rig,bones,pose,nodes:Object.values(bones)};
}
const Q=(x=0,y=0,z=0)=>new T.Quaternion().setFromEuler(new T.Euler(x,y,z));
function worldSet(o,q){
 o.quaternion.copy(o.parent.getWorldQuaternion(new T.Quaternion()).invert().multiply(q));o.updateWorldMatrix(false,true);
}
function addTurn(o,x,y,z){
 o.quaternion.multiply(Q(x,y,z));o.updateWorldMatrix(false,true);
}
function worldAligned(rig,bone,name,offset=[0,0,0]){
 const o=group(bone,name);rig.scene.updateMatrixWorld(true);
 const iq=bone.getWorldQuaternion(new T.Quaternion()).invert();o.quaternion.copy(iq);o.position.copy(V(offset).applyQuaternion(iq));return o;
}
function aimLimb(kit,side,desired,pole){
 const b=kit.bones,u=b['upperarm'+side],l=b['lowerarm'+side],w=b['wrist'+side];
 kit.scene.updateMatrixWorld(true);
 const from=u.getWorldPosition(new T.Vector3()), v=V(desired).sub(from), n=v.length();
 if(n<1e-4)return; const d=v.clone().divideScalar(n);
 const L=l.position.length(), R=w.position.length(), reach=T.MathUtils.clamp(n,.09,L+R-.011);
 const outward=V(pole).addScaledVector(d,-V(pole).dot(d)).normalize();
 const e=(reach*reach+L*L-R*R)/(2*reach), elbow=d.clone().multiplyScalar(e).addScaledVector(outward,Math.sqrt(Math.max(0,L*L-e*e)));
 const orient=(o,direction)=>{
  const q=o.getWorldQuaternion(new T.Quaternion()), axis=new T.Vector3(0,1,0).applyQuaternion(q);
  worldSet(o,new T.Quaternion().setFromUnitVectors(axis,direction).multiply(q));
 };
 orient(u,elbow.clone().normalize());
 orient(l,d.clone().multiplyScalar(reach).sub(elbow).normalize());
}
function key3(t,k) {
 return [0,1,2].map(i=>env(t,k.map(([time,x,y,z])=>[time,[x,y,z][i]])));
}
function armorBolts(p,points,m,r=.015){
 for(const at of points)ell(p,'Rebite',at,[r,r,r],m,7);
}
function chestSigil(g){
 // Emblema bordado de sineta: sem símbolo textual ou textura.
 prism(g,'Sineta bordada',[[-.026,-.039],[.025,-.039],[.055,-.026],[.039,-.013],[.031,.022],[.016,.034],[-.016,.034],[-.031,.022],[-.038,-.013],[-.055,-.026]],.003,clothEdge,[0,.065,.207],0);
 ell(g,'Badalo da sineta',[0,.016,.214],[.011,.014,.006],gold,8);
}
function caster() {
 const kit=makeRig('Sineiro_Corrompido'),{scene,bones:b,grounded}=kit;
 const cape=group(b.chest,'MantoRasgado',[0,.107,-.161]);
 const shoulder=prism(b.chest,'Pelerine de veludo',[[-.27,.12],[-.17,.23],[-.055,.19],[.028,.17],[.172,.224],[.275,.134],[.214,-.052],[.10,-.091],[-.124,-.106],[-.215,-.069]],.038,purpleLight,[0,.039,.137]);
 ell(b.chest,'Tórax coberto',[0,.064,0],[.225,.171,.161],velvet,12);
 ell(b.spine,'Cintura sob o manto',[0,.134,.025],[.176,.234,.15],purple,11);
 E(shoulder,-.095,0,.023);
 prism(b.chest,'Faixa diagonal',[[-.157,.184],[-.115,.184],[.161,-.073],[.146,-.118]],.016,lining,[0,.025,.193],.003);
 chestSigil(b.chest);
 ell(b.hips,'Cinto militar',[0,.181,.02],[.204,.038,.169],black,12);
 plate(b.hips,'Fivela do campanário',.083,.066,.022,old,[.014,.18,.183]);
 armorBolts(b.hips,[[.056,.18,.215],[-.032,.18,.213],[.014,.205,.214]],gold,.009);
 for(const [n,points,p0,m] of [
  ['Avental púrpura',[[-.152,.143],[.14,.145],[.176,-.111],[.161,-.249],[.11,-.217],[.048,-.281],[-.008,-.256],[-.081,-.279],[-.171,-.221]], [0,.028,.135],purple],
  ['Barra bordada',[[-.17,-.218],[-.08,-.267],[-.009,-.245],[.052,-.266],[.11,-.207],[.161,-.241],[.161,-.258],[.113,-.224],[.05,-.29],[-.02,-.266],[-.08,-.291],[-.176,-.24]], [0,.028,.160],clothEdge],
  ['Faixa vertical',[[-.054,.142],[-.018,.143],[.018,-.261],[-.025,-.256]],[0,.028,.16],lining],
 ]){const o=prism(b.hips,n,points,.022,m,p0,.005);E(o,.15,0,0);}
 prism(cape,'Manto posterior',[[-.196,.154],[.194,.158],[.199,-.386],[.13,-.415],[.172,-.526],[.064,-.50],[.0,-.584],[-.075,-.532],[-.125,-.55],[-.245,-.483]],.04,velvet,[0,0,-.025],.008).rotation.x=-.16;
 prism(cape,'Bainha posterior',[[-.208,-.416],[-.12,-.468],[-.089,-.446],[-.025,-.51],[.035,-.47],[.15,-.421],[.165,-.445],[.044,-.494],[-.022,-.537],[-.102,-.47],[-.139,-.495],[-.216,-.438]],.008,purpleLight,[0,0,-.03],.004).rotation.x=-.16;
 const hood=ell(b.head,'Capuz esculpido',[0,.114,-.027],[.185,.211,.171],velvet,18);E(hood,-.14,0,0);
 ico(b.head,'Pico do capuz',[.025,.279,-.115],[.123,.087,.144],velvet).rotation.z=-.24;
 ell(b.head,'Vão do capuz',[0,.079,.123],[.12,.132,.063],black,15);
 ell(b.head,'Face do sineiro',[.006,.066,.131],[.096,.11,.059],faceDark,14);
 ell(b.head,'Nariz marcado',[.008,.063,.186],[.027,.037,.037],face,9);
 ell(b.head,'Queixo da máscara',[.01,-.011,.164],[.068,.034,.033],face,9);
 for(const s of [-1,1]){
  rod(b.head,'Orla de bronze',[s*.148,.222,.114],[s*.034,.279,.126],.013,.018,old,7);
  rod(b.head,'Testa da máscara',[s*.08,.146,.187],[s*.012,.122,.194],.017,.012,gold,6);
  rod(b.chest,'Bordado do campanário',[s*.22,.128,.214],[s*.084,-.018,.214],.009,.012,old,7);
  rod(b.head,'Vinco do capuz',[s*.15,.231,.089],[s*.119,.006,.157],.027,.015,purpleLight,7);
  rod(b.head,'Friso da máscara',[s*.088,.129,.174],[s*.065,.01,.177],.009,.012,old,6);
  ell(b.head,'Olhos frios',[s*.045,.103,.18],[.027,.011,.008],lightBlue,9).rotation.z=s*.13;
 }
 for(const side of ['l','r']){
  const hand=b['hand'+side], arm=b['upperarm'+side], fore=b['lowerarm'+side],leg=b['upperleg'+side],shin=b['lowerleg'+side];
  ell(arm,'Ombro de veludo',[0,.03,0],[.102,.115,.102],velvet);
  rod(arm,'Manga superior',[0,.028,0],[0,.246,0],.093,.064,purple);
  rod(fore,'Manga vazada',[0,-.009,0],[0,.212,0],.067,.096,velvet);
  rod(fore,'Faixa da manga',[0,.183,0],[0,.217,0],.098,.094,purpleLight);
  // O punho gira entre a manga e a luva, inclusive na extensão do cetro.
  const wrist=b['wrist'+side];
  rod(fore,'Forro do punho',[0,.19,0],[0,.263,0],.075,.059,velvet,10);
  rod(wrist,'Cano da luva',[0,-.017,0],[0,.112,0],.058,.046,faceDark,9);
  rod(wrist,'Bracelete de bronze',[0,.011,0],[0,.061,0],.066,.06,old,9);
  rod(wrist,'Friso do bracelete',[0,.051,0],[0,.064,0],.063,.064,gold,9);
  ell(hand,'Luva fechada',[0,.061,-.018],[.055,.073,.056],faceDark);
  for(let j=0;j<3;j++)ell(hand,'Tecido da luva',[-.028+.025*j,.092,-.048],[.017,.029,.014],face,8);
  rod(leg,'Calças',[0,-.02,0],[0,.24,0],.083,.053,velvet);
  rod(shin,'Botas altas',[0,.01,0],[0,.16,0],.058,.052,black);
  const boot=worldAligned(kit,b['foot'+side],'Sapatilha',[0,-.042,.054]);
  ell(boot,'Bota sobre o chão',[0,.006,.024],[.079,.061,.13],black,9);
  block(boot,'Biqueira',[0,-.019,.095],[.127,.027,.089],old);
 }
 const staff=group(b.handslotr,'Cetro_Bronze');
 rod(staff,'Cabo de madeira escura',[0,-.40,0],[0,.56,0],.036,.033,black,9);
 rod(staff,'Sapato de bronze',[0,-.45,0],[0,-.30,0],.034,.055,bronze,8);
 for(const [y,len] of [[-.18,.05],[0,.16],[.215,.047],[.404,.049],[.544,.07]]){
  rod(staff,'Anel de bronze',[0,y-len/2,0],[0,y+len/2,0],.045,.047,y===0?old:gold,9);
 }
 rod(staff,'Copo do cristal',[0,.52,0],[0,.66,0],.072,.093,old,9);
 for(let i=0;i<4;i++){
  const ca=Math.cos(i*Math.PI/2+.43),sa=Math.sin(i*Math.PI/2+.43);
  rod(staff,'Abraçadeira do cristal',[.059*ca,.608,.059*sa],[.104*ca,.736,.104*sa],.028,.019,bronze,7);
  rod(staff,'Ponta da abraçadeira',[.104*ca,.736,.104*sa],[.066*ca,.91,.066*sa],.018,.002,gold,7);
 }
 octagonalCrystal(staff,'Cristal azul',[0,.753,0],.075,.254,solidBlue);
 const socket=group(staff,'Spell_Origin',[0,.922,.034]);
 const charge=group(staff,'CetroHalos',[0,.79,0]);
 E(torus(charge,'Órbita de carga',[0,0,0],.154,.006,lightBlue),1.17,0,.43);
 E(torus(charge,'Órbita cruzada',[0,0,0],.135,.004,solidBlue),.43,0,-.62);
 const fingers=group(b.handl,'SinosDoPulso',[.016,.096,.054]);
 for(const s of [-1,1]) {
  rod(fingers,'Pin do sino',[s*.047,.002,0],[s*.047,.047,0],.012,.009,bronze,7);
  rod(fingers,'Sino votivo',[s*.047,-.057,0],[s*.047,.01,0],.04,.021,gold,7);
 }
 const tracked=[...kit.nodes,staff,cape,charge,fingers];
 function pose(mode,t) {
  const attack=mode==='Attack',death=mode==='Death',hit=mode==='Hit',walk=mode==='Walk';
  const p=TAU*t;
  kit.pose(death?'Death_A':hit?'Hit_A':walk?'Walking_A':'Idle_A',attack?.06:t);
  const aim=attack?env(t,[[0,0],[.27,.16],[.49,.67],[.59,1],[.68,.91],[.91,.07],[1,0]]):0;
  const load=attack?env(t,[[0,0],[.27,1],[.53,.31],[.63,.05],[1,0]]):0;
  if(attack){
    addTurn(b.chest,.08*aim-.12*load,-.29*aim+.31*load,-.08*aim);
    addTurn(b.head,-.071*load-.035*aim,.12*aim,0);
    b.hips.position.z+=.071*aim-.039*load;
    const goalR=key3(t,[[0,-.32,.82,.215],[.29,-.36,1.045,.085],[.49,-.31,.95,.481],[.6,-.24,.94,.485],[.66,-.22,.92,.485],[.85,-.36,.82,.29],[1,-.32,.82,.215]]);
    aimLimb(kit,'r',goalR,[-1,-.35,0]);aimLimb(kit,'l',[.29+.065*load,.81+.305*load+.09*aim,.179+.23*aim],[1,-.56,-.3]);
  }else if(!death&&!hit){
    const sway=(walk?.032:.01)*Math.sin(p);
    aimLimb(kit,'r',[-.325,.82+.018*Math.sin(p),.213+sway],[-1,-.4,-.06]);
  }
  const pitch=attack?env(t,[[0,.078],[.28,-.49],[.48,1.12],[.59,1.39],[.65,1.48],[.8,.51],[1,.078]]):.078+(walk?.26:.021)*Math.sin(p);
  const yaw=attack?env(t,[[0,0],[.28,-.32],[.53,.018],[.68,.04],[1,0]]):.03;
  if(death){
   E(staff,.92,-.18,-.7);
  }else{
   scene.updateMatrixWorld(true);worldSet(staff,Q(pitch,yaw,-.125+.19*load));
  }
  E(cape,-.15-.11*Math.sin(p)-.34*aim,.10*Math.sin(p)+.08*load,.06*Math.sin(p));
  E(fingers,.12*Math.sin(2*p)+.23*aim,0,0);
  const flare=attack?env(t,[[0,.001],[.23,.19],[.43,.77],[.56,1.12],[.62,1.24],[.68,.19],[.84,.001],[1,.001]]):.001;
  charge.scale.setScalar(flare);E(charge,t*2.4,t*5,t*1.8);
 }
 const clips=buildClips(tracked,[],pose,[1.98,1.26,1.58,.62,1.06]);pose('Idle',0);
 scene.updateMatrixWorld(true);
 // Ground from the sole, not a detached point (staff stays above the board at rest).
 grounded.position.y=-new T.Box3().setFromObject(scene,true).min.y;
 return {scene,clips,spec:{id:'sineiro-corrompido',name:'Sineiro Corrompido',chapter:11,size:'medium',footprintCells:1,targetHeight:1.18,attackClip:'Attack',attackStyle:'spell',releaseCueMs:928,projectileSocket:'Spell_Origin',impactCueMs:928,notes:'Humanoide 1×1. Cetro de bronze, cristal azul e órbitas emissivas; projétil não embutido. Spell_Origin acompanha a ponta do cetro no gesto de lançar.'},test:{root:'root',parts:['Cetro_Bronze','CetroHalos'],socket:'Spell_Origin',movement:'upperlegr'}};
}
function guardian(){
 const kit=makeRig('Guardiao_Bronze'), {scene,bones:b,grounded}=kit;
 const big=b.chest;
 ell(b.spine,'Núcleo mecânico',[0,.149,0],[.264,.245,.205],black,11);
 ell(b.hips,'Flange da cintura',[0,.115,0],[.265,.106,.21],old,11);
 for(let j=0;j<4;j++)rod(b.hips,'Engrenagem da cintura',[0,.066+j*.041,0],[0,.091+j*.041,0],.25,.24,j%2?black:bronze,10);
 const shape=[[-.285,.19],[-.214,.257],[.202,.257],[.294,.18],[.249,.035],[.226,-.093],[.307,-.18],[.202,-.211],[-.20,-.211],[-.306,-.177],[-.227,-.079],[-.254,.035]];
 prism(big,'Couraça em forma de sino',shape,.065,bronze,[0,.012,.144],.022);
 prism(big,'Plinto da couraça',[[-.276,-.178],[-.223,-.113],[.222,-.113],[.282,-.176],[.217,-.207],[-.215,-.207]],.035,copper,[0,0,.223],.008);
 prism(big,'Placa das badaladas',[[-.245,.176],[-.148,.226],[.151,.228],[.248,.177],[.208,.041],[-.201,.041]],.027,old,[0,0,.224],.011);
 ell(big,'Costas rebitadas',[0,.025,-.102],[.275,.188,.109],old,12);
 const dial=group(big,'ContadorDeBadaladas',[0,.121,.254]);
 const center=rod(dial,'Mostrador',[0,0,0],[0,0,.039],.108,.108,teal,14);
 torus(dial,'Aro graduado',[0,0,.036],.105,.016,gold,20);
 const pointer=group(dial,'BronzeIndicator',[0,0,.06]);
 rod(pointer,'Ponteiro',[0,-.026,0],[0,.076,0],.013,.004,lamp,6).rotation.z=.38;
 for(let i=0;i<12;i++){
  const theta=i*TAU/12;const p=block(dial,'Índice radial',[Math.cos(theta)*.078,Math.sin(theta)*.078,.050],[.008,.024,.008],gold);E(p,0,0,theta+Math.PI/2);
 }
 armorBolts(big,[[-.22,.14,.247],[.22,.14,.247],[-.183,-.062,.232],[.183,-.062,.232],[-.208,-.165,.271],[.208,-.165,.271]],gold,.018);
 for(const s of [-1,1]){
   rod(big,'Conduíte exterior',[s*.155,-.063,.011],[s*.179,.12,.077],.032,.03,teal,8);
   rod(big,'Tubo posterior',[s*.172,-.12,-.16],[s*.185,.245,-.169],.038,.036,bronze,8);
   rod(big,'Válvula superior',[s*.184,.222,-.17],[s*.184,.275,-.17],.051,.049,gold,9);
 }
 // Elmo mecânico alongado, mais industrial do que o capuz ou a coroa do abismo.
 const helm=b.head;
 const crown=[[-.153,-.029],[-.139,.104],[-.105,.198],[-.073,.227],[.076,.227],[.118,.188],[.145,.103],[.155,-.03],[.093,-.077],[-.091,-.077]];
 prism(helm,'Elmo de Vigia',crown,.155,bronze,[0,.015,-.087],.02);
 ell(helm,'Contrapeso do elmo',[0,.073,-.058],[.143,.138,.105],old,12);
 plate(helm,'Fenda do visor',.244,.061,.019,black,[0,.096,.082],.14);
 for(const s of [-1,1]){
  plate(helm,'Visor de âmbar',.087,.019,.01,lamp,[s*.059,.105,.105],.12);
  const ear=rod(helm,'Chaveta lateral',[s*.117,.099,-.025],[s*.181,.099,-.025],.047,.047,old,11);
  ell(helm,'Rebite do elmo',[s*.188,.098,-.025],[.013,.025,.025],gold,9);
 }
 for(let i=-2;i<=2;i++)plate(helm,'Saída de ar',.013,.045,.008,teal,[i*.041,-.012,.101]);
 prism(helm,'Crista industrial',[[-.04,.165],[-.036,.241],[0,.269],[.036,.241],[.04,.165]],.029,gold,[0,.012,.06]);
 const pistons=[];
 for(const side of ['l','r']){
   const hand=b['hand'+side], arm=b['upperarm'+side], fore=b['lowerarm'+side], leg=b['upperleg'+side], shin=b['lowerleg'+side];
   const s=side==='l'?1:-1;
   ell(arm,'Eixo escapular',[0,.025,0],[.141,.137,.14],black,11);
   const outer=plate(arm,'Ombreira angular',side==='r'?.277:.235,.22,.062,bronze,[0,.071,.086]);E(outer,0,0,s*.08);
   ico(arm,'Quina da ombreira',[0,.099,.106],[.142,.104,.111],side==='r'?old:teal).rotation.z=s*.3;
   rod(arm,'Braço blindado',[0,.052,0],[0,.273,0],.095,.083,old,9);
   for(let i of [-1,1])rod(arm,'Ferro do pistão',[i*.073,.035,.025],[i*.073,.252,.024],.022,.023,gold,7);
   ell(fore,'Dobradura do cotovelo',[0,.021,0],[.100,.07,.094],black,10);
   rod(fore,'Placa de antebraço',[0,.067,0],[0,.225,0],.132,.109,bronze,8);
   rod(fore,'Flange da luva',[0,.199,0],[0,.24,0],.113,.111,gold,10);
   prism(fore,'Segmento de pátina',[[-.077,.137],[.075,.135],[.086,.056],[-.08,.04]],.02,teal,[0,.051,.107],.004);
   const piston=group(fore,'BronzePiston_'+side,[.087,.11,-.017]);pistons.push(piston);
   rod(piston,'Pistão exposto',[0,-.10,0],[0,.108,0],.024,.019,copper,8);
   ell(hand,'Punho de choque',[0,.072,-.024],[.108,.114,.097],bronze,10);
   for(let k=0;k<3;k++)block(hand,'Artelho metálico',[-.066+.062*k,.121,-.082],[.045,.071,.036],k%2?old:gold);
   ell(leg,'Engate da perna',[0,.032,0],[.118,.096,.111],black,9);
   rod(leg,'Coxa do autômato',[0,.03,0],[0,.233,0],.106,.088,bronze,8);
   ell(shin,'Junta aparente',[0,.02,0],[.106,.06,.104],black,9);
   rod(shin,'Greva aberta',[0,.056,0],[0,.186,0],.088,.104,old,8);
   let boot=worldAligned(kit,b['foot'+side],'Pé de contrapeso',[0,-.036,.085]);
   plate(boot,'Sapata chamfrada',.224,.108,.205,bronze,[0,0,-.106]);block(boot,'Sola de aço',[0,-.046,.011],[.219,.029,.23],black);
   for(let k=-1;k<=1;k++)block(boot,'Ponta da sapata',[k*.061,-.014,.115],[.039,.039,.043],gold);
 }
 const tracks=[...kit.nodes,pointer,...pistons];
 function pose(mode,t){
  const attack=mode==='Attack',walk=mode==='Walk',death=mode==='Death',hit=mode==='Hit',p=TAU*t;
  kit.pose(death?'Death_B':hit?'Hit_B':walk?'Walking_B':'Idle_A',attack?.07:t);
  const strike=attack?env(t,[[0,0],[.25,-.38],[.47,.75],[.58,1],[.67,.92],[.84,.18],[1,0]]):0;
  const wind=attack?env(t,[[0,0],[.28,1],[.53,.19],[.65,0],[1,0]]):0;
  if(attack){
   b.hips.position.y+=.06*wind-.095*strike;b.hips.position.z+=.128*strike-.038*wind;
   addTurn(b.spine,.32*strike-.145*wind,-.15*strike,0);
   addTurn(b.head,.09*strike,0,-.05*strike);
   aimLimb(kit,'r',key3(t,[[0,-.30,.67,.18],[.22,-.43,1.15,.015],[.37,-.45,1.40,.16],[.59,-.17,.76,.735],[.67,-.16,.63,.630],[.83,-.30,.69,.264],[1,-.30,.67,.18]]),[-1,-.16,-.11]);
   aimLimb(kit,'l',key3(t,[[0,.32,.70,.19],[.28,.48,.91,.14],[.59,.33,.68,.20],[.75,.36,.65,.21],[1,.32,.7,.19]]),[1,-.5,-.15]);
  }else if(!walk&&!death&&!hit){
   aimLimb(kit,'r',[-.30,.67+.015*Math.sin(p),.18],[-1,-.36,-.22]);
   aimLimb(kit,'l',[.32,.70+.012*Math.cos(p),.19],[1,-.38,-.11]);
  }
  E(pointer,0,0,-.19-.83*wind+1.25*strike+(walk?.13:0)*Math.sin(p));
  for(const piston of pistons)piston.position.y=.11+.058*wind-.035*strike+(walk?.025:0)*Math.sin(p);
 }
 const clips=buildClips(tracks,[],pose,[2.0,1.43,1.72,.64,1.31]);pose('Idle',0);
 scene.updateMatrixWorld(true);grounded.position.y=-new T.Box3().setFromObject(scene,true).min.y;
 return {scene,clips,spec:{id:'guardiao-de-bronze',name:'Guardião de Bronze',chapter:11,size:'large',footprintCells:2,targetHeight:1.68,attackClip:'Attack',attackStyle:'heavy-melee',impactCueMs:1015,notes:'Autômato 2×2 sugerido. Bronze antigo e pátina, visor âmbar e couraça de sino com marcador de badaladas; o punho de contrapeso desce no golpe.'},test:{root:'root',parts:['wrist'.concat('r'),'BronzeIndicator'],movement:'upperlegr'}};
}
function abyss(){
 const scene=new T.Scene();scene.name='Guardiao_Abismo_Valdoria';
 const anchor=group(scene,'AbismoGround'),pelvis=group(anchor,'AbismoPelvis',[0,.73,0]), torso=group(pelvis,'AbismoTorso',[0,.30,0]);
 const crown=group(torso,'AbismoCrown',[0,.587,-.034]), crystal=group(torso,'AbismoHeart',[0,.241,.37]), orbit=group(torso,'AbismoOrbit',[0,.40,.08]);
 const graphite=metal('Grafite metal fundido',0x363841), violet=metal('Veios de bronze escuro',0x654b48);
 const flare=group(scene,'AbismoOnda',[0,.10,.64]);
 const ring=torus(flare,'Onda de ressonância',[0,0,0],.72,.013,solidBlue,40);ring.rotation.x=-Math.PI/2;
 const ring2=torus(flare,'Eco de ressonância',[0,.021,0],.55,.004,lightBlue,24);ring2.rotation.x=-Math.PI/2;
 for(let i=0;i<9;i++){
   const a=i*TAU/9+.05;
   const v=[Math.cos(a)*.73,.007,Math.sin(a)*.73], e=[Math.cos(a+.04)*.89,.028,Math.sin(a+.04)*.89];
   rod(flare,'Runa da onda',v,e,.014,.002,lightBlue,5);
 }
 ell(pelvis,'Plinto quebrado',[0,.057,0],[.34,.184,.266],graphite,13);
 prism(pelvis,'Saia central blindada',[[-.33,.102],[-.17,.192],[.16,.19],[.345,.121],[.28,-.069],[.102,-.159],[-.185,-.172],[-.31,-.094]],.095,blackBronze,[0,.015,.235],.022);
 for(const s of [-1,1]){
  prism(pelvis,'Placa de cintura',[[-.14,.093],[.125,.104],[.177,.012],[.115,-.103],[-.105,-.117],[-.18,.01]],.075,blackHighlight,[s*.229,.116,.23],.012).rotation.y=s*.48;
 }
 ell(torso,'Viga da coluna',[0,.232,-.04],[.35,.388,.292],graphite,12);
 const voidrim=prism(torso,'Abertura em bronze escuro',[[-.426,.265],[-.29,.403],[.279,.395],[.435,.253],[.313,.064],[.186,-.061],[-.184,-.061],[-.335,.073]],.112,blackBronze,[0,.127,.229],.017);
 ell(torso,'Câmara do núcleo',[0,.253,.353],[.189,.189,.055],blueEdge,14);
 const ribShape=[[.12,.318],[.38,.373],[.53,.273],[.448,.113],[.237,.081],[.156,.146],[.269,.188],[.32,.236],[.203,.256]];
 for(const s of [-1,1]){
  const sx=path=>path.map(([x,y])=>[s*x,y]);
  prism(torso,'Omoplata abissal',sx(ribShape),.095,blackHighlight,[0,.119,.263],.016);
  prism(torso,'Costela diagonal',sx([[.205,.05],[.39,.113],[.36,.013],[.294,-.049],[.25,-.184],[.119,-.199],[.088,-.128],[.153,-.079]]),.075,graphite,[0,.127,.281],.019);
  const crack=sx([[.295,.243],[.354,.217],[.322,.176],[.366,.141],[.302,.109],[.331,.144],[.29,.178]]);
  prism(torso,'Fenda energética diagonal',crack,.0035,solidBlue,[0,.146,.369],0);
  for(let i=0;i<2;i++)prism(torso,'Lascas estanques',sx([[.279+i*.072,.339],[.345+i*.072,.328],[.366+i*.072,.30],[.32+i*.072,.288]]),.012,violet,[0,.103,.361],.002);
  rod(torso,'Trava do selo',[s*.117,.395,.31],[s*.255,.451,.281],.025,.033,violet,7);
  rod(torso,'Chifre atrás da espádua',[s*.42,.42,-.177],[s*.49,.73,-.32],.095,.041,blackBronze,8);
  rod(torso,'Fragmento do chifre',[s*.49,.72,-.32],[s*.395,.84,-.391],.044,.002,blackHighlight,7);
 }
 octagonalCrystal(crystal,'Núcleo frio partido',[0,.017,.0],.12,.286,solidBlue,7);
 torus(crystal,'Anel do selo partido',[0,.003,-.004],.157,.014,violet,11);
 for(let i=0;i<3;i++){
  const a=i*TAU/3+.3,r=.181;
  const q=ico(crystal,'Fragmento do selo',[Math.cos(a)*r,Math.sin(a)*r,.033],[.067,.043,.037],lightBlue);
  q.rotation.z=a-.43;
 }
 // Elmo baixo sem visor convencional; coroa alta vazada e runas flutuantes formam uma silhueta singular.
 prism(crown,'Máscara elíptica',[[-.137,-.037],[-.204,.076],[-.161,.202],[-.091,.25],[.086,.258],[.164,.211],[.194,.075],[.137,-.057],[.063,-.118],[-.071,-.102]],.155,graphite,[0,0,.055],.018);
 prism(crown,'Face em V',[[-.139,.118],[-.112,.161],[0,.09],[.111,.165],[.138,.113],[.077,.025],[-.074,.024]],.074,blackBronze,[0,.003,.201],.011);
 for(const s of [-1,1]){
  prism(crown,'Olho do abismo',[[s*.023,.098],[s*.135,.14],[s*.117,.101],[s*.057,.082]],.005,lightBlue,[0,.003,.295],0);
  rod(crown,'Coroa abissal – base',[s*.13,.139,-.021],[s*.226,.302,-.08],.091,.065,blackBronze,8);
  rod(crown,'Coroa abissal – ápice',[s*.225,.299,-.08],[s*.259,.489,-.175],.065,.003,blackHighlight,7);
  rod(crown,'Linha da coroa',[s*.158,.204,.035],[s*.228,.354,-.048],.012,.002,solidBlue,6);
 }
 const lower=prism(crown,'Máscara da mandíbula',[[-.077,.043],[.067,.045],[.075,-.01],[.015,-.109],[-.051,-.075]],.034,blackBronze,[0,0,.244]);E(lower,-.079,0,0);
 for(let i=0;i<5;i++){
   const theta=-Math.PI*.87+i*Math.PI*.44;
   const stone=ico(orbit,'Selo suspenso '+(i+1),[Math.cos(theta)*.514,.402+Math.sin(i*1.4)*.091,Math.sin(theta)*.36],[.067,.135+(i%2)*.043,.077],violet);
   E(stone,.31* i,.5+i*.13,-.5+i*.27);
   ell(orbit,'Faísca azul baixa',[Math.cos(theta)*.506,.432+Math.sin(i*1.4)*.091,Math.sin(theta)*.36+.045],[.022,.048,.021],solidBlue,7);
 }
 const arms=[], legs=[];
 for(const s of [-1,1]){
  const tag=s<0?'L':'R';
  const arm=group(torso,'AbismoArm'+tag,[s*.471,.376,-.019]), fore=group(arm,'AbismoFore'+tag,[0,-.417,0]), cl=group(fore,'AbismoClaw'+tag,[0,-.309,.026]);
  ell(arm,'Lacre de ombro',[0,.03,0],[.209,.192,.203],blackBronze,11);
  ico(arm,'Dente da espádua',[s*.068,.13,.012],[.184,.188,.127],blackHighlight).rotation.z=s*.24;
  rod(arm,'Ponta da ombreira',[s*.091,.17,-.012],[s*.217,.304,-.09],.094,.003,violet,6);
  rod(arm,'Junta do braço',[0,-.105,0],[0,-.408,0],.134,.115,graphite,8);
  plate(arm,'Casca do braço',.237,.268,.072,blackBronze,[0,-.169,.106],.19);
  plate(arm,'Espinha azul do braço',.024,.174,.01,solidBlue,[s*.03,-.163,.18],.1).rotation.z=s*.15;
  ell(fore,'Engrenagem do cotovelo',[0,-.025,0],[.161,.10,.157],blackHighlight,11);
  rod(fore,'Antebraço colossal',[0,-.047,0],[0,-.287,0],.156,.183,blackBronze,7);
  prism(fore,'Casca rachada do antebraço',[[-.148,.019],[-.11,-.255],[.128,-.208],[.16,-.047],[.051,-.011],[-.04,-.076]],.058,violet,[0,0,.127],.019);
  prism(fore,'Fenda da manopla',[[-.05,-.048],[.02,-.095],[.01,-.128],[.069,-.162],[.0,-.218],[.045,-.161],[-.022,-.136],[.001,-.097]],.007,solidBlue,[0,0,.18],0);
  const ram=group(fore,'AbismoRam'+tag,[0,-.248,0]);
  rod(ram,'Contrapeso telescópico',[0,.014,0],[0,-.219,.014],.092,.085,graphite,9);
  for(const x of [-.075,.075])rod(ram,'Trilho telescópico',[x,.018,.036],[x,-.217,.036],.021,.021,blackHighlight,7);
  ell(cl,'Nó do punho',[0,-.035,0],[.167,.126,.16],blackHighlight,10);
  for(let i=-1;i<=1;i++){
   rod(cl,'Dedo massivo',[i*.108,-.058,.054],[i*.122,-.172,.127],.060,.047,blackBronze,7);
   rod(cl,'Unha mineral',[i*.122,-.172,.127],[i*.075,-.201,.191],.045,.006,graphite,6);
  }
  arms.push({s,arm,fore,cl,ram});
  const leg=group(pelvis,'AbismoLeg'+tag,[s*.234,.014,.014]), shin=group(leg,'AbismoShin'+tag,[0,-.32,0]), foot=group(shin,'AbismoFoot'+tag,[0,-.334,.025]);
  ell(leg,'Eixo de coxa',[0,-.054,0],[.154,.134,.155],graphite,10);
  rod(leg,'Pilar de bronze',[0,-.076,0],[0,-.31,0],.145,.109,blackBronze,8);
  ico(shin,'Joelho com pátina',[0,-.028,.046],[.132,.102,.12],violet);
  rod(shin,'Canela de pilar',[0,-.034,0],[0,-.313,0],.111,.143,graphite,9);
  plate(shin,'Gargalo da canela',.212,.195,.065,blackBronze,[0,-.161,.102]);
  for(let i=-1;i<=1;i++)rod(shin,'Bisel no pilar',[i*.069,-.093,.168],[i*.066,-.208,.169],.015,.009,i===0?solidBlue:violet,6);
  plate(foot,'Pé de âncora',.289,.108,.235,blackBronze,[0,-.002,-.066]);
  plate(foot,'Biqueira monumento',.261,.055,.118,blackHighlight,[0,-.007,.109]);
  legs.push({s,leg,shin,foot});
 }
 const tracked=[pelvis,torso,crown,crystal,orbit,flare,...arms.flatMap(x=>[x.arm,x.fore,x.cl,x.ram]),...legs.flatMap(x=>[x.leg,x.shin,x.foot])];
 function pose(mode,t){
  const a=mode==='Attack',w=mode==='Walk', p=TAU*t;
  const death=mode==='Death'?env(t,[[0,0],[.13,.01],[.52,.56],[.78,.96],[1,1]]):0;
  const hit=mode==='Hit'?Math.sin(Math.PI*t)**2:0;
  const load=a?env(t,[[0,0],[.16,.29],[.38,1],[.51,.8],[.61,0],[1,0]]):0;
  const slam=a?env(t,[[0,0],[.29,-.18],[.50,.16],[.61,1],[.70,.90],[.9,.12],[1,0]]):0;
  pelvis.position.set((w?.024:0)*Math.sin(p)+.21*death,.73+(w?.032*Math.cos(2*p):.014*Math.sin(p))+.075*load-.22*slam-.34*death-.102*hit,.10*slam-.058*load-.15*hit);
  E(pelvis,.15*slam-.08*load+.11*hit+.13*death,(w?.06:0)*Math.sin(p)+.15*death,-.14*hit+1.48*death);
  E(torso,.32*slam-.15*load+.13*hit,.07*Math.sin(p)-.11*hit+.02*slam,-.12*death);
  E(crown,-.11*slam-.06*load-.13*hit,-.07*Math.sin(p),.14*death);
  crystal.scale.setScalar(Math.max(.08,1+.07*Math.sin(p)+.35*load-.72*death));
  E(crystal,.16*Math.sin(p),.23*Math.sin(p)+1.28*slam,.09*Math.cos(p)+.38*load);
  E(orbit,.11*Math.sin(p)-.11*slam,.19*Math.sin(p)+.94*load,.09*Math.cos(p));
  orbit.position.y=.36+.15*load-.18*death;orbit.scale.setScalar(1+.17*load-.44*death);
  const shock=a?env(t,[[0,.001],[.55,.001],[.60,.62],[.67,1.03],[.75,1.28],[.82,1.37],[.85,.001],[1,.001]]):.001;
  flare.position.y=.076-(shock>.007?.054:0);flare.scale.setScalar(shock);
  for(const {s,arm,fore,cl,ram} of arms){
   const step=w?.36*s*Math.sin(p):0;
   const lift=a?env(t,[[0,0],[.25,.89],[.4,1],[.52,.51],[.60,-.16],[.73,-.02],[.91,0],[1,0]]):0;
   E(arm,.24-2.31*lift-1.06*Math.max(0,slam)+step+.27*death,.12*s-.22*s*slam,s*(.18+.21*load-.11*slam+.19*death));
   E(fore,-.39-.48*lift+.22*slam+.19*step,0,-.11*s*load);E(cl,.09+.02*slam-.22*load,0,.06*s);
   cl.position.y=-.309-.156*Math.max(0,slam);ram.scale.y=.30+.69*Math.max(0,slam);
  }
  for(const {s,leg,shin,foot} of legs){
   const step=w?.37*s*Math.sin(p):0, bend=Math.max(0,(w?.50*s*Math.sin(p-.47):0));
   E(leg,-.104+step-.27*slam+.63*death,0,-s*.041);
   E(shin,.19+bend+.45*slam+.42*death);E(foot,-.053-step-bend-.42*slam);
  }
 }
 const clips=buildClips(tracked,[],pose,[2.16,1.51,2.35,.71,1.65]);pose('Idle',0);
 scene.updateMatrixWorld(true);anchor.position.y=-new T.Box3().setFromObject(scene,true).min.y;
 return {scene,clips,spec:{id:'guardiao-do-abismo',name:'Guardião do Abismo',chapter:12,size:'huge',footprintCells:3,targetHeight:2.57,attackClip:'Attack',attackStyle:'abyss-resonance',impactCueMs:1434,notes:'Boss 3×3 sugerido. Bronze negro rachado, coroa de ruínas e coração glacial. Os dois punhos atingem o piso e uma onda visual de ressonância abre; a animação não determina área, acerto ou dano.'},test:{root:'AbismoPelvis',parts:['AbismoClawR','AbismoOnda','AbismoHeart'],movement:'AbismoLegR'}};
}
const validationNodes={
 'sineiro-corrompido':{root:'root',parts:['Cetro_Bronze','CetroHalos'],socket:'Spell_Origin',movement:'upperlegr'},
 'guardiao-de-bronze':{root:'root',parts:['wristr','BronzeIndicator'],movement:'upperlegr'},
 'guardiao-do-abismo':{root:'AbismoPelvis',parts:['AbismoClawR','AbismoOnda','AbismoHeart'],movement:'AbismoLegR'}
};
const models=[];
const builtManifest=mode==='validate'?JSON.parse(await fs.readFile(resolve(rootDir,'batch4-manifest.json'),'utf8')):null;
const definitions=builtManifest?builtManifest.models.map(spec=>()=>({spec,test:validationNodes[spec.id]})):[caster,guardian,abyss];
for(const create of definitions){
 const {scene,clips,spec,test}=create();
 const file=resolve(rootDir,'glbs',spec.id+'.glb');
 if(mode!=='validate'){
  const glb=await new GLTFExporter().parseAsync(scene,{binary:true,animations:clips,trs:true});
  await fs.writeFile(file,new Uint8Array(glb));
 }
 const b=await fs.readFile(file),doc=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));
 const ok=(c,why)=>{if(!c)throw Error(spec.id+': '+why)};
 ok(b.readUInt32LE(0)===0x46546c67&&b.readUInt32LE(4)===2,'GLB v2 esperada');
 ok(doc.buffers.every(b=>!b.uri)&&(!doc.images||doc.images.every(x=>!x.uri)),'dependência externa');
 const {scene:s,animations:acs}=await loader.parseAsync(new Uint8Array(b).buffer,'');
 let meshes=0,triangles=0;s.traverse(o=>{if(o.isMesh){meshes++;triangles+=(o.geometry.index?.count||o.geometry.attributes.position.count)/3;}});
 const bb=new T.Box3().setFromObject(s,true), dimensions=bb.getSize(new T.Vector3());
 ok(Math.abs(bb.min.y)<.006,'repouso fora do chão: '+bb.min.y);ok(acs.length===5,'esperados 5 clipes');
 const mix=new T.AnimationMixer(s),node=n=>{const target=s.getObjectByName(n);ok(target,'nó ausente '+n);return target};
 const v=new T.Vector3();
 function snapshot(name,sec){
  mix.stopAllAction();const a=acs.find(c=>c.name===name);ok(a,'clipe não encontrado '+name);
  const action=mix.clipAction(a).reset().setLoop(T.LoopOnce,1);action.clampWhenFinished=true;action.play();mix.setTime(sec);
  s.updateMatrixWorld(true);
  const n=node(test.root), move=node(test.movement);
  return {p:n.position.clone(),move:move.getWorldQuaternion(new T.Quaternion()),q:n.quaternion.clone(),socket:test.socket?node(test.socket).getWorldPosition(new T.Vector3()):null,
      parts:test.parts.map(k=>{
        const o=node(k);return {p:o.getWorldPosition(new T.Vector3()),q:o.getWorldQuaternion(new T.Quaternion()),sz:o.scale.clone()};
      })};
 }
 for(const c of acs){
  const a=snapshot(c.name,0),b=snapshot(c.name,c.duration*.29),z=snapshot(c.name,c.duration-.001);
  ok(c.tracks.length>14&&b.p.toArray().every(Number.isFinite),'clipe vazio ou inválido: '+c.name);
  if(c.name==='Walk'||c.name==='Idle'){
   ok(Math.hypot(z.p.x-a.p.x,z.p.z-a.p.z)<.01,'drift no clipe '+c.name);
   if(c.name==='Walk')ok(a.move.angleTo(b.move)>.09,'pernas não articulam a marcha');
  }
 }
 const atk=acs.find(c=>c.name==='Attack'), cue=spec.impactCueMs/1000;
 ok(cue>0&&cue<atk.duration,'cue fora do clipe');
 const a=snapshot('Attack',0), z=snapshot('Attack',atk.duration-.001), mid=snapshot('Attack',cue);
 ok(Math.hypot(z.p.x-a.p.x,z.p.z-a.p.z)<.01,'ataque desloca o token');
 ok(a.parts.some((o,i)=>o.p.distanceTo(mid.parts[i].p)>.11||o.q.angleTo(mid.parts[i].q)>.30||o.sz.distanceTo(mid.parts[i].sz)>.20),'ataque sem ação reconhecível');
 if(test.socket)ok(mid.socket.z>a.socket.z+.32&&mid.socket.distanceTo(a.socket)>.42,'cristal não aponta para frente na soltura');
 const after=snapshot('Death',acs.find(c=>c.name==='Death').duration-.001);
 ok(after.p.distanceTo(a.p)+after.q.angleTo(a.q)>.12||test.parts.some((_,i)=>after.parts[i].p.distanceTo(a.parts[i].p)>.19),'morte sem pose final');
 const denom=spec.footprintCells===1?.9:spec.footprintCells===2?1.5:2.15;
 models.push({...spec,file:'glbs/'+spec.id+'.glb',footprint:spec.footprintCells+'×'+spec.footprintCells,boardScale:Math.round(spec.targetHeight/denom*1e4)/1e4,
   artOnly:true,monsterIds:[],rawDimensions:Object.fromEntries(['x','y','z','minY'].map((k,i)=>[k,Math.round((i===3?bb.min.y:dimensions.toArray()[i])*1e4)/1e4])),
   clips:{idle:'Idle',walk:'Walk',attack:'Attack',hit:'Hit',death:'Death'},clipDurations:Object.fromEntries(acs.map(c=>[c.name,Math.round(c.duration*1000)/1000])),
   triangles,meshes,bytes:b.byteLength,rights:spec.size==='huge'?'Rig, malhas, materiais e clipes autorais':'Malhas, armas, materiais e gestos de ataque autorais; rig Medium e bases de marcha/repouso/KayKit, CC0.'});
 console.log('PASS',spec.id,models.at(-1).rawDimensions,b.byteLength,spec.impactCueMs,mid.socket?.toArray());
}
if(mode!=='validate'){
 const manifest={batch:'Lote 4 — Capítulos 11 e 12',artOnly:true,models};
 await fs.writeFile(resolve(rootDir,'batch4-manifest.json'),JSON.stringify(manifest,null,2)+'\n');
}
