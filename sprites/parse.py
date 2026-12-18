import re, sys, json
from PIL import Image
def frames(path):
    s=open(path).read()
    out=[]
    for m in re.finditer(r'<g class="f f(\d+)">(.*?)</g>', s, re.S):
        g={}
        for r in re.finditer(r'<rect x="(\d+)" y="(\d+)" width="(\d+)" height="(\d+)" fill="(#[0-9a-f]+)"(?: opacity="[^"]*")?/>', m.group(2)):
            x,y,w,h,c=int(r[1]),int(r[2]),int(r[3]),int(r[4]),r[5]
            for yy in range(y,y+h):
                for xx in range(x,x+w): g[(xx,yy)]=c
        out.append(g)
    return out
def png(g, path, scale=12):
    im=Image.new('RGB',(26*scale,28*scale),(40,40,46))
    px=im.load()
    for (x,y),c in g.items():
        rgb=tuple(int(c[i:i+2],16) for i in (1,3,5))
        for a in range(scale):
            for b in range(scale): px[x*scale+a,y*scale+b]=rgb
    im.save(path)
if __name__=='__main__':
    for name in ('ren-idle','ren-dance'):
        fs=frames(f'/home/lucho/ZAZA/sprites/{name}.svg')
        print(name, len(fs), [len(f) for f in fs])
        for i,f in enumerate(fs): png(f, f'{name}-{i}.png')
