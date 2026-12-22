import json,re,sys,os,subprocess,numpy as np,wave,difflib,warnings; warnings.filterwarnings('ignore')
from piper import PiperVoice, SynthesisConfig
from faster_whisper import WhisperModel
CAST={'HAL':(132,1.12),'RUTH':(37,1.08),'DANNY':(134,1.02),'OKAFOR':(24,1.15),'VELL':(19,1.10),'PELL':(7,1.0),'ME':(71,1.05)}
if len(sys.argv)>1: CAST.update(json.loads(sys.argv[1]))
lines=json.load(open('lines.json')); only=set(sys.argv[2].split(',')) if len(sys.argv)>2 else None
v=PiperVoice.load('model/m.onnx'); w=WhisperModel('base.en',device='cpu',compute_type='int8')
norm=lambda s:re.sub(r'[^a-z0-9 ]','',s.lower().replace('-',' ')).split()
os.makedirs('out',exist_ok=True); SR=22050; bad=[]
def trim(a):
    e=np.convolve(np.abs(a),np.ones(256)/256,'same'); i=np.where(e>.006)[0]; return a[max(0,i[0]-600):i[-1]+1800] if len(i) else a
for id,(who,txt) in lines.items():
    if only and who not in only and id not in only: continue
    best=None
    for take in range(6):
        s,l=CAST[who]; c=SynthesisConfig(speaker_id=s,length_scale=l*(1+.02*(take%3)),noise_scale=.6+.05*(take%2),noise_w_scale=.75)
        parts=[]
        for ch in v.synthesize(txt,c): parts+= [ch.audio_float_array, np.zeros(int(SR*.32),np.float32)]
        a=trim(np.concatenate(parts)); a16=np.interp(np.arange(0,len(a),SR/16000),np.arange(len(a)),a).astype(np.float32)
        t=' '.join(x.text for x in w.transcribe(np.concatenate([np.zeros(4000,np.float32),a16,np.zeros(8000,np.float32)]),beam_size=3)[0]); sc=difflib.SequenceMatcher(None,norm(txt),norm(t)).ratio()
        if best is None or sc>best[0]: best=(sc,a,t)
        if sc>=.97: break
    sc,a,t=best; a=a/np.sqrt((a[np.abs(a)>.01]**2).mean())*.13; a=np.tanh(a*1.1)/1.1
    with wave.open('out/t.wav','wb') as f: f.setnchannels(1); f.setsampwidth(2); f.setframerate(SR); f.writeframes((np.clip(a,-1,1)*32000).astype('<i2').tobytes())
    subprocess.run(['ffmpeg','-y','-loglevel','error','-i','out/t.wav','-ac','1','-b:a','40k',f'out/{id}.mp3'],check=True)
    if sc<.9: bad.append((id,round(sc,2),txt,t))
os.remove('out/t.wav')
print('low-confidence:'); [print(*b,sep=' | ') for b in bad]
