# Lay flat ribbons one by one on a periodic grid (Niskanen 1997 bending rule), then compare slopes and Sq with measurements.
import numpy as np, sys
from scipy.ndimage import gaussian_filter, uniform_filter
from scipy.ndimage import maximum_filter1d
STEP=8.0; N=768
def sheet(rng, gsm=80, width=19., length=800., thick=5., layer_gsm=5., maxslope=0.3, soft=0.3):
    top=np.zeros((N,N)); area=(N*STEP)**2
    n=int(gsm/layer_gsm*area/(width*length))
    for k in range(n):
        L=length*np.exp(rng.normal(0,.4)-.08); w=max(STEP,width*(1+.3*rng.normal())); t=max(1.5,thick*(1+.3*rng.normal()))
        m=max(4,int(L/(STEP*.7))); s=(np.arange(m)-m/2)*STEP*.7
        a=rng.uniform(0,np.pi)+rng.normal(0,.8)*s/L
        cx=rng.uniform(0,N)+np.cumsum(np.cos(a))*.7; cy=rng.uniform(0,N)+np.cumsum(np.sin(a))*.7
        j=np.arange(-w/2+STEP*.35,w/2,STEP*.7)/STEP
        X=np.round(cx[:,None]-np.sin(a)[:,None]*j).astype(int)%N; Y=np.round(cy[:,None]+np.cos(a)[:,None]*j).astype(int)%N
        under=top[Y,X].mean(1)*soft+top[Y,X].max(1)*(1-soft)
        d=maxslope*STEP*.7; i=np.arange(m)
        z=np.maximum(np.maximum.accumulate(under+d*i)-d*i, (np.maximum.accumulate((under-d*i)[::-1])[::-1])+d*i)
        Z=np.broadcast_to((z+t)[:,None],X.shape)
        np.maximum.at(top,(Y,X),Z)
    return top
def sq(h,lo=30,hi=5000):  # Gaussian cut-offs in um, as in the profilometer note; sigma = 0.187*cutoff
    f=gaussian_filter(h,.187*lo/STEP,mode='wrap'); 
    if hi<N*STEP: f=f-gaussian_filter(f,.187*hi/STEP,mode='wrap')
    return (f-f.mean()).std()
def slope(h,px):
    b=max(1,round(px/STEP)); M=N//b*b; q=h[:M,:M].reshape(M//b,b,M//b,b).transpose(0,2,1,3)
    u=(np.arange(b)-(b-1)/2)*STEP; v=(u**2).sum()*b
    gx=(q*u).sum((2,3))/v; gy=(q*u[:,None]).sum((2,3))/v; g=np.hypot(gx,gy)
    return (g/np.sqrt(1+g*g)).mean(), b*STEP
if __name__=='__main__':
    print('target NC State  24:.205 42:.14 56:.11 85:.078 169:.04 ; Sq copy 2.9 (30um-5mm), 3.2 (waviness 250um removed)')
    for name,kw in {'eucalyptus':{}, 'eucalyptus stiff':dict(maxslope=.1),'eucalyptus floppy':dict(maxslope=.8),'softwood':dict(width=30.,length=2000.,layer_gsm=7.)}.items():
        h=sheet(np.random.default_rng(1),**kw)
        for press in (1,):
            print(name,'raw Sq %.1f'%h.std(),'Sq 30um-5mm %.1f'%sq(h),'Sq 0-250um %.1f'%sq(h,1,250),' '.join('%d:%.3f'%(slope(h,p)[1],slope(h,p)[0]) for p in (24,40,56,85,169)), 'mean thickness %.0f'%h.mean())
        np.save(name.replace(' ','-')+'.npy',h)
