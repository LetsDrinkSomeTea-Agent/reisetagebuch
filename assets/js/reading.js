/*
 * Remembers the day somebody has read last, per journey and only in this browser, and offers to go on from there:
 * as a row on the start page and as the first button of the journey. Without a remembered day nothing changes.
 * On these two pages the script runs right after its element, so that nothing moves when it appears.
 */
(function () {
  function load() {
    try { return JSON.parse(localStorage.getItem('reading')) || {}; } catch (e) { return {}; }
  }

  /** The day to go on with: the next one when the last one was read to its end, null when there is none */
  function next(entry) {
    if (!entry) return null;
    if (entry.done) return entry.next;
    return entry.here.day > 1 ? entry.here : null;
  }

  function showOnStart(row) {
    var all = load();
    var entry = all.trips && all.trips[all.last];
    var day = next(entry);
    if (!day) return;
    row.href = day.url;
    row.setAttribute('data-trip-color', entry.color);
    row.querySelector('.stop__ring').textContent = day.day;
    row.querySelector('small').textContent = 'Weiterlesen: ' + entry.name;
    row.querySelector('b').textContent = day.title;
    row.hidden = false;
  }

  function showOnJourney(start) {
    var day = next((load().trips || {})[start.getAttribute('data-start')]);
    if (!day) return;
    var link = start.querySelector('[data-read-on]');
    link.href = day.url;
    link.querySelector('span').textContent = 'Weiter mit Tag ' + day.day;
    link.hidden = false;
    start.classList.add('has-read-on');
  }

  function remember(article) {
    var line = article.querySelector('.day-line__stop--here b');
    var following = article.querySelector('.next-day');
    var key = article.getAttribute('data-reading');
    var all = load();
    var entry = {
      name: article.getAttribute('data-trip-name'),
      color: document.body.getAttribute('data-trip-color'),
      here: { url: location.pathname, day: Number(line.lastChild.textContent), title: article.querySelector('h1').textContent },
      next: following && {
        url: following.pathname,
        day: Number(line.lastChild.textContent) + 1,
        title: following.querySelector('strong').textContent
      },
      done: false
    };

    function save() {
      all = load(); // another tab may have written in the meantime
      all.trips = all.trips || {};
      all.trips[key] = entry;
      all.last = key;
      try { localStorage.setItem('reading', JSON.stringify(all)); } catch (e) { /* storage blocked: nothing is remembered */ }
    }

    save();
    if (!window.IntersectionObserver) return;
    var observer = new IntersectionObserver(function (entries) {
      if (!entries[0].isIntersecting) return;
      observer.disconnect();
      entry.done = true;
      save();
    });
    observer.observe(article.querySelector('.entry-footer'));
  }

  var row = document.querySelector('.read-on');
  var start = document.querySelector('[data-start]');
  var article = document.querySelector('[data-reading]');
  if (row) showOnStart(row);
  if (start) showOnJourney(start);
  if (article) remember(article);
})();
