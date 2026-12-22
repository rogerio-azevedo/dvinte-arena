import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";

globalThis.FileReader ??= class {
 readAsArrayBuffer(blob) { blob.arrayBuffer().then(result => { this.result=result; this.onloadend?.(); }); }
};
const repo = new URL("../../../", import.meta.url);
const loader = new GLTFLoader();
const source = await readFile(new URL("public/minis/tokens/monsters/kobold.glb",repo));
const g = await loader.parseAsync(source.buffer.slice(source.byteOffset,source.byteOffset+source.byteLength),"");
const r = g.scene;
r.name="Contramestre_Kobold";
const paint=(name,color,metalness=0)=>new T.MeshStandardMaterial({name,color,metalness,roughness:.83,flatShading:true});
const rust=paint("Capa de ronda vermelha",0x872e31), deepWine=paint("Couro vinho escuro",0x51282d);
const ivory=paint("Debrum de linho",0xf1c594), brass=paint("Latão de lanterna",0xbf8546,.34);
const copper=paint("Cobre de fundição",0x966140,.28), steel=paint("Ferro de forja",0x6e737e,.46);
const wax=new T.MeshStandardMaterial({name:"Lanterna ocre",color:0xffbd50,roughness:.6,emissive:0xe66512,emissiveIntensity:.35});
const mesh=(p,name,geo,mat,xyz=[0,0,0],rot=[0,0,0])=>{
 const m=new T.Mesh(geo,mat);m.name=name;m.position.set(...xyz);m.rotation.set(...rot);p.add(m);return m;
};
const box=(p,n,xyz,s,mat,r)=>mesh(p,n,new T.BoxGeometry(...s),mat,xyz,r);
const ell=(p,n,xyz,s,mat,r)=>mesh(p,n,new T.SphereGeometry(1,12,8).scale(...s),mat,xyz,r);
const rod=(p,n,a,b,rad1,rad2,mat,sides=8)=>{
 const x=new T.Vector3(...a),y=new T.Vector3(...b),d=y.clone().sub(x);
 const m=mesh(p,n,new T.CylinderGeometry(rad2,rad1,d.length(),sides),mat,x.addScaledVector(d,.5).toArray());
 m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.normalize());return m;
};
function poly(p,n,points,depth,mat,xyz,r) {
 const s=new T.Shape();s.moveTo(...points[0]);points.slice(1).forEach(v=>s.lineTo(...v));s.closePath();
 return mesh(p,n,new T.ExtrudeGeometry(s,{depth,bevelEnabled:true,bevelThickness:.007,bevelSize:.009,bevelSegments:1,steps:1}),mat,xyz,r);
}
function group(p,n,xyz) {const k=new T.Group();k.name=n;k.position.set(...xyz);p.add(k);return k;}
const find=name=>{
 const node=r.getObjectByName(name); if(!node) throw Error("Nó do rig ausente: "+name); return node;
};
const head=find("head"),chest=find("chest"),hips=find("hips");
const baseLeather = new Set(["Skeleton_Warrior_Helmet","Manto puído","Gola cruzada","Broche de Bronze","Estola"]);
const remove = [];
r.traverse(n=>{if(baseLeather.has(n.userData.name??n.name))remove.push(n);});
if(remove.length!==baseLeather.size) throw new Error("Os cinco acessórios antigos precisam sair.");
for(const node of remove)node.removeFromParent();
const spe=find("Lanca_de_Silex");
const oldTip=spe.children.find(n=>n.name==="Ponta de sílex"||n.userData.name==="Ponta de sílex");
if(!oldTip)throw new Error("Ponta antiga não encontrada.");
oldTip.removeFromParent();
for(const child of [...spe.children])if(String(child.userData.name||child.name).startsWith("Amarração da ponta"))child.removeFromParent();
// +Z e soquete da lança do lanceiro: não inverter a estocada.
const blade=poly(spe,"Lâmina folheada do Contramestre",[[0,.294],[.070,.107],[.051,.059],[.022,0],[-.022,0],[-.051,.059],[-.070,.107]],.023,steel,[0,.014,.454],[Math.PI/2,0,0]);
poly(blade,"Veio do ferro",[[0,.262],[.013,.085],[0,.016],[-.013,.085]],.006,brass,[0,0,.025]);
for (const z of [.446,.476,.502])rod(spe,"Anel de latão",[0,0,z-.012],[0,0,z+.012],.038,.038,brass,9);
const command=group(head,"Viseira_e_luz_de_ronda",[0,.094,.029]);
// Faixa baixa em cobre com lanterna traseira, em vez do grande elmo/penacho azul do Guardião.
const hood=ell(command,"Capuz baixo de couro",[0,.105,-.028],[.153,.116,.133],deepWine,[.15,0,0]);
 hood.scale.set(.97,1,.96);
poly(command,"Viseira do oficial",[[-.145,.061],[-.114,.110],[0,.128],[.114,.110],[.145,.060],[.079,.043],[0,.063],[-.082,.044]],.023,copper,[0,0,.093]);
poly(command,"Orla da viseira",[[-.142,.053],[0,.073],[.142,.053],[.111,.037],[0,.054],[-.111,.037]],.01,brass,[0,0,.115]);
for(const side of [-1,1])ell(command,"Pino da viseira",[side*.096,.069,.119],[.014,.013,.011],ivory);
const lamp=group(chest,"Lanterna amarrada do contramestre",[.208,-.011,-.120]);
rod(lamp,"Argola",[0,.101,0],[0,.17,0],.012,.012,brass);
box(lamp,"Base sextavada",[0,-.038,0],[.105,.024,.091],copper);
box(lamp,"Janela quente",[0,.010,0],[.076,.082,.068],wax);
box(lamp,"Tampa forjada",[0,.064,0],[.104,.034,.090],copper);
for(const x of [-.049,.049])for(const z of [-.039,.039])rod(lamp,"Grade",[x,-.042,z],[x,.079,z],.008,.008,brass,6);
const pauldron=group(chest,"Gola de oficial assimétrica",[0,0,0]);
ell(pauldron,"Ombro coberto",[.170,.115,.014],[.107,.076,.137],rust,[.12,-.16,-.22]);
poly(pauldron,"Selo de autoridade",[[0,.067],[.063,.04],[.064,-.029],[0,-.076],[-.064,-.028],[-.064,.038]],.012,brass,[.176,.124,.149],[.12,-.08,0]);
poly(pauldron,"Insígnia em couro",[[-.031,.017],[.031,.017],[.031,.004],[-.031,.004]],.007,deepWine,[.177,.133,.165],[.12,-.08,0]);
poly(chest,"Jaqueta de ronda",[[-.155,.104],[.146,.123],[.123,-.143],[.012,-.213],[-.149,-.160]],.018,deepWine,[0,.010,.132],[.11,0,0]);
poly(chest,"Faixa diagonal",[[-.155,.150],[-.094,.158],[.150,-.101],[.101,-.151]],.022,rust,[0,.012,.164],[.1,0,0]);
for(const d of [-1,1])rod(chest,"Debrum de faixa",[-.144+d*.016,.153,.190],[.125+d*.016,-.122,.189],.006,.006,ivory,5);
poly(hips,"Saia de comando",[[-.130,.044],[.014,.063],[.108,-.028],[.036,-.246],[-.077,-.216],[-.139,-.110]],.021,rust,[.020,.139,.198],[.12,-.10,.11]);
poly(hips,"Traços de patente",[[-.042,.01],[.042,.01],[.042,-.008],[-.042,-.008]],.006,ivory,[.017,.075,.229],[.10,-.10,.11]);
const cape=group(chest,"Manto curto de ronda",[0,.103,-.110]);
poly(cape,"Capa curta vincada",[[-.161,.045],[.172,.048],[.215,-.160],[.113,-.350],[.046,-.346],[-.025,-.297],[-.144,-.307],[-.188,-.154]],.022,deepWine,[0,0,-.011],[-.18,Math.PI,0]);
rod(cape,"Vinco rubro",[-.096,.034,-.039],[-.109,-.299,-.075],.022,.014,rust,7);
rod(cape,"Vinco rubro",[.064,.023,-.032],[.087,-.291,-.084],.025,.016,rust,7);
const aliases={Idle:"Idle_A",Walk:"Walking_A",Attack:"Spear_Thrust",Hit:"Hit_A",Death:"Death_A"};
const clips=Object.entries(aliases).map(([name,original])=>{
 const c=g.animations.find(x=>x.name===original)?.clone();
 if(!c)throw new Error("Clipe ausente "+original);
 c.name=name;
 // root é fixo no tabuleiro; o quadril mantém o bote interno do clipe.
 c.tracks=c.tracks.filter(t=>!t.name.startsWith("root.")&&r.getObjectByName(t.name.split(".")[0]));
 return c;
});
const raw=await new GLTFExporter().parseAsync(r,{binary:true,animations:clips,trs:true});
const output=process.argv[2]||fileURLToPath(new URL("contramestre-kobold.glb",import.meta.url));
const m=await loader.parseAsync(raw,"");
const mixer=new T.AnimationMixer(m.scene),attack=m.animations.find(c=>c.name==="Attack");
const paw=m.scene.getObjectByName("handslotr");
const sample=(clip,t,n)=>{
 mixer.stopAllAction();const act=mixer.clipAction(clip).setLoop(T.LoopOnce,1);act.clampWhenFinished=true;act.reset().play();
 mixer.setTime(t);m.scene.updateMatrixWorld(true);return n.getWorldPosition(new T.Vector3());
};
const a=sample(attack,0,paw), hit=sample(attack,.640,paw), b=sample(attack,attack.duration*.998,paw);
const root=m.scene.getObjectByName("root"), walk=m.animations.find(c=>c.name==="Walk");
const walkStart=sample(walk,0,root),walkEnd=sample(walk,walk.duration*.96,root);
if(m.animations.length!==5 || hit.distanceTo(a)<.10 || b.distanceTo(a)>.24 || walkEnd.distanceTo(walkStart)>.001)
 throw Error("QA de clipe/lança: "+JSON.stringify({a:a.toArray(),hit:hit.toArray(),b:b.toArray(),deltaWalk:walkEnd.distanceTo(walkStart)}));
const rest=m.animations.find(c=>c.name==="Idle");sample(rest,0,root);
const boxBounds=new T.Box3().setFromObject(m.scene),dims=boxBounds.getSize(new T.Vector3());
await writeFile(output,new Uint8Array(raw));
console.log(JSON.stringify({bytes:raw.byteLength,bounds:dims.toArray(),spearTravelAtCue:hit.distanceTo(a),spearRecovery:b.distanceTo(a),rootDrift:walkEnd.distanceTo(walkStart),clips:m.animations.map(c=>[c.name,c.duration])},null,2));
