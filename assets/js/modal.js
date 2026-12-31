/*
 * Full screen view for photos, opened with the event gallery:open (site.js).
 * detail: { items: [{src, alt, title, dayUrl, dayLabel}], index, thumbnail: function (index) → img on the page, grow }
 */
(function () {
  var dialog = document.querySelector('[data-photo-view]');
  var open = setupDialog(dialog, 'photo');
  if (!open) return; // very old browsers follow the link to the photo instead

  var image = dialog.querySelector('[data-photo-image]');
  var stage = image.parentNode;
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
    if (!items[current + by]) return;
    land();
    // Landing may have finished a step already, so look again
    if (!items[current + by]) return;
    if (canMove()) slide(by, 0, neighbour(by));
    else show(current + by);
  }

  /** The photo before or after the current one, waits beside the stage */
  function neighbour(by) {
    if (!items[current + by]) return null;
    var next = document.createElement('img');
    next.className = 'photo-view__next';
    next.alt = '';
    next.src = items[current + by].src;
    stage.appendChild(next);
    return next;
  }

  function shift(x) {
    return 'translateX(' + x + 'px)';
  }

  /** Both photos move on from x, by 0 brings the current one back */
  function slide(by, x, next, side) {
    var width = stage.clientWidth;
    var options = { duration: 220, easing: 'cubic-bezier(0.2, 0.6, 0.2, 1)', fill: 'both' };
    var moves = [image.animate({ transform: [shift(x), shift(-by * width)] }, options)];
    if (next) moves.push(next.animate({ transform: [shift(x + (by || side) * width), shift(by ? 0 : side * width)] }, options));
    image.style.transform = '';
    flight = moves[0].onfinish = function () {
      flight = moves[0].onfinish = null;
      if (by) show(current + by);
      moves.forEach(function (move) { move.cancel(); });
      if (!next) return;
      next.style.transform = 'none';
      if (!by) next.remove();
      // Stands in until the photo itself has loaded
      else settle = function () {
        settle = null;
        next.remove();
      };
    };
  }

  function px(box) {
    return { left: box.left + 'px', top: box.top + 'px', width: box.width + 'px', height: box.height + 'px' };
  }

  /**
   * Copy of a photo that travels between its small picture on the page and its place in the full view. The small
   * picture shows only a part of the photo, and its file may be cut as well. So a frame moves from one place to the
   * other, and the whole photo inside of it moves along in a way that both pictures always cover each other.
   */
  function fly(picture, place, back, parent, done) {
    if (flight) flight();
    var tile = picture.getBoundingClientRect();
    var ratio = place.width / place.height;
    var cut = picture.naturalWidth ? picture.naturalWidth / picture.naturalHeight : ratio;
    // Share of the photo that is in the file, cut from the middle (scripts/vorschaubilder.py)
    var wide = Math.min(1, cut / ratio);
    var high = Math.min(1, ratio / cut);
    var width = Math.max(tile.width / wide, tile.height / high * ratio);
    var height = width / ratio;

    var frame = document.createElement('div');
    var whole = document.createElement('div');
    frame.className = 'photo-flight';
    var part = whole.appendChild(document.createElement('img'));
    part.src = picture.currentSrc || picture.src;
    Object.assign(part.style, { left: (1 - wide) * 50 + '%', top: (1 - high) * 50 + '%', width: wide * 100 + '%', height: high * 100 + '%' });
    var full = whole.appendChild(document.createElement('img'));
    full.src = image.src;
    part.alt = full.alt = '';
    frame.appendChild(whole);
    parent.appendChild(frame);

    var options = { duration: 260, easing: 'cubic-bezier(0.3, 0, 0.1, 1)', fill: 'both', direction: back ? 'reverse' : 'normal' };
    // Reversed as a whole, the easing would start slowly
    if (back) options.easing = 'cubic-bezier(0.9, 0, 0.7, 1)';
    whole.animate([
      px({ left: (tile.width - width) / 2, top: (tile.height - height) / 2, width: width, height: height }),
      px({ left: 0, top: 0, width: place.width, height: place.height })
    ], options);
    var moving = frame.animate([px(tile), px(place)], options);
    flight = moving.onfinish = function () {
      flight = moving.onfinish = null;
      done(frame);
    };
    return frame;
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
    var box = stage.getBoundingClientRect();
    var scale = Math.min(1, box.width / width, box.height / height);
    return {
      left: box.left + (box.width - width * scale) / 2,
      top: box.top + (box.height - height * scale) / 2,
      width: width * scale,
      height: height * scale
    };
  }

  /** The small picture grows, its copy stays until the photo itself has loaded */
  function grow(picture) {
    if (!canMove() || !picture.naturalWidth || !onScreen(picture.getBoundingClientRect())) return;
    // The attributes hold the size of the photo, the file may be a small copy
    var to = fit(Number(picture.getAttribute('width')) || picture.naturalWidth, Number(picture.getAttribute('height')) || picture.naturalHeight);
    dialog.classList.add('is-growing');
    var copy = fly(picture, to, false, dialog, function () { if (image.complete) settle(); });
    settle = function () {
      settle = null;
      copy.remove();
      dialog.classList.remove('is-growing');
    };
  }

  function shrink() {
    var picture = thumbnail && thumbnail(current);
    if (!canMove() || !picture || !place) return;
    if (!onScreen(picture.getBoundingClientRect())) return;
    picture.style.visibility = 'hidden';
    fly(picture, place, true, document.body, function (copy) {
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

  // The photo follows one finger; two fingers and a zoomed photo belong to the browser
  var drag = null; // { x, y, time: start, by: distance, side: 1 or -1, next: photo on that side }

  dialog.addEventListener('touchstart', function (event) {
    var zoomed = window.visualViewport && window.visualViewport.scale > 1.05;
    if (drag) release(false);
    if (event.touches.length !== 1 || zoomed || items.length < 2) return;
    var touch = event.touches[0];
    drag = { x: touch.clientX, y: touch.clientY, time: event.timeStamp, by: 0, side: 0, next: null };
  }, { passive: true });

  dialog.addEventListener('touchmove', function (event) {
    if (!drag) return;
    var x = event.touches[0].clientX - drag.x;
    var y = event.touches[0].clientY - drag.y;
    if (!drag.side) {
      if (Math.abs(x) < 8 && Math.abs(y) < 8) return;
      if (Math.abs(x) < Math.abs(y) * 1.5) {
        drag = null; // up or down
        return;
      }
      land();
    }
    if (event.cancelable) event.preventDefault();
    drag.by = x;
    var side = x > 0 ? -1 : 1;
    if (side !== drag.side) {
      if (drag.next) drag.next.remove();
      drag.side = side;
      drag.next = canMove() ? neighbour(side) : null;
    }
    if (!canMove()) return;
    // Nothing there: the photo gives way only a little
    var way = drag.next ? x : x * 0.25;
    image.style.transform = shift(way);
    if (drag.next) drag.next.style.transform = shift(way + side * stage.clientWidth);
  }, { passive: false });

  function release(mayStep, time) {
    var done = drag;
    drag = null;
    if (!done || !done.side) return;
    var far = Math.abs(done.by);
    var fast = far > 25 && far / (time - done.time) > 0.3;
    var by = mayStep && items[current + done.side] && (far > 50 || fast) ? done.side : 0;
    if (canMove()) slide(by, done.next ? done.by : done.by * 0.25, done.next, done.side);
    else if (by) show(current + by);
  }

  dialog.addEventListener('touchend', function (event) { release(true, event.timeStamp); });
  dialog.addEventListener('touchcancel', function () { release(false); });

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
