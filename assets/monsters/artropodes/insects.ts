import * as T from "three";
import { joint, sculpt } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { bakeUndeadClips } from "../lote17/undead";
import { sides } from "./rig";

const {sin, cos, PI} = Math;
const ivory = 0xffdb91, ink = 0x1b1320;
const colors = {
  worker: [0x572632,0xb65329,0xe38d43,0xffce48],
  soldier: [0x2a1623,0x9e2430,0xe35332,0xffbe22],
  queen: [0x411332,0x942340,0xffb336,0xffed57],
  fire: [0x442030,0x8a3022,0xf85b12,0xffff60],
  bombardier: [0x112137,0x23537b,0xef7524,0xffdb26],
  stag: [0x261827,0x713228,0xc97539,0xff9532],
  devastation: [0x211929,0x433642,0xcb8427,0xff4e17],
};
type Crawler = keyof typeof colors;

function insect() {
  const root = new T.Group();
  root.name = "Root";
  const body = joint(root,"Body");
  const brush = sculpt();
  function finish(ms:number, times:number[], pose:(u:number,walk:number,load:number,strike:number,hit:number,fall:number)=>number) {
    brush.finish();
    optimizeBipedGeometry(root);
    const [Idle,Walk,Hit,Death] = times;
    const bounds = new T.Box3();
    const clips = bakeUndeadClips(root,(name,t)=>{
      const pulse=(a:number,b:number,c:number)=>T.MathUtils.smoothstep(t,a,b)*(1-T.MathUtils.smoothstep(t,b,c));
      const attack=name==="Attack";
      const floor=pose(name==="Idle" || name==="Walk" ? t*2*PI : 0,Number(name==="Walk"),
        attack ? pulse(0,.23,.475) : 0,attack ? pulse(.26,.5,.84) : 0,
        name==="Hit" ? pulse(0,.29,1) : 0,name==="Death" ? T.MathUtils.smoothstep(t,.09,.89) : 0);
      body.position.y=0;
      body.position.y=floor-bounds.setFromObject(root,true).min.y;
    },{Idle,Walk,Attack:ms*.002,Hit,Death},true);
    return {root,clips};
  }
  return {...brush,body,finish};
}

export function crawler(kind:Crawler,ms:number) {
  const {body,rock,rod,lit,finish}=insect();
  const [dark,shell,rim,glow]=colors[kind];
  const ant=kind==="queen" || kind==="worker" || kind==="soldier";
  const queen=kind==="queen", soldier=kind==="soldier", stag=kind==="stag", giant=kind==="devastation";
  const width=ant ? .176 : giant ? .43 : .337;
  const light=lit(glow);
  const head=joint(body,"Head",[0,.083,ant?.29:.394]);
  const abdomen=joint(body,"Abdomen",[0,.04,ant?-.208:-.046]);
  rock(body,dark,[0,.032,.056],[width,.171,.31],[0,0,0],true);
  if(ant){
    abdomen.scale.setScalar(queen?1.41:soldier?.87:1);
    rock(body,shell,[0,.112,.108],[.199,.131,.191],[.12,0,0],true);
    rock(abdomen,dark,[0,.015,-.044],[.114,.102,.18]);
    for(let i=0;i<5;i++){
      const r=[.16,.235,.26,.228,.138][i];
      rock(abdomen,i%2?dark:shell,[0,.061+i*.022,-.165-i*.111],[r,r*.86,.152],[.21,0,0],true);
      if(queen || i===1)rod(abdomen,rim,[0,.061+i*.022,-.18-i*.111],[0,.065+i*.022,-.201-i*.111],r*1.01,r,12);
    }
  }else{
    rock(abdomen,dark,[0,.044,-.092],[width*1.18,.242,.512],[0,0,0],true);
    rock(body,kind==="bombardier"?rim:dark,[0,.155,.283],[width*.99,.174,.214],[.19,0,0],true);
    for(const s of sides){
      rock(abdomen,shell,[s*width*.545,.141,-.115],[width*.564,.226,.474],[.04,0,-s*.292],true);
      for(let i=0;i<5;i++){
        const z=.143-i*.132;
        const y=.333-.02*(i-2)**2;
        rock(abdomen,giant?rim:dark,[s*width*.62,y,z],[.056,.034,.08],[.18,0,-s*.34]);
        if(giant)rod(abdomen,ivory,[s*.372,.196,z],[s*.54,.315,z-.106],.073,.002,5);
        if(kind==="bombardier")rock(abdomen,rim,[s*.286,y-.055,z],[.058,.046,.052]);
      }
      if(kind==="fire"){
        rock(body,rim,[s*.226,.246,.306],[.115,.124,.11]);
        rock(body,light,[s*.232,.269,.361],[.086,.091,.084],[0,0,0],true);
      }
    }
    if(kind==="fire" || kind==="bombardier")rock(abdomen,light,[0,.087,-.53],[.14,.116,.117]);
    if(giant)rod(body,rim,[0,.238,.311],[0,.571,.495],.123,.003,6);
  }
  head.scale.setScalar(soldier?1.37:giant?1.32:1);
  rock(head,ant?shell:dark,[0,.032,.097],[.207,.163,.185],[0,0,0],true);
  const jaws=sides.map(s=>{
    const tag=s>0?"L":"R";
    rock(head,ink,[s*.143,.065,.204],[.081,.073,.069]);
    rock(head,light,[s*.155,.076,.244],[.046,.042,.032],[0,0,0],true);
    rod(head,rim,[s*.046,.118,.241],[s*.188,.151,.13],.022,.045,5);
    if(queen || soldier)rod(head,queen?rim:dark,[s*.117,.126,.072],[s*.189,queen?.317:.202,-.023],.058,.003,5);
    const feeler=joint(head,"Antenna"+tag,[s*.076,.143,.191]);
    const length=ant?.204:.115;
    rod(feeler,dark,[0,0,0],[s*.098,length,.055],.02,.013,6);
    rod(feeler,rim,[s*.098,length,.055],[s*.215,length*.73,length+.082],.014,.009,5);
    rock(feeler,rim,[s*.215,length*.73,length+.082],[.022,.019,.042]);
    const jaw=joint(head,"Mandible"+tag,[s*.1,-.027,.191]);
    const reach=stag?.582:soldier?.343:giant?.372:.246;
    const span=stag?.143:.069;
    rod(jaw,dark,[0,0,0],[s*span,.016,reach*.69],.083,.048,7);
    rod(jaw,stag?rim:ivory,[s*span,.016,reach*.69],[-s*.071,.011,reach],.052,.002,6);
    for(let i=0;i<(stag?4:2);i++){
      const f=.24+i*.12;
      rod(jaw,rim,[s*span*f,.01,reach*f],[-s*(stag?.088:.043),.027,reach*(f+.122)],.032,.002,5);
    }
    return {jaw,feeler,s};
  });
  const legs=sides.flatMap(s=>Array.from({length:3},(_,i)=>{
    const tag=(s>0?"L":"R")+i;
    const hip=joint(body,"LegHip"+tag,[s*width*.79,0,.214-i*.203]);
    const knee=joint(hip,"LegKnee"+tag,[s*.252,.126,0]);
    rod(hip,dark,[0,0,0],[s*.252,.126,0],.064,.049);
    rock(knee,shell,[0,0,0],[.078,.075,.078]);
    rod(knee,ant?shell:rim,[0,0,0],[s*.161,-.324,0],.055,.031,6);
    rod(knee,dark,[s*.161,-.324,0],[s*.218,-.419,.035],.033,.012,5);
    if(giant || soldier)rod(knee,ivory,[s*.095,-.197,0],[s*.18,-.145,0],.029,.002,5);
    return {s,i,hip,knee};
  }));
  const times=kind==="fire"?[2,.9,.54,1.02]:giant?[2.15,.98,.58,1.12]:[2.6,ant?1.04:1.06,.52,1.4];
  return finish(ms,times,(u,walk,load,strike,hit,fall)=>{
    body.position.z=.403*strike-.139*load-.15*hit;
    body.rotation.set(-.144*load+.09*strike-.13*hit,0,.112*hit);
    head.rotation.set(-.215*load+.093*strike+.23*fall,.055*sin(u),0);
    abdomen.rotation.x=.076*sin(u)-.112*fall;
    for(const {jaw,feeler,s} of jaws){
      jaw.rotation.y=s*(.19+.39*load-.218*strike+.036*sin(u));
      feeler.rotation.set(.17*cos(u+s)+.76*fall,s*.209*sin(u),0);
    }
    // Alternating tripod gait. Fold the tibiae under the shell on defeat.
    for(const {s,i,hip,knee} of legs){
      const phase=2*u+i*PI+(s<0?PI:0);
      hip.rotation.set(0,s*((i-1)*.65+walk*.27*cos(phase)),s*(walk*.281*Math.max(0,sin(phase))-.41*fall));
      knee.rotation.z=s*1.98*fall;
    }
    const compact = kind==="bombardier" || kind==="worker" || soldier;
    body.scale.set(compact?.76:.92,1-.33*fall,compact?.8:.9);
    return 0;
  });
}

export function stinger(kind:"bee"|"wasp",ms:number){
  const {body,rock,rod,plate,lit,finish}=insect();
  const wasp=kind==="wasp";
  const gold=wasp?0xffb921:0xf8ab31, dark=wasp?0x261d35:0x502823;
  const wing=wasp?0x87b2d3:0xb9e8e6, vein=wasp?0x43617d:0x73aeb6;
  rock(body,dark,[0,.065,.041],[.203,.196,.24],[0,0,0],true);
  const head=joint(body,"Head",[0,.122,.251]);
  rock(head,wasp?gold:dark,[0,.01,.064],[.213,.186,.171],[0,0,0],true);
  rock(head,gold,[0,-.064,.201],[.109,.077,.068]);
  const abd=joint(body,"Abdomen",[0,-.036,-.139]);
  const start=wasp?.262:.097, width=wasp?.17:.244;
  rod(abd,dark,[0,0,.06],[0,0,-start],.066,.079,7);
  for(let i=0;i<6;i++){
    const r=width*[.68,.937,1,.941,.729,.418][i];
    const z=-start-i*.094;
    rod(abd,i%2?dark:gold,[0,0,z],[0,0,z-.095],r,width*[.937,1,.941,.729,.418,.146][i],12);
  }
  const tip=joint(abd,"Stinger",[0,0,-start-.513]);
  rod(tip,ink,[0,0,0],[0,0,-.17],.061,.026);
  rod(tip,ivory,[0,0,-.158],[0,0,-.285],.029,.002);
  const wings=sides.map(s=>{
    const tag=s>0?"L":"R";
    rock(head,ink,[s*.141,.036,.151],[.087,.114,.072],[0,0,-s*.292],true);
    rock(head,lit(wasp?0xff6031:0xfff8cc),[s*.141,.072,.217],[.03,.037,.015]);
    rod(head,dark,[s*.062,.119,.136],[s*.093,.257,.18],.019,.014);
    rod(head,dark,[s*.093,.257,.18],[s*.176,.288,.233],.014,.008);
    rock(head,gold,[s*.176,.288,.233],[.024,.029,.025]);
    rod(head,ink,[s*.067,-.084,.234],[s*.031,-.155,.239],.035,.003);
    if(wasp){
      rod(head,dark,[s*.027,.085,.211],[s*.213,.155,.097],.031,.043);
      rod(body,gold,[s*.05,.197,.176],[s*.173,.171,-.045],.044,.032);
    }else{
      for(let i=0;i<7;i++){
        const a=i*PI/6;
        rock(body,i%2?gold:0xd0771d,[s*.174*sin(a),.048+.182*cos(a),.118],[.091,.084,.1]);
      }
    }
    const arm=joint(body,"WingArm"+tag,[s*.128,.176,.03]);
    const fan=joint(arm,"WingFan"+tag,[0,-.026,-.06]);
    for(const [part,k] of [[arm,1],[fan,.72]] as const){
      const len=wasp?.883:.718;
      const broad=wasp?.138:.206;
      const outline=[[0,0],[len*.58,broad],[len*.91,broad*.85],[len,broad*.26],[len*.94,-broad*.38],[len*.71,-broad*.66],[len*.21,-broad*.33]];
      plate(part,wing,[0,0,0],outline.map(([x,y])=>[s*x*k,y*k]),.009);
      for(const j of [2,4,5]){
        const [x,y]=outline[j];
        rod(part,vein,[0,0,.016],[s*x*k,y*k,.016],.013,.005,5);
      }
    }
    return {s,arm,fan};
  });
  const legs=sides.flatMap(s=>Array.from({length:3},(_,i)=>{
    const hip=joint(body,"Leg"+(s>0?"L":"R")+i,[s*.129,-.046,.16-i*.104]);
    rod(hip,dark,[0,0,0],[s*.112,-.134,0],.039,.026,6);
    rod(hip,gold,[s*.112,-.134,0],[s*.13,-.274,-.088],.029,.018,6);
    rod(hip,dark,[s*.13,-.274,-.088],[s*.154,-.322,-.143],.02,.007);
    if(!wasp && i===2)rock(hip,0xffca3b,[s*.143,-.202,-.043],[.055,.074,.054]);
    return {hip,s,i};
  }));
  return finish(ms,[2.6,1.56,.52,1.4],(u,walk,load,strike,hit,fall)=>{
    // The thorax pitches back and the abdomen folds underneath, tip first.
    body.position.z=.36*strike-.14*load-.12*hit;
    body.rotation.set(.09*walk+.17*load-1.18*strike-.18*hit+.16*fall,0,.13*hit);
    body.scale.y=1-.58*fall;
    head.rotation.x=.08*sin(u)+.65*strike;
    abd.rotation.x=-.32+.085*sin(u)+.18*load-1.39*strike+.31*fall;
    for(const {arm,fan,s} of wings){
      arm.rotation.set(-.49+.58*strike,s*(.49-.34*walk+.83*fall),s*(.28+.36*cos(3*u)*(1-fall)-.66*fall));
      fan.rotation.set(-.33,s*.32,-s*.414);
    }
    for(const {hip,s,i} of legs)hip.rotation.set((i-1)*.47+.11*sin(u+i),0,s*(.12+.56*strike+.84*fall));
    return (.028+.019*sin(u)+.153*walk*(1-cos(u))+.145*strike)*(1-fall);
  });
}
