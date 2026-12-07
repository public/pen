# Squash the sheets saved by laid_fibres.py to fit office paper slopes, beside plain noise. Run both in one scratch folder: they save and read .npy files there.
import pathlib, sys
import numpy as np
sys.path.insert(0, str(pathlib.Path(__file__).parent))
import laid_fibres as d
from scipy.ndimage import gaussian_filter as G
T={24:.205,40:.14,56:.11,85:.078,169:.04}
def report(n,h):
    fits=[(sum(np.log(d.slope(h*k,p)[0]/t)**2 for p,t in T.items()),k) for k in np.geomspace(.03,3,120)]
    k=min(fits)[1]; g=h*k
    print(n,'height scale %.2f'%k,' '.join('%d:%.3f(%+.0f%%)'%(p,d.slope(g,p)[0],100*(d.slope(g,p)[0]/t-1)) for p,t in T.items()),'| Sq 30um-5mm %.1f  Sq<250um %.1f'%(d.sq(g),d.sq(g,1,250)))
for f in ('eucalyptus','softwood'):
    h=np.load(f+'.npy'); report(f,h)
    for c in (400,200): report(f+' minus slow part, sigma %dum'%c, h-G(h,c/d.STEP,mode='wrap'))
rng=np.random.default_rng(2)
noise=G(rng.normal(size=(d.N,d.N)),3,mode='wrap'); report('plain blurred noise, sigma 24um (control)',noise/noise.std()*5)
