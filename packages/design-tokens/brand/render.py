# Renders brand assets from the SVG sources. Run: python3 render.py (needs rsvg-convert + playwright chromium).
import subprocess, base64, pathlib, asyncio
from playwright.sync_api import sync_playwright
H = pathlib.Path(__file__).parent
ROOT = H.parent.parent.parent
mob = ROOT / 'apps/mobile/assets'; mob.mkdir(parents=True, exist_ok=True)
def rsvg(src, out, w, bg=None):
    cmd = ['rsvg-convert', '-w', str(w), str(src), '-o', str(out)] + (['-b', bg] if bg else [])
    subprocess.run(cmd, check=True)
mark = (H / 'mark.svg').read_text()
# Full-bleed square icon (launchers mask it), adaptive foreground scaled to the safe zone, monochrome.
(H / 'icon-square.svg').write_text(mark.replace('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">',
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><rect width="1024" height="1024" fill="#164638"/>'))
(H / 'adaptive-foreground.svg').write_text(mark.replace('viewBox="0 0 1024 1024">', 'viewBox="-128 -118 1280 1280">'))
rsvg(H / 'icon-square.svg', mob / 'icon.png', 1024)
rsvg(H / 'adaptive-foreground.svg', mob / 'adaptive-icon.png', 1024)
font = base64.b64encode((H / 'fonts/ibm-plex-sans-arabic-arabic-700-normal.woff2').read_bytes()).decode()
mark_b64 = base64.b64encode(mark.encode()).decode()
html = f'''<html><head><style>@font-face{{font-family:P;src:url(data:font/woff2;base64,{font})}}
body{{margin:0;background:transparent}} .l{{display:flex;flex-direction:column;align-items:center;gap:8px;width:820px;padding:20px 0;direction:rtl}}
.l img{{width:360px;height:360px}} .w{{font:700 150px/1 P;color:#F1F2E9;letter-spacing:0}} .t{{font:700 34px/1.4 P;color:#E9D5A7}}</style></head>
<body><div class="l" id="splash"><img src="data:image/svg+xml;base64,{mark_b64}"><div class="w">رفيق</div><div class="t">رفيقك في حفظ القرآن ومراجعته</div></div>
<div id="word" style="display:inline-block;padding:10px 24px;font:700 150px/1.3 P;color:#164638">رفيق</div></body></html>'''
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(device_scale_factor=2); pg.set_content(html); pg.wait_for_timeout(300)
    pg.locator('#splash').screenshot(path=str(mob / 'splash.png'), omit_background=True)
    pg.locator('#word').screenshot(path=str(H / 'wordmark.png'), omit_background=True)
    b.close()
for app in ['web', 'admin']:
    pub = ROOT / f'apps/{app}/public'; pub.mkdir(exist_ok=True)
    (pub / 'favicon.svg').write_text((H / 'icon-square.svg').read_text())
    rsvg(H / 'icon-square.svg', pub / 'apple-touch-icon.png', 180)
    rsvg(H / 'icon-square.svg', pub / 'icon-192.png', 192)
    rsvg(H / 'icon-square.svg', pub / 'icon-512.png', 512)
rsvg(H / 'icon-square.svg', H / 'icon-preview-192.png', 192)
print('ok')
