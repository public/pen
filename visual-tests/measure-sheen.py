# Linear colour of the sheen, body and paper in swatch pictures, with paper white as 1.
import sys
from PIL import Image
import numpy as np
for f in sys.argv[1:]:
    im=Image.open(f).convert('RGB'); im.thumbnail((1200,1200))
    s=np.asarray(im).reshape(-1,3)/255.; l=np.where(s<=.04045,s/12.92,((s+.055)/1.055)**2.4)
    white=np.median(l[l.min(1)>.6],0); l=l/white; r,g,b=l.T
    lum=l@[.2126,.7152,.0722]
    sheen=l[(r>2*g)&(r>1.3*b)&(lum<.3)&(r>.04)]; body=l[((b>1.5*r)|(g>1.5*r))&(lum<.4)]; dark=l[lum<np.percentile(lum,.5)]
    if len(sheen)<200: print(f,'few'); continue
    top=sheen[sheen[:,0]>np.percentile(sheen[:,0],90)]
    p=lambda a:' '.join('%.3f'%v for v in np.median(a,0))
    print(f.split('/')[-1][:30].ljust(31),'sheen',p(sheen),'| strongest',p(top),'| body',p(body),'| darkest',p(dark))
