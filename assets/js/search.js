/* Site search in a dialog. The index (assets/suche.json) is loaded when the search is opened for the first time. */
(function () {
  var dialog = document.querySelector('[data-search]');
  var opener = document.querySelector('[data-search-open]');
  var open = setupDialog(dialog);
  if (!open || !opener) return;

  var input = dialog.querySelector('input');
  var status = dialog.querySelector('.search__status');
  var results = dialog.querySelector('.search__results');
  var index = null;
  var MAX_DAYS = 30;

  /** Lower case without accents (Kyōto → kyoto), keeps the length so that positions still fit */
  function fold(text) {
    return text.replace(/[À-ſ]/g, function (c) { return c === 'ß' ? c : c.normalize('NFD').charAt(0); }).toLowerCase();
  }

  /** Text without the Markdown and Liquid that is left in the index */
  function plain(text) {
    return text
      .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\{\{.*?\}\}/g, ' ')
      .replace(/[`*#>]/g, ' ')
      .replace(/\s+/g, ' ')
      .normalize('NFC');
  }

  function load() {
    if (index) return index;
    index = fetch(dialog.getAttribute('data-search')).then(function (response) {
      if (!response.ok) throw new Error(response.status);
      return response.json();
    }).then(function (data) {
      data.trips.concat(data.places, data.days).forEach(function (entry) { entry.key = fold(entry.name.normalize('NFC')); });
      data.days.forEach(function (day) {
        day.text = plain(day.text);
        day.folded = fold(day.text);
      });
      return data;
    });
    index.catch(function () { index = null; });
    return index;
  }

  function row(entry, word) {
    var link = document.createElement('a');
    var name = document.createElement('strong');
    var meta = document.createElement('span');
    link.href = entry.url;
    name.textContent = entry.name;
    meta.textContent = entry.meta;
    link.append(name, meta);
    var at = entry.folded ? entry.folded.indexOf(word) : -1;
    if (at >= 0) {
      var from = at < 45 ? 0 : Math.min(at, entry.text.indexOf(' ', at - 45) + 1);
      var snippet = document.createElement('p');
      var mark = document.createElement('mark');
      mark.textContent = entry.text.substr(at, word.length);
      snippet.append((from ? '… ' : '') + entry.text.slice(from, at), mark, entry.text.substr(at + word.length, 60) + ' …');
      link.append(snippet);
    }
    return link;
  }

  function group(title, entries, word) {
    if (!entries.length) return;
    var heading = document.createElement('h2');
    heading.textContent = title;
    results.append(heading);
    entries.forEach(function (entry) { results.append(row(entry, word)); });
  }

  function search() {
    var query = input.value.trim();
    var words = fold(query.normalize('NFC')).split(/\s+/).filter(Boolean);
    if (query.length < 2) {
      results.replaceChildren();
      status.textContent = '';
      return;
    }
    load().then(function (data) {
      if (input.value.trim() !== query) return; // already typed on
      function named(entry) { return words.every(function (word) { return entry.key.indexOf(word) >= 0; }); }
      var trips = data.trips.filter(named);
      var places = data.places.filter(named);
      // Days with the words in the title first, otherwise latest first
      var days = data.days.filter(function (day) {
        return words.every(function (word) { return day.key.indexOf(word) >= 0 || day.folded.indexOf(word) >= 0; });
      }).sort(function (a, b) { return named(b) - named(a); });
      results.replaceChildren();
      group('Reisen', trips, words[0]);
      group('Orte', places, words[0]);
      group('Tage', days.slice(0, MAX_DAYS), words[0]);
      var total = trips.length + places.length + days.length;
      status.textContent = !total ? 'Nichts gefunden zu „' + query + '“.'
        : days.length > MAX_DAYS ? days.length + ' Tage gefunden, die ersten ' + MAX_DAYS + ' stehen hier.' : '';
    }).catch(function () {
      results.replaceChildren();
      status.textContent = 'Die Suche konnte nicht geladen werden. Prüfe die Verbindung und tippe noch einmal.';
    });
  }

  /** The field opens out of the magnifying glass */
  function unfold() {
    if (!canMove()) return;
    var glass = opener.getBoundingClientRect();
    var box = dialog.getBoundingClientRect();
    // On wide screens the glass is beside the dialog, then it starts at the edge
    var x = Math.min(box.width, glass.left + glass.width / 2 - box.left);
    var at = ' at ' + x + 'px ' + (glass.top + glass.height / 2 - box.top) + 'px)';
    var options = { duration: 260, easing: 'cubic-bezier(0.3, 0, 0.1, 1)' };
    dialog.animate({ clipPath: ['circle(1.2rem' + at, 'circle(' + Math.hypot(box.width, box.height) + 'px' + at] }, options);
    dialog.animate({ opacity: [0, 1] }, { duration: 200, pseudoElement: '::backdrop' });
  }

  opener.addEventListener('click', function () {
    open();
    unfold();
    load().catch(function () {}); // the message comes with the first search
  });
  input.addEventListener('input', search);
  opener.hidden = false;
})();
