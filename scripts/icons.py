"""Regenerates the Android and iOS icons and splash screens from the git rop mark."""
import io, pathlib
from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
BG = '#0d1b1e'
MARK = ('<path d="M46 20a18 18 0 1 0 4 12H34" fill="none" stroke="#3ee6b0" stroke-width="7" stroke-linecap="round"/>'
        '<circle cx="46" cy="20" r="5" fill="#ffc857"/>')

def render(page, w, h, mark, background=True):
    x, y = (w - mark) / 2, (h - mark) / 2
    fill = f'<rect width="{w}" height="{h}" fill="{BG}"/>' if background else ''
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}">{fill}'
           f'<svg x="{x}" y="{y}" width="{mark}" height="{mark}" viewBox="0 0 64 64">{MARK}</svg></svg>')
    page.set_viewport_size({'width': w, 'height': h})
    page.set_content(f'<style>body{{margin:0}}</style>{svg}')
    return Image.open(io.BytesIO(page.screenshot(omit_background=not background)))

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page()
    res = ROOT / 'android/app/src/main/res'
    for f in res.glob('mipmap-*/ic_launcher*.png'):
        size = Image.open(f).width
        foreground = 'foreground' in f.name
        render(page, size, size, int(size * (0.6 if foreground else 0.85)), not foreground).save(f)
    for f in list(res.glob('drawable*/splash.png')) + list((ROOT / 'ios/App/App/Assets.xcassets/Splash.imageset').glob('*.png')):
        w, h = Image.open(f).size
        render(page, w, h, int(min(w, h) * 0.22)).convert('RGB').save(f)
    # The App Store rejects icons with transparency.
    render(page, 1024, 1024, 820).convert('RGB').save(ROOT / 'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png')
    browser.close()
