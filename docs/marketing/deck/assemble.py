import json, subprocess, wave, os
n = json.load(open('narration.json'))
LEAD, GAP, TAIL, RATE = 0.6, 0.35, 1.2, 24000
def dur(f):
    return float(subprocess.run(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',f],capture_output=True,text=True).stdout)
cues, k = [], 0
os.makedirs('slides_audio', exist_ok=True)
for si, sl in enumerate(n, 1):
    t, parts, slide_cues = LEAD, [], []
    for groups, text in sl:
        k += 1
        f = f'vo/vo-{k:02d}.wav'
        slide_cues.append({'groups': groups, 'at': round(max(0, t - 0.15), 2)})
        parts.append((f, t))
        t += dur(f) + GAP
    total = round(t - GAP + TAIL, 2)
    # mix: silence base + each part at its offset
    inputs = ['-f', 'lavfi', '-t', str(total), '-i', f'anullsrc=r={RATE}:cl=mono']
    filt, labels = [], ['[0]']
    for i, (f, off) in enumerate(parts, 1):
        inputs += ['-i', f]
        filt.append(f'[{i}]adelay={int(off*1000)}[a{i}]'); labels.append(f'[a{i}]')
    filt.append(''.join(labels) + f'amix=inputs={len(labels)}:normalize=0,loudnorm=I=-16:TP=-1.5[o]')
    out = f'slides_audio/slide-{si:02d}.m4a'
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', *inputs, '-filter_complex', ';'.join(filt), '-map', '[o]', '-ar', '48000', '-c:a', 'aac', '-b:a', '160k', '-t', str(total), out], check=True)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', out, '-c:a', 'libmp3lame', '-b:a', '128k', out.replace('.m4a', '.mp3')], check=True)
    cues.append({'slide': si, 'duration': total, 'cues': slide_cues})
json.dump(cues, open('cues.json', 'w'), indent=1)
print('total minutes', round(sum(c['duration'] for c in cues) / 60, 1), [c['duration'] for c in cues])
