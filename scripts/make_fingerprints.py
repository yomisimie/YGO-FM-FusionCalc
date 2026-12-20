"""Makes data/fingerprints.js, which "Read from game" uses to recognise cards.

Usage: python scripts/make_fingerprints.py <folder with pictures>   (needs Pillow)

The folder must hold one picture per card, named after its ID (1.png to 722.png):
320x240 captures of the in-game card screen, such as the ones in Yugipedia's
"Gallery of Yu-Gi-Oh! Forbidden Memories cards (North American English)".

A fingerprint is the card's artwork shrunk to COLS x ROWS pixels, with 4 bits for
each colour value. All fingerprints are stored in card ID order as one base64 text.
"""
import base64
import json
import sys
from pathlib import Path

from PIL import Image

COLS, ROWS = 25, 25
ARTWORK = (22, 50, 122, 152)  # Where the card screen shows the artwork

root = Path(__file__).resolve().parent.parent
pictures = Path(sys.argv[1])
cards = json.loads((root / "data" / "Cards.json").read_text(encoding="utf8"))

values = bytearray()
for card_id in range(1, len(cards) + 1):
    picture = Image.open(pictures / f"{card_id}.png").convert("RGB")
    if picture.size != (320, 240):
        sys.exit(f"{card_id}.png is {picture.size}, expected 320x240")
    values += picture.crop(ARTWORK).resize((COLS, ROWS), Image.BOX).tobytes()

nibbles = [round(value / 17) for value in values]
packed = bytes(high << 4 | low for high, low in zip(nibbles[::2], nibbles[1::2]))
fields = {"cols": COLS, "rows": ROWS, "data": base64.b64encode(packed).decode("ascii")}
output = root / "data" / "fingerprints.js"
output.write_text(f"var cardFingerprints = {json.dumps(fields)};\n", encoding="ascii")
print(f"Wrote fingerprints for {len(cards)} cards, {output.stat().st_size // 1024} KB")
