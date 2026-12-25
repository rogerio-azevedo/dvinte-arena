import * as T from "three";
import { vec, type Point } from "../forja/sculpt";

// Keep the pattern flush with the scales, including on the inside of each bend.
export function coil(parent:T.Group, path:Point[], radii:number[], skin:number, bands:number, belly:number, coral=false) {
  const curve=new T.CatmullRomCurve3(path.map(vec));
  const steps=path.length*6;
  const sides=18;
  const geometry=new T.TubeGeometry(curve,steps,1,sides,false);
  const p=geometry.getAttribute("position");
  const colors=new Float32Array(3*p.count);
  const normal=new T.Vector3();
  const base=new T.Color(skin), dark=new T.Color(bands), light=new T.Color(belly);
  for(let i=0;i<=steps;i++){
    const u=i/steps;
    const center=curve.getPointAt(u);
    const k=u*(radii.length-1), a=Math.floor(k);
    const r=T.MathUtils.lerp(radii[a],radii[a+1]??radii[a],k-a);
    for(let j=0;j<=sides;j++){
      const index=i*(sides+1)+j;
      normal.fromBufferAttribute(p,index).sub(center).normalize();
      const y=normal.y;
      const phase=Math.cos(2*Math.PI*u*(coral?5:10));
      const value=coral ? phase : phase+1.5*y-1.26;
      const color=base.clone().lerp(dark,T.MathUtils.smoothstep(value,.05,.55));
      color.lerp(light,coral?1-T.MathUtils.smoothstep(Math.abs(phase),.12,.45):T.MathUtils.smoothstep(-y,.42,.78));
      color.multiplyScalar(.87+.13*y).toArray(colors,index*3);
      const point=normal.multiplyScalar(r).add(center);
      p.setXYZ(index,point.x,point.y,point.z);
    }
  }
  geometry.computeVertexNormals();
  geometry.setAttribute("color",new T.BufferAttribute(colors,3));
  geometry.deleteAttribute("uv");
  parent.add(new T.Mesh(geometry,new T.MeshStandardMaterial({vertexColors:true,roughness:.6})));
}
