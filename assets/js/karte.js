/*
 * Animierte Reisekarte (/karte/). Daten: assets/karte/<reise>.json, erzeugt von scripts/reisekarte.py.
 *
 * Zeit: `zeit` läuft von 0 bis Anzahl der Tage, die Nachkommastelle ist der Fortschritt des Tages.
 * Ein Tag besteht aus Abschnitten (siehe tagesablauf): Stadt vor der Abfahrt, Fahrt, Stadt nach der Ankunft.
 * Im Tageseintrag (day-map.js, Adresse mit ansicht=eintrag) steht die Karte still und zeigt nur den einen Tag,
 * auf der Seite einer Stadt (dazu stadt=…) deren Stadtplan, siehe zeigeAnsichten.
 * Karte: Mercator-Einheiten wie im Skript; `kamera` = Mittelpunkt und Pixel je Einheit.
 */
(function () {
  'use strict';

  var wurzel = document.getElementById('reisekarte');
  if (!wurzel) return;

  var teil = {};
  wurzel.querySelectorAll('[data-teil]').forEach(function (e) { teil[e.dataset.teil] = e; });
  var canvas = teil.karte;
  var stift = canvas.getContext('2d');
  var basis = wurzel.dataset.base;

  // Kartenfarben „day“ und „night“ aus dpsg-balingen/gpx-minimap (MIT)
  var FARBEN = {
    hell: { land: '#F1EDE1', gruen: '#E0E7C4', wald: '#AFCB9B', wasser: '#9ACFEA', rand: '#D3C8B4', gross: '#FFFFFF', klein: '#FFFFFFA6', grenze: '#cfc4af', tinte: '#202124', hof: '#ffffffdd', punkt: '#202124', hohl: '#fff', jetzt: '#d93025', jetztText: '#a5211a', weg: '#E2431F', wegZahl: '#fff', figur: '#fff' },
    dunkel: { land: '#1E2230', gruen: '#242B38', wald: '#1F3330', wasser: '#1B3A5C', rand: '#141722', gross: '#4A5270', klein: '#343a50', grenze: '#3A4058', tinte: '#f1f3f4', hof: '#14161fdd', punkt: '#e8eaed', hohl: '#1E2230', jetzt: '#ff7a66', jetztText: '#ff9d8e', weg: '#5EE6FF', wegZahl: '#0E0F15', figur: '#2b3040' }
  };
  // Verkehrsmittel: Farbe hell/dunkel, Linienbreite, Strichmuster, Name, Symbol
  var MITTEL = {
    zug: { hell: '#1a73e8', dunkel: '#6aa8ff', breite: 3.5, strich: [], name: 'Zug', symbol: '🚆' },
    nacht: { hell: '#1b2a55', dunkel: '#c3cbff', breite: 3.5, strich: [9, 7], name: 'Nachtzug', symbol: '🚆' },
    auto: { hell: '#c5551d', dunkel: '#ff9d61', breite: 3.5, strich: [], name: 'Auto', symbol: '🚐' },
    bus: { hell: '#7a4bb0', dunkel: '#c69bff', breite: 3, strich: [], name: 'Bus', symbol: '🚌' },
    flug: { hell: '#4d5966', dunkel: '#aab6c4', breite: 2, strich: [3, 6], name: 'Flug', symbol: '✈️' },
    faehre: { hell: '#0f6d68', dunkel: '#54d2c7', breite: 3, strich: [3, 6], name: 'Fähre', symbol: '⛴️' }
  };
  var UNTERWEGS = { nachtzug: 'Nachtzug', flugzeug: 'Im Flugzeug', zuhause: 'Heimreise' };
  var TAGE_VORAUS = 4; // so viele Tage im Voraus werden Stadtkarten geladen

  var systemDunkel = window.matchMedia('(prefers-color-scheme: dark)');
  var wenigBewegung = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var reisen = {};          // geladene Reisen
  var reise = null;         // aktuelle Reise
  var zeit = 0;
  var uebersicht = true;    // ganze Reise zeigen statt eines Tages
  var laeuft = false;
  var folgt = true;         // Kamera folgt der Reise (aus, sobald von Hand gezoomt wird)
  var kamera = { x: 0, y: 0, k: 1 };
  var flug = null;          // laufende Kamerafahrt
  var ziel = null;
  var ablaeufe = [];        // Zwischenspeicher für tagesablauf
  var schildLage = {};      // zuletzt gewählte Seite je Beschriftung, damit nichts springt
  var treffer = [];         // antippbare Punkte
  var tafelStand = '';
  var bildAngefordert = 0;
  var letzterZeitpunkt = 0;
  var breite = 600;
  var hoehe = 500;
  var dichte = 1;
  var knoepfe = [0, 0, 0, 0]; // Fläche der Zoomknöpfe auf der Karte, bleibt frei von Beschriftungen
  var quelle = [0, 0, 0, 0];  // ebenso der Quellenhinweis
  var gewaehlt = '';        // zuletzt gewählte Reise, auch wenn sie noch lädt
  var bilder = {};          // geladene Tagesbilder
  var symbole = {};         // Emoji der Orte
  teil.orte.dataset.symbole.split('|').forEach(function (x) { symbole[x.split(' ')[0]] = x.split(' ')[1]; });
  var tagSeit = 0;          // Dauer der Anzeige beim tageweisen Abspielen
  var adresseSpaeter = 0;
  var adresse = new URLSearchParams(location.search);
  var imEintrag = adresse.get('ansicht') === 'eintrag';
  var stadtplan = adresse.get('stadt'); // nur im Eintrag: diese Stadt an allen ihren Tagen

  // ---------- Hilfen ----------

  function grenzen(min, max, x) { return Math.min(max, Math.max(min, x)); }
  function sanft(x) { return x * x * (3 - 2 * x); }
  function zahl(n) { return n.toLocaleString('de-DE'); }
  function kurzesDatum(tag) { return new Date(tag + 'T12:00').toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: 'numeric' }); }
  function letztes(liste) { return liste[liste.length - 1]; }
  function summe(liste, wert) { return liste.reduce(function (s, x) { return s + wert(x); }, 0); }

  function istDunkel() {
    var wahl = document.documentElement.getAttribute('data-theme');
    return wahl ? wahl === 'dark' : systemDunkel.matches;
  }

  function element(name, text, klasse) {
    var e = document.createElement(name);
    if (text !== undefined) e.textContent = text;
    if (klasse) e.className = klasse;
    return e;
  }

  function kasten(punkte) {
    var k = [Infinity, Infinity, -Infinity, -Infinity];
    punkte.forEach(function (p) {
      k = [Math.min(k[0], p[0]), Math.min(k[1], p[1]), Math.max(k[2], p[0]), Math.max(k[3], p[1])];
    });
    return k;
  }

  function aufBildschirm(p) {
    return [(p[0] - kamera.x) * kamera.k + breite / 2, (p[1] - kamera.y) * kamera.k + hoehe / 2];
  }

  // Punkt nach dem Anteil a (0..1) einer Linie
  function punktBei(linie, a) {
    var s = a * (linie.length - 1);
    var i = Math.floor(s);
    if (i >= linie.length - 1) return letztes(linie);
    return [0, 1].map(function (k) { return linie[i][k] + (linie[i + 1][k] - linie[i][k]) * (s - i); });
  }

  // Weiche Kurve durch die Orte eines Tages, 16 Punkte je Abschnitt
  function kurve(orte) {
    var aus = [];
    for (var i = 0; i < orte.length - 1; i++) {
      var a = orte[i - 1] || orte[i];
      var b = orte[i];
      var c = orte[i + 1];
      var d = orte[i + 2] || c;
      for (var s = 0; s < 16; s++) {
        var u = s / 16;
        var v = 1 - u;
        aus.push([0, 1].map(function (k) {
          var p = b[k] + (c[k] - a[k]) / 7;
          var q = c[k] - (d[k] - b[k]) / 7;
          return v * v * v * b[k] + 3 * v * v * u * p + 3 * v * u * u * q + u * u * u * c[k];
        }));
      }
    }
    if (orte.length) aus.push(letztes(orte));
    return aus;
  }

  // ---------- Daten ----------

  function aufbereiten(r) {
    r.karte.forEach(function (k) {
      k.land = k.land.map(function (l) { return { box: l[0], pfad: new Path2D(l[1]) }; });
      k.grenzen = new Path2D(k.grenzen);
    });
    r.wegeAmTag = r.tage.map(function (t) { return r.wege.filter(function (w) { return w.tag === t.tag; }); });
    r.staedte.forEach(function (s) {
      function inWelt(p) { return [s.welt[0] + p[0] * s.welt[2], s.welt[1] + p[1] * s.welt[2]]; }
      var nachName = {};
      s.box = inWelt([0, 0]).concat(inWelt([1000, 833]));
      s.orte.forEach(function (o) { o.punkt = o.p && inWelt(o.p); nachName[o.name] = o; });
      s.nacht.forEach(function (o) { o.punkt = o.p && inWelt(o.p); });
      s.viertel.forEach(function (v) {
        v.pfad = new Path2D(v.d);
        v.oben = inWelt([v.mitte[0], v.mitte[1]]);
        v.unten = inWelt([v.mitte[0], v.mitte[2]]);
      });
      s.amTag = {};
      s.tage.forEach(function (t) {
        var orte = t.orte.map(function (n) { return nachName[n]; });
        var aufKarte = orte.filter(function (o) { return o.punkt; });
        var viertel = [];
        orte.forEach(function (o) { if (o.viertel && viertel.indexOf(o.viertel) < 0) viertel.push(o.viertel); });
        s.amTag[t.tag] = { orte: orte, aufKarte: aufKarte, viertel: viertel, weg: kurve(aufKarte.map(function (o) { return o.punkt; })) };
      });
    });
    return r;
  }

  function hole(pfad) {
    return fetch(basis + 'assets/karte/' + pfad).then(function (antwort) {
      if (!antwort.ok) throw new Error(pfad + ': ' + antwort.status);
      return antwort.json();
    });
  }

  function ladeStadt(s) {
    if (s.angefordert) return;
    s.angefordert = true;
    s.fehler = false;
    hole(s.reise + '/' + s.id + '.json').then(function (karte) {
      var pfade = {};
      Object.keys(karte).forEach(function (k) { pfade[k] = new Path2D(karte[k]); });
      s.karte = pfade;
      zeichneBald();
    }).catch(function () {
      // Später noch einmal versuchen, bis dahin bleibt die Übersichtskarte stehen
      s.fehler = true;
      zeichneBald();
      setTimeout(function () { s.angefordert = false; zeichneBald(); }, 10000);
    });
  }

  function ladeVoraus() {
    var tag = uebersicht ? 0 : tagIndex();
    for (var i = tag; i < Math.min(reise.tage.length, tag + TAGE_VORAUS); i++) {
      tagesablauf(i).abschnitte.forEach(function (a) { if (a.stadt) ladeStadt(a.stadt); });
    }
  }

  // ---------- Zeit ----------

  function letzterTagGezeigt() { return zeit >= endeVonTag(reise.tage.length - 1) - 0.001; }
  function amSchluss() { return zeit >= reise.tage.length - 1e-6; }
  function tagIndex() { return grenzen(0, reise.tage.length - 1, Math.floor(zeit)); }
  function fortschritt() { return amSchluss() ? 1 : zeit - tagIndex(); }

  /** Abschnitte eines Tages mit Beginn (von) und Ende (bis) zwischen 0 und 1 */
  function tagesablauf(i) {
    if (ablaeufe[i]) return ablaeufe[i];
    var tag = reise.tage[i];
    var wege = reise.wegeAmTag[i];
    var abschnitte = [];
    function stadtplan(id) {
      return reise.staedte.find(function (s) { return s.id === id; }) || null;
    }
    function sekunden(stadt, amTag) {
      return 1.5 + 0.6 * (stadt.zeige === 'viertel' ? amTag.viertel.length * 1.35 : amTag.orte.length);
    }
    var gestern = i ? reise.tage[i - 1].ort : null;
    var stadt = stadtplan(tag.ort);
    var vorher = wege.length && gestern !== tag.ort ? stadtplan(gestern) : null;
    var amTag = stadt && stadt.amTag[tag.tag];
    var amTagVorher = vorher && vorher.amTag[tag.tag];

    if (amTagVorher) abschnitte.push({ stadt: vorher, amTag: amTagVorher, dauer: sekunden(vorher, amTagVorher) });
    if (wege.length) abschnitte.push({ fahrt: true, dauer: wege.some(function (w) { return w.m === 'flug'; }) ? 4 : 2.1 });
    if (stadt) abschnitte.push({ stadt: stadt, amTag: amTag, dauer: amTag ? sekunden(stadt, amTag) : 0.9 });
    else abschnitte.push({ dauer: wege.length ? 0.6 : 0.95 });

    var dauer = summe(abschnitte, function (a) { return a.dauer; });
    var bisher = 0;
    abschnitte.forEach(function (a) { a.von = bisher; bisher += a.dauer / dauer; a.bis = bisher; });
    letztes(abschnitte).bis = 1;
    ablaeufe[i] = { abschnitte: abschnitte, wege: wege, dauer: dauer, fahrt: abschnitte.find(function (a) { return a.fahrt; }) };
    return ablaeufe[i];
  }

  function aktuellerAbschnitt() {
    var f = fortschritt();
    var liste = tagesablauf(tagIndex()).abschnitte;
    return liste.find(function (a) { return f < a.bis; }) || letztes(liste);
  }

  /** Fortschritt des Rundgangs innerhalb eines Stadt-Abschnitts */
  function rundgang(a) { return grenzen(0, 1, ((fortschritt() - a.von) / (a.bis - a.von) - 0.04) / 0.8); }

  /** Zeitpunkt, an dem alles von Tag i zu sehen ist */
  function endeVonTag(i) {
    var a = letztes(tagesablauf(i).abschnitte);
    return i + a.von + (a.bis - a.von) * (a.stadt ? 0.97 : 0.6);
  }

  function endeInStadt(id, tag) {
    var a = tagesablauf(tag - 1).abschnitte.find(function (x) { return x.stadt && x.stadt.id === id; });
    return a ? tag - 1 + a.von + (a.bis - a.von) * 0.97 : endeVonTag(tag - 1);
  }

  /** Wie weit ein Weg schon gefahren ist, 0..1 */
  function gefahren(weg) {
    if (uebersicht) return 1;
    var i = tagIndex();
    var tag = weg.tag - 1;
    if (tag !== i) return tag < i ? 1 : 0;
    var wege = reise.wegeAmTag[i];
    var a = tagesablauf(i).fahrt;
    var g = grenzen(0, 1, (fortschritt() - a.von) / (a.bis - a.von)) * wege.length - wege.indexOf(weg);
    return sanft(grenzen(0, 1, g));
  }

  function schonBesucht(ort) {
    if (uebersicht || amSchluss()) return true;
    var i = tagIndex();
    if (ort.tag - 1 !== i) return ort.tag - 1 < i;
    var wege = reise.wegeAmTag[i];
    if (!wege.length) return true;
    var erreicht = wege.some(function (w) {
      var a = gefahren(w);
      if (a <= 0) return false;
      var abstand = Infinity;
      var stelle = 0;
      w.p.forEach(function (p, j) {
        var d = Math.hypot(p[0] - ort.p[0], p[1] - ort.p[1]);
        if (d < abstand) { abstand = d; stelle = j / (w.p.length - 1); }
      });
      return abstand < 0.6 && a >= stelle - 0.01;
    });
    return erreicht || fortschritt() >= tagesablauf(i).fahrt.bis;
  }

  // ---------- Kamera ----------

  function ausschnitt(box, mindestens, rand) {
    var w = Math.max(box[2] - box[0], mindestens);
    var h = Math.max(box[3] - box[1], mindestens * 0.8);
    var rechts = 40; // Platz für die Zoomknöpfe
    var k = Math.min((breite - 2 * rand - rechts) / w, (hoehe - 2 * rand) / h);
    return { x: (box[0] + box[2]) / 2 + rechts / 2 / k, y: (box[1] + box[3]) / 2, k: k };
  }

  function kameraZiel() {
    function punkteDer(wege) { return wege.reduce(function (l, w) { return l.concat(w.p); }, []); }
    if (uebersicht) {
      var nurEinOrt = reise.orte.length === 1;
      var wege = reise.wege.filter(function (w) { return nurEinOrt || w.m === 'flug'; });
      var punkte = reise.orte.map(function (o) { return o.p; }).concat(punkteDer(wege));
      return ausschnitt(kasten(punkte), reise.min, Math.min(56, breite * 0.11));
    }
    var a = aktuellerAbschnitt();
    if (a.stadt) {
      var b = a.stadt.box;
      return { x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2, k: Math.max(breite / (b[2] - b[0]), hoehe / (b[3] - b[1])) };
    }
    var ablauf = tagesablauf(tagIndex());
    if (ablauf.wege.length) return ausschnitt(kasten(punkteDer(ablauf.wege)), reise.min * 0.5, breite * 0.13);
    for (var i = tagIndex(); i >= 0; i--) {
      var ort = ortMit(reise.tage[i].ort);
      if (ort) return ausschnitt(kasten([ort.p]), reise.min, breite * 0.13);
    }
    return kamera;
  }

  function ortMit(id) { return reise.orte.find(function (o) { return o.id === id; }); }

  /** Kamerafahrt nach van Wijk und Nuij: zoomt heraus, schwenkt und zoomt wieder hinein */
  function kamerafahrt(a, b) {
    var r = 1.35;
    var r2 = r * r;
    var w0 = breite / a.k;
    var w1 = breite / b.k;
    var dx = b.x - a.x;
    var dy = b.y - a.y;
    var d2 = dx * dx + dy * dy;
    var strecke;
    var bei;
    if (d2 < 1e-10 * w0 * w0 || d2 < 1e-12) {
      strecke = Math.log(w1 / w0) / r;
      bei = function (s) {
        var f = strecke ? s / strecke : 1;
        return [a.x + dx * f, a.y + dy * f, w0 * Math.exp(r * s)];
      };
    } else {
      var d = Math.sqrt(d2);
      var b0 = (w1 * w1 - w0 * w0 + r2 * r2 * d2) / (2 * w0 * r2 * d);
      var b1 = (w1 * w1 - w0 * w0 - r2 * r2 * d2) / (2 * w1 * r2 * d);
      var r0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0);
      var r1 = Math.log(Math.sqrt(b1 * b1 + 1) - b1);
      strecke = (r1 - r0) / r;
      bei = function (s) {
        var c = Math.cosh(r0);
        var u = w0 / (r2 * d) * (c * Math.tanh(r * s + r0) - Math.sinh(r0));
        return [a.x + u * dx, a.y + u * dy, w0 * c / Math.cosh(r * s + r0)];
      };
    }
    return {
      stand: 0,
      dauer: grenzen(0.45, 2.8, Math.abs(strecke) * 0.36),
      weit: Math.abs(Math.log(b.k / a.k)) > 1.3,
      bei: function (e) {
        if (e >= 1) return { x: b.x, y: b.y, k: b.k };
        var p = bei(strecke * e);
        return { x: p[0], y: p[1], k: breite / p[2] };
      }
    };
  }

  // ---------- Zeichnen ----------

  function schrift(gewicht, groesse, familie) {
    return gewicht + ' ' + (breite < 480 ? groesse - 1 : groesse) + 'px ' + (familie || 'Barlow') + ', sans-serif';
  }

  function kreis(p, r, fuellung, rand, randbreite) {
    stift.beginPath();
    stift.arc(p[0], p[1], r, 0, 7);
    stift.fillStyle = fuellung;
    stift.fill();
    stift.strokeStyle = rand;
    stift.lineWidth = randbreite;
    stift.stroke();
  }

  function mittig(text, p, versatz, font, farbe) {
    stift.font = font;
    stift.textAlign = 'center';
    stift.fillStyle = farbe;
    stift.fillText(text, p[0], p[1] + versatz);
  }

  function linie(punkte) {
    stift.beginPath();
    punkte.forEach(function (p, i) { stift[i ? 'lineTo' : 'moveTo'].apply(stift, aufBildschirm(p)); });
  }

  // Der schon zurückgelegte Teil einer Linie als Pfad; gibt die Spitze zurück
  function linieBis(punkte, a) {
    linie(punkte.slice(0, Math.floor(a * (punkte.length - 1)) + 1));
    var spitze = aufBildschirm(punktBei(punkte, a));
    stift.lineTo(spitze[0], spitze[1]);
    return spitze;
  }

  /** Beschriftung neben einen Punkt setzen, wo Platz ist; belegt = Liste [x0, y0, x1, y1, Besitzer] */
  function schild(text, p, r, font, farbe, F, belegt, id, besitzer) {
    stift.font = font;
    var b = stift.measureText(text).width;
    var h = +font.match(/(\d+)px/)[1];
    var lagen = [[r + 5, h * 0.36], [-r - 5 - b, h * 0.36], [-b / 2, -r - 7], [-b / 2, r + h + 3], [r + 1, -r - 1], [r + 1, r + h - 2], [-r - 1 - b, -r - 1], [-r - 1 - b, r + h - 2]];
    var folge = lagen.map(function (_, i) { return i; });
    if (schildLage[id] != null) folge.unshift(schildLage[id]);
    function flaeche(i) {
      var x = p[0] + lagen[i][0];
      var y = p[1] + lagen[i][1];
      return [x - 2, y - h * 0.86, x + b + 2, y + 4];
    }
    var lage = folge.find(function (i) {
      var q = flaeche(i);
      return q[0] > 2 && q[2] < breite - 2 && q[1] > 2 && q[3] < hoehe - 2 && !belegt.some(function (z) {
        return z[4] !== besitzer && z[0] < q[2] && z[2] > q[0] && z[1] < q[3] && z[3] > q[1];
      });
    });
    if (lage == null) return;
    schildLage[id] = lage;
    belegt.push(flaeche(lage));
    var x = p[0] + lagen[lage][0];
    var y = p[1] + lagen[lage][1];
    stift.textAlign = 'left';
    stift.lineWidth = 4;
    stift.strokeStyle = F.hof;
    stift.strokeText(text, x, y);
    stift.fillStyle = farbe;
    stift.fillText(text, x, y);
  }

  function zeichne() {
    var dunkel = istDunkel();
    var F = FARBEN[dunkel ? 'dunkel' : 'hell'];
    var s = dichte * kamera.k;
    var sicht = [kamera.x - breite / 2 / kamera.k, kamera.y - hoehe / 2 / kamera.k, kamera.x + breite / 2 / kamera.k, kamera.y + hoehe / 2 / kamera.k];
    function sichtbar(b) { return b[0] < sicht[2] && b[2] > sicht[0] && b[1] < sicht[3] && b[3] > sicht[1]; }

    stift.setTransform(dichte, 0, 0, dichte, 0, 0);
    stift.globalAlpha = 1;
    stift.setLineDash([]);
    stift.lineCap = stift.lineJoin = 'round';
    stift.fillStyle = F.wasser;
    stift.fillRect(0, 0, breite, hoehe);

    // Übersichtskarte; die feineren Ausschnitte erst, wenn nah genug gezoomt ist
    stift.setTransform(s, 0, 0, s, dichte * (breite / 2 - kamera.x * kamera.k), dichte * (hoehe / 2 - kamera.y * kamera.k));
    reise.karte.forEach(function (k, nr) {
      if (nr && (kamera.k < 3 || !sichtbar(k.box))) return;
      if (nr) {
        stift.fillStyle = F.wasser;
        stift.fillRect(k.box[0], k.box[1], k.box[2] - k.box[0], k.box[3] - k.box[1]);
      }
      stift.fillStyle = F.land;
      k.land.forEach(function (l) { if (sichtbar(l.box)) stift.fill(l.pfad); });
      if (nr) return;
      stift.strokeStyle = F.grenze;
      stift.lineWidth = 1 / kamera.k;
      stift.stroke(k.grenzen);
    });

    // Der Stadtplan blendet ein, sobald die Stadt den Ausschnitt füllt
    var stadt = null;
    var deckkraft = 0;
    reise.staedte.forEach(function (c) {
      var a = grenzen(0, 1, ((c.box[2] - c.box[0]) * kamera.k / breite - 0.3) / 0.4);
      if (a > deckkraft && sichtbar(c.box)) { stadt = c; deckkraft = a; }
    });
    if (stadt && !stadt.karte) { ladeStadt(stadt); }
    if (stadt && stadt.karte) zeichneStadtkarte(stadt, F, deckkraft);
    teil.hinweis.hidden = !stadt || !!stadt.karte || deckkraft < 1;
    if (!teil.hinweis.hidden) teil.hinweis.textContent = stadt.fehler ? 'Der Stadtplan von ' + stadt.name + ' lässt sich gerade nicht laden.' : 'Stadtplan wird geladen …';

    stift.setTransform(dichte, 0, 0, dichte, 0, 0);
    treffer = [];
    if (deckkraft < 1) {
      stift.globalAlpha = 1 - deckkraft;
      zeichneReise(F, dunkel);
    }
    if (stadt) {
      stift.globalAlpha = deckkraft;
      zeichneStadt(stadt, F, dunkel);
    }
    stift.globalAlpha = 1;
  }

  function zeichneStadtkarte(stadt, F, deckkraft) {
    var m = stadt.welt[2] * kamera.k * dichte;
    var o = aufBildschirm(stadt.box);
    var px = dichte / m;
    function striche(pfad, farbe, b) {
      stift.strokeStyle = farbe;
      stift.lineWidth = b * px;
      stift.stroke(pfad);
    }
    stift.save();
    stift.globalAlpha = deckkraft;
    stift.setTransform(m, 0, 0, m, o[0] * dichte, o[1] * dichte);
    stift.beginPath();
    stift.rect(0, 0, 1000, 833);
    stift.clip();
    stift.fillStyle = F.land;
    stift.fillRect(0, 0, 1000, 833);
    ['gruen', 'wald', 'wasser'].forEach(function (k) {
      stift.fillStyle = F[k];
      stift.fill(stadt.karte[k], 'evenodd');
    });
    striche(stadt.karte.fluss, F.wasser, 2);
    striche(stadt.karte.minor, F.klein, 0.8);
    striche(stadt.karte.major, F.rand, 2.8);
    striche(stadt.karte.major, F.gross, 1.8);
    stift.restore();
  }

  function zeichneReise(F, dunkel) {
    var fahrzeug = null;
    reise.wege.forEach(function (w) {
      var a = gefahren(w);
      if (a <= 0) return;
      var mittel = MITTEL[w.m];
      var spitze = linieBis(w.p, a);
      stift.strokeStyle = mittel[dunkel ? 'dunkel' : 'hell'];
      stift.lineWidth = mittel.breite;
      stift.setLineDash(mittel.strich);
      stift.stroke();
      if (a < 1) fahrzeug = { p: spitze, mittel: mittel };
    });
    stift.setLineDash([]);

    var hier = uebersicht ? null : reise.tage[tagIndex()].ort;
    var belegt = [knoepfe, quelle];
    var punkte = [];
    reise.orte.filter(schonBesucht).sort(function (a, b) {
      return (b.id === hier) - (a.id === hier) || b.n - a.n || a.tag - b.tag;
    }).forEach(function (o) {
      var p = aufBildschirm(o.p);
      if (p[0] < -20 || p[0] > breite + 20 || p[1] < -20 || p[1] > hoehe + 20) return;
      var r = o.n ? 5.5 + Math.sqrt(o.n) * 2.9 : o.art === 'ausflug' ? 5 : 3.8;
      punkte.push({ ort: o, p: p, r: r });
      belegt.push([p[0] - r - 1, p[1] - r - 1, p[0] + r + 1, p[1] + r + 1, o]);
      treffer.push({ p: p, r: Math.max(r, 15), ziel: function () { springe(endeVonTag(o.tag - 1)); } });
    });
    punkte.slice().reverse().forEach(function (x) {
      var o = x.ort;
      kreis(x.p, x.r, o.n ? (o.id === hier ? F.jetzt : F.punkt) : F.hohl, o.n ? F.hohl : F.punkt, 2);
      if (o.n > 1) mittig(o.n, x.p, 4, '600 11px Barlow, sans-serif', F.hohl);
    });
    punkte.forEach(function (x) {
      var o = x.ort;
      schild(o.name, x.p, x.r, o.n ? schrift(600, 14) : schrift(500, 13), o.id === hier ? F.jetztText : F.tinte, F, belegt, o.id, o);
    });
    if (fahrzeug) {
      kreis(fahrzeug.p, 16, F.figur, fahrzeug.mittel[dunkel ? 'dunkel' : 'hell'], 2.5);
      mittig(fahrzeug.mittel.symbol, fahrzeug.p, 6, '17px sans-serif', '#000');
    }
  }

  function zeichneStadt(stadt, F, dunkel) {
    var a = uebersicht ? null : aktuellerAbschnitt();
    var hier = !!a && a.stadt === stadt;
    var tag = uebersicht ? Infinity : tagIndex() + 1;
    var kontext = {
      F: F, dunkel: dunkel, stadt: stadt, belegt: [knoepfe, quelle], deckkraft: stift.globalAlpha,
      stand: hier ? rundgang(a) : 1,
      amTag: hier && a.amTag || null,
      frueher: stadt.tage.filter(function (x) { return hier ? x.tag < tag : x.tag <= tag; }),
      ohneTag: !hier,
      // Unterkünfte sind nicht Teil des Tageswegs; beschriftet, wenn an diesem Tag dort übernachtet wird
      betten: stadt.nacht.filter(function (o) { return o.punkt && o.tage[0] <= tag; }).map(function (o) {
        return { ort: o, p: aufBildschirm(o.punkt), aktiv: !hier || o.tage.indexOf(tag) >= 0 };
      })
    };
    kontext.betten.forEach(function (b) { kontext.belegt.push([b.p[0] - 11, b.p[1] - 11, b.p[0] + 11, b.p[1] + 11, b.ort]); });
    if (stadt.zeige === 'viertel') zeichneViertel(kontext);
    else zeichneRundgang(kontext);
  }

  function warDort(kontext, ort) {
    return kontext.frueher.some(function (x) { return ort.tage.indexOf(x.tag) >= 0; });
  }

  function zeichneBetten(k) {
    k.betten.forEach(function (b) {
      stift.save();
      stift.translate(b.p[0], b.p[1]);
      stift.globalAlpha = k.deckkraft * (b.aktiv ? 1 : 0.6);
      stift.setLineDash([]);
      stift.fillStyle = k.F.tinte;
      stift.strokeStyle = k.F.hohl;
      stift.lineWidth = 1.5;
      stift.beginPath();
      if (stift.roundRect) stift.roundRect(-10, -10, 20, 20, 5);
      else stift.rect(-10, -10, 20, 20);
      stift.fill();
      stift.stroke();
      stift.beginPath();
      [[-6, 0], [0, -5.5], [6, 0], [4.2, 0], [4.2, 5.5], [-4.2, 5.5], [-4.2, 0]].forEach(function (p) { stift.lineTo(p[0], p[1]); });
      stift.closePath();
      stift.fillStyle = k.F.hohl;
      stift.fill();
      stift.restore();
    });
  }

  function beschrifteBetten(k) {
    k.betten.forEach(function (b) {
      if (!b.aktiv) return;
      var text = b.ort.name + (b.ort.km ? ', ' + b.ort.km + ' km ' + b.ort.richtung : '');
      schild(text, b.p, 11, schrift(500, 13), k.F.tinte, k.F, k.belegt, k.stadt.id + b.ort.name, b.ort);
    });
  }

  /** Weitläufige Städte: die Viertel des Tages leuchten nacheinander auf */
  function zeichneViertel(k) {
    var F = k.F;
    var stadt = k.stadt;
    var heute = k.amTag ? k.amTag.viertel : [];
    var m = stadt.welt[2] * kamera.k;
    var o = aufBildschirm(stadt.box);
    var sichtbare = [];
    stadt.viertel.forEach(function (v) {
      var nr = heute.indexOf(v.name);
      var hell = nr < 0 ? 0 : grenzen(0, 1, (k.stand * heute.length * 1.04 - nr) * 2.2);
      var war = k.frueher.some(function (x) { return stadt.amTag[x.tag].viertel.indexOf(v.name) >= 0; });
      if (!hell && !war) return;
      stift.save();
      stift.translate(o[0], o[1]);
      stift.scale(m, m);
      stift.globalAlpha = k.deckkraft * Math.max(war ? 0.16 : 0, hell * (k.dunkel ? 0.38 : 0.42));
      stift.fillStyle = F.weg;
      stift.fill(v.pfad);
      stift.globalAlpha = k.deckkraft * Math.max(war ? 0.45 : 0, hell);
      stift.strokeStyle = F.weg;
      stift.lineWidth = (hell ? 2.5 : 1.2) / m;
      stift.stroke(v.pfad);
      stift.restore();
      sichtbare.push({ viertel: v, hell: hell, nr: nr });
    });
    sichtbare.forEach(function (x) {
      stadt.orte.forEach(function (ort) {
        if (!ort.punkt || ort.viertel !== x.viertel.name) return;
        var heuteHier = !!x.hell && k.amTag.orte.indexOf(ort) >= 0;
        if (!heuteHier && !warDort(k, ort)) return;
        var p = aufBildschirm(ort.punkt);
        k.belegt.push([p[0] - 4, p[1] - 4, p[0] + 4, p[1] + 4]);
        kreis(p, heuteHier ? 4.5 : 3, heuteHier ? F.weg : F.hohl, heuteHier ? F.hohl : F.weg, 2);
      });
    });
    zeichneBetten(k);
    sichtbare.sort(function (a, b) { return b.hell - a.hell; }).forEach(function (x) {
      var oben = aufBildschirm(x.viertel.oben);
      var unten = aufBildschirm(x.viertel.unten);
      var font = x.hell ? '600 ' + (breite < 480 ? 15 : 19) + 'px Barlow, sans-serif' : '500 ' + (breite < 480 ? 12 : 14) + 'px Barlow, sans-serif';
      stift.globalAlpha = k.deckkraft * (x.hell || 0.75);
      schild((x.hell ? x.nr + 1 + '  ' : '') + x.viertel.name, [oben[0], (oben[1] + unten[1]) / 2], (unten[1] - oben[1]) / 2 - 4, font, F.tinte, F, k.belegt, stadt.id + x.viertel.name);
    });
    stift.globalAlpha = k.deckkraft;
    beschrifteBetten(k);
  }

  /** Kompakte Städte: nummerierte Orte mit Weg, frühere Tage blass */
  function zeichneRundgang(k) {
    var F = k.F;
    var stadt = k.stadt;
    var weg = k.amTag ? k.amTag.weg : [];
    var heute = k.amTag ? k.amTag.aufKarte : [];
    var n = heute.length;
    stift.globalAlpha = k.deckkraft * 0.45;
    stift.strokeStyle = F.weg;
    stift.lineWidth = 2;
    stift.setLineDash([1, 6]);
    k.frueher.forEach(function (x) {
      var alterWeg = stadt.amTag[x.tag].weg;
      if (alterWeg.length < 2) return;
      linie(alterWeg);
      stift.stroke();
    });
    stift.setLineDash([]);
    stift.globalAlpha = k.deckkraft;
    zeichneBetten(k);

    if (n > 1 && k.stand > 0) {
      linieBis(weg, k.stand);
      stift.strokeStyle = F.hohl;
      stift.lineWidth = 7;
      stift.stroke();
      stift.setLineDash([1, 8]);
      stift.strokeStyle = F.weg;
      stift.lineWidth = 4;
      stift.stroke();
      stift.setLineDash([]);
    }
    var frueher = stadt.orte.filter(function (o) { return o.punkt && heute.indexOf(o) < 0 && warDort(k, o); });
    var erreicht = heute.filter(function (_, i) { return k.stand >= (n > 1 ? i / (n - 1) : 0.25) - 0.001; }).reverse();
    frueher.forEach(function (o) {
      var p = aufBildschirm(o.punkt);
      k.belegt.push([p[0] - 6, p[1] - 6, p[0] + 6, p[1] + 6, o]);
      kreis(p, 5, F.hohl, F.weg, 2);
      treffer.push({ p: p, r: 13, ziel: function () { springe(endeInStadt(stadt.id, o.tage[0])); } });
    });
    heute.forEach(function (o) {
      var p = aufBildschirm(o.punkt);
      k.belegt.push([p[0] - 13, p[1] - 13, p[0] + 13, p[1] + 13, o]);
    });
    erreicht.forEach(function (o) {
      var p = aufBildschirm(o.punkt);
      kreis(p, 11.5, F.weg, F.hohl, 2);
      mittig(heute.indexOf(o) + 1, p, 4.3, '700 12px Barlow, sans-serif', F.wegZahl);
    });
    erreicht.forEach(function (o) { schild(o.name, aufBildschirm(o.punkt), 12, schrift(600, 14), F.tinte, F, k.belegt, stadt.id + o.name, o); });
    if (k.ohneTag) {
      frueher.forEach(function (o) { schild(o.name, aufBildschirm(o.punkt), 6, schrift(500, 13), F.tinte, F, k.belegt, stadt.id + o.name, o); });
    }
    beschrifteBetten(k);
    if (n > 1 && k.stand > 0 && k.stand < 1) {
      var p = aufBildschirm(punktBei(weg, k.stand));
      kreis(p, 14, F.figur, F.weg, 2.5);
      mittig('🚶', p, 5, '15px sans-serif', '#000');
    }
  }

  // ---------- Tafel neben der Karte ----------

  function eintragUrl(tag) { return basis + 'journeys/' + reise.id + '/' + (tag ? 'tag-' + tag + '.html' : ''); }
  function bildUrl(tag) { return basis + 'assets/vorschau/' + reise.id + '/tag-' + tag + '.jpg'; }

  function planListe(stadt, amTag) {
    var liste = document.createDocumentFragment();
    function zeile(nr, name, zusatz, ohnePunkt) {
      var li = element('li', undefined, ohnePunkt ? 'ohne' : '');
      var text = element('span', name);
      if (zusatz) text.appendChild(element('small', zusatz));
      li.appendChild(element('b', nr));
      li.appendChild(text);
      liste.appendChild(li);
    }
    if (stadt.zeige === 'viertel') {
      amTag.viertel.forEach(function (v, i) {
        var orte = amTag.orte.filter(function (o) { return o.viertel === v && o.name !== v; });
        zeile(i + 1, v, orte.map(function (o) { return o.name; }).join(', '));
      });
    } else {
      var nr = 0;
      amTag.orte.forEach(function (o) {
        if (o.punkt) zeile(++nr, o.name);
        else zeile('', o.name, o.aus ? 'außerhalb der Karte' : 'nicht auf der Karte', true);
      });
    }
    return liste;
  }

  /** Tagesbild; bis es geladen ist, bleibt die Fläche leer, statt das Bild eines anderen Tages zu zeigen */
  function holeBild(url) {
    if (!bilder[url]) {
      bilder[url] = new Image();
      bilder[url].src = url;
    }
    return bilder[url];
  }

  function zeigeBild(url, alt) {
    var b = holeBild(url);
    teil.bild.alt = alt;
    teil.bild.dataset.url = url;
    if (b.complete) {
      teil.bild.src = url;
      return;
    }
    teil.bild.removeAttribute('src');
    b.addEventListener('load', function () { if (teil.bild.dataset.url === url) teil.bild.src = url; });
  }

  /** Reise und Tag in die Adresse schreiben, damit Neuladen, Zurück und geteilte Links wieder hierher führen */
  function merkeAdresse() {
    if (imEintrag) return;
    clearTimeout(adresseSpaeter);
    adresseSpaeter = setTimeout(function () {
      history.replaceState(history.state, '', '?reise=' + encodeURIComponent(reise.id) + (uebersicht ? '' : '&tag=' + (tagIndex() + 1)));
    }, 400);
  }

  function zeigeTafel() {
    var i = tagIndex();
    var a = uebersicht ? null : aktuellerAbschnitt();
    var inStadt = !!(a && a.stadt && a.amTag);
    var stand = [reise.id, uebersicht ? -1 : i, inStadt && a.stadt.id, laeuft].join();
    if (stand !== tafelStand) {
      tafelStand = stand;
      ladeVoraus();
      merkeAdresse();
      var tag = reise.tage[i];
      [uebersicht ? 0 : i + 1, uebersicht ? 1 : i + 2].forEach(function (n) { if (reise.tage[n]) holeBild(bildUrl(reise.tage[n].tag)); });
      if (uebersicht) {
        var laender = new Set(reise.orte.map(function (o) { return o.land; })).size;
        zeigeBild(bildUrl(reise.bild), '');
        teil.titel.textContent = reise.titel;
        teil.zeile1.textContent = eintragDer(reise.id).dataset.zeit;
        teil.zeile2.textContent = reise.tage.length + ' Tage, ' + reise.orte.length + (reise.orte.length > 1 ? ' Orte, ' : ' Ort, ') + laender + (laender > 1 ? ' Länder' : ' Land');
        teil.link.href = eintragUrl();
      } else {
        var ort = ortMit(tag.ort);
        zeigeBild(bildUrl(tag.tag), '');
        teil.titel.textContent = tag.titel;
        teil.zeile1.textContent = 'Tag ' + tag.tag + ', ' + (inStadt ? a.stadt.name : ort ? ort.name : UNTERWEGS[tag.ort]);
        teil.zeile2.textContent = kurzesDatum(tag.dat) + (tag.wetter ? ', ' + tag.wetter : '');
        teil.link.href = eintragUrl(tag.tag);
      }
      teil.regler.setAttribute('aria-valuetext', uebersicht ? 'Ganze Reise' : teil.zeile1.textContent);
      teil.zurueck.disabled = !uebersicht && i === 0;
      teil.vor.disabled = !uebersicht && i === reise.tage.length - 1;
      var km = summe(reise.tage.slice(0, uebersicht ? undefined : i + 1), function (t) { return t.km; });
      teil.km.hidden = !km || inStadt;
      teil.km.textContent = zahl(km) + ' km ' + reise.kmArt + (uebersicht ? '' : ' bis hier');
      teil.plan.hidden = !inStadt;
      teil.plan.replaceChildren(inStadt ? planListe(a.stadt, a.amTag) : '');
      var bett = inStadt && a.stadt.nacht.find(function (o) { return o.tage.indexOf(tag.tag) >= 0; });
      teil.bett.hidden = !bett;
      if (bett) teil.bett.querySelector('span').textContent = 'Übernachtung: ' + bett.name;
      teil.ring.hidden = uebersicht;
      teil.ring.textContent = tag.tag;
      Array.prototype.forEach.call(teil.band.children, function (b) {
        b.classList.toggle('jetzt', !uebersicht && i >= +b.dataset.von && i <= +b.dataset.bis);
      });
    }
    teil.regler.parentNode.style.setProperty('--stand', uebersicht ? 1.1 : zeit / reise.tage.length);
    if (inStadt) {
      var v = rundgang(a);
      var viertel = a.stadt.zeige === 'viertel';
      var n = viertel ? a.amTag.viertel.length : a.amTag.aufKarte.length;
      var nr = 0;
      Array.prototype.forEach.call(teil.plan.children, function (li) {
        var da;
        if (li.classList.contains('ohne')) da = v >= 0.99;
        else if (viertel) da = v * n * 1.04 - nr++ > 0.2;
        else da = v >= (n > 1 ? nr++ / (n - 1) : 0.25) - 0.001;
        li.classList.toggle('da', da);
      });
    }
  }

  function zeigeKnoepfe() {
    teil.play.classList.toggle('laeuft', laeuft);
    teil.playtext.textContent = laeuft ? 'Pause' : uebersicht || letzterTagGezeigt() ? 'Reise abspielen' : 'Weiter abspielen';
    teil.folgen.hidden = folgt;
    tafelStand = '';
  }

  function zeigeLegende() {
    var farbe = istDunkel() ? 'dunkel' : 'hell';
    var mittel = [];
    reise.wege.forEach(function (w) { if (mittel.indexOf(w.m) < 0) mittel.push(w.m); });
    teil.legende.innerHTML = mittel.map(function (m) {
      var x = MITTEL[m];
      return '<span><svg viewBox="0 0 28 10" aria-hidden="true"><path d="M2 5H26" stroke="' + x[farbe] + '" stroke-width="' + x.breite + '" stroke-linecap="round" stroke-dasharray="' + x.strich + '"/></svg></span>';
    }).join('') + '<span>Zahl im Punkt: Nächte</span>';
    mittel.forEach(function (m, i) { teil.legende.children[i].append(m === 'auto' ? reise.autoName : MITTEL[m].name); });
  }

  // Stationen und Namen an der Linie nur, wo Platz ist; lange Aufenthalte zuerst
  function zeigeBandNamen() {
    var belegt = [];
    var stationen = [];
    var rand = teil.band.getBoundingClientRect();
    var namen = Array.from(teil.band.querySelectorAll('small'));
    namen.forEach(function (n) { n.hidden = n.parentNode.hidden = false; n.style.marginLeft = ''; });
    namen.sort(function (a, b) { return b.parentNode.dataset.tage - a.parentNode.dataset.tage; }).forEach(function (n) {
      var punkt = n.parentNode;
      punkt.hidden = stationen.some(function (x) { return Math.abs(x - punkt.offsetLeft) < 20; });
      if (punkt.hidden) return;
      stationen.push(punkt.offsetLeft);
      var r = n.getBoundingClientRect();
      // Am Rand rückt der Name nach innen
      var um = Math.max(0, rand.left - r.left) - Math.max(0, r.right - rand.right);
      var von = r.left + um;
      var bis = r.right + um;
      if (belegt.some(function (x) { return von < x[1] + 8 && bis > x[0] - 8; })) {
        n.hidden = true;
        return;
      }
      n.style.marginLeft = um + 'px';
      belegt.push([von, bis]);
    });
  }

  // ---------- Ablauf ----------

  function bild(zeitpunkt) {
    bildAngefordert = 0;
    if (!reise) return;
    var dt = letzterZeitpunkt ? Math.min(0.05, (zeitpunkt - letzterZeitpunkt) / 1000) : 0.016;
    letzterZeitpunkt = zeitpunkt;
    // Bei weiten Kamerafahrten wartet die Reise, bis die Kamera fast da ist
    var warten = flug && flug.weit && flug.stand < 0.8 && folgt;
    if (laeuft && wenigBewegung) {
      // Ohne Kamerafahrten: jeder Tag steht kurz, dann kommt der nächste
      tagSeit += dt;
      if (tagSeit > 2.5) {
        tagSeit = 0;
        if (tagIndex() + 1 < reise.tage.length) zeit = endeVonTag(tagIndex() + 1);
        else beende();
        teil.regler.value = zeit;
      }
    } else if (laeuft && !warten) {
      zeit += dt / tagesablauf(tagIndex()).dauer;
      if (zeit >= reise.tage.length) beende();
      teil.regler.value = zeit;
    }
    if (folgt) {
      var neu = kameraZiel();
      if (!ziel || Math.abs(neu.x - ziel.x) + Math.abs(neu.y - ziel.y) > 1e-6 || Math.abs(neu.k / ziel.k - 1) > 1e-6) {
        ziel = neu;
        if (wenigBewegung) kamera = neu;
        else flug = kamerafahrt(kamera, neu);
      }
      if (flug) {
        flug.stand = Math.min(1, flug.stand + dt / flug.dauer);
        kamera = flug.bei(sanft(flug.stand));
        if (flug.stand >= 1) flug = null;
      }
    }
    zeigeTafel();
    zeichne();
    if (laeuft || flug) zeichneBald();
    else letzterZeitpunkt = 0;
  }

  function zeichneBald() { if (!bildAngefordert) bildAngefordert = requestAnimationFrame(bild); }

  function beende() {
    zeit = reise.tage.length;
    uebersicht = true;
    laeuft = false;
    zeigeKnoepfe();
  }

  function springe(neu) {
    uebersicht = false;
    zeit = grenzen(0, reise.tage.length, neu);
    laeuft = false;
    folgt = true;
    teil.regler.value = zeit;
    zeigeKnoepfe();
    zeichneBald();
  }

  function tagSchritt(um) {
    var ziel = uebersicht ? (um > 0 ? 0 : reise.tage.length - 1) : tagIndex() + um;
    if (reise.tage[ziel]) springe(endeVonTag(ziel));
  }

  function kameraLoesen() {
    folgt = false;
    laeuft = false;
    flug = ziel = null;
    zeigeKnoepfe();
    zeichneBald();
  }

  function kameraSetzen() {
    flug = null;
    ziel = kamera = kameraZiel();
  }

  function zoome(faktor, x, y) {
    if (x === undefined) { x = breite / 2; y = hoehe / 2; }
    var k = grenzen(0.1, 4000, kamera.k * faktor);
    var wx = kamera.x + (x - breite / 2) / kamera.k;
    var wy = kamera.y + (y - hoehe / 2) / kamera.k;
    kamera = { k: k, x: wx - (x - breite / 2) / k, y: wy - (y - hoehe / 2) / k };
    kameraLoesen();
  }

  function zeigeReise(id, tag) {
    reise = reisen[id];
    ablaeufe = [];
    schildLage = {};
    zeit = reise.tage.length;
    uebersicht = true;
    laeuft = false;
    folgt = true;
    teil.regler.max = reise.tage.length;
    teil.regler.value = zeit;

    var aufenthalte = [];
    reise.tage.forEach(function (t, i) {
      var l = letztes(aufenthalte);
      if (l && l.ort === t.ort) l.bis = i;
      else aufenthalte.push({ ort: t.ort, von: i, bis: i });
    });
    teil.band.replaceChildren.apply(teil.band, aufenthalte.map(function (x) {
      var ort = ortMit(x.ort);
      var b = element('span');
      b.dataset.von = x.von;
      b.dataset.bis = x.bis;
      b.dataset.tage = x.bis - x.von + 1;
      b.style.setProperty('--ort', x.von / reise.tage.length);
      b.appendChild(element('small', ort ? ort.name : UNTERWEGS[x.ort]));
      return b;
    }));

    teil.ortezahl.textContent = reise.orte.length > 1 ? 'Alle Orte' : 'Ort';
    teil.orte.replaceChildren.apply(teil.orte, reise.orte.map(function (o) {
      var li = element('li');
      var b = element('button');
      var plan = reise.staedte.some(function (s) { return s.id === o.id; }) ? ', mit Stadtplan' : '';
      var art = o.n ? o.n + (o.n > 1 ? ' Nächte' : ' Nacht') : o.art === 'ausflug' ? 'Tagesausflug' : 'Zwischenhalt';
      b.type = 'button';
      li.className = 'stop';
      b.appendChild(element('span', symbole[o.id] || '📍', 'stop__ring')).setAttribute('aria-hidden', 'true');
      var text = b.appendChild(element('span', undefined, 'stop__text'));
      text.appendChild(element('strong', o.name));
      text.appendChild(element('span', art + plan));
      b.addEventListener('click', function () {
        springe(endeVonTag(o.tag - 1));
        teil.wahl.scrollIntoView(); // die Karte steht über der Liste
      });
      li.appendChild(b);
      return li;
    }));

    teil.meldung.textContent = '';
    teil.inhalt.hidden = false;
    messen();
    zeigeLegende();
    if (imEintrag && (tag || stadtplan)) {
      zeigeAnsichten(tag);
    } else if (tag) {
      springe(endeVonTag(grenzen(1, reise.tage.length, tag) - 1));
      kameraSetzen();
    } else {
      zeigeKnoepfe();
      zeichneBald();
    }
  }

  /**
   * Karte im Eintrag: Der Tag hat bis zu drei Ansichten, die Fahrt und die Stadtpläne davor und danach.
   * Die Fahrt zeigt den ganzen Tag und kommt zuerst. Bei einer Stadt ist jeder Tag dort eine Ansicht.
   * Gibt es mehrere, stehen Knöpfe darunter.
   */
  function zeigeAnsichten(tag) {
    var i = grenzen(1, reise.tage.length, tag || 1) - 1;
    var ansichten = [];
    if (stadtplan) {
      reise.tage.forEach(function (t, nr) {
        var a = tagesablauf(nr).abschnitte.find(function (x) { return x.amTag && x.stadt.id === stadtplan; });
        if (a) ansichten.push({ tag: nr, a: a, name: 'Tag ' + t.tag });
      });
    } else {
      var ausflug = reise.orte.find(function (o) { return o.tag === i + 1 && o.art === 'ausflug'; });
      tagesablauf(i).abschnitte.forEach(function (a) {
        if (!a.fahrt && !a.amTag) return;
        ansichten.push({ tag: i, a: a, name: a.stadt ? 'In ' + a.stadt.name : ausflug ? 'Ausflug nach ' + ausflug.name : 'Strecke' });
      });
    }
    function zeige(ansicht) {
      var a = ansicht.a;
      // Kurz vor dem Ende des Abschnitts ist alles davon zu sehen
      springe(ansicht.tag + a.von + (a.bis - a.von) * (a.fahrt ? 0.9999 : 0.97));
      kameraSetzen();
      Array.prototype.forEach.call(teil.ansichten.children, function (b, nr) {
        b.setAttribute('aria-pressed', ansichten[nr] === ansicht ? 'true' : 'false');
      });
    }
    if (!ansichten.length) {
      springe(endeVonTag(i));
      kameraSetzen();
      return;
    }
    teil.ansichten.hidden = ansichten.length < 2;
    teil.ansichten.replaceChildren.apply(teil.ansichten, ansichten.map(function (ansicht) {
      var b = element('button', ansicht.name);
      b.type = 'button';
      b.addEventListener('click', function () { zeige(ansicht); });
      return b;
    }));
    zeige(ansichten.find(function (ansicht) { return ansicht.a.fahrt; }) || ansichten[0]);
  }

  function eintragDer(id) { return wurzel.querySelector('[data-reise="' + id + '"]'); }

  /** Ohne Tag startet eine laufende Reise beim neuesten Tag, eine abgeschlossene mit der Übersicht */
  function waehleReise(id, tag) {
    var eintrag = eintragDer(id);
    gewaehlt = id;
    wurzel.querySelectorAll('[data-reise]').forEach(function (a) {
      if (a === eintrag) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    });
    teil.wahl.hidden = false;
    document.body.dataset.tripColor = eintrag.dataset.farbe;
    teil.wahlname.textContent = eintrag.dataset.name;
    teil.wahlzeit.textContent = eintrag.dataset.zeit;
    teil.nochmal.hidden = true;

    function zeige() {
      var heute = new Date().toLocaleDateString('sv'); // JJJJ-MM-TT
      zeigeReise(id, tag || (heute <= eintrag.dataset.liveUntil ? reisen[id].tage.length : 0));
    }
    if (reisen[id]) {
      zeige();
      return;
    }
    teil.meldung.textContent = 'Karte wird geladen …';
    teil.inhalt.hidden = true;
    laeuft = false;
    hole(id + '.json').then(function (r) {
      r.id = id;
      r.staedte.forEach(function (s) { s.reise = id; });
      reisen[id] = aufbereiten(r);
      if (gewaehlt === id) zeige(); // inzwischen könnte eine andere Reise gewählt sein
    }).catch(function (fehler) {
      console.error(fehler);
      if (gewaehlt !== id) return;
      teil.meldung.textContent = 'Die Karte konnte nicht geladen werden. Prüfe die Verbindung.';
      teil.nochmal.hidden = false;
      teil.nochmal.onclick = function () { waehleReise(id, tag); };
    });
  }

  function messen() {
    if (!canvas.clientWidth) return;
    breite = canvas.clientWidth;
    hoehe = canvas.clientHeight;
    dichte = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = breite * dichte;
    canvas.height = hoehe * dichte;
    knoepfe = [teil.zoom.offsetLeft - 4, teil.zoom.offsetTop - 4, breite, hoehe, 'knoepfe'];
    quelle = [0, teil.quelle.offsetTop, teil.quelle.offsetWidth, hoehe, 'quelle'];
    if (!reise) return;
    zeigeBandNamen();
    if (folgt) kameraSetzen();
  }

  // ---------- Bedienung ----------

  teil.play.addEventListener('click', function () {
    if (laeuft) {
      laeuft = false;
    } else {
      if (uebersicht || letzterTagGezeigt()) zeit = wenigBewegung ? endeVonTag(0) : 0;
      tagSeit = 0;
      uebersicht = false;
      laeuft = true;
      folgt = true;
      letzterZeitpunkt = 0;
    }
    zeigeKnoepfe();
    zeichneBald();
  });

  teil.regler.addEventListener('input', function () { springe(+teil.regler.value); });
  teil.plus.addEventListener('click', function () { zoome(1.8); });
  teil.minus.addEventListener('click', function () { zoome(1 / 1.8); });
  teil.folgen.addEventListener('click', function () {
    folgt = true;
    zeigeKnoepfe();
    zeichneBald();
    teil.play.focus({ preventScroll: true }); // der Knopf selbst verschwindet
  });
  teil.zurueck.addEventListener('click', function () { tagSchritt(-1); });
  teil.vor.addEventListener('click', function () { tagSchritt(1); });

  // Pfeiltasten am Regler gehen tageweise, mit der Maus läuft er stufenlos
  teil.regler.addEventListener('keydown', function (e) {
    var um = { ArrowRight: 1, ArrowUp: 1, PageUp: 7, ArrowLeft: -1, ArrowDown: -1, PageDown: -7 }[e.key];
    if (um) springe(endeVonTag(grenzen(0, reise.tage.length - 1, uebersicht ? (um > 0 ? 0 : reise.tage.length - 1) : tagIndex() + um)));
    else if (e.key === 'Home') springe(endeVonTag(0));
    else if (e.key === 'End') springe(endeVonTag(reise.tage.length - 1));
    else return;
    e.preventDefault();
  });

  if (imEintrag) {
    wurzel.querySelectorAll('.rk-quelle a').forEach(function (a) { a.target = '_blank'; });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') window.parent.document.dispatchEvent(new CustomEvent('day-map:close'));
    });
  }

  teil.wahl.addEventListener('click', function () { teil.auswahl.showModal(); });
  teil.auswahlzu.addEventListener('click', function () { teil.auswahl.close(); });
  wurzel.querySelectorAll('[data-reise]').forEach(function (a) {
    a.addEventListener('click', function (e) {
      if (e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault();
      teil.auswahl.close();
      waehleReise(a.dataset.reise);
    });
  });

  // Ziehen, Zoom mit zwei Fingern, Antippen von Punkten
  var finger = new Map();
  var gezogen = 0;
  var fingerAbstand = 0;

  function position(e) {
    var b = canvas.getBoundingClientRect();
    return [e.clientX - b.left, e.clientY - b.top];
  }

  canvas.addEventListener('pointerdown', function (e) {
    finger.set(e.pointerId, position(e));
    if (finger.size === 1) gezogen = 0;
    fingerAbstand = 0;
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add('zieht');
  });

  canvas.addEventListener('pointermove', function (e) {
    var vorher = finger.get(e.pointerId);
    if (!vorher || !reise) return;
    var p = position(e);
    finger.set(e.pointerId, p);
    if (finger.size === 2) {
      var zwei = Array.from(finger.values());
      var d = Math.hypot(zwei[0][0] - zwei[1][0], zwei[0][1] - zwei[1][1]);
      if (fingerAbstand) zoome(d / fingerAbstand, (zwei[0][0] + zwei[1][0]) / 2, (zwei[0][1] + zwei[1][1]) / 2);
      fingerAbstand = d;
      gezogen = Infinity;
      return;
    }
    gezogen += Math.hypot(p[0] - vorher[0], p[1] - vorher[1]);
    if (gezogen < 5) return;
    kamera = { k: kamera.k, x: kamera.x - (p[0] - vorher[0]) / kamera.k, y: kamera.y - (p[1] - vorher[1]) / kamera.k };
    kameraLoesen();
  });

  function loslassen(e) {
    var p = position(e);
    var war = finger.delete(e.pointerId);
    fingerAbstand = 0;
    if (!finger.size) canvas.classList.remove('zieht');
    if (!war || gezogen >= 5 || e.type !== 'pointerup' || imEintrag) return; // im Eintrag nicht zu anderen Tagen springen
    var naechster = treffer.map(function (t) { return { abstand: Math.hypot(t.p[0] - p[0], t.p[1] - p[1]) - t.r, ziel: t.ziel }; })
      .filter(function (t) { return t.abstand < 0; })
      .sort(function (a, b) { return a.abstand - b.abstand; })[0];
    if (naechster) naechster.ziel();
  }
  canvas.addEventListener('pointerup', loslassen);
  canvas.addEventListener('pointercancel', loslassen);

  // Mausrad scrollt die Seite; mit Strg/⌘ (oder Trackpad-Geste) zoomt es die Karte
  canvas.addEventListener('wheel', function (e) {
    if (!e.ctrlKey && !e.metaKey && !imEintrag) return; // im Eintrag gibt es nichts zu scrollen
    e.preventDefault();
    var p = position(e);
    zoome(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0016)), p[0], p[1]);
  }, { passive: false });

  function farbeGeaendert() {
    if (!reise) return;
    zeigeLegende();
    zeichneBald();
  }
  new MutationObserver(farbeGeaendert).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  systemDunkel.addEventListener('change', farbeGeaendert);
  new ResizeObserver(function () { messen(); zeichneBald(); }).observe(canvas);
  if (document.fonts) {
    // Canvas lädt Schriften nicht selbst nach
    Promise.all(['600 14px Barlow', '600 19px Barlow'].map(function (f) { return document.fonts.load(f); })).then(function () {
      if (reise) zeigeBandNamen();
      zeichneBald();
    });
  }

  var vorhanden = Array.from(wurzel.querySelectorAll('[data-reise]')).map(function (a) { return a.dataset.reise; });
  if (vorhanden.indexOf(adresse.get('reise')) >= 0) waehleReise(adresse.get('reise'), parseInt(adresse.get('tag'), 10) || 0);
  else if (vorhanden.length) waehleReise(vorhanden[0]);
})();
