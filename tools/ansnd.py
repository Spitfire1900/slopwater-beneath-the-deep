import numpy as np,json,sys
d=sys.argv[1]; m=json.load(open(d+'/idx.json')); sr=m['sr']; L=lambda k,i:np.fromfile(f'{d}/{k}.{i}.s16','<i2')/32767
def spec(x,n=1024,h=256):
    x=np.pad(x,(0,n)); w=np.hanning(n); return np.array([np.abs(np.fft.rfft(x[i:i+n]*w)) for i in range(0,len(x)-n,h)]).T+1e-6
print(f"{'sound':14}{'n':>2}{'peak':>6}{'loud':>7}{'len':>6}{'centroid':>9}{'low%':>6}{'takes alike':>12}")
rows=[]
for k,n in m['idx'].items():
    pk=[];ld=[];ln=[];ce=[];lo=[];avg=[]
    for i in range(n):
        x=L(k,i); pk.append(abs(x).max()); w=int(.04*sr); e=np.convolve(x*x,np.ones(w)/w,'valid'); ld.append(10*np.log10(e.max()+1e-12)); c=np.cumsum(x*x); ln.append(np.searchsorted(c,c[-1]*.98)/sr)
        S=np.abs(np.fft.rfft(x,65536))**2; f=np.fft.rfftfreq(65536,1/sr); ce.append((S*f).sum()/S.sum()); lo.append(S[f<250].sum()/S.sum()*100); b=np.logspace(np.log10(40),np.log10(8000),120); g=np.array([S[(f>=b[j])&(f<b[j+1])].mean() if ((f>=b[j])&(f<b[j+1])).any() else 0 for j in range(119)]); avg.append(np.log(g+1e-9))
    sim=np.mean([np.corrcoef(avg[0],a)[0,1] for a in avg[1:]]) if n>1 else 1
    print(f"{k:14}{n:2}{np.mean(pk):6.2f}{np.mean(ld):7.1f}{np.mean(ln):6.2f}{np.mean(ce):9.0f}{np.mean(lo):6.0f}{sim:12.2f}")
def tile(k,i,W=300,H=170):
    S=20*np.log10(spec(L(k,i))); f=np.fft.rfftfreq(1024,1/sr); fy=np.logspace(np.log10(60),np.log10(12000),H)[::-1]; ix=np.clip(np.searchsorted(f,fy),1,len(f)-1); T=int(1.3*sr/256); A=np.full((len(f),T),-60.); A[:,:min(T,S.shape[1])]=S[:,:T]; A=A[ix][:,np.linspace(0,T-1,W).astype(int)]; return np.clip((A+45)/75,0,1)
G=[['plate_soft','plate_walk','plate_run','ov_wet'],['grate_soft','grate_walk','grate_run','ov_glass'],['tile_soft','tile_walk','tile_run','ov_flesh'],['water_soft','water_walk','water_run','plunge'],['door_open','door_close','door_locked','locker_close'],['valve_turn','valve_open','wheel_turn','glass_break'],['ov_rust','ov_paper','ov_blood','get_key']]
im=np.vstack([np.hstack([np.pad(tile(k,0),3,constant_values=1) for k in r]) for r in G]); a=(im*255).astype(np.uint8); open(d+'/sheet.pgm','wb').write(b'P5 %d %d 255\n'%(a.shape[1],a.shape[0])+a.tobytes())
