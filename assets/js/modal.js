/*
 * Full screen view for photos, opened with the event gallery:open (site.js).
 * detail: { items: [{src, alt, title, dayUrl, dayLabel}], index }
 *
 * Opening adds a history entry, so the back button closes the photo and not the page.
 */
(function () {
  var dialog = document.querySelector('[data-photo-view]');
  if (!dialog || !dialog.showModal) return; // very old browsers follow the link to the photo instead

  var image = dialog.querySelector('[data-photo-image]');
  var status = dialog.querySelector('[data-photo-status]');
  var count = dialog.querySelector('[data-photo-count]');
  var title = dialog.querySelector('[data-photo-title]');
  var dayLink = dialog.querySelector('[data-photo-day]');
  var steps = Array.prototype.slice.call(dialog.querySelectorAll('[data-photo-step]'));
  var items = [];
  var current = 0;

  function show(index) {
    var item = items[index];
    current = index;
    dialog.classList.add('is-loading');
    status.textContent = 'Foto wird geladen …';
    // The old photo would stay visible while the new one loads
    image.removeAttribute('src');
    image.alt = item.alt;
    image.src = item.src;
    title.textContent = item.title;
    count.textContent = items.length > 1 ? (index + 1) + ' von ' + items.length : '';
    dayLink.hidden = !item.dayUrl;
    if (item.dayUrl) {
      dayLink.href = item.dayUrl;
      dayLink.textContent = item.dayLabel || 'Zum Tagebucheintrag';
    }
    // aria-disabled instead of disabled: a disabled button would lose the focus
    steps.forEach(function (button) {
      button.hidden = items.length < 2;
      button.setAttribute('aria-disabled', items[index + Number(button.dataset.photoStep)] ? 'false' : 'true');
    });
  }

  function step(by) {
    if (items[current + by]) show(current + by);
  }

  image.addEventListener('load', function () {
    dialog.classList.remove('is-loading');
    status.textContent = '';
    var next = items[current + 1];
    if (next) new Image().src = next.src;
  });
  image.addEventListener('error', function () {
    status.textContent = 'Das Foto konnte nicht geladen werden. Prüfe die Verbindung und blättere weiter oder öffne es noch einmal.';
  });

  steps.forEach(function (button) {
    button.addEventListener('click', function () { step(Number(button.dataset.photoStep)); });
  });
  dialog.querySelector('[data-photo-close]').addEventListener('click', function () { dialog.close(); });
  dialog.addEventListener('click', function (event) {
    if (event.target.classList.contains('photo-view__stage')) dialog.close();
  });
  dialog.addEventListener('keydown', function (event) {
    if (event.key === 'ArrowLeft') step(-1);
    if (event.key === 'ArrowRight') step(1);
  });

  // Swipe with one finger; two fingers and a zoomed photo belong to the browser
  var swipeStart = null;
  dialog.addEventListener('touchstart', function (event) {
    var zoomed = window.visualViewport && window.visualViewport.scale > 1.05;
    swipeStart = event.touches.length === 1 && !zoomed ? [event.touches[0].clientX, event.touches[0].clientY] : null;
  }, { passive: true });
  dialog.addEventListener('touchend', function (event) {
    if (!swipeStart) return;
    var x = event.changedTouches[0].clientX - swipeStart[0];
    var y = event.changedTouches[0].clientY - swipeStart[1];
    swipeStart = null;
    if (Math.abs(x) > 50 && Math.abs(x) > Math.abs(y) * 1.5) step(x > 0 ? -1 : 1);
  });

  dialog.addEventListener('close', function () {
    image.removeAttribute('src');
    if (history.state && history.state.photo) history.back();
  });
  window.addEventListener('popstate', function () {
    if (dialog.open) dialog.close();
  });

  document.addEventListener('gallery:open', function (event) {
    items = event.detail.items;
    if (!items.length) return;
    event.preventDefault();
    history.pushState({ photo: true }, '');
    show(event.detail.index);
    dialog.showModal();
  });
})();
