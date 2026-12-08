"""Genera los íconos de la app (herramienta de desarrollo; no se usa en tiempo de ejecución).

Uso: python tools/generar-iconos.py   (necesita Pillow)
Crea icons/icon-192.png, icons/icon-512.png e icons/icon-maskable-512.png.
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

RAIZ = Path(__file__).resolve().parent.parent / "icons"
VERDE = (10, 31, 68, 255)         # #0a1f44 (azul marino)
VERDE_OSCURO = (31, 94, 255, 255)  # azul de acento (aro)
BLANCO = (255, 255, 255, 255)
FUENTE = "C:/Windows/Fonts/segoeuib.ttf"


def dibujar(tamano, maskable):
    s = tamano * 4  # sobremuestreo para bordes suaves
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if maskable:
        d.rectangle([0, 0, s, s], fill=VERDE)          # sin bordes: el sistema aplica su máscara
        radio_moneda = 0.26 * s                        # dentro de la zona segura (80 %)
    else:
        d.rounded_rectangle([0, 0, s - 1, s - 1], radius=int(s * 0.22), fill=VERDE)
        radio_moneda = 0.31 * s
    c = s / 2
    d.ellipse([c - radio_moneda * 1.06, c - radio_moneda * 1.06 + s * 0.012, c + radio_moneda * 1.06, c + radio_moneda * 1.06 + s * 0.012], fill=VERDE_OSCURO)
    d.ellipse([c - radio_moneda, c - radio_moneda, c + radio_moneda, c + radio_moneda], fill=BLANCO)
    fuente = ImageFont.truetype(FUENTE, int(radio_moneda * 1.55))
    d.text((c, c + radio_moneda * 0.04), "$", font=fuente, fill=VERDE, anchor="mm")
    return img.resize((tamano, tamano), Image.LANCZOS)


RAIZ.mkdir(exist_ok=True)
dibujar(192, False).save(RAIZ / "icon-192.png")
dibujar(512, False).save(RAIZ / "icon-512.png")
dibujar(512, True).save(RAIZ / "icon-maskable-512.png")
print("Íconos generados en", RAIZ)
