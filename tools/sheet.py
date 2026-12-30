"""Assemble plusieurs captures en une planche : python3 tools/sheet.py sortie.png colonnes image1 image2 ..."""
import sys
from PIL import Image

out, cols, *files = sys.argv[1:]
cols = int(cols)
images = [Image.open(f).convert('RGB') for f in files]
w, h = images[0].size
rows = (len(images) + cols - 1) // cols
sheet = Image.new('RGB', (w * cols, h * rows))
for i, im in enumerate(images):
    sheet.paste(im.resize((w, h)), ((i % cols) * w, (i // cols) * h))
sheet.save(out)
