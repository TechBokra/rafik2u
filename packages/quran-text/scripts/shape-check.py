#!/usr/bin/env python3
"""CI check: shape every ayah with HarfBuzz using the bundled font after the display mapping.
Fails if any glyph is missing (.notdef). Requires `pip install uharfbuzz`."""
import json, pathlib, sys
import uharfbuzz as hb
root = pathlib.Path(__file__).resolve().parent.parent
data = json.loads((root / 'data/quran-hafs.json').read_text(encoding='utf-8'))
font = hb.Font(hb.Face(hb.Blob.from_file_path(str(root / 'fonts/AmiriQuran-Regular.ttf'))))
M = {'ٗ': 'ࣰ', 'ٞ': 'ࣱ', 'ٖ': 'ࣲ'}
missing = 0
for i, ayah in enumerate(data['ayahs']):
    buf = hb.Buffer(); buf.add_str(''.join(M.get(c, c) for c in ayah)); buf.guess_segment_properties()
    hb.shape(font, buf, {})
    n = sum(1 for g in buf.glyph_infos if g.codepoint == 0)
    if n: print(f'ayah id {i + 1}: {n} missing glyph(s)'); missing += n
if missing: sys.exit(f'{missing} missing glyphs')
print(f'HarfBuzz shaping: {len(data["ayahs"])} ayahs, 0 missing glyphs with the bundled font.')
