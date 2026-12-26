import fs from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath,pathToFileURL} from 'node:url';
const rootDir=resolve(dirname(fileURLToPath(import.meta.url)),'..');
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
function baked(name,seconds,nodes,morphs,pose,contact) {
 const count=Math.ceil(seconds*30),time=[], state=nodes.map(()=>({p:[],q:[],s:[]})), morphState=morphs.map(()=>[]);
 for(let i=0;i<=count;i++){
  const t=contact && i===Math.round(count*contact) ? contact : i/count;
  time.push(seconds*t);pose(t);
  nodes.forEach((n,j)=>{state[j].p.push(...n.position.toArray());state[j].q.push(...n.quaternion.toArray());state[j].s.push(...n.scale.toArray())});
  morphs.forEach((n,j)=>morphState[j].push(...n.morphTargetInfluences));
 }
 return new T.AnimationClip(name,seconds,[...nodes.flatMap((n,j)=>[
 new T.VectorKeyframeTrack(n.name+'.position',time,state[j].p),
 new T.QuaternionKeyframeTrack(n.name+'.quaternion',time,state[j].q),
 new T.VectorKeyframeTrack(n.name+'.scale',time,state[j].s)]),
 ...morphs.map((n,j)=>new T.NumberKeyframeTrack(n.name+'.morphTargetInfluences',time,morphState[j]))]);
}
const buildClips=(nodes,morphs,pose,seconds,contact)=>['Idle','Walk','Attack','Hit','Death'].map((name,i)=>baked(name,seconds[i],nodes,morphs,t=>pose(name,t),name==='Attack'?contact:undefined));
function setMorphs(o, transforms){
 const pos=o.geometry.attributes.position;
 o.geometry.morphAttributes.position=transforms.map(([name,fn])=>{
  const a=new Float32Array(pos.count*3);
  for(let i=0;i<pos.count;i++)a.set(fn(pos.getX(i),pos.getY(i),pos.getZ(i)),i*3);
  const att=new T.BufferAttribute(a,3);att.name=name;return att;
 });
 o.updateMorphTargets();
}
function gargoyle(){
 const scene=new T.Scene();scene.name='Gargula_Valdoria';
 const attackSeconds=1.42, cueMs=834, contact=cueMs/(1000*attackSeconds);
 const core=group(scene,'GargCore',[0,.53,0]), spine=group(core,'GargSpine',[0,.076,0]), skull=group(spine,'GargSkull',[0,.368,.125]), jaw=group(skull,'GargJaw',[0,-.042,.05]), tail=group(core,'GargTail',[0,.02,-.205]), tip=group(tail,'GargTailEnd',[0,-.12,-.21]);
 const slate=mat('Ardósia desbastada',0x708495), basalt=mat('Basalto azul',0x33405a), light=mat('Ponta de calcário',0xd3cbb6), dark=mat('Sombra cinzelada',0x182235);
 const rust=mat('Oxidação de bronze',0x5f8b7f), moss=mat('Líquen seco',0x748063), membrane=[mat('Basalto laminado',0x3f5266,{side:T.DoubleSide}),mat('Face mineral azulada',0x516987,{side:T.DoubleSide}),mat('Face mineral grafite',0x3d4653,{side:T.DoubleSide})];
 const gleam=mat('Fresta de âmbar',0xffc343,{emissive:0xcd6a1f,emissiveIntensity:.58});
 const bronze=mat('Pátina dourada',0xcf9039), jade=mat('Fissura de verdete',0x46b0a1);
 skull.scale.setScalar(1.18);
 ico(spine,'Fecho',[0,.173,.26],[.095,.116,.04],dark);
 ico(spine,'Selo de bronze',[0,.173,.276],[.071,.096,.035],bronze);
 ico(spine,'Brasa',[0,.173,.299],[.043,.061,.025],gleam);
 ell(core,'Quadril mineral',[0,.056,0],[.2,.16,.177],basalt,11);
 ell(spine,'Torso de pedra',[0,.146,.004],[.222,.244,.2],slate,12);
 ell(spine,'Peitoral de gárgula',[0,.176,.152],[.192,.151,.101],slate,11);
 ico(spine,'Esterno aparente',[0,.155,.218],[.068,.137,.057],basalt);
 for(let i=0;i<3;i++)for(const s of [-1,1]){
  const y=.058+.064*i;rod(spine,'Sulco no peito',[s*.035,y,.224],[s*(.119+.014*i),y+.045,.181],.011,.006,dark,5);
 }
 ell(skull,'Crânio talhado',[0,.05,0],[.148,.142,.132],slate,11);
 ell(skull,'Focinho achatado',[0,-.005,.11],[.104,.066,.101],basalt,11);
 ell(skull,'Nariz',[0,.033,.15],[.050,.041,.055],slate,9);
 ell(jaw,'Mandíbula articulada',[0,-.022,.067],[.103,.038,.092],slate,11);
 ell(jaw,'Boca',[0,.005,.08],[.08,.014,.074],dark,9);
 for(const s of [-1,1]){
  rod(spine,'Placa peitoral',[s*.046,.196,.253],[s*.224,.301,.119],.038,.068,basalt,5);
  rod(spine,'Friso',[s*.048,.189,.281],[s*.216,.276,.169],.014,.02,bronze,5);
  rod(skull,'Friso frontal',[0,.107,.136],[s*.109,.151,.073],.015,.023,bronze,5);
  rod(skull,'Orelha pétrea',[s*.108,.065,.024],[s*.231,.125,-.06],.056,.003,slate,5);
  rod(skull,'Presa',[s*.074,-.029,.176],[s*.076,-.094,.193],.02,.002,light,6);
  ell(skull,'Narina',[s*.031,.022,.196],[.012,.011,.014],dark,7);
  ell(skull,'Órbita afundada',[s*.068,.065,.101],[.053,.028,.03],dark,9).rotation.z=s*.24;
  ell(skull,'Olho em brasa',[s*.069,.062,.134],[.042,.022,.019],gleam,9).rotation.z=s*.28;
  rod(skull,'Supercílio',[s*.023,.082,.133],[s*.115,.108,.085],.024,.038,basalt,5);
  ell(skull,'Malar',[s*.111,-.013,.073],[.055,.057,.069],slate,8);
  rod(skull,'Chifre de base',[s*.085,.143,-.031],[s*.194,.222,-.048],.069,.046,basalt,7);
  rod(skull,'Chifre curvo',[s*.194,.222,-.048],[s*.159,.323,-.104],.046,.002,light,7);
  rod(skull,'Colmilho superior',[s*.063,-.034,.159],[s*.068,-.069,.161],.012,.002,light,6);
  ico(skull,'Orelha angular',[s*.135,.057,-.022],[.054,.052,.066],basalt).rotation.z=s*.48;
 }
 rod(tail,'Cauda de pedra',[0,.014,.017],[0,-.12,-.216],.074,.043,basalt);
 rod(tip,'Final da cauda',[0,.007,.011],[0,-.04,-.178],.045,.013,slate);
 ico(tip,'Ponta da cauda',[0,-.045,-.176],[.047,.029,.082],basalt).rotation.x=-.22;
 for(let i=0;i<4;i++)rod(spine,'Espinho de coluna',[0,.083+i*.069,-.155],[0,.123+i*.069,-.206],.034,.002,basalt,6);
 const limbs=[],wings=[];
 for(const s of [-1,1]){
  const side=s<0?'L':'R', arm=group(spine,'GargArm'+side,[s*.208,.234,.023]), fore=group(arm,'GargFore'+side,[0,-.22,0]),
    leg=group(core,'GargLeg'+side,[s*.127,-.013,.005]), shin=group(leg,'GargShin'+side,[0,-.228,.008]), foot=group(shin,'GargFoot'+side,[0,-.226,-.007]);
  ico(arm,'Ombro talhado',[0,-.03,0],[.119,.125,.106],slate).rotation.z=s*.27;
  ico(arm,'Couraça mineral',[s*.037,.011,.006],[.139,.107,.137],basalt);
  ico(arm,'Cornija',[s*.052,.043,.006],[.123,.074,.126],slate);
  rod(arm,'Pináculo',[s*.081,.071,.015],[s*.139,.171,-.017],.052,.002,light,5);
  rod(fore,'Bracelete',[0,-.115,0],[0,-.149,0],.085,.08,bronze,7);
  rod(fore,'Bracelete de pedra',[0,-.061,0],[0,-.115,0],.094,.085,slate,7);
  rod(fore,'Fenda',[s*.052,-.055,.066],[s*.008,-.107,.086],.011,.005,jade,5);
  rod(arm,'Braço forte',[0,-.035,0],[0,-.23,0],.078,.052,slate);
  ico(fore,'Antebraço lascado',[0,-.088,0],[.076,.117,.071],basalt).rotation.z=-s*.14;
  rod(fore,'Placa externa',[s*.051,-.045,-.024],[s*.071,-.137,-.016],.041,.017,slate,6);
  ell(fore,'Mão contraída',[0,-.189,.009],[.075,.072,.067],slate,9);
  for(let i=-1;i<=1;i++){
    const u=.047*i;rod(fore,'Dedos da garra',[u,-.195,.027],[u*1.04,-.261,.074],.024,.017,basalt,6);
    rod(fore,'Garra',[u*1.04,-.256,.073],[u*.87,-.335,.143],.023,.001,light,6);
  }
  group(fore,'Claw_'+side,[0,-.335,.143]);
  ell(leg,'Coxa',[0,-.082,.018],[.095,.151,.105],slate,10);
  rod(shin,'Canela curta',[0,.012,0],[0,-.222,0],.065,.041,basalt);
  ico(shin,'Joelho',[0,-.035,.017],[.071,.072,.077],slate);
  ell(foot,'Pata com dedos',[0,.009,.053],[.081,.043,.106],slate,10);
  for(let i=-1;i<=1;i++)rod(foot,'Unha de pedra',[i*.036,.014,.122],[i*.042,.004,.174],.018,.002,light,6);
  limbs.push({s,arm,fore,leg,shin,foot});
  const wing=group(spine,'GargWing'+side,[s*.145,.238,-.093]);
  const W=[[0,0,0],[s*.25,.197,-.037],[s*.52,.395,-.09],[s*.785,.19,-.177],[s*.702,-.025,-.169],[s*.614,.049,-.14],[s*.485,-.246,-.145],[s*.357,-.099,-.101],[s*.242,-.275,-.11],[s*.139,-.143,-.044],[s*.032,-.245,-.028],[s*.322,.086,-.073],[s*.491,.113,-.112]];
  plane(wing,'Membrana de pedra – interna',W,[[0,1,11],[0,11,9],[0,9,10],[1,2,11],[11,7,8],[11,8,9]],membrane[0]);
  plane(wing,'Membrana de pedra – intermediária',W,[[2,12,11],[2,3,12],[11,12,7],[7,12,6],[12,5,6]],membrane[1]);
  plane(wing,'Membrana externa',W,[[3,4,5],[3,5,12]],membrane[2]);
  for(const [a,b,r,k] of [[0,1,.047,.03],[1,2,.03,.02],[2,3,.022,.004],[2,5,.022,.006],[1,6,.027,.002],[0,8,.036,.003],[0,10,.034,.003]]){
   rod(wing,'Veia pétrea',W[a],W[b],r,k,slate,7);
  }
  ico(wing,'Crista da asa',[s*.509,.392,-.082],[.041,.065,.035],light).rotation.z=-s*.35;
  for(let i=0;i<4;i++){
   const x=s*(.205+i*.093),y=.159+i*.052;
   rod(wing,'Crosta mineral',[x,y,.003-i*.025],[x+s*.053,y+.035,-.007-i*.03],.012,.003,i%2?moss:rust,5);
  }
  for(const i of [3,6,8]){
   rod(wing,'Nervura',W[2],W[i],.017,.003,basalt,5);
   ico(wing,'Dente',W[i],[.026,.061,.026],light);
  }
  rod(wing,'Nó de cobre',W[2],[s*.55,.48,-.108],.037,.009,bronze,6);
  wings.push({s,wing});
 }
 rod(spine,'Fissura patinada',[.107,.253,.163],[.155,.264,.133],.008,.004,rust,5);
 const nodes=[core,spine,skull,jaw,tail,tip,...limbs.flatMap(x=>[x.arm,x.fore,x.leg,x.shin,x.foot]),...wings.map(w=>w.wing)];
 // Batch static facets in each joint's own coordinates. Keep the glowing inlays independent.
 const stone=mat('Pedra do desfiladeiro',0xffffff,{vertexColors:true,side:T.DoubleSide});
 for(const node of nodes){
  const parts=node.children.filter(part=>part.isMesh && part.material!==gleam);
  if(parts.length<2)continue;
  const xyz=[],rgb=[];
  for(const part of parts){
   part.updateMatrix();
   const g=part.geometry.index?part.geometry.toNonIndexed():part.geometry;
   const positions=g.applyMatrix4(part.matrix).attributes.position;
   xyz.push(...positions.array);
   const color=part.material.color.toArray().map(v=>Math.round(255*v));
   for(let i=0;i<positions.count;i++)rgb.push(...color);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  geometry.setAttribute('color',new T.Uint8BufferAttribute(rgb,3,true));
  node.remove(...parts);
  mesh(node,node.name+'_Stone',geometry,stone);
 }
 function pose(mode,t){
   const w=mode==='Walk',a=mode==='Attack', p=TAU*t;
   const hit=mode==='Hit'?Math.sin(Math.PI*t)**2:0;
   const death=mode==='Death'?env(t,[[0,0],[.2,.03],[.69,1],[1,1]]):0;
   const lift=a?env(t,[[0,0],[.18,.03],[.39,.475],[.53,.33],[.62,.105],[.78,0],[1,0]]):w?.27+.083*(.5-.5*Math.cos(2*p)):0;
   const surge=a?env(t,[[0,0],[.19,-.092],[.40,.01],[.55,.265],[contact,.45],[.8,.076],[1,0]]):0;
   const rake=a?env(t,[[0,0],[.22,-.18],[.39,-.40],[.52,.54],[contact,1],[.75,.24],[1,0]]):0;
   const spread=a?env(t,[[0,0],[.21,.36],[.4,1],[.57,.93],[.72,.63],[1,0]]):w?1:0;
   const idle=Math.sin(p);
   core.position.set(hit*.032,.53+lift+(a?0:.010*idle)-.34*death-.048*hit,surge-.095*hit);
   E(core,.12+.29*rake-.08*spread-.16*hit+1.08*death,.10*rake,.05*hit+0.11*death);
   E(spine,.04-.21*rake-.06*idle,.09*rake-.07*hit,0);
   E(skull,.052+.13*rake-.11*spread+.06*idle+.14*hit,-.072*rake,0);E(jaw,.10+.40*Math.max(0,rake)+.10*hit,0,0);
   E(tail,.09-.23*spread-1.7*death,.19*idle+.35*rake,0);E(tip,.18-.11*idle-.75*death,.16*idle,0);
   for(const {s,arm,fore,leg,shin,foot} of limbs){
    const cycle=Math.sin(p+s*.48);
    E(arm,.37-1.54*rake-.34*spread+(w?.16*cycle:0)+.49*death,.23*s*spread,s*(.16+.23*spread+.10*death));
    E(fore,-.83+.69*Math.max(0,rake)-.11*spread,0,-s*.09*rake);
    E(leg,-.20-.48*spread+(w?.15*cycle:0)+.64*death,0,-s*.055);
    E(shin,.29+.87*spread+.16*death);E(foot,-.12-.20*spread-1.14*death,0,s*.09);
   }
   for(const {s,wing} of wings){
    const flap=w?Math.sin(2*p-.25):a?Math.sin(2.5*p-.50):0;
    wing.scale.set(.84+.16*spread-.39*death,1,1);
    E(wing,-.18+.15*spread+.24*death,s*(0.83-.74*spread-.85*death),s*(-.05+spread*(.76*flap+.05)-.49*death+.032*idle));
   }
   // Contact is solved before export so the claws and jaw stop on the base.
   if(mode==='Walk'||mode==='Attack')core.position.y-=groundOffset;
   else {
    core.position.y-=new T.Box3().setFromObject(scene,true).min.y;
   }
 }
 pose('Idle',0);
 const groundOffset=.53-core.position.y;
 const clips=buildClips(nodes,[],pose,[1.83,1.06,attackSeconds,.53,1.29],contact);pose('Idle',0);
 return {scene,clips,spec:{id:'gargula',name:'Gárgula',chapter:7,size:'medium',footprintCells:1,targetHeight:1.06,attackClip:'Attack',impactCueMs:cueMs,flying:true,notes:'Porte Médio no SRD. Ardósia talhada, olhos de âmbar, asas minerais abertas no voo e mergulho que fecha com garras. Altura de voo e mergulho embutidas no clipe; não somar outro lift automático.'},testNodes:['GargWingL','GargArmR'],root:'GargCore'};
}
function roundedCube(sx,sy,sz,r){
 const g=new T.BoxGeometry(sx,sy,sz,9,9,9), a=g.attributes.position, n=g.attributes.normal;
 for(let i=0;i<a.count;i++){
  const p=new T.Vector3().fromBufferAttribute(a,i), inside=p.clone().clamp(new T.Vector3(-sx/2+r,-sy/2+r,-sz/2+r),new T.Vector3(sx/2-r,sy/2-r,sz/2-r));
  const outward=p.sub(inside).normalize();inside.addScaledVector(outward,r);a.setXYZ(i,inside.x,inside.y+sy/2,inside.z);
  n.setXYZ(i,outward.x,outward.y,outward.z);
 }
 return g;
}
function lobe(p,name,material,L,width,tall){
 const g=new T.SphereGeometry(1,12,10),a=g.attributes.position;
 for(let i=0;i<a.count;i++){
  const x=a.getX(i), y=a.getY(i), z=a.getZ(i), t=(z+1)/2;
  a.setXYZ(i,x*width*(1-t*.28),y*tall+(Math.sin(t*Math.PI)*.17),t*L);
 }
 g.computeVertexNormals();return mesh(p,name,g,material);
}
function debrisBone(p,name,a,b,material,r=.027){
 rod(p,name,a,b,r*.64,r*.65,material,8);
 const d=V(b).sub(V(a)).normalize(), h=new T.Vector3(1,.6,0).cross(d).normalize().multiplyScalar(r*.45);
 for(const u of [V(a),V(b)])for(const i of [-1,1])ell(p,name,u.clone().addScaledVector(h,i).toArray(),[r*.88,r*.72,r*.76],material,7);
}
function cube(){
 const scene=new T.Scene();scene.name='Cubo_Gelatinoso_Valdoria';
 const core=group(scene,'CubeCore'), intern=group(core,'CubeDebris',[0,.48,-.009]), pseud=group(core,'CubePseudopod',[.075,.58,.57]), glint=group(core,'CubeGlints'), bubbles=group(core,'CubeBubbleRoot');
 const gel=mat('Gel verde translúcido',0xffffff,{vertexColors:true,transparent:true,opacity:.51,depthWrite:false,roughness:.32,flatShading:false,emissive:0x064439,emissiveIntensity:.24});
 const gelDeep=mat('Gel verde concentrado',0x58c975,{transparent:true,opacity:.72,depthWrite:false,roughness:.37,emissive:0x265638,emissiveIntensity:.31});
 const shine=mat('Reflexo diluído',0xa7ffd3,{transparent:true,opacity:.25,depthWrite:false,roughness:.27,emissive:0x48b778,emissiveIntensity:.30});
 const skim=mat('Luz no gel',0xbfffdb,{transparent:true,opacity:.22,side:T.DoubleSide,depthWrite:false,roughness:.3});
 const ivory=mat('Osso desbotado',0xc6c49c), dark=mat('Órbita de crânio',0x34403a), oldIron=mat('Ferro enferrujado',0x68504a,{metalness:.2});
 const slime=mesh(core,'CubeSkin',roundedCube(1.59,1.48,1.6,.174),gel);
 // Suspended pigment thins toward the surface. It follows the deformed vertices.
 const positions=slime.geometry.attributes.position, tints=[];
 for(let i=0;i<positions.count;i++){
  const x=positions.getX(i), y=positions.getY(i), z=positions.getZ(i);
  const edge=Math.max(0,Math.abs(x)+Math.abs(z)-1.32);
  const c=new T.Color(0x075953).lerp(new T.Color(0x49ff97),.12+.66*y/1.48);
  c.lerp(new T.Color(0xdafff2),Math.min(.8,3.6*edge+Math.max(0,y-1.32)*2.7));
  tints.push(...c.toArray());
 }
 slime.geometry.setAttribute('color',new T.Float32BufferAttribute(tints,3));
 setMorphs(slime,[
  ['RippleX',(x,y,z)=>[x+.062*Math.sin(y*4.2+z*2.2)*y,y,z+.042*y*Math.cos(x*3+y*4.0)]],
  ['RippleZ',(x,y,z)=>[x-.04*y*Math.cos(z*4+y*2),y+.055*y*Math.sin(x*3.5+z*2.6),z+.12*(y/1.48)**1.5]],
  ['Compress',(x,y,z)=>[x*(1.09-.03*y),y*(.72+.03*z),z*1.09]],
  ['Stretched',(x,y,z)=>[x*(.96-.055*y),y*(1.02+.025*z),z*(1.06+.06*y)+y*.09]],
 ]);
 slime.renderOrder=2;
 const drapery=lobe(pseud,'Língua de gel translúcida',gelDeep,.80,.211,.144);drapery.renderOrder=3;
 // Crânio arredondado, menos de 18% do lado, sem gore; ferrugem e ossos em suspensão.
 const skull=group(intern,'CubeTinySkull',[-.242,-.006,.383]);E(skull,-.25,.15,-.25);skull.scale.setScalar(1.44);
 ell(skull,'Crânio embutido',[0,.037,0],[.099,.098,.082],ivory,12);
 ell(skull,'Mandíbula pequena',[0,-.032,.044],[.066,.048,.055],ivory,9);
 for(const s of [-1,1])ell(skull,'Órbita pequena',[s*.045,.034,.065],[.029,.029,.018],dark,9);
 ell(skull,'Narina de caveira',[0,.001,.082],[.017,.019,.01],dark,8);
 debrisBone(intern,'Osso em suspensão',[.106,-.115,.152],[.31,.02,.154],ivory);
 debrisBone(intern,'Osso em suspensão',[-.098,-.09,-.23],[-.304,-.063,-.35],ivory,.026);
 const gear=block(intern,'Fragmento enferrujado',[.313,.32,.16],[.044,.239,.092],oldIron);E(gear,.4,-.38,-.56);
 ico(intern,'Moeda escurecida',[.08,.445,-.27],[.05,.015,.056],oldIron);
 // A corroded sword and a cracked buckler reveal the volume from above.
 const bronze=mat('Bronze gasto',0xd6903d), steel=mat('Aço lavado',0xb2d4cf), leather=mat('Couro escuro',0x452533);
 const blade=group(intern,'Espada perdida',[.055,.51,.26]);E(blade,.35,.10,-.93);
 rod(blade,'Lâmina',[0,-.32,0],[0,.12,0],.047,.069,steel,4);
 rod(blade,'Ponta',[0,-.32,0],[0,-.436,0],.048,.001,steel,4);
 rod(blade,'Punho',[0,.10,0],[0,.322,0],.025,.026,leather);
 rod(blade,'Guarda',[-.152,.14,0],[.152,.14,0],.026,.026,bronze,6);
 ico(blade,'Pomo',[0,.341,0],[.047,.051,.049],bronze);
 const shield=group(intern,'Broquel',[-.315,.232,-.28]);E(shield,.59,.45,.41);
 for(const [r,z,m] of [[.238,0,bronze],[.207,.023,oldIron],[.075,.056,steel]]){
  rod(shield,'Disco',[0,0,z],[0,0,z+.033],r,r*.94,m,10);
 }
 const bobs=[];
 for(let i=0;i<14;i++){
  const x=Math.sin(i*2.41)*.58,z=Math.cos(i*1.97)*.58,y=.14+((.197+i*.379)%1)*1.19,r=.025+(i%4)*.009;
  const b=ell(bubbles,'Bolha_'+i,[x,y,z],[r,r*.86,r],i%3?gelDeep:shine,8);b.renderOrder=1;bobs.push({b,y,x,z,i});
 }
 // Reflexos curtos e afilados: não parecem varetas anexadas ao cubo.
 for(const [name,ps] of [
 ['BrilhoSuperior',[[.52,1.44,.575],[.225,1.465,.58],[-.16,1.45,.56],[.2,1.448,.526]]],
 ['BrilhoQuina',[[.57,1.373,.686],[.58,1.22,.727],[.599,.95,.753],[.596,1.25,.732]]],
 ['BrilhoLateral',[[.6,1.424,-.31],[.63,1.434,-.066],[.625,1.44,.232],[.608,1.416,-.053]]],
 ])plane(glint,name,ps,[[0,1,3],[1,2,3]],skim).renderOrder=4;
 const nodes=[core,intern,pseud,glint,blade,shield,...bobs.map(x=>x.b)];
 function pose(mode,t){
  const p=TAU*t, a=mode==='Attack', walk=mode==='Walk';
  const lash=a?env(t,[[0,0],[.26,.0],[.43,.36],[.678/1.19,1],[.63,.72],[.86,0],[1,0]]):0;
  const coil=a?env(t,[[0,0],[.26,.85],[.57,0],[.73,.48],[1,0]]):0;
  const hit=mode==='Hit'?Math.sin(Math.PI*t)**2:0;
  const death=mode==='Death'?env(t,[[0,0],[.18,.11],[.68,.9],[1,1]]):0;
  const slip=walk?.054*Math.sin(p):.012*Math.sin(p);
  core.position.set(slip,0,.048*lash-.076*hit);core.scale.set(1+.14*death+.07*hit,1-.85*death,1+.145*death-.045*hit);
  E(core,0,walk?.04*Math.sin(p):0,0);
  slime.morphTargetInfluences=[.5+.48*Math.sin(p),.5+.45*Math.cos(p+.7),.71*coil+.36*hit,.52*lash+(walk?.37*(.5+.5*Math.cos(p)):0)];
  glint.position.set(.031*Math.sin(p),-.31*coil-.16*hit,.075*lash);E(glint,0,0,.026*Math.sin(p));
  intern.position.set(.029*Math.sin(p),.48+.032*Math.cos(p)-.098*coil-.108*hit,.021*Math.sin(p-.3)+.045*lash);E(intern,0,.13*Math.sin(p),-.15*lash+.15*hit);
  E(blade,.35+.12*Math.sin(p),.10+.21*hit,-.93+.13*Math.cos(p)-.27*lash);
  E(shield,.59+.08*Math.cos(p),.45+.15*Math.sin(p),.41-.24*hit);
  pseud.position.set(.075-.118*lash,.58-.078*coil,.586+.15*lash);E(pseud,-.02-.37*lash,.23-.25*lash,.11*lash);
  pseud.scale.setScalar(.001+lash*.999);
  for(const {b,y,x,z,i} of bobs){b.position.set(x+.027*Math.sin(p+i),y*(1-.23*coil-.14*hit)+.027*Math.cos(p+i*1.3),z+.031*Math.cos(p+i*.4));}
 }
 const clips=buildClips(nodes,[slime],pose,[2.1,1.06,1.19,.55,1.38],.678/1.19);pose('Idle',0);
 return {scene,clips,spec:{id:'cubo-gelatinoso',name:'Cubo Gelatinoso',chapter:9,size:'huge',footprintCells:3,targetHeight:2.35,attackClip:'Attack',impactCueMs:678,notes:'Cubo translúcido, porte Enorme 3×3 da ficha vigente.'},testNodes:['CubePseudopod','CubeDebris'],morph:'CubeSkin',root:'CubeCore'};
}
function unevenSlimeGeometry(){
 const ring=[[.006,0.14],[.012,.77],[.037,1],[.11,1.03],[.22,.98],[.352,.86],[.47,.68],[.57,.51],[.631,.28],[.672,0.001]];
 const verts=[],colors=[],idx=[], N=37;
 const shadow=new T.Color(0x651907),amber=new T.Color(0xe0630a),cream=new T.Color(0xffed7f);
 for(const [y,r] of ring)for(let i=0;i<N;i++){
   const t=TAU*i/N, ripple=1+.125*Math.sin(t*3+.2)+.12*Math.cos(t*5-1)+.05*Math.sin(8*t);
   const lean=1-r;
   const x=.798*r*ripple*Math.cos(t)-.18*lean,z=.63*r*ripple*Math.sin(t)-.19*lean;
   const Y=y+r*.092*(.74+.62*Math.cos(t+1))*Math.sin(t*2+y*5)**2+.008;
   verts.push(x,Y,z);
   const streak=.5+.5*Math.cos(4.3*t+y*11.0);
   const color=shadow.clone().lerp(amber,Math.min(1,1.38*y+.27+.25*streak)).lerp(cream,.34*Math.sin(Math.PI*Math.min(.9,Y+.15))**2*(.46+.54*streak));
   colors.push(...color.toArray());
 }
 for(let j=0;j<ring.length-1;j++)for(let i=0;i<N;i++){
  const k=(i+1)%N, a=j*N+i, b=j*N+k,c=(j+1)*N+i,d=(j+1)*N+k;idx.push(a,c,b,b,c,d);
 }
 const geo=new T.BufferGeometry();
 geo.setAttribute('position',new T.Float32BufferAttribute(verts,3));geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));geo.setIndex(idx);geo.computeVertexNormals();return geo;
}
function jelly(){
 const scene=new T.Scene();scene.name='Gelatina_Ocre_Valdoria';
 const core=group(scene,'JellyCore'), bulges=group(core,'JellyPads'), tent=group(core,'JellyWave',[.19,.16,.45]), inclusions=group(core,'JellySuspension');
 const jelly=mat('Resina ocre',0xffeed2,{roughness:.32,transparent:true,opacity:.68,depthWrite:false,vertexColors:true,emissive:0x672209,emissiveIntensity:.25});
 const caramel=mat('Resina âmbar escuro',0xab5a23,{roughness:.41,transparent:true,opacity:.86,depthWrite:false});
 const honey=mat('Amarelo mel',0xf1b856,{roughness:.32,transparent:true,opacity:.69,depthWrite:false,emissive:0xad6d28,emissiveIntensity:.2});
 const foam=mat('Espuma âmbar',0xf0cf8a,{roughness:.45,transparent:true,opacity:.52,depthWrite:false});
 const grit=mat('Cascalho vitrificado',0x5f402b);
 const surface=mesh(core,'JellySkin',unevenSlimeGeometry(),jelly);surface.renderOrder=2;
 setMorphs(surface,[
  ['RidgeLeft',(x,y,z)=>[x-y*.19,y*(1+.18*Math.sin(z*5)-.13*x),z+y*.16]],
  ['RidgeRight',(x,y,z)=>[x+y*.26,y*(1+.18*Math.cos(z*5)+.13*x),z-y*.13]],
  ['Creep',(x,y,z)=>[x*.95,y*(.68+.33*z),z*1.20+.14*y]],
  ['Wave',(x,y,z)=>[x-y*.11,y*(1.17+.37*z),z*1.16+.21*y]]
 ]);
 const rimW=new T.SphereGeometry(1,25,8).scale(.775,.035,.598), rimPos=rimW.attributes.position;
 for(let i=0;i<rimPos.count;i++){
  const x=rimPos.getX(i),z=rimPos.getZ(i), a=Math.atan2(z,x), r=1.01+.14*Math.sin(a*3+.2)+.12*Math.cos(a*5-.9);
  rimPos.setXYZ(i,x*r,rimPos.getY(i),z*r);
 }
 rimW.computeVertexNormals();
 const rim=mesh(bulges,'Borda de resina',rimW,caramel,[0,.04,0]);rim.renderOrder=1;
 const ripple=lobe(tent,'Onda rasteira de geleia',honey,.88,.325,.136);ripple.renderOrder=4;
 const wave=lobe(tent,'Camada baixa da crista',caramel,.82,.289,.057);wave.position.set(-.034,-.037,.04);wave.renderOrder=3;
 const gritInfo=[];
 for(let i=0;i<12;i++){
   const t=i*2.399, r=.14+((i*.281)%1)*.37, p=[Math.cos(t)*r-.08,.11+((i*.163)%1)*.48,Math.sin(t)*r-.09], s=.027+(i%4)*.014;
   const g=i%4===0?ico(inclusions,'Detrito_'+i,p,[s,s*.55,s*.82],grit):ell(inclusions,'Detrito_'+i,p,[s,s*.82,s],i%2?honey:foam,8);
   g.renderOrder=1;gritInfo.push({g,p,i});
 }
 for(let i=0;i<6;i++){
  const x=-.46+i*.13,z=-.235+.053*Math.sin(i),y=.49+.22*Math.cos((i-2.1)*.61);
  const b=ell(inclusions,'Bolha sob a superfície',[x,y-.085,z],[.046,.022,.044],i%2?honey:foam,10);b.renderOrder=1;
 }
 // Foam is attached to the deformed ridge instead of a separate flat plane.
 const foamCap=mat('Espuma de resina',0xffe691,{transparent:true,opacity:.79,depthWrite:false,roughness:.24});
 const caps=[];
 for(const [x,y,z,r] of [[-.33,.58,-.09,.142],[-.19,.629,-.124,.105],[-.036,.628,-.151,.085],[.19,.505,.012,.13],[.31,.45,.052,.073],[-.53,.354,.224,.082],[.49,.28,-.067,.114]]){
  const cap=group(core,'Foam'+caps.length,[x,y,z]);
  ell(cap,'Gota',[0,0,0],[r,r*.79,r],honey,10);
  ell(cap,'Luz',[-.27*r,.643*r,.24*r],[.36*r,.134*r,.29*r],foamCap,7);
  caps.push({cap,x,y,z});
 }
 // Foam follows the tapers of the wave when the pseudopod extends.
 for(let j=0;j<5;j++){
  const x=(j-2)*.063;
  ell(tent,'Perla'+j,[x,.246-.85*x*x,.558+.018*Math.cos(j)],[.054,.046,.074],foamCap,8);
 }
 const nodes=[core,bulges,tent,inclusions,...caps.map(q=>q.cap),...gritInfo.map(x=>x.g)];
 function pose(mode,t){
  const p=TAU*t, walk=mode==='Walk', a=mode==='Attack';
  const surge=a?env(t,[[0,0],[.18,.01],[.4,.3],[.742/1.28,1],[.65,.84],[.86,.12],[1,0]]):0;
  const preload=a?env(t,[[0,0],[.24,1],[.55,.12],[.72,.46],[1,0]]):0;
  const hit=mode==='Hit'?Math.sin(Math.PI*t)**2:0;
  const death=mode==='Death'?env(t,[[0,0],[.23,.2],[.67,.84],[1,1]]):0;
  core.position.set((walk?.053:.01)*Math.sin(p),0,.09*surge-.073*hit);
  core.scale.set(0.94+.025*death,1-.81*death,1+.27*death+.026*surge);
  E(core,0,(walk?.055:.015)*Math.cos(p),0);
  caps.forEach(({cap,x,y,z},i)=>{
   const wave=Math.sin(p+i*.77);
   cap.position.set(x+.052*Math.sin(p),y*(1-.34*preload-.22*hit)+.044*wave+.087*surge,z+.047*wave+.145*surge);
   cap.scale.setScalar(.94+.12*wave-.18*preload);
  });
  surface.morphTargetInfluences=[.48+.46*Math.sin(p),.48+.45*Math.sin(p+2.1),.69*preload+.31*hit+(walk?.36*(.5+.5*Math.sin(p)):0),.82*surge];
  bulges.scale.set(1+.055*Math.sin(p)+.096*preload,1+.14*Math.sin(p+.63)-.31*preload,1+.085*Math.sin(p-.8)+.12*surge);
  bulges.position.set(.045*Math.sin(p),0,.072*surge);
  tent.position.set(.19-.215*surge,.12+.072*surge,.38+.07*surge);E(tent,-.12+.27*surge,.48-.60*surge,.19*surge);
  tent.scale.set(.001+surge,.001+surge,.001+surge);
  inclusions.position.set(.073*Math.sin(p),.034*Math.sin(p-.3)-.012*preload,.051*Math.cos(p)+.093*surge);
  for(const {g,p:q,i} of gritInfo){g.position.set(q[0]+.028*Math.sin(p+i),Math.max(.085,q[1]+.026*Math.cos(p+i)),q[2]+.014*Math.sin(p+i));}
 }
 const clips=buildClips(nodes,[surface],pose,[2.42,1.31,1.28,.57,1.3],.742/1.28);pose('Idle',0);
 return {scene,clips,spec:{id:'gelatina-ocre',name:'Gelatina Ocre',chapter:9,size:'large',footprintCells:2,targetHeight:.78,attackClip:'Attack',impactCueMs:742,notes:'Porte Grande. Silhueta assimétrica rasteira âmbar, em vez de cubo recolorido. Deformação de comprimir e empurrar o corpo com uma crista de pseudópode rente ao chão.'},testNodes:['JellyWave','JellyPads'],morph:'JellySkin',root:'JellyCore'};
}
const definitions=[gargoyle,cube,jelly], loader=new GLTFLoader();
const mode=process.argv[2];
const models=[];
for(const definition of definitions){
 const {scene,clips,spec,testNodes,morph,root}=definition(), file=resolve(rootDir,'glbs',spec.id+'.glb');
 scene.updateMatrixWorld(true);
 if(!mode||mode==='build'||(mode==='aqueduto'&&spec.chapter===9)||(mode==='gargula'&&spec.id==='gargula')){
  const baseMin=new T.Box3().setFromObject(scene,true).min.y;
  if(Math.abs(baseMin)>.001){
   for(const child of scene.children)child.position.y-=baseMin;
   // Root Group itself contains a tracked y. Offset through a dedicated, unanimated group instead.
   const correction=group(scene,'GroundCorrection',[0,-baseMin,0]), kids=scene.children.filter(x=>x!==correction);
   for(const child of kids){child.position.y+=baseMin;correction.add(child);}
  }
  const glb=await new GLTFExporter().parseAsync(scene,{binary:true,animations:clips,trs:true});
  await fs.writeFile(file,new Uint8Array(glb));
 }
 const b=await fs.readFile(file); const len=b.readUInt32LE(12), binaryJson=JSON.parse(b.subarray(20,20+len).toString());
 const ok=(cond,msg)=>{if(!cond)throw Error(spec.id+': '+msg)};
 ok(b.readUInt32LE(0)===0x46546c67&&b.readUInt32LE(4)===2,'GLB not v2');
 ok(!binaryJson.buffers.some(v=>v.uri)&&![...(binaryJson.images||[])].some(v=>v.uri),'GLB not self contained');
 const gltf=await loader.parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),'');
 const named=(name)=>gltf.scene.getObjectByName(name);
 const dims=new T.Box3().setFromObject(gltf.scene,true);
 const size=dims.getSize(new T.Vector3()).toArray();
 ok(Math.abs(dims.min.y)<.004,'ground rest outside 0.004 m, actual '+dims.min.y);
 const run=new T.AnimationMixer(gltf.scene);
 const sample=(clip,sec)=>{
  run.stopAllAction();const c=gltf.animations.find(c=>c.name===clip);ok(c,'missing clip '+clip);
  run.clipAction(c).reset().setLoop(T.LoopOnce,1).play().clampWhenFinished=true;
  run.setTime(sec);
  const p=named(root).position.clone(), changes=testNodes.map(n=>{const x=named(n);return [x.position.toArray(),x.quaternion.toArray(),x.scale.toArray()].flat()});
  return {p,changes,weights:morph?[...named(morph).morphTargetInfluences]:[]};
 };
 const dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
 for(const c of gltf.animations){
  const start=sample(c.name,0), mid=sample(c.name,c.duration*.162);
  ok(start.p.toArray().concat(mid.p.toArray(),mid.weights).every(Number.isFinite),'non-finite sample');
  ok(c.tracks.length>10&&c.duration>.35,'empty or unexpectedly short clip');
  if(c.name==='Idle'||c.name==='Walk'){
   const last=sample(c.name,c.duration-.001);
   ok(start.p.distanceTo(last.p)<.007,'unexpected positional drift in '+c.name);
   if(c.name==='Walk')ok(start.changes.some((a,i)=>dist(a,mid.changes[i])>.04)||dist(start.weights,mid.weights)>.1,'walk not visibly animated');
  }
 }
 const attack=gltf.animations.find(c=>c.name==='Attack');
 const cue=spec.impactCueMs/1000;
 ok(cue/attack.duration>.45&&cue/attack.duration<.75,'attack cue out of phase');
 const A=sample('Attack',0), B=sample('Attack',cue), C=sample('Attack',attack.duration-.001);
 ok(A.p.distanceTo(C.p)<.007,'attack accumulates root drift');
 ok(A.changes.some((a,i)=>dist(a,B.changes[i])>.32),'weak limb or pseudopod attack');
 if(morph)ok(dist(A.weights,B.weights)>.32,'surface morphs not exporting');
 let triangles=0, meshes=0;
 gltf.scene.traverse(o=>{if(o.isMesh){meshes++;triangles+=(o.geometry.index?.count||o.geometry.attributes.position.count)/3}});
 const clipsByRole=Object.fromEntries(['idle','walk','attack','hit','death'].map(k=>[k,k[0].toUpperCase()+k.slice(1)]));
 const model={...spec,footprint:spec.footprintCells+'×'+spec.footprintCells,file:'glbs/'+spec.id+'.glb',boardScale:Math.round(spec.targetHeight/(spec.footprintCells===3?2.15:spec.footprintCells===2?1.5:.9)*1e4)/1e4,
   rawDimensions:Object.fromEntries(['x','y','z','minY'].map((k,i)=>[k,Math.round((i===3?dims.min.y:size[i])*1e4)/1e4])),
   clips:clipsByRole,clipDurations:Object.fromEntries(gltf.animations.map(c=>[c.name,Math.round(c.duration*1000)/1000])),bytes:b.byteLength,triangles,meshes,rights:'Original para DVinte Arena; estética inspirada em KayKit, sem reutilização de malhas, texturas ou clipes.'};
 models.push(model);
 console.log('PASS',spec.name,JSON.stringify(model));
}
if(mode!=='validate')await fs.writeFile(resolve(rootDir,'batch2-manifest.json'),JSON.stringify({batch:'Lote 2 — Capítulos 7 e 9',models},null,2)+'\n');
