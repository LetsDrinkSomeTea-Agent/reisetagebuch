"""Erzeugt die Dateien der Reisekarte (/karte/) aus den Einträgen und den Daten unter _data/.

    uv run --with shapely --with mapbox-vector-tile --with pyyaml scripts/reisekarte.py [reise ...]
    ... scripts/reisekarte.py --ohne-stadtkarten    nur Texte und Strecken, ohne neue Kartenkacheln

Liest   _data/routen/<reise>.yml, _data/orte/<stadt>.yml, _data/cities.yml, _data/wegpunkte.yml, journeys/<reise>/*.md
Schreibt assets/karte/<reise>.json (Verlauf, Orte, Tage) und assets/karte/<reise>/<stadt>.json (Kartenbild, wird bei Bedarf geladen)
         assets/karte/<reise>.svg (kleine Vorschau auf der Reiseseite)

Kartendaten: Natural Earth über world-atlas (Übersicht), OpenStreetMap über OpenFreeMap/OpenMapTiles (Städte).
Die Vereinfachung der Stadtkarten folgt dpsg-balingen/gpx-minimap (MIT)."""
import gzip
import json
import math
import re
import sys
import urllib.request
from pathlib import Path

import mapbox_vector_tile
import yaml
from shapely import affinity, make_valid
from shapely.geometry import LineString, MultiLineString, MultiPoint, Polygon, box, shape
from shapely.ops import linemerge, unary_union

REPO = Path(__file__).resolve().parent.parent
ZIEL = REPO / "assets/karte"
CACHE = Path.home() / ".cache/reisekarte"
AGENT = {"User-Agent": "reisekarte/1.0"}
ERDE = 6378137  # Radius in m
B, H = 1000, 833  # Zeichenfläche einer Stadtkarte
KEINE_ORTE = {"nachtzug", "flugzeug", "zuhause"}


def lade_yaml(pfad):
    return yaml.safe_load((REPO / pfad).read_text())


def hole(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=AGENT), timeout=60) as antwort:
        daten = antwort.read()
    return gzip.decompress(daten) if daten[:2] == b"\x1f\x8b" else daten


def merkator(breite, laenge, r):
    """Mercator, y zeigt nach unten"""
    return math.radians(laenge) * r, -math.log(math.tan(math.pi / 4 + math.radians(breite) / 2)) * r


def welt(breite, laenge):
    """Koordinaten der Übersichtskarte: Mercator mit Erdradius 1000"""
    return merkator(breite, laenge, 1000)


def rund(punkte, stellen=2):
    return [[round(x, stellen), round(y, stellen)] for x, y in punkte]


def teile(g):
    return list(getattr(g, "geoms", [g]))


def pfad(g, stellen):
    """Geometrie als SVG-Pfad für Path2D"""
    aus = []
    for t in teile(g):
        if t.is_empty:
            continue
        if t.geom_type == "Polygon":
            ringe, ende = [t.exterior, *t.interiors], "Z"
        elif "Line" in t.geom_type:
            ringe, ende = [t], ""
        else:
            continue
        for ring in ringe:
            aus.append("M" + "L".join(f"{round(x, stellen):g} {round(y, stellen):g}" for x, y in ring.coords) + ende)
    return "".join(aus)


# ---------- Übersichtskarte ----------

def weltatlas(aufloesung):
    """Länder aus world-atlas: Landflächen und Grenzen in Grad"""
    CACHE.mkdir(parents=True, exist_ok=True)
    datei = CACHE / f"countries-{aufloesung}.json"
    if not datei.exists():
        datei.write_bytes(hole(f"https://cdn.jsdelivr.net/npm/world-atlas@2/countries-{aufloesung}.json"))
    topo = json.loads(datei.read_text())
    (sx, sy), (tx, ty) = topo["transform"]["scale"], topo["transform"]["translate"]
    boegen = []
    for bogen in topo["arcs"]:
        x = y = 0
        punkte = []
        for dx, dy in bogen:
            x, y = x + dx, y + dy
            punkte.append((x * sx + tx, y * sy + ty))
        boegen.append(punkte)

    def polygone(geometrie):
        gruppen = geometrie["arcs"] if geometrie["type"] == "MultiPolygon" else [geometrie["arcs"]]
        for gruppe in gruppen:
            ringe = []
            for ring in gruppe:
                punkte = []
                for i in ring:
                    punkte += (boegen[i] if i >= 0 else boegen[~i][::-1])[1 if punkte else 0:]
                ringe.append(punkte)
            yield ringe

    land = [r for g in topo["objects"]["land"]["geometries"] for r in polygone(g)]
    nutzung = {}
    for nr, g in enumerate(topo["objects"]["countries"]["geometries"]):
        if g.get("type") not in ("Polygon", "MultiPolygon"):
            continue
        for gruppe in g["arcs"] if g["type"] == "MultiPolygon" else [g["arcs"]]:
            for ring in gruppe:
                for i in ring:
                    nutzung.setdefault(i if i >= 0 else ~i, set()).add(nr)
    grenzen = [boegen[i] for i, laender in nutzung.items() if len(laender) > 1]
    return land, grenzen


def fortlaufend(punkte):
    """Längengrade ohne Sprung an der Datumsgrenze, sonst zieht sich ein Streifen quer über die Karte"""
    aus, versatz = [], 0
    for i, (lo, la) in enumerate(punkte):
        if i and abs(lo - punkte[i - 1][0]) > 180:
            versatz += 360 if lo < punkte[i - 1][0] else -360
        aus.append((lo + versatz, la))
    # Die Antarktis reicht einmal um die Erde und bleibt, wie sie ist
    return punkte if versatz else aus


def uebersicht(aufloesung, ausschnitt):
    west, sued, ost, nord = ausschnitt
    x0, y0 = welt(nord, west)
    x1, y1 = welt(sued, ost)
    rahmen = box(x0, y0, x1, y1)
    land, grenzen = weltatlas(aufloesung)
    projektion = lambda punkte: [welt(max(-85, min(85, la)), lo) for lo, la in fortlaufend(punkte)]
    umlauf = 2000 * math.pi  # eine Erdumrundung in Karteneinheiten
    flaechen = []
    for aussen, *innen in land:
        if len(aussen) < 4:  # entartete Kleinstinseln in den 10m-Daten
            continue
        p = Polygon(projektion(aussen), [projektion(i) for i in innen if len(i) > 3])
        # Land jenseits der Datumsgrenze kann um eine Umrundung verschoben sein
        for q in (p, affinity.translate(p, umlauf), affinity.translate(p, -umlauf)):
            if not q.envelope.intersects(rahmen):
                continue
            for t in teile(make_valid(q).intersection(rahmen)):
                if t.geom_type == "Polygon" and t.area > 0:
                    flaechen.append([[round(v, 2) for v in t.bounds], pfad(t, 2)])
    linien = MultiLineString([projektion(g) for g in grenzen]).intersection(rahmen)
    return {"box": [round(v, 2) for v in (x0, y0, x1, y1)], "land": flaechen, "grenzen": pfad(linien, 2)}


# ---------- Strecken ----------

def glatt(p, n=14):
    """Zentripetale Catmull-Rom-Kurve: glatt, ohne Schleifen bei ungleichen Abständen"""
    if len(p) < 3:
        return [[a + (b - a) * i / n for a, b in zip(*p)] for i in range(n + 1)]
    spiegel = lambda a, b: [2 * a[0] - b[0], 2 * a[1] - b[1]]
    q = [spiegel(p[0], p[1]), *p, spiegel(p[-1], p[-2])]
    aus = []
    for i in range(1, len(q) - 2):
        a, b, c, d = q[i - 1:i + 3]
        t = [0]
        for u, v in ((a, b), (b, c), (c, d)):
            t.append(t[-1] + max(0.001, math.dist(u, v) ** 0.5))
        misch = lambda u, v, t0, t1, z: [((t1 - z) * x + (z - t0) * y) / (t1 - t0) for x, y in zip(u, v)]
        for s in range(n):
            z = t[1] + (t[2] - t[1]) * s / n
            k, l, m = misch(a, b, t[0], t[1], z), misch(b, c, t[1], t[2], z), misch(c, d, t[2], t[3], z)
            aus.append(misch(misch(k, l, t[0], t[2], z), misch(l, m, t[1], t[3], z), t[1], t[2], z))
    return aus + [list(p[-1])]


def grosskreis(a, b, n=60):
    """Flugstrecke; a und b als (Breite, Länge)"""
    vektor = lambda la, lo: (math.cos(la) * math.cos(lo), math.cos(la) * math.sin(lo), math.sin(la))
    u, v = (vektor(*map(math.radians, p)) for p in (a, b))
    w = math.acos(max(-1, min(1, sum(x * y for x, y in zip(u, v)))))
    aus = []
    for i in range(n + 1):
        f, g = math.sin((1 - i / n) * w) / math.sin(w), math.sin(i / n * w) / math.sin(w)
        x, y, z = (f * p + g * q for p, q in zip(u, v))
        aus.append(welt(math.degrees(math.asin(z)), math.degrees(math.atan2(y, x))))
    return aus


# ---------- Einträge ----------

def eintraege(reise):
    tage = []
    for datei in (REPO / "journeys" / reise).glob("tag-*.md"):
        _, kopf, text = datei.read_text().split("---", 2)
        kopf = yaml.safe_load(kopf)
        km = re.search(r"Kilometer\s*\n+.*?(\d+) ?km", text)
        stadt = kopf.get("city") or []
        tage.append({
            "tag": kopf["day"], "dat": str(kopf["date"]), "titel": str(kopf["title"]), "wetter": kopf.get("weather") or "",
            "km": int(km[1]) if km else 0, "staedte": [stadt] if isinstance(stadt, str) else stadt,
            # Highlights und Fakten nennen Orte oft nur beiläufig
            "text": re.split(r"\n## .*(?:Highlight|Stimmung)", text)[0],
        })
    return sorted(tage, key=lambda t: t["tag"])


def tage_des_orts(ort, texte):
    """{Tag: Position im Text}, über `Name` in Backticks oder von Hand über tage:"""
    if "tage" in ort:
        return {t: i if (i := texte.get(t, "").find(ort["name"])) >= 0 else 10**9 for t in ort["tage"]}
    treffer = {}
    for tag, text in texte.items():
        if tag in ort.get("nicht", []):
            continue
        stellen = [i for n in [ort["name"], *ort.get("auch", [])] if (i := text.find(f"`{n}`")) >= 0]
        if stellen:
            treffer[tag] = min(stellen)
    return treffer


# ---------- Stadtkarten ----------

def vereinfacht(flaechen, wachsen, schrumpfen, toleranz, klein, loch):
    """Nachbarflächen verschmelzen, Kleinteile und kleine Löcher weglassen"""
    if not flaechen:
        return Polygon()
    g = unary_union([make_valid(f) for f in flaechen]).buffer(wachsen, quad_segs=3).buffer(-schrumpfen, quad_segs=3)
    gross = [p for p in teile(g) if p.geom_type == "Polygon" and p.area > klein]
    return unary_union([Polygon(p.exterior, [i for i in p.interiors if Polygon(i).area > loch]) for p in gross]).simplify(toleranz)


def art_der_flaeche(schicht, merkmale):
    klasse = merkmale.get("class")
    if schicht == "water":
        return "wasser"
    if schicht == "landcover":
        return {"wood": "wald", "grass": "gruen"}.get(klasse)
    if schicht == "waterway" and klasse in ("river", "canal"):
        return "fluss"
    if schicht == "transportation" and merkmale.get("brunnel") != "tunnel":
        if klasse in ("motorway", "trunk", "primary", "secondary"):
            return "major"
        if klasse in ("tertiary", "minor"):
            return "minor"
    return None


def stadtkarte(kachel_url, x0, y0, breite_m, massstab, echt):
    """Kartenbild als Pfade. massstab: Einheiten je Mercator-Meter, echt: Einheiten je echtem Meter"""
    km = breite_m * massstab / echt / 1000
    zoom = 13 if km < 9 else 12 if km < 20 else 11
    umfang = 2 * math.pi * ERDE
    kachel = umfang / 2**zoom
    funde = {k: [] for k in ("wasser", "wald", "gruen", "major", "minor", "fluss")}
    spalten = range(int((x0 + umfang / 2) // kachel), int((x0 + breite_m + umfang / 2) // kachel) + 1)
    zeilen = range(int((y0 + umfang / 2) // kachel), int((y0 + breite_m * H / B + umfang / 2) // kachel) + 1)
    for tx in spalten:
        for ty in zeilen:
            daten = mapbox_vector_tile.decode(hole(kachel_url.format(z=zoom, x=tx, y=ty)))
            for schicht, inhalt in daten.items():
                k = kachel / inhalt["extent"] * massstab
                ax = (tx * kachel - umfang / 2 - x0) * massstab
                ay = ((ty + 1) * kachel - umfang / 2 - y0) * massstab
                for objekt in inhalt["features"]:
                    ziel = art_der_flaeche(schicht, objekt["properties"])
                    if not ziel:
                        continue
                    g = affinity.affine_transform(shape(objekt["geometry"]), [k, 0, 0, -k, ax, ay])
                    flaeche = ziel in ("wasser", "wald", "gruen")
                    if ("Polygon" if flaeche else "Line") in g.geom_type:
                        funde[ziel].append(g)
    rahmen = box(-10, -10, B + 10, H + 10)
    m, qm = echt, echt * echt
    grob = max(1, 1 / m / 8)  # große Ausschnitte stärker vereinfachen
    karte = {
        "gruen": vereinfacht(funde["gruen"], 12 * m * grob, 12 * m * grob, 5 * m * grob, 9000 * qm * grob, 9000 * qm),
        "wald": vereinfacht(funde["wald"], 18 * m * grob, 18 * m * grob, 6 * m * grob, 12000 * qm * grob, 30000 * qm),
        "wasser": vereinfacht(funde["wasser"], 2 * m, 2 * m, 3 * m * grob, 2500 * qm * grob, 0),
    }
    karte = {k: pfad(g.intersection(rahmen), 1) for k, g in karte.items()}
    for k in ("major", "minor", "fluss"):
        g = unary_union(funde[k]).intersection(rahmen) if funde[k] else LineString()
        if g.geom_type != "LineString":
            g = linemerge(g)
        karte[k] = "".join(pfad(l.simplify(0.6), 1) for l in teile(g) if "Line" in l.geom_type and l.length > (9 if k == "minor" else 6))
    return karte


def an_den_rand(punkt, echt):
    """Weit entfernte Unterkunft: Position am Kartenrand, dazu Entfernung und Richtung"""
    dx, dy = punkt[0] - B / 2, punkt[1] - H / 2
    faktor = min((B / 2 - 45) / max(abs(dx), 1e-9), (H / 2 - 45) / max(abs(dy), 1e-9))
    if abs(dy) > abs(dx):
        richtung = "südlich" if dy > 0 else "nördlich"
    else:
        richtung = "östlich" if dx > 0 else "westlich"
    return {"p": [round(B / 2 + dx * faktor, 1), round(H / 2 + dy * faktor, 1)],
            "km": round(math.hypot(dx, dy) / echt / 1000), "richtung": richtung}


def stadt(reise, key, name, tage, kachel_url):
    """Angaben zum Stadtplan; schreibt nebenbei das Kartenbild. None, wenn die Reise dort keine Orte hat."""
    daten = lade_yaml(f"_data/orte/{key}.yml")
    gehoert = lambda e: e.get("reise", reise) == reise
    texte = {t["tag"]: t["text"] for t in tage if key in t["staedte"]}
    orte = [dict(o, t=tage_des_orts(o, texte)) for o in daten["orte"] if gehoert(o)]
    for o in orte:
        if not o["t"]:
            print(f"  Hinweis: {key}: „{o['name']}“ kommt an keinem Tag vor")
    orte = [o for o in orte if o["t"]]
    betten = [b for b in daten.get("unterkunft", []) if gehoert(b)]
    if not any("pos" in o for o in orte):
        return None

    meter = lambda pos: merkator(*pos, ERDE)
    # Bahnhöfe (ankommen) und Unterkünfte mit rand: dehnen den Ausschnitt nicht
    punkte = [meter(o["pos"]) for o in orte if "pos" in o and o["art"] != "ankommen"]
    punkte += [meter(b["pos"]) for b in betten if "pos" in b and not b.get("rand")]
    west, ost = min(p[0] for p in punkte), max(p[0] for p in punkte)
    nord, sued = min(p[1] for p in punkte), max(p[1] for p in punkte)
    verzerrung = math.cos(math.radians(next(o["pos"][0] for o in orte if "pos" in o)))
    breite = max(ost - west, (sued - nord) * B / H, 800 / verzerrung) * 1.26
    x0, y0 = (west + ost - breite) / 2, (nord + sued - breite * H / B) / 2
    massstab, echt = B / breite, B / breite / verzerrung

    def px(pos):
        x, y = meter(pos)
        return [round((x - x0) * massstab, 1), round((y - y0) * massstab, 1)]

    for o in orte:
        p = px(o["pos"]) if "pos" in o else None
        o["p"] = p if p and 0 < p[0] < B and 0 < p[1] < H else None
        o["aus"] = bool(p) and not o["p"]
    nacht = []
    for b in betten:
        n = {"name": b["name"], "tage": b["tage"], "p": px(b["pos"]) if "pos" in b else None}
        nacht.append(n | an_den_rand(n["p"], echt) if b.get("rand") else n)

    viertel = {}
    for o in orte:
        if o["p"] and o.get("viertel"):
            viertel.setdefault(o["viertel"], []).append(o["p"])
    flaechen = []
    radius = max(26, min(260 * echt, 60))
    for n, p in viertel.items():
        g = MultiPoint(p).convex_hull.buffer(radius * 1.5).buffer(-radius * 0.5).simplify(0.4)
        flaechen.append({"name": n, "d": pfad(g, 1), "mitte": [round(v, 1) for v in (g.centroid.x, g.bounds[1], g.bounds[3])]})

    if kachel_url:
        datei = ZIEL / reise / f"{key}.json"
        datei.parent.mkdir(parents=True, exist_ok=True)
        datei.write_text(json.dumps(stadtkarte(kachel_url, x0, y0, breite, massstab, echt), separators=(",", ":")))
        print(f"  {key}: {breite * verzerrung / 1000:.1f} km breit, {datei.stat().st_size // 1024} kB")
    je_tag = [{"tag": t, "orte": [o["name"] for o in sorted((o for o in orte if t in o["t"]), key=lambda o: o["t"][t])]} for t in texte]
    return {
        "id": key, "name": name, "zeige": daten.get("zeige", "orte"),
        "welt": [x0 * 1000 / ERDE, y0 * 1000 / ERDE, 1000 / ERDE / massstab],
        "orte": [{"name": o["name"], "viertel": o.get("viertel", ""), "p": o["p"], "aus": o["aus"], "tage": sorted(o["t"])} for o in orte],
        "nacht": nacht, "viertel": flaechen, "tage": [t for t in je_tag if t["orte"]],
    }


# ---------- Reise ----------

def vorschau(karte, orte, wege, mindestens):
    """Kleines Bild der ganzen Reise: Land, Strecke und Orte ohne Beschriftung"""
    b, h = 276, 128
    punkte = [o["p"] for o in orte] + [p for w in wege if w["m"] == "flug" or len(orte) == 1 for p in w["p"]]
    x0, x1 = min(p[0] for p in punkte), max(p[0] for p in punkte)
    y0, y1 = min(p[1] for p in punkte), max(p[1] for p in punkte)
    k = min((b - 36) / max(x1 - x0, mindestens), (h - 30) / max(y1 - y0, mindestens * h / b))
    links, oben = (x0 + x1) / 2 - b / 2 / k, (y0 + y1) / 2 - h / 2 / k
    flaeche = box(-4, -4, b + 4, h + 4)

    def bildpunkte(p):
        return [((x - links) * k, (y - oben) * k) for x, y in p]

    def d(p, zu=""):
        return "M" + "L".join(f"{x:.1f} {y:.1f}" for x, y in p) + zu

    umrisse = []
    for _, zug in karte["land"]:
        for ring in re.findall(r"M([^MZ]+)Z", zug):
            p = bildpunkte([tuple(map(float, q.split())) for q in ring.split("L")])
            if len(p) < 4:
                continue
            teil = make_valid(Polygon(p)).intersection(flaeche).simplify(0.6)
            umrisse += [d(g.exterior.coords, "Z") for g in getattr(teil, "geoms", [teil]) if g.geom_type == "Polygon" and g.area > 1.5]
    grenzen = []
    for zug in re.findall(r"M([^MZ]+)", karte["grenzen"] or ""):
        p = bildpunkte([tuple(map(float, q.split())) for q in zug.split("L")])
        if len(p) > 1:
            linie = LineString(p).intersection(flaeche).simplify(0.6)
            grenzen += [d(g.coords) for g in getattr(linie, "geoms", [linie]) if g.geom_type == "LineString" and g.length > 1]
    strecken = [f'<path d="{d(LineString(bildpunkte(w["p"])).simplify(0.4).coords)}"{" stroke-dasharray=\"3 4\"" if w["m"] == "flug" else ""}/>' for w in wege]
    kreise = [f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{4 if o["n"] else 2.5}"/>' for o, (x, y) in zip(orte, bildpunkte([o["p"] for o in orte]))]
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {b} {h}"><path fill="#9acfea" d="M0 0h{b}v{h}H0z"/>'
            f'<path fill="#f1ede1" d="{"".join(umrisse)}"/><path fill="none" stroke="#cfc4af" d="{"".join(grenzen)}"/><g fill="none" stroke="#14202e" stroke-width="2" stroke-linecap="round">{"".join(strecken)}</g>'
            f'<g fill="#14202e" stroke="#fff" stroke-width="1.5">{"".join(kreise)}</g></svg>\n')


def reise_erzeugen(reise, mit_karten):
    print(reise)
    route, staedte, laender = lade_yaml(f"_data/routen/{reise}.yml"), lade_yaml("_data/cities.yml"), lade_yaml("_data/countries.yml")
    punkte = staedte | lade_yaml("_data/wegpunkte.yml")
    titel = lade_yaml("_data/journeys.yml")[reise]["name"]

    def pos(p):
        if not isinstance(p, str):
            return p
        if "pos" not in punkte.get(p, {}):
            sys.exit(f"{reise}: „{p}“ hat keine pos in _data/cities.yml oder _data/wegpunkte.yml")
        return punkte[p]["pos"]

    tage = eintraege(reise)
    bleibt = {t: ort for von, bis, ort in route["bleibt"] for t in range(von, bis + 1)}
    if sorted(bleibt) != [t["tag"] for t in tage] or list(bleibt) != list(range(1, len(tage) + 1)):
        sys.exit(f"{reise}: bleibt: deckt nicht genau die Tage 1 bis {len(tage)} ab")
    orte = []
    for key, tag, art in route["orte"]:
        orte.append({"id": key, "name": punkte[key]["name"], "land": laender[punkte[key]["country"]]["name"], "tag": tag, "art": art,
                     "p": rund([welt(*pos(key))])[0], "n": sum(1 for o in bleibt.values() if o == key)})
    fehlt = set(bleibt.values()) - KEINE_ORTE - {o["id"] for o in orte}
    if fehlt:
        sys.exit(f"{reise}: fehlt unter orte: {', '.join(sorted(fehlt))}")
    wege = []
    for tag, mittel, stationen in route["wege"]:
        p = [pos(s) for s in stationen]
        wege.append({"tag": tag, "m": mittel, "p": rund(grosskreis(*p) if mittel == "flug" else glatt([welt(*q) for q in p]))})

    url = json.loads(hole("https://tiles.openfreemap.org/planet"))["tiles"][0] if mit_karten else None
    plaene = [stadt(reise, o["id"], o["name"], tage, url) for o in orte if (REPO / f"_data/orte/{o['id']}.yml").exists()]
    ZIEL.mkdir(parents=True, exist_ok=True)
    datei = ZIEL / f"{reise}.json"
    karten = [uebersicht(a, b) for a, b in route["karten"]]
    (ZIEL / f"{reise}.svg").write_text(vorschau(karten[0], orte, wege, route["min_breite"]))
    datei.write_text(json.dumps({
        "titel": titel, "min": route["min_breite"], "bild": route["bild"], "kmArt": route.get("km_art", ""), "autoName": route.get("auto_name", "Auto"),
        "karte": karten, "orte": orte, "wege": wege,
        "tage": [{k: t[k] for k in ("tag", "dat", "titel", "wetter", "km")} | {"ort": bleibt[t["tag"]]} for t in tage],
        "staedte": [p for p in plaene if p],
    }, ensure_ascii=False, separators=(",", ":")))
    print(f"  {len(tage)} Tage, {len(orte)} Orte, {datei.stat().st_size // 1024} kB")


if __name__ == "__main__":
    namen = [a for a in sys.argv[1:] if not a.startswith("--")] or sorted(p.stem for p in (REPO / "_data/routen").glob("*.yml"))
    for name in namen:
        reise_erzeugen(name, "--ohne-stadtkarten" not in sys.argv)
