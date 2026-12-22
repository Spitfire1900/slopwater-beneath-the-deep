import json,base64
l=json.load(open('lines.json')); json.dump({'lines':l,'data':{k:base64.b64encode(open(f'out/{k}.mp3','rb').read()).decode() for k in l}},open('pack.json','w'))
