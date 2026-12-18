#!/usr/bin/env python3
"""Build the static hand-in folder `publish/` at the root of the repository from the main page (index.html).

Copies only what index.html needs (page, style, script, three.js, Space Mono, data-web/), renames every file and
folder to lowercase-with-hyphens (web hosts are case-sensitive) and rewrites the references to match. The source
project is not changed. Run again after any change to the site:

    python3 glacier-prototype/tools/build_publish.py
"""
import re
import shutil
from pathlib import Path

SRC = Path(__file__).resolve().parents[1]          # glacier-prototype/
OUT = SRC.parent / 'publish'                        # <repo>/publish/
KEEP = {'README.md', 'preview.png'}                 # written by hand, kept across rebuilds


def kebab(name: str) -> str:
    """OrbitControls.js -> orbit-controls.js, SpaceMono-Bold.ttf -> space-mono-bold.ttf"""
    stem, dot, ext = name.partition('.')
    stem = re.sub(r'(?<=[a-z0-9])(?=[A-Z])', '-', stem).replace('_', '-').lower()
    return stem + dot + ext.lower()


def main():
    OUT.mkdir(exist_ok=True)
    for p in OUT.iterdir():                          # clean everything except the hand-written files
        if p.name in KEEP:
            continue
        shutil.rmtree(p) if p.is_dir() else p.unlink()

    # three.js: lowercase file names, and the imports between the add-ons follow
    renames = {}
    for f in sorted((SRC / 'lib/three').rglob('*')):
        if not f.is_file():
            continue
        rel = f.relative_to(SRC / 'lib/three')
        new = 'license.txt' if f.name == 'LICENSE' else kebab(f.name)
        renames[f.name] = new
        dst = OUT / 'lib/three' / rel.parent / new
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(f, dst)
    for f in (OUT / 'lib/three').rglob('*.js'):
        s = f.read_text(encoding='utf-8')
        for old, new in renames.items():
            if old != new and old.endswith('.js'):
                s = s.replace('/' + old + "'", '/' + new + "'").replace('/' + old + '"', '/' + new + '"')
        f.write_text(s, encoding='utf-8')

    # Space Mono
    fdir = OUT / 'fonts/space-mono'
    fdir.mkdir(parents=True)
    for f in (SRC / 'fonts/spacemono').iterdir():
        if f.is_file() and not f.name.startswith('.'):
            shutil.copy2(f, fdir / kebab(f.name))

    # data: alti3d/L0..L2 -> l0..l2, everything else is already lowercase
    def data_name(p: Path) -> str:
        return re.sub(r'^L(\d)$', r'l\1', p.name)
    for f in sorted((SRC / 'data-web').rglob('*')):
        if not f.is_file() or f.name.startswith('.'):
            continue
        parts = [data_name(Path(x)) for x in f.relative_to(SRC / 'data-web').parts]
        dst = OUT / 'data-web' / Path(*parts)
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(f, dst)

    # page, style, script with the references rewritten
    (OUT / 'css').mkdir()
    css = (SRC / 'css/map.css').read_text(encoding='utf-8')
    css = re.sub(r'\.\./fonts/spacemono/([A-Za-z\-]+\.ttf)', lambda m: '../fonts/space-mono/' + kebab(m.group(1)), css)
    (OUT / 'css/map.css').write_text(css, encoding='utf-8')

    (OUT / 'js').mkdir()
    js = (SRC / 'js/realmap.js').read_text(encoding='utf-8')
    js = re.sub(r"(from 'three/addons/(?:[a-z]+/)?)([A-Za-z]+\.js)'", lambda m: m.group(1) + kebab(m.group(2)) + "'", js)
    assert js.count('alti3d/L${k}/') == 1, 'alti3d path changed in realmap.js; update build_publish.py'
    js = js.replace('alti3d/L${k}/', 'alti3d/l${k}/')
    (OUT / 'js/realmap.js').write_text(js, encoding='utf-8')

    shutil.copy2(SRC / 'index.html', OUT / 'index.html')

    # checks: no upper case or spaces in names, no absolute or remote paths in what the page loads
    bad = [str(p.relative_to(OUT)) for p in OUT.rglob('*') if p.name not in KEEP and re.search(r'[A-Z ]', p.name)]
    assert not bad, f'names with capitals or spaces: {bad}'
    for f in [OUT / 'index.html', OUT / 'css/map.css', OUT / 'js/realmap.js']:
        s = f.read_text(encoding='utf-8')
        assert '/Users/' not in s, f'absolute path in {f}'
        assert not re.search(r'(src|href)="/', s), f'root-absolute path in {f}'
    size = sum(p.stat().st_size for p in OUT.rglob('*') if p.is_file())
    print(f'publish/ ready: {sum(1 for p in OUT.rglob("*") if p.is_file())} files, {size / 1e6:.0f} MB')


if __name__ == '__main__':
    main()
