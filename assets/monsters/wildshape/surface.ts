import * as T from "three";

type P = [number,number,number];
type Section = [number,number,number,number,number]; // x, y, z, horizontal and vertical radii

// Closed elliptical sections, parallel transported along the spine of each part.
export function surface(root:T.Group) {
  const chunks = new Map<T.Object3D,{p:number[], c:number[], i:number[]}>();
  function loft(name:string, color:number, rings:Section[], sides=12, grain=0.025) {
    const parent = root.getObjectByName(name);
    if (!parent) throw Error(name);
    if(!chunks.has(parent)) chunks.set(parent,{p:[],c:[],i:[]});
    const {p,c,i} = chunks.get(parent)!;
    const start = p.length/3;
    const centers = rings.map(([x,y,z])=>new T.Vector3(x,y,z));
    let across = Math.abs(centers.at(-1)!.clone().sub(centers[0]).normalize().x)>.83
      ? new T.Vector3(0,0,-1) : new T.Vector3(1,0,0);
    const tint = new T.Color(color);
    rings.forEach(([,,,w,h],r)=>{
      const tangent = centers[Math.min(r+1,rings.length-1)].clone().sub(centers[Math.max(r-1,0)]).normalize();
      const up = tangent.clone().cross(across).normalize();
      across = up.clone().cross(tangent).normalize();
      for(let j=0;j<sides;j++){
        const a = j*2*Math.PI/sides;
        const normal = across.clone().multiplyScalar(Math.cos(a)).addScaledVector(up,Math.sin(a));
        const noise = Math.sin(j*33.63+r*7.1+start);
        const shade = .84+.16*normal.y+grain*noise*3;
        const v = centers[r].clone().addScaledVector(across,Math.cos(a)*w*(1+noise*grain))
          .addScaledVector(up,Math.sin(a)*h*(1+noise*grain));
        p.push(...v.toArray());
        c.push(...tint.toArray().map(x=>Math.round(255*Math.min(1,x*shade))));
        const k=start+r*sides+j, next=start+r*sides+(j+1)%sides;
        if(r) i.push(k-sides,next-sides,k,k,next-sides,next);
        if(j>0&&j<sides-1){
          if(!r) i.push(start,next,k);
          if(r===rings.length-1) i.push(k-j,k,next);
        }
      }
    });
  }
  function oval(name:string, color:number,[x,y,z]:P,[w,h,d]:P){
    loft(name,color,[-.99,-.78,-.4,0,.4,.78,.99].map(t=>{
      const m=Math.sqrt(1-t*t);
      return [x,y,z+d*t,w*m,h*m];
    }),10,0);
  }
  function finish(){
    const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.86});
    for(const [parent,{p,c,i}] of chunks){
      const geometry=new T.BufferGeometry();
      geometry.setAttribute("position",new T.Float32BufferAttribute(p,3));
      geometry.setAttribute("color",new T.Uint8BufferAttribute(c,3,true));
      geometry.setIndex(i);
      geometry.computeVertexNormals();
      parent.add(new T.Mesh(geometry,mat));
    }
  }
  return {loft,oval,finish};
}
