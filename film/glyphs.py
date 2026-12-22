# The letters' own outlines, for letters that have a thickness: Archivo at the weights the film uses, into src/glyphs.json.
#   pip install fonttools brotli && python3 glyphs.py
import json, sys
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.recordingPen import DecomposingRecordingPen
CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 .,:!?'’“”-+"
out = {}
for name, wght, wdth in [('600', 600, 100), ('540', 540, 100), ('900w', 900, 125)]:
    f = instantiateVariableFont(TTFont('../site/public/fonts/archivo.woff2'), {'wght': wght, 'wdth': wdth})
    gs, cmap, em = f.getGlyphSet(), f.getBestCmap(), f['head'].unitsPerEm
    g = {}
    for ch in CHARS:
        if ord(ch) not in cmap: continue
        pen = DecomposingRecordingPen(gs)
        gs[cmap[ord(ch)]].draw(pen)
        g[ch] = {'w': gs[cmap[ord(ch)]].width / em, 'd': [[op[0]] + [round(v / em, 5) for p in args if p for v in p] for op, args in pen.value]}
    out[name] = g
json.dump(out, open('src/glyphs.json', 'w'), separators=(',', ':'), ensure_ascii=False)
print({k: len(v) for k, v in out.items()})
