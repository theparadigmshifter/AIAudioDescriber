"""Adds narration auto-play, timed build-in fades and auto-advance to each slide of a pptxgenjs deck."""
import json, re, sys, zipfile, shutil
src, dst = sys.argv[1], sys.argv[2]
cues = json.load(open('cues.json'))
zin = zipfile.ZipFile(src)
zout = zipfile.ZipFile(dst, 'w', zipfile.ZIP_DEFLATED)
NAME = re.compile(r'<p:cNvPr id="(\d+)" name="([^"]*)"')

def fade(cid, spid, delay_ms):
    a, b, c = cid, cid + 1, cid + 2
    return (f'<p:par><p:cTn id="{a}" presetID="10" presetClass="entr" presetSubtype="0" fill="hold" nodeType="withEffect">'
            f'<p:stCondLst><p:cond delay="{delay_ms}"/></p:stCondLst><p:childTnLst>'
            f'<p:set><p:cBhvr><p:cTn id="{b}" dur="1" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn>'
            f'<p:tgtEl><p:spTgt spid="{spid}"/></p:tgtEl><p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr>'
            f'<p:to><p:strVal val="visible"/></p:to></p:set>'
            f'<p:animEffect transition="in" filter="fade"><p:cBhvr><p:cTn id="{c}" dur="500"/>'
            f'<p:tgtEl><p:spTgt spid="{spid}"/></p:tgtEl></p:cBhvr></p:animEffect></p:childTnLst></p:cTn></p:par>')

for item in zin.infolist():
    data = zin.read(item.filename)
    m = re.fullmatch(r'ppt/slides/slide(\d+)\.xml', item.filename)
    if m:
        n = int(m.group(1)); cue = cues[n - 1]
        s = data.decode()
        s = s.replace('<a:videoFile r:link=', '<a:audioFile r:link=')  # pptxgenjs writes audio as video
        shapes = NAME.findall(s)
        audio = next(int(i) for i, nm in shapes if nm == 'Narration')
        dur_ms = int(cue['duration'] * 1000)
        nid = 4
        effects = []
        for c in cue['cues']:
            for i, nm in shapes:
                if c['groups'] and any(nm.startswith(g) for g in c['groups']):
                    effects.append(fade(nid, int(i), int(c['at'] * 1000))); nid += 3
        play = (f'<p:par><p:cTn id="{nid}" presetID="1" presetClass="mediacall" presetSubtype="0" fill="hold" nodeType="withEffect">'
                f'<p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>'
                f'<p:cmd type="call" cmd="playFrom(0.0)"><p:cBhvr><p:cTn id="{nid+1}" dur="{dur_ms}" fill="hold"/>'
                f'<p:tgtEl><p:spTgt spid="{audio}"/></p:tgtEl></p:cBhvr></p:cmd></p:childTnLst></p:cTn></p:par>')
        nid += 2
        media = (f'<p:audio><p:cMediaNode vol="80000"><p:cTn id="{nid}" fill="hold" display="0"><p:stCondLst><p:cond delay="indefinite"/></p:stCondLst>'
                 f'<p:endCondLst><p:cond evt="onStopAudio" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:endCondLst></p:cTn>'
                 f'<p:tgtEl><p:spTgt spid="{audio}"/></p:tgtEl></p:cMediaNode></p:audio>')
        timing = ('<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst>'
                  '<p:par><p:cTn id="2" fill="hold"><p:stCondLst><p:cond delay="indefinite"/><p:cond evt="onBegin" delay="0"><p:tn val="2"/></p:cond></p:stCondLst><p:childTnLst>'
                  '<p:par><p:cTn id="3" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>'
                  + play + ''.join(effects) +
                  '</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>'
                  + media + '</p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>')
        transition = f'<p:transition spd="med" advTm="{dur_ms}"><p:fade/></p:transition>'
        assert '<p:timing' not in s and '<p:transition' not in s
        s = s.replace('</p:clrMapOvr>', '</p:clrMapOvr>' + transition + timing, 1)
        data = s.encode()
    zout.writestr(item, data)
zout.close()
print('ok')
