"""Recolor only Codex dragon skin and wing hues in COLOR_0; leave rig, geometry and bone/gold/eye colors untouched."""
import json, struct, pathlib, math
ROOT=pathlib.Path(__file__).resolve().parents[2]
SRC=ROOT/'public/minis/tokens/monsters/dragao-codex.glb'
# Ordered from darkest wing to brightest scarlet.
SKIN=['43142a','67162a','84203a','ac1d28','ab2535','c53931','d53328','ec6037','f34b29']
PALETTES={
 'black':['171b23','242a34','303845','3b4853','424b59','48535c','525e66','67727b','77838c'],
 'blue':['132345','183964','254f85','245eb1','386abb','397dc8','3586d7','5cabe4','70bcf0'],
 'green':['142c22','20482a','2c6035','397642','427c4b','4b8c50','4e9b54','70b66b','80c777'],
 'white':['627184','8290a1','9ba9ba','b0c0cb','c2cfd7','dae1e6','e6edf0','f1f6fa','ffffff'],
 'brass':['4c3924','694b28','856233','a77d3c','b38a45','c09551','d2ac63','e1c07d','ebd59a'],
 'bronze':['28352f','405146','58694d','8a6a45','977c50','a98b5a','bd9865','cdb286','dfc6a0'],
 'copper':['4b302b','754439','934e40','a65b47','b5654c','c47454','cd805b','e49e78','f3b48e'],
 'gold':['584023','805a28','a77d2e','bc9435','cba33d','d7b145','e5c152','f5d679','ffeb9b'],
 'silver':['424b60','647285','8595ad','a3b0c3','aebdce','bdc9da','cbd5e2','e1eaf2','f2f7ff'],
}
def rgb(h):
    def linear(v):
        x=int(v,16)/255
        return x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4
    return tuple(linear(h[i:i+2]) for i in (0,2,4))
b=SRC.read_bytes()
n,t=struct.unpack_from('<II',b,12); doc=json.loads(b[20:20+n]); off=20+n
nb,tb=struct.unpack_from('<II',b,off); binary=b[off+8:off+8+nb]
a=doc['accessors'][doc['meshes'][0]['primitives'][0]['attributes']['COLOR_0']]
v=doc['bufferViews'][a['bufferView']]
assert a['componentType']==5126 and a['type']=='VEC3' and v.get('byteStride',12)==12
start=v.get('byteOffset',0)+a.get('byteOffset',0)
colors=[struct.unpack_from('<fff',binary,start+12*i) for i in range(a['count'])]
mapping=[rgb(x) for x in SKIN]
for family,palette in PALETTES.items():
    repl=[rgb(x) for x in palette]; out=bytearray(binary); count=0; output_colors=[]
    for i,c in enumerate(colors):
        k=next((k for k,s in enumerate(mapping) if max(abs(c[d]-s[d]) for d in range(3))<1e-6),None)
        new=c if k is None else repl[k]
        if k is not None: struct.pack_into('<fff',out,start+i*12,*new); count+=1
        output_colors.append(new)
    assert count>0.6*len(colors) and count<len(colors), (family,count,len(colors))
    # Update accessor bounds to match new colors, keeping every other accessor unchanged.
    a['min']=[min(c[d] for c in output_colors) for d in range(3)]
    a['max']=[max(c[d] for c in output_colors) for d in range(3)]
    j=json.dumps(doc,separators=(',',':')).encode(); j+=b' '*((-len(j))%4)
    result=struct.pack('<III',0x46546c67,2,12+8+len(j)+8+len(out))+struct.pack('<II',len(j),0x4e4f534a)+j+struct.pack('<II',len(out),0x004e4942)+out
    (SRC.parent/f'dragao-codex-{family}.glb').write_bytes(result)
    print(family,count,len(colors),len(result))
