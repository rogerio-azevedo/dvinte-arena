import { joint } from "../forja/sculpt";
import { arthropod, sides } from "../artropodes/rig";

export interface CentipedeConfig {
  id: string;
  scale: number;
  chitin: number;
  plate: number;
  legs: number;
  eye: number;
}

export function buildAndAnimateCentipede(cfg: CentipedeConfig, impactCueMs: number) {
  const {frame,rank,bake,rock,rod,lit} = arthropod(cfg.id,cfg.scale);
  const {chitin,plate,legs,eye} = cfg;
  const accent = [0xffd488,0xe69444,0xf4cb53,0xe78246,0xffae60,0xf87736,0xdf84f9][rank];
  const body = joint(frame,"Body");
  const head = joint(body,"Head");
  const count = 9+rank;
  const gap = 1.32/count;
  const width = .173+.009*rank;
  rock(head,chitin,[0,.025,.052],[.238,.165,.214],[0,0,0],true);
  rock(head,plate,[0,.111,.027],[.222,.096,.202],[.21,0,0],true);
  const jaws=sides.map(s=>{
    const tag = s>0?"L":"R";
    rock(head,legs,[s*.106,.046,.209],[.103,.079,.063]);
    for(let i=0;i<3;i++){
      rock(head,lit(eye),[s*(.084+i*.044),.06,.267-i*.017],[.038-i*.006,.03-i*.005,.023]);
    }
    rod(head,accent,[s*.033,.09,.238],[s*.195,.144,.103],.014,.032,5);
    const jaw=joint(head,"Forcipule"+tag,[s*.147,-.045,.143]);
    rock(jaw,plate,[s*.034,0,.073],[.068,.079,.122]);
    rod(jaw,legs,[s*.04,0,.105],[s*.016,-.028,.224],.059,.039);
    rod(jaw,accent,[s*.016,-.028,.224],[-s*.103,.012,.29],.041,.002,6);
    const feeler=joint(head,"Antenna"+tag,[s*.136,.117,.105]);
    rod(feeler,legs,[0,0,0],[s*.124,.168,.143],.024,.017,6);
    rod(feeler,accent,[s*.124,.168,.143],[s*.268,.153,.249],.017,.005,6);
    rock(feeler,accent,[s*.268,.153,.249],[.019,.021,.021]);
    return {s,jaw,feeler};
  });
  const links=Array.from({length:count},(_,i)=>{
    const part=joint(body,"Segment"+i);
    const r=width*(1-.32*(i/count)**3);
    rock(part,legs,[0,0,0],[r,.122,gap*1.28]);
    rock(part,i%3===1 ? chitin : plate,[0,.066,0],[r*1.08,.107,gap*1.01],[.26,0,0],true);
    rock(part,chitin,[0,.139,0],[r*.64,.044,gap*.68]);
    if(i%2===0)rock(part,accent,[0,.177,.017],[.027,.012,.043]);
    const feet=sides.map(s=>{
      const leg=joint(part,"Leg"+i+(s>0?"L":"R"),[s*r*.74,0,0]);
      rod(leg,plate,[0,0,0],[s*.126,.025,-.024],.049,.034,5);
      rod(leg,legs,[s*.126,.025,-.024],[s*.197,-.115,-.091],.038,.023,5);
      rod(leg,accent,[s*.197,-.115,-.091],[s*.243,-.16,-.154],.024,.002,5);
      if(i===count-1){
        rod(part,chitin,[s*.07,0,0],[s*.201,.141,-.227],.055,.031,6);
        rod(part,accent,[s*.201,.141,-.227],[s*.162,.245,-.36],.034,.002,5);
      }
      if(i<=rank)rod(part,accent,[s*r*.74,.1,0],[s*r*1.18,.166,-.076],.032,.002,5);
      return {s,leg};
    });
    return {part,feet,i};
  });
  return bake(impactCueMs,(u,step,wind,hit,hurt,fall)=>{
    const lift=.298+.017*rank+.026*Math.sin(u)+.095*wind-.152*hit;
    const advance=.405*hit-.085*wind-.109*hurt;
    body.position.z=.118*hit;
    head.position.set(.026*Math.sin(u),.16+lift*(1-fall),.572+advance);
    head.rotation.set(.12+hit*.074-hurt*.42,.086*Math.sin(u),fall*.15);
    for(const {s,jaw,feeler} of jaws) {
      jaw.rotation.y=s*(.12+.42*wind-.29*hit);
      feeler.rotation.set(.13*Math.sin(u+s)+.44*fall,s*.19*Math.sin(u),-s*.34*fall);
    }
    for(const {i,part,feet} of links){
      const f=i/(count-1), phase=u-5.5*f, front=(1-f)**3;
      part.position.set((.08+.073*step)*Math.sin(phase)*Math.sin(f*Math.PI),.16+lift*front*(1-fall),.446-gap*i+advance*front);
      part.rotation.set(-.44*front*(1-fall),.22*Math.cos(phase),fall*.09*Math.cos(i));
      part.position.x+=fall*.39*(1-Math.cos(f*2.7));
      part.position.z+=fall*(gap*i-.49*Math.sin(f*2.7));
      part.rotation.y-=fall*f*2.7;
      for(const {s,leg} of feet){
        const wave=u-i*.78+(s<0?Math.PI:0);
        leg.rotation.set(0,s*(step*.36*Math.sin(wave)+fall*.84),s*(step*.33*Math.max(0,Math.cos(wave))+.47*fall));
      }
    }
  });
}
