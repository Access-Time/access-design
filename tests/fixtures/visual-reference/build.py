"""Rebuild the standalone prototype after editing the viewer or design files."""
from pathlib import Path
import json
import base64

ROOT = Path(__file__).resolve().parent
DESIGN = ROOT / '.design'
FONT_MIME = {'.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf'}

def safe_paths():
    for path in DESIGN.rglob('*'):
        try:
            if path.is_file() and path.resolve().is_relative_to(DESIGN.resolve()):
                yield path
        except FileNotFoundError:
            continue

def read_files():
    files = {}
    for path in safe_paths():
        if path.suffix.lower() in {'.html', '.css', '.json'}:
            try:
                files[str(path.relative_to(DESIGN))] = path.read_text()
            except FileNotFoundError:
                continue
    return files

def read_folders():
    return sorted(str(p.relative_to(DESIGN)) for p in (DESIGN / 'screens').rglob('*') if p.is_dir() and p.resolve().is_relative_to(DESIGN.resolve()))

def read_fonts():
    fonts = {}
    for path in safe_paths():
        if path.suffix.lower() in FONT_MIME:
            try:
                fonts[str(path.relative_to(DESIGN))] = f'data:{FONT_MIME[path.suffix.lower()]};base64,' + base64.b64encode(path.read_bytes()).decode()
            except FileNotFoundError:
                continue
    return fonts

if __name__ == '__main__':
    bootstrap = 'window.DESIGN_FILES = ' + json.dumps(read_files()).replace('</', '<\\/') + ';\nwindow.FONT_ASSETS = ' + json.dumps(read_fonts()) + ';\nwindow.DESIGN_FOLDERS = ' + json.dumps(read_folders()) + ';'
    page = (ROOT / 'viewer.template.html').read_text().replace('/* DESIGN_FILES */', bootstrap)
    (ROOT / 'index.html').write_text(page)
    print(ROOT / 'index.html')
