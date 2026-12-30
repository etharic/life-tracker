"""Compares two folders of screenshots:  python compare.py original inside out
Writes a side-by-side picture (original, inside, difference) of every pair that differs, and a summary."""
import os, sys
from PIL import Image, ImageChops
a, b, out = sys.argv[1:4]
os.makedirs(out, exist_ok=True)
same = 0
for mode in ('light', 'dark'):
    names = sorted({f for d in (a, b) for f in os.listdir(f'{d}/{mode}') if f.endswith('.png')})
    for n in names:
        pa, pb = f'{a}/{mode}/{n}', f'{b}/{mode}/{n}'
        if not (os.path.exists(pa) and os.path.exists(pb)):
            print(f'{mode}/{n}: only in one'); continue
        x, y = Image.open(pa).convert('RGB'), Image.open(pb).convert('RGB')
        if x.size != y.size:
            print(f'{mode}/{n}: size {x.size} {y.size}'); continue
        d = ImageChops.difference(x, y).convert('L').point(lambda v: 255 if v > 8 else 0)
        box = d.getbbox()
        if not box:
            same += 1; continue
        share = d.histogram()[255] / (x.size[0] * x.size[1]) * 100
        print(f'{mode}/{n}: {share:.3f}% differs, in {box}')
        w, h = x.size; sheet = Image.new('RGB', (w * 3, h))
        for i, im in enumerate((x, y, d.convert('RGB'))): sheet.paste(im, (w * i, 0))
        sheet.resize((w * 3 // 2, h // 2)).save(f'{out}/{mode}-{n}')
print('identical:', same)
