import json, re, subprocess, zipfile
cues = json.load(open('cues.json'))
z = zipfile.ZipFile('base.pptx')
EMU, PX = 914400, 144
SHAPE = re.compile(r'<p:cNvPr id="\d+" name="([^"]*)".*?<a:off x="(-?\d+)" y="(-?\d+)"/><a:ext cx="(\d+)" cy="(\d+)"/>', re.S)
clips = []
for c in cues:
    n = c['slide']
    s = z.read(f'ppt/slides/slide{n}.xml').decode()
    # split per shape element to avoid regex spanning shapes
    parts = re.split(r'(?=<p:(?:sp|pic|graphicFrame|cxnSp)>)', s)
    shapes = []
    for p in parts:
        m = SHAPE.search(p)
        if m: shapes.append((m.group(1), *[int(v) for v in m.groups()[1:]]))
    bg = '0x0E2A33' if n in (1, 12) else 'white'
    covers = []
    for cue in c['cues']:
        for nm, x, y, w, h in shapes:
            if cue['groups'] and any(nm.startswith(g) for g in cue['groups']):
                pad = 0.18 if 'Mock editor' in nm else 0.06
                X = max(0, int((x / EMU - pad) * PX)); Y = max(0, int((y / EMU - pad) * PX))
                W = int((w / EMU + 2 * pad) * PX) + 2; H = int((h / EMU + 2 * pad) * PX) + 2
                covers.append((X, Y, max(W, 4), max(H, 4), cue['at']))
    d = c['duration']
    inputs = ['-loop', '1', '-t', str(d), '-i', f'frames/f-{n:02d}.png']
    filt, last = [], '[0:v]'
    for i, (X, Y, W, H, at) in enumerate(covers, 1):
        inputs += ['-f', 'lavfi', '-t', str(d), '-i', f'color=c={bg}:s={W}x{H}:r=30']
        filt.append(f'[{i}:v]format=rgba,fade=t=out:st={at}:d=0.5:alpha=1[c{i}]')
        filt.append(f'{last}[c{i}]overlay={X}:{Y}:shortest=1[v{i}]'); last = f'[v{i}]'
    filt.append(f'{last}fade=t=in:st=0:d=0.4,fade=t=out:st={d-0.4}:d=0.4,format=yuv420p[vo]')
    out = f'clip-{n:02d}.mp4'
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', *inputs, '-i', f'slides_audio/slide-{n:02d}.m4a',
                    '-filter_complex', ';'.join(filt), '-map', '[vo]', '-map', f'{len(covers)+1}:a',
                    '-r', '30', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-c:a', 'aac', '-b:a', '160k', '-t', str(d), out], check=True)
    clips.append(out); print(out, len(covers), 'covers')
open('clips.txt', 'w').write(''.join(f"file '{c}'\n" for c in clips))
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', 'clips.txt', '-c', 'copy', '-movflags', '+faststart', 'narratecue-partner-deck-narrated.mp4'], check=True)
print('done')
