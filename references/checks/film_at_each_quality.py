import numpy as np
from film_cross_section import run
for ab,nm in((.1025,'default absorbency'),(.0305,'smooth paper')):
  for edge in(.5,0):
    for lab,c,st in(('Low',148/1024,2),('Medium',148/1536,4),('High',148/2304,6),('Ultra',148/3072,8)):
      for w in(.45,.6):
        x,t=run(edge=edge,ab=ab,cell=c,width=w,rate=60.*st);m=len(t)//2
        print(nm,'ring',edge,lab,'%.0fum'%(c*1000),'line',w,'centre %.2f edge %.2f'%(t[m],t[0]),t[:m+1].round(2))
