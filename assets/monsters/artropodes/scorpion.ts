import { joint } from "../forja/sculpt";
import { arthropod, sides } from "./rig";

interface Shell {
  id:string; scale:number; chitin:number; plate:number; claws:number; stinger:number; eye:number;
}
export function scorpion(cfg:Shell, ms:number) {
  const {frame,rank,bake,rock,rod,lit} = arthropod(cfg.id,cfg.scale);
  const {chitin,plate,claws} = cfg;
  const horn = [0xffce73,0xe0b572,0xffd58f,0xffaf62,0xeed699,0xd9af78,0xff7940][rank];
  const body = joint(frame,"Body");
  const girth = .26+.013*rank;
  rock(body,claws,[0,.012,-.04],[girth,.167,.493],[0,0,0],true);
  for(let i=0;i<6;i++){
    const z=.218-i*.127, w=girth*(1.06-.016*i*i);
    rock(body,chitin,[0,.099,z],[w,.133,.142],[.27,0,0],true);
    for(const s of sides){
      rock(body,plate,[s*w*.45,.167,z],[w*.52,.064,.107],[.31,0,-s*.32]);
      if(i<rank) rod(body,horn,[s*w*.83,.145,z],[s*w*1.13,.2,z-.099],.036,.002,5);
    }
  }
  rock(body,chitin,[0,.083,.332],[.243,.169,.206],[0,0,0],true);
  const pincers=sides.map(s=>{
    const tag=s>0?"L":"R";
    for(let j=0;j<3;j++){
      const x=s*(.069+j*.047), y=.151-.017*j, z=.49-.021*j;
      rock(body,0x170e1c,[x,y,z],[.054,.048,.039]);
      rock(body,lit(cfg.eye),[x,y,z+.031],[.035-.007*j,.033-.006*j,.021]);
    }
    rod(body,plate,[s*.02,.193,.492],[s*.184,.222,.36],.028,.051,6);
    rod(body,horn,[s*.081,.049,.46],[s*.034,-.014,.61],.052,.003,6);
    const base=joint(body,"PincerBase"+tag,[s*.189,.06,.268]);
    rod(base,chitin,[0,0,0],[s*.26,.035,.275],.095,.064);
    rock(base,plate,[s*.201,.032,.197],[.127,.106,.106]);
    const claw=joint(base,"PincerClaw"+tag,[s*.26,.035,.275]);
    claw.scale.setScalar(.85+rank*.058);
    rock(claw,claws,[0,.013,.139],[.167,.126,.208],[0,0,0],true);
    rock(claw,plate,[0,.084,.128],[.139,.084,.165],[.26,0,0],true);
    for(let j=0;j<=rank/2;j++)rock(claw,horn,[s*.131,.066,.073*j],[.032,.039,.035]);
    rod(claw,claws,[s*.09,0,.178],[s*.133,0,.409],.091,.044);
    rod(claw,horn,[s*.133,0,.409],[s*.026,0,.527],.047,.003,6);
    const finger=joint(claw,"Dactyl"+tag,[-s*.069,0,.212]);
    rod(finger,plate,[0,0,0],[-s*.03,.008,.183],.072,.041);
    rod(finger,horn,[-s*.03,.008,.183],[s*.052,0,.276],.042,.002,6);
    for(let j=0;j<3;j++)rod(finger,horn,[0,0,.061+j*.045],[s*.059,0,.077+j*.045],.019,.002,4);
    return {s,base,claw,finger};
  });
  let parent=body;
  const tail=Array.from({length:5},(_,i)=>{
    const seg=joint(parent,"Tail"+i,i ? [0,.246,0] : [0,.073,-.41]);
    parent=seg;
    const r=.089+.005*rank-.007*i;
    rod(seg,claws,[0,0,0],[0,.263,0],r*.84,r*.7);
    rock(seg,chitin,[0,.116,0],[r*1.21,.156,r*1.23],[0,0,0],true);
    rod(seg,plate,[0,.154,0],[0,.196,0],r*1.21,r*1.06);
    for(const s of sides)rod(seg,horn,[s*r*.7,.143,-.027],[s*r*1.17,.22,-.085],.027,.001,5);
    return seg;
  });
  const barb=tail[4];
  rock(barb,plate,[0,.25,0],[.118,.162,.133],[0,0,0],true);
  rod(barb,claws,[0,.31,0],[0,.48,.079],.089,.044);
  rod(barb,lit(cfg.stinger),[0,.48,.079],[0,.532,.212],.042,.002,6);
  const legs=sides.flatMap(s=>Array.from({length:4},(_,i)=>{
    const tag=(s>0?"L":"R")+i;
    const hip=joint(body,"LegHip"+tag,[s*.198,0,.21-.157*i]);
    const knee=joint(hip,"LegKnee"+tag,[s*.287,.132,0]);
    rod(hip,chitin,[0,0,0],[s*.287,.132,0],.079,.051,6);
    rock(knee,plate,[0,0,0],[.079,.077,.075]);
    rod(knee,chitin,[0,0,0],[s*.177,-.228,0],.063,.038,6);
    rod(knee,plate,[s*.177,-.228,0],[s*.224,-.386,0],.039,.005,5);
    return {hip,knee,s,i};
  }));
  return bake(ms,(u,step,wind,hit,hurt,fall)=>{
    body.position.set(0,.26+.011*Math.sin(u),.337*hit-.15*wind-.109*hurt);
    body.rotation.x=.09*hit-.16*hurt;
    for(const {s,base,claw,finger} of pincers){
      base.rotation.y=s*(.23*wind-.264*hit+.38*fall);
      base.rotation.x=-.12-.25*wind+.1*hit+.067*Math.sin(u+s)+.27*fall;
      claw.rotation.y=s*(-.19+.25*hit);
      finger.rotation.y=s*(-.29-.35*wind+.66*hit+.05*Math.sin(u));
    }
    tail.forEach((seg,i)=>{
      seg.rotation.set([-.93,.68,.791,.71,.58][i]+.043*Math.sin(u-i*.46)-.093*wind+.049*hit,0,.038*Math.sin(u+i*.42));
      if(i===0){seg.rotation.order="ZXY";seg.rotation.z+=1.55*fall;}
    });
    for(const {s,i,hip,knee} of legs){
      const phase=u+(i+(s>0?1:0))*Math.PI;
      hip.rotation.set(0,s*((i-1.5)*.45+step*.24*Math.sin(phase)),s*(step*.21*Math.max(0,Math.cos(phase))-.45*fall));
      knee.rotation.z=s*(-.16*hurt-.77*fall);
    }
  });
}
