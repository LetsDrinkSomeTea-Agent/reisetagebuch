/*
 * Full screen view for photos, opened with the event gallery:open (site.js).
 * detail: { items: [{src, alt, title, dayUrl, dayLabel}], index, thumbnail: function (index) → img on the page, grow }
 */
(function () {
  var dialog = document.querySelector('[data-photo-view]');
  var open = setupDialog(dialog, 'photo');
  if (!open) return; // very old browsers follow the link to the photo instead

  var image = dialog.querySelector('[data-photo-image]');
  var status = dialog.querySelector('[data-photo-status]');
  var count = dialog.querySelector('[data-photo-count]');
  var title = dialog.querySelector('[data-photo-title]');
  var dayLink = dialog.querySelector('[data-photo-day]');
  var steps = Array.prototype.slice.call(dialog.querySelectorAll('[data-photo-step]'));
  var items = [];
  var current = 0;
  var thumbnail = null;  // finds the small picture on the page
  var place = null;      // where the photo is on the screen
  var flight = null;     // ends a movement at once
  var settle = null;     // takes away the copy that stands in until the photo has loaded

  function show(index) {
    var item = items[index];
    land();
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

  /** Copy of a picture that travels between two places on the screen */
  function fly(picture, from, to, parent, done) {
    if (flight) flight();
    var copy = document.createElement('img');
    copy.src = picture.currentSrc || picture.src;
    copy.alt = '';
    copy.className = 'photo-flight';
    parent.appendChild(copy);
    var moving = copy.animate([from, to].map(function (box) {
      return { left: box.left + 'px', top: box.top + 'px', width: box.width + 'px', height: box.height + 'px' };
    }), { duration: 260, easing: 'cubic-bezier(0.3, 0, 0.1, 1)', fill: 'both' });
    flight = moving.onfinish = function () {
      flight = moving.onfinish = null;
      done(copy);
    };
    return copy;
  }

  /** Nothing moves or stands in any more */
  function land() {
    if (flight) flight();
    if (settle) settle();
  }

  function onScreen(box) {
    return box.width > 0 && box.bottom > 0 && box.top < innerHeight;
  }

  /** Place of a photo in the middle of the stage, never larger than it is */
  function fit(width, height) {
    var stage = image.parentNode.getBoundingClientRect();
    var scale = Math.min(1, stage.width / width, stage.height / height);
    return {
      left: stage.left + (stage.width - width * scale) / 2,
      top: stage.top + (stage.height - height * scale) / 2,
      width: width * scale,
      height: height * scale
    };
  }

  /** The small picture grows, its copy stays until the photo itself has loaded */
  function grow(picture) {
    var from = picture.getBoundingClientRect();
    if (!canMove() || !picture.naturalWidth || !onScreen(from)) return;
    // The attributes hold the size of the photo, the file may be a small copy
    var to = fit(Number(picture.getAttribute('width')) || picture.naturalWidth, Number(picture.getAttribute('height')) || picture.naturalHeight);
    dialog.classList.add('is-growing');
    var copy = fly(picture, from, to, dialog, function () { if (image.complete) settle(); });
    settle = function () {
      settle = null;
      copy.remove();
      dialog.classList.remove('is-growing');
    };
  }

  function shrink() {
    var picture = thumbnail && thumbnail(current);
    if (!canMove() || !picture || !place) return;
    var to = picture.getBoundingClientRect();
    if (!onScreen(to)) return;
    picture.style.visibility = 'hidden';
    fly(image, place, to, document.body, function (copy) {
      copy.remove();
      picture.style.visibility = '';
    });
  }

  function remember() {
    if (dialog.open && image.naturalWidth) place = image.getBoundingClientRect();
  }
  window.addEventListener('resize', remember);

  image.addEventListener('load', function () {
    dialog.classList.remove('is-loading');
    if (settle && !flight) settle();
    remember();
    status.textContent = '';
    var next = items[current + 1];
    if (next) new Image().src = next.src;
  });
  image.addEventListener('error', function () {
    if (settle && !flight) settle();
    status.textContent = 'Das Foto konnte nicht geladen werden. Prüfe die Verbindung und blättere weiter oder öffne es noch einmal.';
  });

  steps.forEach(function (button) {
    button.addEventListener('click', function () { step(Number(button.dataset.photoStep)); });
  });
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
    land();
    if (!dialog.classList.contains('is-loading')) shrink();
    image.removeAttribute('src');
  });

  document.addEventListener('gallery:open', function (event) {
    items = event.detail.items;
    if (!items.length) return;
    event.preventDefault();
    thumbnail = event.detail.thumbnail;
    place = null;
    var picture = event.detail.grow && thumbnail(event.detail.index);
    show(event.detail.index);
    open();
    if (picture) grow(picture);
  });
})();
