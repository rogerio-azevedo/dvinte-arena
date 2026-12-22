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
const block=(p,n,v,s,m)=>mesh(p,n,new T.BoxGeometry(...s),m,v);
function rod(p,n,a,b,ra,rb,m,sides=8){
 const d=V(b).sub(V(a));const o=mesh(p,n,new T.CylinderGeometry(rb,ra,d.length(),sides),m,V(a).addScaledVector(d,.5).toArray());
 o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.normalize());return o;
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
const source=resolve(rootDir,'source','kaykit');
const original=JSON.parse(await fs.readFile(resolve(source,'crate_A_big.gltf'),'utf8'));
const raw=await fs.readFile(resolve(source,'crate_A_big.bin'));
const tex=await fs.readFile(resolve(source,'hexagons_medieval.png'));
const sourcePos=original.accessors[0], sourceMin=sourcePos.min,sourceMax=sourcePos.max;
const theta=.1,S=.86/((sourceMax[0]-sourceMin[0])*(Math.cos(theta)+Math.sin(theta)));
const cut=.165881*S, rear=sourceMin[2]*S;
const B=(sourceMax[0]-sourceMin[0])*S;
const shellMat=mat('CrateKayKitTexture',0xffffff,{metalness:0,roughness:.5,flatShading:false});
const woodInside=mat("Tábuas do verso, madeira escura",0x77432a), woodTrim=mat("Reforço do verso",0x8a5633);
const mouthDark=mat('Sombra da boca',0x311d32), gums=mat('Gengiva de ameixa',0x674044), teeth=mat('Marfim desenhado',0xe8d5a0), pink=mat('Língua rosa',0xb45c84,{roughness:.52}),
 tongueShade=mat('Canal da língua',0x8b4668,{roughness:.67}), lip=mat('Lábio fosco',0x86504c),
 tentColor=mat('Pele violeta',0x5b485c), tentShade=mat('Sombra dos pés',0x3b3546),
 tentLight=mat('Almofadas de polvo',0x826176), iris=mat('Olhos dourados',0xffc973,{emissive:0x974f23,emissiveIntensity:.55}),
 pupil=mat('Pupila escura',0x211826), specular=mat('Brilho dos olhos',0xfff1e0,{emissive:0x846d51,emissiveIntensity:.32});
const round=(value,p=4)=>Number(value.toFixed(p));
const v0=i=>{
 const r=(j,k)=>raw.readFloatLE(original.bufferViews[j].byteOffset+4*(i*(j===1?2:3)+k));
 return { p:[r(0,0)*S,(r(0,1)-sourceMin[1])*S,r(0,2)*S],t:[r(1,0),r(1,1)],n:[r(2,0),r(2,1),r(2,2)] };
};
const interpolate=(a,b,t)=>Object.fromEntries(['p','t','n'].map(k=>[k,a[k].map((x,i)=>T.MathUtils.lerp(x,b[k][i],t))]));
const areas={original:0,base:0,lid:0};
const area=(a,b,c)=>V(b.p).sub(V(a.p)).cross(V(c.p).sub(V(a.p))).length()/2;
function clipPolygon(pol,top){
 const keep=v=>top?v.p[1]>=cut-1e-8:v.p[1]<=cut+1e-8;
 const result=[];
 for(let i=0;i<pol.length;i++){
  const a=pol[i],p=pol[(i+pol.length-1)%pol.length];
  if(keep(a)!==keep(p))result.push(interpolate(p,a,(cut-p.p[1])/(a.p[1]-p.p[1])));
  if(keep(a))result.push(a);
 }
 return result;
}
const triangles={base:[],lid:[],original:[]};
const off=original.bufferViews[3].byteOffset;
for(let i=0;i<original.accessors[3].count;i+=3){
 const pol=[0,1,2].map(k=>v0(raw.readUInt16LE(off+2*(i+k))));
 triangles.original.push(...pol);areas.original+=area(...pol);
 for(const kind of ['base','lid']){
  const clip=clipPolygon(pol,kind==='lid');
  for(let k=1;k+1<clip.length;k++){
   const [a,b,c]=[clip[0],clip[k],clip[k+1]];const v=area(a,b,c);
   if(v>1e-10){triangles[kind].push(a,b,c);areas[kind]+=v;}
  }
 }
}
function sourcedGeometry(kind){
 const shifted=kind==='lid';
 const g=new T.BufferGeometry(), arr=triangles[kind];
 const ps=[],uv=[],ns=[];
 for(const v of arr){ps.push(v.p[0],v.p[1]-(shifted?cut:0),v.p[2]-(shifted?rear:0));uv.push(...v.t);ns.push(...V(v.n).normalize().toArray());}
 g.setAttribute('position',new T.Float32BufferAttribute(ps,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setAttribute('normal',new T.Float32BufferAttribute(ns,3));
 return g;
}
const mag=(data)=>Buffer.from(data);
const align4=n=>(n+3)&~3;
function unpack(buf){
 const n=buf.readUInt32LE(12), d=JSON.parse(buf.subarray(20,20+n));const p=20+n;
 return {d, bin:buf.subarray(p+8,p+8+buf.readUInt32LE(p))};
}
function pack(d,bin){
 const raw=mag(JSON.stringify(d)), json=Buffer.alloc(align4(raw.length),0x20);raw.copy(json);
 const binP=Buffer.alloc(align4(bin.byteLength));bin.copy(binP);
 const out=Buffer.alloc(28+json.length+binP.length);out.writeUInt32LE(0x46546c67,0);out.writeUInt32LE(2,4);out.writeUInt32LE(out.length,8);out.writeUInt32LE(json.length,12);out.writeUInt32LE(0x4e4f534a,16);json.copy(out,20);
 const i=20+json.length;out.writeUInt32LE(binP.length,i);out.writeUInt32LE(0x004e4942,i+4);binP.copy(out,i+8);return out;
}
function injectKayTexture(glb){
 const {d,bin}=unpack(mag(glb)),index=d.bufferViews.length, offset=align4(bin.length);
 const withImage=Buffer.alloc(offset+tex.length);bin.copy(withImage);tex.copy(withImage,offset);
 d.bufferViews.push({buffer:0,byteOffset:offset,byteLength:tex.length});
 d.buffers[0].byteLength=withImage.length;
 d.images=[{name:"hexagons_medieval",mimeType:"image/png",bufferView:index}];
 d.samplers=original.samplers;
 d.textures=original.textures;
 const found=d.materials.find(m=>m.name===shellMat.name);
 found.pbrMetallicRoughness=structuredClone(original.materials[0].pbrMetallicRoughness);
 return pack(d,withImage);
}
function tooth(parent,name,base,dir,size){
 const a=V(base);const d=V(dir).normalize();const mid=a.clone().addScaledVector(d,size*.70);const tip=a.clone().addScaledVector(d,size).add(new T.Vector3(.014,d.y<0?0:-.006,.022));
 rod(parent,name,a.toArray(),mid.toArray(),size*.34,size*.15,teeth,6);
 rod(parent,name,mid.toArray(),tip.toArray(),size*.15,.001,teeth,6);
}
function ovalTongue(length,width,m){
 const g=new T.SphereGeometry(1,12,9),a=g.attributes.position;
 for(let i=0;i<a.count;i++){
   const x=a.getX(i),y=a.getY(i),q=(a.getZ(i)+1)/2;
   a.setXYZ(i,x*width*(1-.42*q),y*.042+Math.sin(Math.PI*q)*.030,q*length);
 }
 g.computeVertexNormals(); return new T.Mesh(g,m);
}
const scene=new T.Scene();scene.name='Mimico_Caixote_Valdoria';
const core=group(scene,'CrateCore');
mesh(core,'CaixoteKayKit_Base',sourcedGeometry('base'),shellMat);
const hinge=group(core,'CrateHinge',[0,cut,rear]);
mesh(hinge,'CaixoteKayKit_Tampa',sourcedGeometry('lid'),shellMat);
const cavity=group(core,'MouthInterior',[0,cut-.055,0]), lidFeatures=group(hinge,'MouthRoof',[0,-.03,.35]),
 lowerFangs=group(core,'LowerFangs',[0,cut-.023,.22]), upperFangs=group(hinge,'UpperFangs',[0,-.025,.65]);
const eyes=group(hinge,'RevealEyes',[0,-.040,.43]);
const tongue=group(core,'MimicTongue',[0,cut-.106,-.21]), tip=group(tongue,'MimicTongueTip',[0,0,.24]);
block(cavity,'Rebaixo escuro da boca',[0,-.086,0],[B*.80,.06,B*.77],mouthDark);
for(const s of [-1,1]){
  rod(cavity,'Lábio lateral',[s*.327,-.014,-.260],[s*.328,-.018,.274],.043,.044,lip,9);
  rod(cavity,'Revestimento lateral',[s*.305,-.095,-.241],[s*.31,-.091,.244],.05,.05,gums,9);
}
rod(cavity,'Gengiva frontal',[-.305,-.016,.302],[.302,-.015,.307],.057,.055,gums,9);
// Closed, all of this stays inside the opaque official exterior. When raised, fill its
// unseen underside so the mouth reads as a hinged wooden lid rather than detached strips.
block(lidFeatures,'Tábuas contínuas sob a tampa',[0,.006,.010],[B*.886,.046,B*.861],woodInside);
for(const x of [-.259,-.129,0,.131,.26]){
  block(lidFeatures,'Ripa sob a tampa',[x,-.019,.009],[.126,.018,.62],woodTrim);
}
block(lidFeatures,'Trava traseira interna',[0,-.019,-.313],[.647,.028,.066],woodInside);
ell(lidFeatures,'Palato sob a tampa',[0,-.025,.000],[B*.35,.030,B*.35],gums,12);
rod(upperFangs,'Fileira superior mortiça',[-.30,.015,.042],[.30,.015,.048],.041,.038,lip,9);
for(let i=0;i<7;i++){
 const x=(i-3)*.087,curve=Math.abs(i-3);
 tooth(upperFangs,'Presa da tampa '+i,[x,-.014,.050-.013*curve],[.10*(i-3),-1,.19],.105+(.023*Math.cos(i*1.9))+(curve===3?.028:0));
 tooth(lowerFangs,'Presa da caixa '+i,[x,-.018,.085-.010*curve],[-.06*(i-3),1,-.145],.082+(.022*Math.sin(i*2.4))+(curve===3?.014:0));
}
for(const s of [-1,1]){
 for(let k=0;k<4;k++){
   const z=-.198+.079*k;
   tooth(lowerFangs,'Presa inferior lateral',[s*(.308-.009*k),-.039,z-.225],[s*-.15,1,.06],.092+.017*Math.cos(k*1.4));
   tooth(upperFangs,'Presa lateral da tampa',[s*(.308-.01*k),-.025,z-.24],[s*-.13,-1,.02],.088+.015*Math.sin(k*1.88));
 }
 ell(eyes,'Pálpebra de ameixa',[s*.144,.007,.015],[.107,.063,.090],tentColor,12).rotation.y=s*.13;
 ell(eyes,'Olho de âmbar',[s*.146,-.044,.026],[.084,.043,.070],iris,13).rotation.y=s*.09;
 ell(eyes,'Pupila do mímico',[s*.134,-.075,.042],[.034,.015,.041],pupil,10).rotation.y=s*.23;
 ell(eyes,'Ponto de luz',[s*.128-.014,-.084,.054],[.014,.008,.015],specular,8);
 rod(eyes,'Sobrancelha esculpida',[s*.062,-.02,-.006],[s*.211,-.018,-.035],.021,.028,tentShade,7);
}
const tongueBody=ovalTongue(.40,.098,pink);tongueBody.name='Língua larga';tongue.add(tongueBody);
const tongueTip=ovalTongue(.32,.077,pink);tongueTip.name='Ponta arredondada';tip.add(tongueTip);
rod(tongue,'Canal da língua',[0,.047,.054],[0,.06,.277],.006,.004,tongueShade,6);
rod(tip,'Canal na ponta',[0,.054,.027],[0,.046,.235],.005,.002,tongueShade,6);
const pods=[];
for(const s of [-1,1])for(const z of [-1,1]){
 const label=(s<0?'L':'R')+(z<0?'B':'F'), pod=group(core,'MimicPod_'+label,[s*.238,.084,z*.208]);
 const ankle=group(pod,'PodAnkle_'+label,[s*.175,-.115,z*.070]);
 rod(pod,'Tentáculo curto',[0,0,0],[s*.122,-.047,z*.018],.081,.065,tentShade,8);
 rod(pod,'Curva da pata',[s*.122,-.044,z*.012],[s*.176,-.118,z*.065],.066,.053,tentColor,8);
 ell(ankle,'Almofada da pata',[s*.041,-.045,z*.044],[.122,.062,.091],tentColor,11);
 for(let i=0;i<3;i++)ell(ankle,'Ventosa',[s*.057+(i-1)*.041,-.080,z*.083],[.021,.012,.020],tentLight,8);
 pods.push({pod,ankle,s,z});
}
const all=[core,hinge,cavity,lidFeatures,lowerFangs,upperFangs,eyes,tongue,tip,...pods.flatMap(x=>[x.pod,x.ankle])];
function ctl(o,x){o.scale.setScalar(Math.max(.0001,x));}
function pose(mode,t){
 const p=TAU*t, a=mode==='Attack',reveal=mode==='Reveal',disguise=mode==='Disguise',walk=mode==='Walk';
 const hit=mode==='Hit'?Math.sin(Math.PI*t)**2:0;
 const death=mode==='Death'?env(t,[[0,0],[.11,.04],[.54,.79],[.80,1],[1,1]]):0;
 const manifest=reveal?env(t,[[0,0],[.29,0],[.47,.78],[.55,1],[.76,.95],[1,1]]):disguise?0:1;
 const fallExtra=reveal?env(t,[[0,0],[.39,0],[.53,.038],[.61,.106],[.73,0],[1,0]]):0;
 const push=a?env(t,[[0,0],[.25,-.09],[.42,.07],[.55,.241],[.65,.231],[.84,.029],[1,0]]):0;
 const coil=a?env(t,[[0,0],[.22,1],[.49,.14],[.68,.42],[1,0]]):0;
 const shake=reveal?env(t,[[0,0],[.12,.024],[.26,.05],[.35,.043],[.55,0],[1,0]])*Math.sin(p*3):0;
 const lidAngle=disguise?0:reveal?env(t,[[0,0],[.11,0],[.21,-.06],[.29,0],[.36,-.11],[.48,-1.23],[.64,-1.11],[.78,-.87],[1,-.88]]):
 a?env(t,[[0,-.88],[.22,-.58],[.41,-1.39],[.54,-.147],[.61,-.125],[.73,-.56],[1,-.88]]):-.88-(walk?.106:.049)*Math.sin(p)+.29*death-.27*hit;
 const stretch=disguise?0:(walk?.041:0)*Math.sin(p);
 core.position.set(shake,manifest*.146+fallExtra+manifest*(walk?.026*(.5-.5*Math.cos(2*p)):disguise||a||reveal?0:.013*Math.sin(p))-.073*hit-.095*death,push-.076*hit);
 core.scale.set(1+.051*coil+.036*death,1-.13*coil+.019*manifest*Math.sin(p)-.19*death,1-.066*coil+.045*death);
 E(core,.03*manifest*Math.sin(p)+.24*push-.18*hit,.075*stretch-.15*death,shake*2.8+.16*hit+.94*death);
 E(hinge,lidAngle,0,.092*hit);
 for(const part of [cavity,lidFeatures,lowerFangs,upperFangs,eyes])ctl(part,manifest);
 const lash=a?env(t,[[0,1.14],[.30,.54],[.41,1.29],[.52,.61],[.59,.19],[.71,.31],[.85,.90],[1,1.14]]):1.14+.085*manifest*Math.sin(p);
 ctl(tongue,manifest);
 tongue.scale.z*=lash*(1-.24*death);
 tongue.position.set(.016*Math.sin(p)*manifest,cut-.118,-.123+.14*Math.max(0,push));
 E(tongue,-.35-.20*Math.max(0,push)+.37*coil,.193+.16*manifest*Math.sin(p),.09*manifest*Math.cos(p));
 E(tip,.69+.29*manifest*Math.sin(p-.47)-.25*Math.max(0,lash-.60),-.13+.17*manifest*Math.sin(p),0);
 for(const {pod,ankle,s,z} of pods){
  ctl(pod,manifest);
  const step=walk?Math.sin(p+((s*z>0)?0:Math.PI)):0;
  E(pod,step*.54+.16*z*Math.max(0,push)-.22*death,s*.12*step+.12*death,s*(.11*Math.cos(p)+.10*hit-.31*death));
  E(ankle,-.24*step+.09*Math.cos(p)-.15*hit,0,-s*.16*step);
 }
}
const clips=[
 ['Disguise',.6],['Reveal',1.48],['Idle',1.87],['Walk',.95],['Attack',1.17],['Hit',.47],['Death',1.31],
].map(([n,t])=>baked(n,t,all,[],x=>pose(n,x)));
pose('Disguise',0);
const referenceScene=new T.Scene();referenceScene.name='CaixoteOriginal_Clareira';
mesh(referenceScene,'CaixoteOriginal',sourcedGeometry('original'),shellMat);
const referenceFile=resolve(rootDir,'glbs','referencia-caixote.glb'), file=resolve(rootDir,'glbs','mimico-caixote.glb');
const exporter=new GLTFExporter();
if(process.argv[2]!=='validate'){
 const output=injectKayTexture(await exporter.parseAsync(scene,{binary:true,animations:clips,trs:true}));
 const reference=injectKayTexture(await exporter.parseAsync(referenceScene,{binary:true,trs:true}));
 await fs.writeFile(file,output);await fs.writeFile(referenceFile,reference);
}
const rawM=await fs.readFile(file),rawR=await fs.readFile(referenceFile);
function noTexture(b){
 const {d,bin}=unpack(b);
 for(const m of d.materials??[]){if(m.pbrMetallicRoughness)delete m.pbrMetallicRoughness.baseColorTexture;}
 delete d.textures;delete d.samplers;delete d.images;
 return new Uint8Array(pack(d,bin)).buffer;
}
const loader=new GLTFLoader(), g=await loader.parseAsync(noTexture(rawM),''), gRef=await loader.parseAsync(noTexture(rawR),'');
const ok=(cond,msg)=>{if(!cond)throw Error(msg)};
for(const f of [rawM,rawR]){
 const {d,bin}=unpack(f),img=d.images[0],view=d.bufferViews[img.bufferView],offset=view.byteOffset;
 ok(!d.buffers.some(b=>b.uri)&&d.images.length===1&&!img.uri,'textura não autocontida');
 ok(bin.subarray(offset,offset+view.byteLength).equals(tex),'atlas incorporado difere da textura fonte');
}
ok(Math.abs(areas.original-areas.base-areas.lid)<2e-6,'superfície da caixa cortada não conserva a área');
const onlyShell=(g)=>{
 const a=new T.Box3();
 for(const name of ['CaixoteKayKit_Base','CaixoteKayKit_Tampa'])a.union(new T.Box3().setFromObject(g.getObjectByName(name),true));
 return a;
};
const rest=onlyShell(g.scene), ref=new T.Box3().setFromObject(gRef.scene,true);
ok(rest.min.distanceTo(ref.min)<.00001&&rest.max.distanceTo(ref.max)<.00001,'corte alterou limites do caixote');
const mix=new T.AnimationMixer(g.scene);
const node=name=>{const o=g.scene.getObjectByName(name);ok(o,'missing node '+name);return o;};
function sample(name,sec){
 mix.stopAllAction();
 const c=g.animations.find(c=>c.name===name);ok(c,'missing clip '+name);
 const action=mix.clipAction(c).reset().setLoop(T.LoopOnce,1);action.clampWhenFinished=true;action.play();mix.setTime(sec);g.scene.updateMatrixWorld(true);
 return {y:node('CrateCore').position.y,z:node('CrateCore').position.z,lid:node('CrateHinge').rotation.x,teeth:node('UpperFangs').scale.x,pod:node('MimicPod_RF').scale.x,
 tongue:node('MimicTongue').scale.z};
}
const disguise=sample('Disguise',.31), reveal0=sample('Reveal',0), revealMid=sample('Reveal',.628), revealEnd=sample('Reveal',1.48-.001);
ok(disguise.z===0&&Math.abs(disguise.lid)<1e-4&&disguise.teeth<.001&&disguise.pod<.001,'disfarce não opaco/exato');
ok(reveal0.teeth<.001&&Math.abs(reveal0.lid)<1e-4&&revealMid.teeth>.2&&revealMid.lid<-.48&&revealEnd.pod>.99,'revelação sem transição');
const attack0=sample('Attack',0), attack0peak=sample('Attack',.467), strike=sample('Attack',.638), strikeEnd=sample('Attack',1.169);
ok(strike.z>.20&&strike.lid>-.30&&attack0peak.lid<-1.13&&Math.abs(attack0.z-strikeEnd.z)<.012,'mordida sem antecipação/contato/retomada');
for(const clip of g.animations)ok(clip.tracks.length>30&&Number.isFinite(clip.duration),'clipe ausente');
const death0=sample('Death',0), deathEnd=sample('Death',1.309);
ok(deathEnd.y<death0.y-.075,'morte sem queda');
const size=ref.getSize(new T.Vector3());const worldWidthFit=B*(Math.abs(Math.cos(theta))+Math.abs(Math.sin(theta)));
ok(Math.abs(worldWidthFit-.86)<.00001&&size.y<=.8,'caixa não cabe na célula da cena');
const manifest={id:'mimico-caixote',label:'Mímico de Caixote',file:'glbs/mimico-caixote.glb',reference:'glbs/referencia-caixote.glb',
 officialCrate:'KayKit Medieval Hexagon Pack 1.0 / crate_A_big', source:'https://github.com/KayKit-Game-Assets/KayKit-Medieval-Hexagon-Pack-1.0',
 sourceRect:{scene:'Clareira do capítulo 1 (proposta)',cell:{x:5,y:8},sceneYawRad:theta,fittedWidth:round(worldWidthFit),fittedHeight:round(size.y),fittedDepth:round(worldWidthFit),sceneYOffset:.018},
 artOnly:true,defaultVisualVariant:{id:'mimico-caixote-jovem',footprint:'1×1',artScale:1},canonicalReference:{srdId:'mimic',size:'large',nativeFootprint:'2×2',cr:4,reachFeet:10,adultSuggestedArtScale:1.85},
 clipDurations:Object.fromEntries(g.animations.map(c=>[c.name,round(c.duration,3)])), revealCueMs:628,impactCueMs:638,front:'+Z',up:'+Y',bytes:rawM.length,
 notes:'Disguise preserva geometria, UV, atlas e fit do caixote oficial. Reveal não cria ficha, não muda pose/pegada de regra e não reposiciona nenhum ator. O adulto, se escolhido em outro encontro, deve reservar 2×2 validado desde o planejamento.'};
if(process.argv[2]!=='validate')await fs.writeFile(resolve(rootDir,'mimic-manifest.json'),JSON.stringify(manifest,null,2)+'\n');
console.log('PASS crate geometry split, exact atlas, disguise, reveal, 7 clips, bite cue, occupancy stays external',JSON.stringify(manifest));
