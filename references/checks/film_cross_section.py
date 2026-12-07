import numpy as np
def run(edge=.35,D=.01,cell=.064,width=.45,dryT=7.,ab=.1025,full=.7625,tension=.00018,T=40.,rate=240.):
  n=int(1.4/cell)|1;x=(np.arange(n)-n//2)*cell;cov=np.clip((width/2-np.abs(x))/cell+.5,0,1)
  film=full*cov;dye=film.copy();inked=cov.copy();sat=np.zeros(n);soaked=np.zeros(n);fixed=np.zeros(n);water_w=cov.copy()
  dt=1/rate;pa=dt/cell**2;fl=cell**2/.035**2
  ss=lambda a,b,v:(lambda t:t*t*(3-2*t))(np.clip((v-a)/(b-a),0,1))
  for _ in range(int(T/dt)):
    c=np.maximum(water_w,inked*ss(.01,.05,sat));dep=film/np.maximum(c,.04)
    push=2*film-np.roll(film,1)-np.roll(film,-1)+fl*dep
    # face i|i+1
    f1,f2=film,np.roll(film,-1);c2=np.roll(c,-1);d2=np.roll(dep,-1);sh=np.minimum(c,c2);pin=1.1+.25
    op=np.maximum(sh,ss(pin,pin+.4,np.maximum(dep,d2)));p2=np.roll(push,-1);g=np.where(p2>push,f2,f1);tk=np.where(p2>push,f1,f2)
    op=op*(ss(.2,.35,g)*(1-ss(0,.04,tk))+ss(0,.04,tk))
    q=min(.24/(8+fl),tension*pa/cell**2)*np.minimum(g*g,1)*(p2-push)*op;q=np.clip(q,-.15*f1,.15*f2)*(np.maximum(f1,f2)>.002)
    y2=np.roll(dye,-1);qd=np.where(q>0,q/np.maximum(f2,1e-4)*y2,q/np.maximum(f1,1e-4)*dye)
    dr=np.clip(edge*.55*dt/cell*(np.minimum(f1,.3)-np.minimum(f2,.3))/.3,-.08,.08)*sh*(np.maximum(f1,f2)>.002)
    qd+=np.where(dr>0,-dr*dye,-dr*y2)+min(.12,D*pa)*np.minimum(f1,f2)*(y2/np.maximum(f2,1e-4)-dye/np.maximum(f1,1e-4))*(np.maximum(f1,f2)>.002)
    dn=((f2<f1)*(1-sh)*(f1>.002))+np.roll((f1<f2)*(1-sh)*(f2>.002),1)
    film=np.maximum(0,film+q-np.roll(q,1));dye=np.maximum(0,dye+qd-np.roll(qd,1))
    so=np.minimum(film,ab*.75*np.maximum(0,c-sat)*dt);s=so/np.maximum(film,1e-9);film=film-so;sat=sat+.9*so;soaked+=dye*s;dye=dye*(1-s)
    film=np.maximum(0,film-(1/dryT)*(1+.6*dn)*c*dt)
    st=np.clip((1-ss(0,.06,film/np.maximum(c,.04)))*7*dt,0,1);fixed+=dye*st;dye=dye*(1-st)
    sat=np.maximum(0,sat-.8/dryT*np.where(film>.002,.15,1)*dt)
    water_w=np.where(film>0,np.clip(np.maximum(c,film/1.1),0,1),0);inked=np.maximum(inked,water_w)
  t=(dye+soaked+fixed)/np.maximum(inked,.04);m=inked>.5
  return x[m],t[m]
if __name__=='__main__':
  for lab,k in(('default',{}),('no ring flow',dict(edge=0)),('ring off + no tension',dict(edge=0,tension=0)),('ring, mixing /25',dict(D=.0004)),('ring, 32 um cells',dict(cell=.032)),('ring, 16um cells',dict(cell=.016)),('ring, 1 mm line',dict(width=1.))):
    x,t=run(**k);print(lab,'total',round(t.sum(),2),'centre/max %.2f'%(t[len(t)//2]/t.max()),t.round(2))
