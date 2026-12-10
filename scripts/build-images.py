#!/usr/bin/env python3
"""원본 이미지(gamja_image/, background_image/)를 웹용으로 줄여 client/src/assets/ 에 넣는다.

    python3 scripts/build-images.py        # Pillow 필요: pip install pillow

원본은 장당 8MB 안팎이라 그대로는 쓸 수 없다. 여기서 만드는 것:
  bg/*.webp      배경 (1920x1080)
  thumb/*.webp   배경 한가운데를 잘라 낸 작은 그림 (128x128, 안내 문구 옆 아이콘용)
  art/*.webp     감자 전신 사진 (960x960)
  card/*.webp    얼굴 중심 3:2 사진 (360x240, 대기실 직업 카드용)
  avatar/*.webp  얼굴 중심으로 잘라 낸 아바타 (192x192)
  ../../public/  파비콘
새 이미지를 추가하면 아래 표에 한 줄 넣고 다시 실행하면 된다.
"""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'client' / 'src' / 'assets'
PUBLIC = ROOT / 'client' / 'public'

# 이름: (원본 파일, 작은 그림으로 잘라 낼 정사각형의 중심 x, y, 한 변의 절반) — x는 너비, y와 절반은 높이에 대한 비율
BACKGROUNDS = {
    'day':     ('낮광장',     0.500, 0.420, 0.300),
    'night':   ('밤광장',     0.500, 0.420, 0.300),
    'court':   ('재판장',     0.500, 0.510, 0.260),
    'defense': ('최후의변론', 0.506, 0.550, 0.300),
    'vote':    ('투표',       0.500, 0.480, 0.270),
}

# 이름: (원본 파일, 아바타로 잘라 낼 정사각형의 중심 x, y, 한 변의 절반) — 좌표는 0~1 비율
ROLES = ('citizen', 'mafia', 'police', 'doctor', 'medium', 'politician', 'lover')
POTATOES = {
    'citizen':    ('일반감자',           0.390, 0.325, 0.275),
    'mafia':      ('마피아감자',         0.470, 0.335, 0.290),
    'police':     ('경찰감자',           0.500, 0.375, 0.340),
    'doctor':     ('의사감자',           0.485, 0.390, 0.320),
    'medium':     ('영매감자',           0.500, 0.375, 0.320),
    'politician': ('정치인감자',         0.500, 0.420, 0.390),
    'lover':      ('커플감자',           0.500, 0.400, 0.385),
    'killed':     ('마피아한테죽은감자', 0.490, 0.430, 0.310),
    'defense':    ('최후의변론감자',     0.540, 0.470, 0.290),
    'spared':     ('투표로사는감자',     0.465, 0.410, 0.255),
    'executed':   ('투표로죽는감자',     0.500, 0.445, 0.265),
}


def save(im: Image.Image, path: Path, quality: int) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    im.save(path, 'WEBP', quality=quality, method=6)
    print(f'{path.relative_to(ROOT)}  {im.width}x{im.height}  {path.stat().st_size // 1024}KB')


def main() -> None:
    for name, (src, cx, cy, half) in BACKGROUNDS.items():
        im = Image.open(ROOT / 'background_image' / f'{src}.png').convert('RGB')
        save(im.resize((1920, 1080), Image.LANCZOS), OUT / 'bg' / f'{name}.webp', 78)
        w, h = im.size
        box = tuple(round(v) for v in (cx * w - half * h, (cy - half) * h, cx * w + half * h, (cy + half) * h))
        save(im.crop(box).resize((128, 128), Image.LANCZOS), OUT / 'thumb' / f'{name}.webp', 82)

    for name, (src, cx, cy, half) in POTATOES.items():
        im = Image.open(ROOT / 'gamja_image' / f'{src}.png').convert('RGB')
        save(im.resize((960, 960), Image.LANCZOS), OUT / 'art' / f'{name}.webp', 80)
        w, h = im.size
        box = tuple(round(v) for v in ((cx - half) * w, (cy - half) * h, (cx + half) * w, (cy + half) * h))
        assert box[0] >= 0 and box[1] >= 0 and box[2] <= w and box[3] <= h, f'{name}: 자를 영역이 사진 밖으로 나갑니다 {box}'
        save(im.crop(box).resize((192, 192), Image.LANCZOS), OUT / 'avatar' / f'{name}.webp', 84)
        if name not in ROLES:
            continue
        # 직업 카드: 같은 얼굴을 가운데 두고 가로로 넓게 (사진 밖으로 나가지 않게 안쪽으로 민다)
        hw = min(0.5, half * 1.5)
        hh = hw / 1.5
        kx, ky = min(max(cx, hw), 1 - hw), min(max(cy, hh), 1 - hh)
        box = tuple(round(v) for v in ((kx - hw) * w, (ky - hh) * h, (kx + hw) * w, (ky + hh) * h))
        save(im.crop(box).resize((360, 240), Image.LANCZOS), OUT / 'card' / f'{name}.webp', 82)

    # 파비콘: 일반 감자 얼굴을 동그랗게
    src, cx, cy, half = POTATOES['spared']
    im = Image.open(ROOT / 'gamja_image' / f'{src}.png').convert('RGBA')
    w, h = im.size
    face = im.crop(tuple(round(v) for v in ((cx - half) * w, (cy - half) * h, (cx + half) * w, (cy + half) * h)))
    PUBLIC.mkdir(parents=True, exist_ok=True)
    for size, fname in ((64, 'favicon.png'), (180, 'apple-touch-icon.png')):
        big = face.resize((size * 4, size * 4), Image.LANCZOS)
        mask = Image.new('L', big.size, 0)
        ImageDraw.Draw(mask).ellipse((0, 0, big.width - 1, big.height - 1), fill=255)
        if fname.startswith('favicon'):
            big.putalpha(mask)
        big.resize((size, size), Image.LANCZOS).save(PUBLIC / fname)
        print(f'client/public/{fname}  {size}x{size}')


if __name__ == '__main__':
    main()
