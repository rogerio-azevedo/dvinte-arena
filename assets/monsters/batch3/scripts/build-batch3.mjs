import {createHash} from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {GLTFExporter} from "three/addons/exporters/GLTFExporter.js";
globalThis.FileReader=class{readAsArrayBuffer(b){b.arrayBuffer().then(x=>{this.result=x;this.onloadend?.()})}};
const repo=fileURLToPath(new URL("../../../../",import.meta.url));
const assets=path.join(repo,"public/minis");
const bank="KayKit_Character_Animations_1.1/Animations/gltf/Rig_Medium/Rig_Medium_";
const loader=new GLTFLoader();
async function rig(file){
 const b=await fs.readFile(path.join(assets,file)),n=b.readUInt32LE(12),d=JSON.parse(b.subarray(20,20+n));
 for(const x of d.nodes){delete x.skin;delete x.mesh}
 for(const k of ["meshes","skins","materials","textures","images","samplers","extensionsUsed","extensionsRequired"])delete d[k];
 const j=Buffer.from(JSON.stringify(d)), h=Buffer.alloc(20+((j.length+3)&~3),32); b.copy(h,0,0,20); h.writeUInt32LE(h.length+b.length-20-n,8);h.writeUInt32LE(h.length-20,12);j.copy(h,20);
 const g=Buffer.concat([h,b.subarray(20+n)]); return loader.parseAsync(g.buffer.slice(g.byteOffset,g.byteOffset+g.length),"");
}
const banks=await Promise.all(["General","MovementBasic","CombatMelee","CombatRanged"].map(x=>rig(bank+x+".glb")));
const mat=(name,color,metalness=0)=>new T.MeshStandardMaterial({name,color,roughness:metalness?.67:.89,metalness,flatShading:true});
const skin=[mat("Oliva escuro",0x536344),mat("Oliva musgo",0x697951)];
const shade=mat("Sombra oliva",0x414c36), pale=mat("Pele clara",0x839169);
const iron=mat("Ferro martelado",0x52606a,.37), steel=mat("Gume polido",0xb1bebd,.48);
const ox=mat("Couro escuro",0x312823), chestnut=mat("Couro curtido",0x694331), wood=mat("Madeira",0x825137);
const wine=mat("Pano carmim",0x7e3530), plum=mat("Pano carvão",0x403643), teal=mat("Pano verde petróleo",0x335b51);
const gold=mat("Bronze",0xb1804c,.3), wraps=mat("Linho gasto",0xb6a27a), ivory=mat("Marfim",0xe7c999);
const black=mat("Carvão",0x201d19), eye=mat("Âmbar",0xf7b34f), soot=mat("Fuligem",0x382b24);
const sphere=(x,y,z,n=14)=>new T.SphereGeometry(1,n,Math.max(6,Math.floor(n*.65))).scale(x,y,z);
function mesh(p,n,g,m,v=[0,0,0],r=[0,0,0]){const o=new T.Mesh(g,m);o.name=n;o.position.set(...v);o.rotation.set(...r);p.add(o);return o}
const ell=(p,n,v,s,m,k,r)=>mesh(p,n,sphere(...s,k),m,v,r);
const box=(p,n,v,s,m,r)=>mesh(p,n,new T.BoxGeometry(...s),m,v,r);
function tube(p,n,a,b,w0,w1,m,k=9){
 const A=new T.Vector3(...a), B=new T.Vector3(...b), D=B.clone().sub(A);
 const o=mesh(p,n,new T.CylinderGeometry(w1,w0,D.length(),k),m,A.addScaledVector(D,.5).toArray());
 o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),D.normalize());return o;
}
function prism(p,n,pts,depth,m,xyz,rot){
 const sh=new T.Shape();sh.moveTo(...pts[0]);for(const xy of pts.slice(1))sh.lineTo(...xy);sh.closePath();
 return mesh(p,n,new T.ExtrudeGeometry(sh,{depth,bevelEnabled:true,bevelSize:.006,bevelThickness:.006,bevelSegments:1,steps:1}),m,xyz,rot);
}
function group(p,n,position=[0,0,0],rotation=[0,0,0]){const o=new T.Group();o.name=n;o.position.set(...position);o.rotation.set(...rotation);p.add(o);return o}
const cityOnly=process.argv[2]==="--cidade";
const outDir=path.resolve((cityOnly?undefined:process.argv[2])??fileURLToPath(new URL("../glbs/",import.meta.url)));
await fs.mkdir(outDir,{recursive:true});
const M=(n,c,metal=0,opts={})=>new T.MeshStandardMaterial({name:n,color:c,roughness:.83,metalness:metal,flatShading:true,...opts});
const steelGray=M("Aço fosco",0x5a6973,.4), bright=M("Lâmina polida",0xa5aeb1,.55), steelDark=M("Ferro negro",0x323842,.38);
const copper=M("Cobre de vigia",0xaf7040,.42), bronze=M("Latão velho",0x9d8051,.36), goldHi=M("Quina em latão",0xd9ad67,.43);
const leather=M("Couro velho",0x473331), clothBlue=M("Pano azul petróleo",0x3c6875), burgundy=M("Pano carmim",0x7b3035), ink=M("Carvão",0x24222a);
const Y=new T.Vector3(0,1,0);
const fromFile=async p=>{const buf=await fs.readFile(p);return loader.parseAsync(buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength),"");};
const B=(root,n)=>{const x=root.getObjectByName(n.replaceAll(".",""));if(!x)throw Error("Nó desconhecido: "+n);return x;};
function layered(p,n,layers,m,seg=12){
 const v=[],ix=[];
 for(const [y,rx,rz,dx=0,dz=0,wave=0] of layers){
  for(let i=0;i<seg;i++){const a=i/seg*Math.PI*2;v.push(dx+rx*Math.sin(a),y+wave*Math.cos(2*a+.6),dz+rz*Math.cos(a))}
 }
 for(let j=0;j<layers.length-1;j++)for(let i=0;i<seg;i++){const a=j*seg+i,d=j*seg+(i+1)%seg,u=a+seg,w=d+seg;ix.push(a,d,u,d,w,u)}
 for(let i=1;i<seg-1;i++){ix.push(0,i,i+1);const a=(layers.length-1)*seg;ix.push(a,a+i+1,a+i)}
 const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(v,3));g.setIndex(ix);g.computeVertexNormals();return mesh(p,n,g,m)
}
function stroke(p,n,ps,m,rad=.008){
 return mesh(p,n,new T.TubeGeometry(new T.CatmullRomCurve3(ps.map(q=>new T.Vector3(...q))),Math.max(7,ps.length*3),rad,6,false),m);
}
function hexa(p,n,args,m,pos,spin=0){return mesh(p,n,new T.CylinderGeometry(...args,6),m,pos,[Math.PI/2,0,spin]);}
function attachFoot(root,bone,m,m2,wide=.079){
 root.updateMatrixWorld(true);const f=bone.getWorldPosition(new T.Vector3());const p=group(root,"Botina",[f.x,.060,f.z+.041]);
 root.updateMatrixWorld(true);bone.attach(p);
 ell(p,"Bico",[0,.016,.015],[wide,.065,.127],m,12);ell(p,"Sola",[0,-.038,.024],[wide+.006,.024,.132],m2,10);return p
}
function clean(clip,root,name,durationScale=1){
 const c=clip.clone();c.name=name;c.duration*=durationScale;
 c.tracks=c.tracks.filter(t=>!t.name.startsWith("root.")&&root.getObjectByName(t.name.split(".")[0]));
 if(durationScale!==1)c.tracks.forEach(t=>t.scale(durationScale));return c
}
function newClip(r, i, clip, name, s=1){return clean(banks[i].animations.find(a=>a.name===clip),r,name,s);}
const clipsFrom=(root,g,names)=>Object.entries(names).map(([name,old])=>clean(g.animations.find(x=>x.name===old),root,name));
const models=[];
function addVariant(meta,scene,clips){scene.name=meta.id;models.push({...meta,scene,clips});}
if(!cityOnly){
 const g=await fromFile(path.join(repo,"assets/monsters/kobold.glb")),r=g.scene;
 // Preserve copper snout, horns, paw stance, tail tracks and right-hand spear.
 const h=B(r,"head"),c=B(r,"chest"),hip=B(r,"hips");
 const helm=group(h,"Capacete_do_Guardiao",[0,.175,-.010]);
 layered(helm,"Capacete segmentado",[[0,.157,.108,0,-.022],[.055,.154,.125,0,-.014],[.122,.098,.080,0,-.028],[.141,.028,.044,0,-.022]],steelGray,11);
 stroke(helm,"Quina frontal",[[-.12,.019,.072],[-.064,.008,.110],[0,.002,.115],[.064,.008,.110],[.12,.019,.072]],copper,.011);
 box(helm,"Placa nasal",[0,-.026,.118],[.024,.081,.016],bright,[.16,0,0]);
 for(const d of [-1,1]){
   prism(helm,"Protetor da face",[[d*.106,.048],[d*.148,.063],[d*.162,-.012],[d*.151,-.084],[d*.093,-.052]],.025,steelDark,[0,0,.078]);
   ell(helm,"Rebite da face",[d*.126,-.014,.106],[.013,.013,.009],goldHi,8);
 }
 const crest=group(helm,"Penacho de vigia",[0,.114,-.033],[.03,0,.04]);
 prism(crest,"Penacho azul",[[-.040,-.014],[-.078,.103],[-.020,.163],[.020,.105],[.073,.145],[.051,-.021]],.026,clothBlue,[.013,0,0],[0,0,.06]);
 for(const d of [-1,1]){
   ell(c,"Ombreira de cobre",[d*.164,.110,.016],[.105,.059,.113],copper,10,[0,0,d*.31]);
   for(let i=0;i<3;i++)ell(c,"Rebite de brigantina",[d*(.055+i*.051),.055,.177-i*.006],[.011,.011,.010],goldHi,8)
 }
 prism(hip,"Tabardo azul do Selo", [[-.108,.040],[.112,.045],[.106,-.155],[.051,-.196],[-.102,-.146]],.022,clothBlue,[0,.120,.182]);
 prism(hip,"Selo no tabardo",[[0,.032],[.043,-.017],[0,-.075],[-.043,-.017]],.006,copper,[0,.086,.207]);
 const spear=r.getObjectByName("Lanca_de_Silex");
 if(spear){
  tube(spear,"Aro de vigia",[0,0,.25],[0,0,.36],.025,.024,copper,8);
  prism(spear,"Flâmula do Guardião",[[0,0],[.19,.028],[.156,-.042],[.198,-.089],[0,-.083]],.010,clothBlue,[0,0,.408],[1.30,0,0]);
 }
 addVariant({id:"guardiao-kobold",name:"Guardião Kobold",chapter:3,size:"small",footprint:"1×1",footprintCells:1,targetHeight:.86,elevation:0,impactCueMs:640,srdReference:"Kobold, 1st-Level Warrior (porte Small); variante visual, sem novo bloco de regras",original:"assets/monsters/kobold.glb",notes:"Elmo segmentado de vigia, penacho azul, tabardo do selo e lança de sílex com flâmula. Estocada da família preservada."}, r,clipsFrom(r,g,{Idle:"Idle_A",Walk:"Walking_A",Attack:"Spear_Thrust",Hit:"Hit_A",Death:"Death_A"}));
}
if(!cityOnly){
 const g=await fromFile(path.join(repo,"assets/monsters/orc-guerreiro.glb")),r=g.scene,c=B(r,"chest"),h=B(r,"head"),hip=B(r,"hips");
 // Add a second shoulder and a broad segmented hauberk, without replacing the known axe or grip.
 ell(c,"Corselete escuro",[0,.052,.153],[.277,.176,.091],steelDark,13);
 for(let i=0;i<4;i++){
  const y=.119-i*.049,w=.236-i*.017;
  prism(c,"Placa sobreposta", [[-w,.044],[w,.044],[w*.93,-.040],[0,-.064],[-w*.93,-.040]],.035,i%2?steelDark:steelGray,[0,y,.214-i*.008]);
  for(const d of [-1,1])ell(c,"Rebite da armadura",[d*w*.76,y+.002,.262-i*.008],[.014,.014,.009],bronze,8);
 }
 for(const d of [-1,1]){
  const arm=B(r,"upperarm."+(d===1?"r":"l"));
  ell(arm,"Ombreira quadrada",[0,.019,-.030],[.191,.116,.149],steelDark,11);
  ell(arm,"Cimeira da ombreira",[0,.040,-.074],[.178,.079,.121],steelGray,10);
  for(let i=0;i<3;i++)tube(arm,"Cravo da ombreira",[i*.064-.064,.053,-.145],[i*.094-.094,.035,-.210],.021,.003,bright,7);
 }
 const back=group(c,"Cape_Sway",[0,.128,-.198]);
 layered(back,"Meia-capa do Capitão",[[-.566,.194,.019,-.042,-.11,.06],[-.394,.226,.028,-.025,-.083],[-.168,.248,.040,0,-.031],[0,.240,.043]],burgundy,14);
 for(const d of [-1,1])stroke(back,"Borda cozida",[[d*.227,-.023,-.010],[d*.222,-.315,-.073],[d*.17-.04,-.54,-.105]],bronze,.011);
 prism(hip,"Bandeira rasgada", [[-.145,.072],[.127,.068],[.134,-.158],[.047,-.133],[.03,-.201],[-.068,-.146],[-.138,-.16]],.021,burgundy,[0,.13,.218]);
 const band=group(h,"Meio-elmo do Capitão",[0,.185,-.016]);
 layered(band,"Faixa com três cristas",[[0,.178,.143],[.044,.178,.141],[.081,.152,.127]],steelDark,13);
 for(let i=-1;i<=1;i++)tube(band,"Cravo de comando",[i*.094,.059,.079],[i*.159,.158,.075],.030,.002,bronze,7);
 prism(c,"Insígnia de Capitão",[[-.07,.042],[0,.006],[.07,.042],[.065,-.008],[0,-.058],[-.065,-.006]],.013,goldHi,[0,.109,.259]);
 const clips=clipsFrom(r,g,{Idle:"Idle_A",Walk:"Walking_A",Attack:"Axe_Heavy_Chop",Hit:"Hit_A",Death:"Death_A"});
 for(const a of clips){
  const k=a.name==="Attack"?.28:a.name==="Walk"?.18:.06;
  a.tracks.push(rotation(back.name,[0,a.duration*.33,a.duration*.66,a.duration],[[0,0,0],[k,-k*.26,.05],[-k*.23,.06,-.03],[0,0,0]]));
 }
 addVariant({id:"capitao-orc",name:"Capitão Orc",chapter:5,size:"medium",footprint:"1×1",footprintCells:1,targetHeight:1.13,elevation:0,impactCueMs:840,srdReference:"Orc, 1st-Level Warrior (porte Medium); variante visual, sem ficha de capitão criada",original:"assets/monsters/orc-guerreiro.glb",notes:"Corselete de placas, ombreiras reforçadas, meia-capa carmim e cravos de comando. Mantém a machadada pesada reconhecível."},r,clips);
}
function rotation(name,times,v){return new T.QuaternionKeyframeTrack(name+".quaternion",times,v.flatMap(e=>new T.Quaternion().setFromEuler(new T.Euler(...e)).toArray()));}
async function fromKnight(){
 const g=await rig("KayKit_Adventurers_2.0_FREE/Characters/gltf/Knight.glb");
 const root=g.scene; const med=root.getObjectByName("Rig_Medium");
 if(!med)throw Error("Rig_Medium não encontrado");for(const child of [...med.children])if(child.name!=="root")child.removeFromParent();return root;
}
function bakeLocalAim(root,clip, targets){
 const mix=new T.AnimationMixer(root),act=mix.clipAction(clip).setLoop(T.LoopOnce,1);act.clampWhenFinished=true;act.play();
 const out=targets.map(({name})=>({node:B(root,name),frames:[]})); const times=[];
 for(let k=0;k<=30;k++){const p=k/30,t=p*clip.duration;times.push(t);mix.setTime(t); root.updateMatrixWorld(true);
  for(let j=0;j<out.length;j++){
   const {node,frames}=out[j],target=targets[j];const old=node.getWorldQuaternion(new T.Quaternion());
   const axis=Y.clone().applyQuaternion(old);const next=new T.Quaternion().setFromUnitVectors(axis,new T.Vector3(...target.vec(p)).normalize()).multiply(old);
   next.slerp(old,1-target.weight(p));node.quaternion.copy(node.parent.getWorldQuaternion(new T.Quaternion()).invert().multiply(next));node.updateMatrixWorld(true);
   frames.push(...node.quaternion.toArray());
  }
 }
 mix.stopAllAction();const keys=out.map(x=>x.node.name+".quaternion");clip.tracks=clip.tracks.filter(x=>!keys.includes(x.name));
 out.forEach((x,i)=>clip.tracks.push(new T.QuaternionKeyframeTrack(keys[i],times,x.frames)));
}
{
 const r=await fromKnight(),h=group(B(r,"head"),"Mascara"),c=B(r,"chest"),s=B(r,"spine"),p=B(r,"hips");
 const gray=M("Pele sob cinza",0x90a674), shade=M("Sombra musgo",0x50604d), scar=M("Pele sombreada",0x9fab96), hcloth=M("Casaco de sacristia",0x256461), drab=M("Calça marrom",0x45454b), bland=M("Linho apagado",0x9b9270);
 const ghostEye=M("Olho de âmbar",0xffdc74,0,{emissive:0xff9f21,emissiveIntensity:.68});
 ell(p,"Calças",[0,.112,.003],[.203,.160,.149],drab,13);
 ell(s,"Barriga de pano",[0,.106,.013],[.202,.190,.152],hcloth,12);
 ell(c,"Casaco irregular",[0,.047,.015],[.215,.157,.156],hcloth,13);
 prism(c,"Linho sob os rasgos",[[-.119,.123],[-.014,.149],[.046,.104],[.12,.12],[.096,-.031],[.053,-.064],[.04,-.126],[-.043,-.071],[-.106,-.083]],.026,bland,[0,0,.154]);
 stroke(c,"Costura do casaco",[[-.143,.112,.155],[-.121,.054,.177],[-.086,-.046,.179],[-.059,-.124,.155]],ink,.011);
 ell(p,"Cinto torto",[0,.174,.023],[.212,.041,.144],leather,12,[0,0,-.12]);
 box(p,"Fivela oxidada",[-.065,.166,.176],[.073,.051,.017],steelGray,[.10,0,.15]);
 h.scale.setScalar(1.34);
 ell(h,"Face humana",[0,.093,.034],[.135,.147,.124],gray,15,[0,0,.08]);
 ell(h,"Mandíbula",[.009,.013,.093],[.096,.077,.089],shade,12,[0,0,.11]);
 ell(h,"Nariz",[.002,.072,.149],[.035,.048,.049],scar,9,[.16,0,.07]);
 ell(h,"Cabelo em tufos",[.014,.187,-.028],[.138,.076,.102],ink,12,[0,0,-.1]);
 for(const d of [-1,1]){
  ell(h,"Órbita baixa",[d*.06,.111,.129],[.045,.035,.024],ink,10);
  ell(h,"Olho de âmbar",[d*.058,.108,.151],[.022,d>0?.019:.011,.013],ghostEye,10);
  tube(h,"Sobrancelha arqueada",[d*.030,.129,.144],[d*.103,.145,.126],.017,.023,shade,8);
  ell(h,"Orelha",[d*.133,.079,.025],[.032,.049,.032],shade,8);
 }
 ell(h,"Boca caída",[.012,.022,.17],[.071,.028,.015],ink,10,[0,0,-.22]);
 for(const x of [-.037,-.014,.036,.055])box(h,"Dente quebrado",[x,.04-x*.25,.182],[.016,.019,.009],ivory,[0,0,-.24]);
 ell(h,"Topete",[-.029,.203,.036],[.119,.046,.094],soot,10,[0,0,.12]);
 for(const [x,y] of [[-.115,.082],[-.088,.132],[-.057,.151],[.092,.164]])
  tube(h,"Mecha",[x,.204,.065],[x-.018,y,.123-Math.abs(x)*.26],.039,.003,soot,6);
 stroke(h,"Cicatriz",[[.026,.213,.103],[.05,.184,.129],[.086,.152,.122]],ox,.007);
 for(let i=0;i<2;i++)tube(h,"Ponto",[.026+i*.022,.184-i*.021,.133],[.055+i*.022,.2-i*.021,.126],.005,.005,bland,6);
 layered(p,"Bainha rota",[[.015,.228,.169,0,0,.048],[.16,.202,.153],[.21,.18,.137]],hcloth);
 layered(p,"Correia",[[.137,.217,.17,0,0,.016],[.202,.218,.17,0,0,.016]],ox);
 box(p,"Fecho",[-.065,.167,.19],[.082,.058,.022],bronze,[0,0,.12]);
 ell(c,"Gola",[0,.143,.01],[.21,.079,.182],wine,11,[0,0,.11]);
 prism(c,"Lenço",[[-.135,.142],[.115,.118],[-.076,-.014]],.018,wine,[0,0,.182]);
 for(let i=0;i<3;i++)box(c,"Remendo",[-.108+.014*i,.049-.034*i,.189],[.054,.01,.009],wraps,[0,0,.37]);
 for(const [i,side] of ["r","l"].entries()){
  const arm=B(r,"upperarm."+side), fore=B(r,"lowerarm."+side), hand=B(r,"hand."+side);
  ell(arm,"Ombro",[0,.018,0],[.104,.108,.102],i?leather:hcloth,10);
  tube(arm,"Manga rasgada",[0,-.020,0],[0,.25,0],.090,.074,hcloth,10);
  tube(fore,"Antebraço coberto",[0,-.012,0],[0,i===0?.175:.236,0],.072,.059,hcloth,10);
  tube(fore,"Braço cinza",[0,.108,0],[0,.275,0],.053,.044,gray,9);
  for(let j=0;j<3;j++)tube(fore,"Atadura frouxa",[0,.121+j*.024,0],[0,.136+j*.024,0],.059,.057,bland,9);
  tube(B(r,"wrist."+side),"Pulso",[0,-.036,0],[0,.094,0],.062,.049,gray);
  ell(hand,"Punho opaco",[0,.065,-.022],[.08,.098,.069],shade,12);
  for(let j=0;j<3;j++)tube(hand,"Dedo",[-.029+j*.027,.078,-.031],[-.031+j*.030,.125,-.078],.017,.009,gray,7);
  tube(B(r,"upperleg."+side),"Calça gasta",[0,-.02,0],[0,.261,0],.102,.076,drab,11);
  tube(B(r,"lowerleg."+side),"Calça desfiada",[0,-.03,0],[0,.175,0],.075,.070,drab,10);
  tube(B(r,"lowerleg."+side),"Cano da bota",[0,.118,0],[0,.261,0],.085,.071,leather);
  tube(B(r,"lowerleg."+side),"Vira",[0,.116,0],[0,.163,0],.092,.092,i?bland:ox);
  attachFoot(r,B(r,"foot."+side),leather,ink,.099);
 }
 const idle=newClip(r,0,"Idle_B","Idle",1.45),walk=newClip(r,1,"Walking_A","Walk",1.50);
 const atk=newClip(r,2,"Melee_Unarmed_Attack_Punch_A","Attack",1.75);
 for(const a of [idle,walk])bakeLocalAim(r,a,["r","l"].flatMap((d,i)=>[
  {name:"upperarm."+d,vec:t=>[(i?1:-1)*.23,-.50, .84+(a===walk? .18*Math.sin(t*2*Math.PI+i*Math.PI):0)],weight:()=>.75},
  {name:"lowerarm."+d,vec:t=>[(i?1:-1)*.19,-.18,.92+(a===walk?.14*Math.cos(t*2*Math.PI):0)],weight:()=>.81}
 ]));
 // Two-step attack: committed shoulder movement rather than instant correction.
 const clips=[idle,walk,atk,newClip(r,0,"Hit_A","Hit",1.15),newClip(r,0,"Death_A","Death",1.32)];
 addVariant({id:"zumbi-humano",name:"Zumbi Humano",chapter:10,size:"medium",footprint:"1×1",footprintCells:1,targetHeight:.94,elevation:0,impactCueMs:0,srdReference:"Human Commoner Zombie, Medium",notes:"Roupas de sacristia em farrapos, pele acinzentada, olhos de âmbar e braços estendidos. Passada lenta e pancada de mão; sem gore."},r,clips);
}
{
 const r=await fromKnight(), h=group(B(r,"head"),"Mascara"),c=B(r,"chest"),s=B(r,"spine"),p=B(r,"hips");
 const hood=M("Manto arroxeado",0x443579,.06,{transparent:true,opacity:.91});
 const fold=M("Forro espectral",0x211846,0,{transparent:true,opacity:.86,emissive:0x142e3c,emissiveIntensity:.45});
 const voidFace=M("Rosto de sombra",0x1c2436,0,{roughness:.94});
 const mist=M("Névoa do sino",0x37b4d9,0,{transparent:true,opacity:.43,depthWrite:false,emissive:0x24434b,emissiveIntensity:.65,side:T.DoubleSide});
 const lightMist=M("Bordas fantasma",0x69eef4,0,{transparent:true,opacity:.70,depthWrite:false,emissive:0x496e6f,emissiveIntensity:.6});
 const eye=M("Vigília espectral",0xc5ffff,0,{emissive:0x85e2e9,emissiveIntensity:1.6});
 layered(c,"Manto costurado",[[-.285,.154,.112,0,-.022,.025],[-.167,.173,.124,0,-.013],[-.027,.226,.142,0,.001],[.107,.246,.141,0,-.012],[.177,.207,.112,0,-.019]],hood,15);
 layered(s,"Forro que une as dobras",[[-.126,.173,.103,0,-.010],[.008,.203,.121],[.199,.209,.122]],fold,12);
 for(const d of [-1,1])stroke(c,"Dobra ondulada",[[d*.050,.125,.134],[d*.115,-.013,.137],[d*.099,-.124,.121],[d*.058,-.250,.108]],mist,.012);

 h.scale.setScalar(1.23);
 const trim=M("Orla lunar",0x498cb2,.28,{emissive:0x126582,emissiveIntensity:.55});
 layered(c,"Pelerine",[[-.02,.336,.18,0,-.018,.045],[.119,.303,.181],[.178,.19,.139]],fold);
 layered(c,"Debrum",[[-.026,.342,.187,0,-.018,.045],[.005,.343,.19,0,-.018,.045]],trim);
 for(const d of [-1,1]){
  stroke(c,"Estola",[[d*.156,.14,.162],[d*.056,.035,.209],[d*.124,-.113,.159],[d*.074,-.249,.134]],trim,.021);
  tube(c,"Gola erguida",[d*.19,.063,-.06],[d*.3,.329,-.189],.119,.006,hood,6);
 }
 hexa(c,"Broche",[.08,.08,.039],trim,[0,.033,.211]);
 ell(c,"Chama aprisionada",[0,.035,.232],[.036,.061,.028],eye,6);
 ell(h,"Rosto apagado",[0,.111,.035],[.112,.146,.105],voidFace,14);
 const cap=group(h,"Capuz sem rosto",[0,.069,-.009],[-.04,0,.07]);
 layered(cap,"Capuz cônico",[[0,.140,.120,0,-.033],[.064,.167,.145,0,-.040],[.176,.145,.135,0,-.046],[.264,.068,.088,.015,-.053],[.312,.014,.024,.035,-.078]],hood,14);
 ell(h,"Sombra à frente",[0,.093,.094],[.103,.122,.072],voidFace,14);
 stroke(h,"Abertura do capuz",[[-.109,-.018,.087],[-.146,.089,.11],[-.105,.192,.149],[0,.237,.147],[.104,.186,.151],[.144,.084,.103],[.103,-.025,.088]],lightMist,.014);
 for(const d of [-1,1]){
  ell(h,"Pavio de luz",[d*.043,.116,.160],[.034,.015,.013],eye,10,[0,0,d*.22]);
  ell(h,"Vinco do capuz",[d*.140,.130,.039],[.041,.090,.076],fold,11);
 }
 const shroud=group(p,"Shroud_Tail",[0,.137,.013]);
 layered(shroud,"Manto que vira névoa",[[-.519,.034,.028,.026,-.119],[-.433,.096,.076,-.031,-.109,.048],[-.286,.161,.109,-.047,-.055,.042],[-.104,.172,.125,-.011,-.008],[.113,.169,.11,0,-.022]],hood,14);
 layered(shroud,"Cauda contínua",[[-.708,.008,.009,.132,-.29],[-.57,.09,.083,.032,-.19],[-.37,.168,.141,-.035,-.08],[-.16,.211,.144],[.12,.178,.13]],fold);
 for(const d of [-1,1])stroke(shroud,"Fio lunar",[[d*.122,.048,.112],[d*.158,-.169,.115],[d*.087-.035,-.364,.052],[.048,-.58,-.126]],lightMist,.012);
 const wisps=[];
 for(let i=0;i<4;i++){
  const d=i%2?1:-1,edge=group(shroud,"Wisp_"+i,[d*(.093+.019*i),-.145-.039*i,-.042-i*.018]);
  layered(edge,"Rastro enevoado",[[-.31-i*.037,.003,.006,.13,-.32],[-.201,.041,.024,d*.057,-.19,.024],[-.098,.066,.052,d*.032,-.09], [.004,.038,.057]],mist,10);
  wisps.push(edge);
 }
 for(const [i,side] of ["r","l"].entries()){
  const arm=B(r,"upperarm."+side), fore=B(r,"lowerarm."+side), hand=B(r,"hand."+side);
  tube(arm,"Manga de tecido velho",[0,-.027,0],[0,.258,0],.103,.080,hood,12);
  tube(fore,"Punho suspenso",[0,-.04,0],[0,.242,0],.075,.089,fold,11);
  tube(fore,"Boca da manga",[0,.172,0],[0,.291,0],.089,.127,hood);
  tube(fore,"Punho lunar",[0,.256,0],[0,.291,0],.126,.133,trim);
  tube(B(r,"wrist."+side),"Pulso de névoa",[0,-.01,0],[0,.101,0],.05,.04,lightMist);
  ell(hand,"Contorno da mão",[0,.061,-.025],[.063,.076,.047],lightMist,11);
  for(let j=0;j<3;j++)tube(hand,"Fio dos dedos",[-.032+j*.028,.073,-.029],[-.061+j*.059,.195,-.066],.02,.004,eye,7)
 }
 const idle=newClip(r,0,"Idle_B","Idle",1.9),walk=newClip(r,0,"Idle_B","Walk",1.45);
 const atk=newClip(r,2,"Melee_Unarmed_Attack_Punch_A","Attack",1.54);
 const clips=[idle,walk,atk,newClip(r,0,"Hit_A","Hit",1.16),newClip(r,0,"Death_A","Death",1.44)];
 for(const a of [idle,walk])bakeLocalAim(r,a,["r","l"].flatMap((d,i)=>[
  {name:"upperarm."+d,vec:t=>[(i?1:-1)*.65,-.39,.61+(a===walk?.15*Math.sin(t*2*Math.PI+i*Math.PI):0)],weight:()=>.68},
  {name:"lowerarm."+d,vec:t=>[(i?1:-1)*.30,-.12,.87],weight:()=>.66}
 ]));
 for(const a of clips){
  const ts=[0,a.duration*.33,a.duration*.67,a.duration],w=a.name==="Walk"?.40:.21;
  a.tracks.push(rotation(shroud.name,ts,[[0,0,0],[w,.17,.11],[-w*.42,-.04,-.10],[0,0,0]]));
  wisps.forEach((n,i)=>a.tracks.push(rotation(n.name,ts,[[0,0,0],[w*.8,i%2?.22:-.22,.18],[-w*.42,.06,-.16],[0,0,0]])));
  if(a.name!=="Death"){
   a.tracks.push(new T.VectorKeyframeTrack("Hover_Shell.position",ts,[0,0,0,0,.088,0,0,.021,0,0,0,0]));
  }
 }
 const shell=new T.Group();const hover=new T.Group();hover.name="Hover_Shell";shell.add(hover);hover.add(r); // Local vertical breathing, no board displacement.
 addVariant({id:"espectro",name:"Espectro",chapter:10,size:"medium",footprint:"1×1",footprintCells:1,targetHeight:1.00,elevation:.22,impactCueMs:0,srdReference:"Spectre (SRD), Medium, incorporeal, fly 80 ft. (perfect)",notes:"Capuz com rosto em sombra e olhos de luz fria, manto irregular, pequenas faixas translúcidas e movimento suspenso. Ataque de toque incorpóreo. Elevação visual de .22 u, base no chão."},shell,clips);
}
function evaluateCue(scene,clip,boneName){
 const a=new T.AnimationMixer(scene);const act=a.clipAction(clip).setLoop(T.LoopOnce,1);act.clampWhenFinished=true;act.play();
 const n=B(scene,boneName),hip=B(scene,"hips");let best={z:-Infinity,ms:0};
 for(let f=0;f<=70;f++){const s=clip.duration*f/70;a.setTime(s);scene.updateMatrixWorld(true);const dz=n.getWorldPosition(new T.Vector3()).z-hip.getWorldPosition(new T.Vector3()).z;if(dz>best.z){best={z:dz,ms:Math.round(s*1000)}}}a.stopAllAction();return best.ms;
}
function ext(root){const b=new T.Box3().setFromObject(root,true);return b.getSize(new T.Vector3()).toArray().map(x=>+x.toFixed(3));}
function finishDeathOnGround(root, clips, {targetHeight,elevation}) {
 const death=clips.find(c=>c.name==="Death"), idle=clips.find(c=>c.name==="Idle");
 const mixer=new T.AnimationMixer(root);
 const rest=mixer.clipAction(idle).play();mixer.update(.003);
 const reference=new T.Box3().setFromObject(root,true),minY=reference.min.y;
 const scale=targetHeight/reference.getSize(new T.Vector3()).y;
 rest.stop();
 const action=mixer.clipAction(death).setLoop(T.LoopOnce,1);action.clampWhenFinished=true;action.play();
 const ground=new T.Group();ground.name="Ground_Contact";ground.add(root);
 const exportRoot=new T.Group();exportRoot.name=root.name;root.name+="_Skeleton";exportRoot.add(ground);
 const times=[],v=[];
 for(let frame=0;frame<=48;frame++){
   const p=frame/48,t=death.duration*p;times.push(t);mixer.setTime(t);
   const naturalBottom=(new T.Box3().setFromObject(root,true).min.y-minY)*scale+elevation;
   const floor=elevation*(1-T.MathUtils.smoothstep(p,.08,.78));
   // Correct only penetration for walking creatures; flyers settle to the floor.
   const correction=elevation?(floor-naturalBottom):Math.max(0,-naturalBottom);
   v.push(0,correction/scale,0);
 }
 action.stop();
 death.tracks.push(new T.VectorKeyframeTrack("Ground_Contact.position",times,v));
 return exportRoot;
}
const manifest=[];
for(const {scene:rawScene,clips,...meta} of models){
 const scene=finishDeathOnGround(rawScene,clips,meta);
 if(!meta.impactCueMs)meta.impactCueMs=evaluateCue(scene,clips.find(a=>a.name==="Attack"),"handslot.r");
 const mix=new T.AnimationMixer(scene);mix.clipAction(clips.find(c=>c.name==="Idle")).play();mix.update(.003);
 // The GLBs open in guard pose and have no root translation. Each clip remains editable.
 scene.updateMatrixWorld(true);
 const bounds=ext(scene), raw=await new GLTFExporter().parseAsync(scene,{binary:true,animations:clips,trs:true});
 const leaf=meta.id+".glb";await fs.writeFile(path.join(outDir,leaf),new Uint8Array(raw));
 manifest.push({...meta,file:"glbs/"+leaf,bytes:raw.byteLength,bounds,walkTimeScale:1,clips:Object.fromEntries(clips.map(c=>[c.name,{durationMs:Math.round(c.duration*1000),tracks:c.tracks.length}]))});
 console.log(meta.name,raw.byteLength,"cue", meta.impactCueMs, bounds);
}
if(cityOnly){
 const file=path.join(outDir,"../batch3-manifest.json"), sums=path.join(outDir,"../SHA256SUMS");
 const previous=JSON.parse(await fs.readFile(file,"utf8"));
 let hashes=await fs.readFile(sums,"utf8");
 for(const m of manifest){
  const leaf=path.basename(m.file), bytes=await fs.readFile(path.join(outDir,leaf));
  const row=previous.models.find(x=>x.id===m.id);
  if(!row || row.impactCueMs!==m.impactCueMs)throw Error("Confira o impacto de "+m.id);
  Object.assign(row,m);
  hashes=hashes.split("\n").map(x=>x.endsWith("  "+m.file)?createHash("sha256").update(bytes).digest("hex")+"  "+m.file:x).join("\n");
  await fs.writeFile(path.join(assets,"tokens/monsters",leaf),bytes);
 }
 await fs.writeFile(file,JSON.stringify(previous,null,2)+"\n");
 await fs.writeFile(sums,hashes);
}else await fs.writeFile(path.join(outDir,"../batch3-manifest.json"),JSON.stringify({version:1,lot:3,title:"Valdória · Guardiões e assombrações",scale:"1 casa = 1 unidade",source:"KayKit Adventurers 2.0, KayKit Character Animations 1.1 (CC0) e variantes do acervo DVinte",models:manifest},null,2)+"\n");
