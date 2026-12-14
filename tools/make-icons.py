"""生成 TodoList 的图标（圆角方块 + 渐变 + 对勾），输出 Tauri 需要的各种尺寸。"""
import os
from PIL import Image, ImageDraw

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "todo-app", "src-tauri", "icons")
os.makedirs(OUT, exist_ok=True)

SIZE = 1024
TOP = (10, 132, 255)
BOTTOM = (0, 102, 204)

img = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))

grad = Image.new("RGB", (1, SIZE))
for y in range(SIZE):
    t = y / (SIZE - 1)
    grad.putpixel((0, y), tuple(int(TOP[i] + (BOTTOM[i] - TOP[i]) * t) for i in range(3)))
grad = grad.resize((SIZE, SIZE), Image.BILINEAR)

mask = Image.new("L", (SIZE, SIZE), 0)
ImageDraw.Draw(mask).rounded_rectangle([0, 0, SIZE - 1, SIZE - 1], radius=int(SIZE * 0.235), fill=255)
img.paste(grad, (0, 0), mask)

draw = ImageDraw.Draw(img)
width = int(SIZE * 0.088)
pts = [(0.28, 0.53), (0.44, 0.685), (0.735, 0.335)]
p = [(int(x * SIZE), int(y * SIZE)) for x, y in pts]
draw.line(p, fill=(255, 255, 255, 255), width=width, joint="curve")
for x, y in p:
    draw.ellipse([x - width // 2, y - width // 2, x + width // 2, y + width // 2], fill=(255, 255, 255, 255))

# 柔和内高光
hl = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
ImageDraw.Draw(hl).rounded_rectangle(
    [int(SIZE * 0.02), int(SIZE * 0.02), SIZE - int(SIZE * 0.02), SIZE - int(SIZE * 0.02)],
    radius=int(SIZE * 0.22),
    outline=(255, 255, 255, 46),
    width=max(2, SIZE // 180),
)
img = Image.alpha_composite(img, hl)

targets = {
    "32x32.png": 32,
    "128x128.png": 128,
    "128x128@2x.png": 256,
    "icon.png": 512,
    "Square30x30Logo.png": 30,
    "Square44x44Logo.png": 44,
    "Square71x71Logo.png": 71,
    "Square89x89Logo.png": 89,
    "Square107x107Logo.png": 107,
    "Square142x142Logo.png": 142,
    "Square150x150Logo.png": 150,
    "Square284x284Logo.png": 284,
    "Square310x310Logo.png": 310,
    "StoreLogo.png": 50,
}
for name, size in targets.items():
    img.resize((size, size), Image.LANCZOS).save(os.path.join(OUT, name))

img.save(
    os.path.join(OUT, "icon.ico"),
    format="ICO",
    sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
)
print("icons written to", os.path.abspath(OUT))
for f in sorted(os.listdir(OUT)):
    print(" ", f, os.path.getsize(os.path.join(OUT, f)), "bytes")
