"""Kleine Kopien der Tagesbilder (800x533) nach assets/vorschau/<reise>/tag-<n>.jpg, z. B. für geteilte Links.
Die Originale bleiben unverändert. Ohne main.jpg wird das erste Bild aus ERSATZ genommen.
Schreibt außerdem die Maße aller Fotos nach _data/bildmasse.json, damit die Seite beim Laden nicht springt.
Aufruf im Repo: uv run --with pillow scripts/vorschaubilder.py   (nur fehlende; --alle erzeugt alles neu)"""
import json
import re
import sys
from pathlib import Path

from PIL import Image, ImageOps

REPO = Path(__file__).resolve().parent.parent
ERSATZ = ["main", "evening", "afternoon", "morning", "noon", "lunch", "dinner", "breakfast"]
GROESSE = (800, 533)


def tagesbild(ordner):
    bilder = sorted(p for p in ordner.iterdir() if p.suffix.lower() in (".jpg", ".jpeg", ".png"))
    for typ in ERSATZ:
        for bild in bilder:
            if re.fullmatch(rf"{typ}(-\d+)?", bild.stem):
                return bild
    return None


for eintrag in sorted(REPO.glob("journeys/*/tag-*.md")):
    ziel = REPO / "assets/vorschau" / eintrag.parent.name / f"{eintrag.stem}.jpg"
    ordner = eintrag.with_suffix("")
    if (ziel.exists() and "--alle" not in sys.argv) or not ordner.is_dir():
        continue
    quelle = tagesbild(ordner)
    if not quelle:
        print("kein Bild:", eintrag.relative_to(REPO))
        continue
    ziel.parent.mkdir(parents=True, exist_ok=True)
    bild = ImageOps.exif_transpose(Image.open(quelle)).convert("RGB")
    ImageOps.fit(bild, GROESSE, Image.LANCZOS).save(ziel, quality=74, optimize=True, progressive=True)
    print(ziel.relative_to(REPO), "aus", quelle.name)

masse = {}
for foto in sorted(REPO.glob("journeys/*/tag-*/*")):
    if foto.suffix.lower() not in (".jpg", ".jpeg", ".png", ".webp"):
        continue
    with Image.open(foto) as bild:
        breite, hoehe = bild.size
        if bild.getexif().get(0x0112, 1) >= 5:  # hochkant aufgenommen, der Browser dreht das Foto
            breite, hoehe = hoehe, breite
    masse.setdefault(foto.parts[-3], {}).setdefault(foto.parts[-2], {})[foto.name] = [breite, hoehe]
zeilen = [f'"{reise}": {{\n' + ",\n".join(f'  "{tag}": {json.dumps(fotos)}' for tag, fotos in tage.items()) + "\n}" for reise, tage in masse.items()]
(REPO / "_data/bildmasse.json").write_text("{\n" + ",\n".join(zeilen) + "\n}\n")
print(sum(len(f) for t in masse.values() for f in t.values()), "Fotos vermessen")
