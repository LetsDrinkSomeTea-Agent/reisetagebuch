(function () {
  /**
   * Journeys that are going on show the latest day first, finished ones read from day 1. The page is built once
   * and may be older than the end of the journey, so the date is checked again here (see _includes/trip-data.html).
   */
  function initLiveState() {
    var today = new Date();
    var pad = function (n) { return (n < 10 ? '0' : '') + n; };
    var date = today.getFullYear() + '-' + pad(today.getMonth() + 1) + '-' + pad(today.getDate());
    document.querySelectorAll('[data-live="true"]').forEach(function (element) {
      if (date > element.getAttribute('data-live-until')) element.setAttribute('data-live', 'false');
    });
    document.querySelectorAll('[data-order-live]').forEach(function (list) {
      var live = list.closest('[data-live]');
      if (live && live.getAttribute('data-live') === 'true') setOrder(list, list.getAttribute('data-order-live'));
    });
  }

  /** Turns around a list, including the lists inside of its groups */
  function setOrder(list, order) {
    if (list.getAttribute('data-order') === order) return;
    list.setAttribute('data-order', order);
    [list].concat(Array.prototype.slice.call(list.querySelectorAll('.day-list, .stops'))).forEach(function (parent) {
      Array.prototype.slice.call(parent.children).reverse().forEach(function (child) { parent.appendChild(child); });
    });
  }

  /** Rows that are on the screen before or after the change travel to their new place */
  function moveRows(list, change) {
    if (!canMove()) {
      change();
      return;
    }
    var rows = Array.prototype.slice.call(list.querySelectorAll('.stop, .day-row, .day-group h3, .places-country__head, .photo-day'));
    function tops() {
      return rows.map(function (row) { return row.getBoundingClientRect().top; });
    }
    rows.forEach(function (row) { row.getAnimations().forEach(function (animation) { animation.cancel(); }); });
    var before = tops();
    change();
    var after = tops();
    var height = window.innerHeight;
    rows.forEach(function (row, i) {
      if (after[i] > height || after[i] < -height) return;
      var way = before[i] - after[i];
      var far = Math.abs(way) > height;
      if (!way) return;
      row.animate([
        { transform: 'translateY(' + (far ? Math.sign(way) * height / 3 : way) + 'px)', opacity: far ? 0 : 1 },
        { transform: 'none', opacity: 1 }
      ], { duration: 320, easing: 'cubic-bezier(0.3, 0, 0.1, 1)' });
    });
  }

  function initOrderControls() {
    document.querySelectorAll('[data-order-control]').forEach(function (control) {
      var list = document.getElementById(control.getAttribute('data-order-control'));
      if (!list || list.querySelectorAll('.day-row, .stop, .photo-day').length < 2) return;
      var buttons = control.querySelectorAll('[data-order-value]');
      function show() {
        control.setAttribute('data-current', list.getAttribute('data-order'));
        buttons.forEach(function (button) {
          button.setAttribute('aria-pressed', button.getAttribute('data-order-value') === list.getAttribute('data-order') ? 'true' : 'false');
        });
      }
      buttons.forEach(function (button) {
        button.addEventListener('click', function () {
          moveRows(list, function () { setOrder(list, button.getAttribute('data-order-value')); });
          show();
        });
      });
      show();
      control.hidden = false;
    });
  }

  /** Photos of an entry become links, so that they open like the ones in the gallery */
  function initEntryPhotos() {
    var content = document.querySelector('.day-entry');
    if (!content) return;
    content.querySelectorAll('.entry-content img').forEach(function (image) {
      if (image.closest('a')) return;
      var link = document.createElement('a');
      link.className = 'entry-photo gallery__link';
      link.href = image.src;
      link.style.cssText = image.style.cssText; // --ratio, keeps the space until the photo has loaded
      link.setAttribute('data-gallery-title', image.alt);
      link.setAttribute('data-gallery-alt', image.alt);
      image.parentNode.insertBefore(link, image);
      link.appendChild(image);
    });
    content.setAttribute('data-gallery', 'entry');
  }

  /** "8 Fotos" opens the first one of the page; without JavaScript it leads to the gallery or down the page */
  function initPhotoButton() {
    var all = document.querySelector('[data-open-photos]');
    var gallery = document.querySelector('[data-gallery]');
    if (!all || !gallery || !galleryLinks(gallery).length) return;
    all.addEventListener('click', function (event) {
      if (!openGallery(gallery)) return;
      event.preventDefault();
      event.stopPropagation();
    });
  }

  /** All photos to leaf through: the visible ones, or a longer list in a template that does not load any files */
  function galleryLinks(gallery) {
    var all = gallery.querySelector('template');
    return Array.prototype.slice.call((all ? all.content : gallery).querySelectorAll('.gallery__link')).filter(function (link) {
      return !link.closest('[hidden]');
    });
  }

  function openGallery(gallery, href) {
    var links = galleryLinks(gallery);
    var index = links.findIndex(function (link) { return link.getAttribute('href') === href; });
    return !document.dispatchEvent(new CustomEvent('gallery:open', {
      cancelable: true,
      detail: {
        index: Math.max(0, index),
        // The small picture on the page, the photo grows out of it and shrinks back
        thumbnail: function (i) {
          return links[i] && Array.prototype.reduce.call(gallery.querySelectorAll('.gallery__link'), function (found, link) {
            return found || (link.getAttribute('href') === links[i].getAttribute('href') && !link.closest('[hidden]') ? link.querySelector('img') : null);
          }, null);
        },
        grow: href !== undefined,
        items: links.map(function (link) {
          return {
            src: link.getAttribute('href'),
            alt: link.getAttribute('data-gallery-alt') || '',
            title: link.getAttribute('data-gallery-title') || '',
            dayUrl: link.getAttribute('data-gallery-day-url') || '',
            dayLabel: link.getAttribute('data-gallery-day-label') || ''
          };
        })
      }
    }));
  }

  function initGalleries() {
    document.querySelectorAll('[data-gallery]').forEach(function (gallery) {
      gallery.addEventListener('click', function (event) {
        var link = event.target.closest('.gallery__link');
        if (!link || event.ctrlKey || event.metaKey || event.shiftKey) return;
        if (openGallery(gallery, link.getAttribute('href'))) event.preventDefault();
      });
    });
  }

  function initThemeToggle() {
    var buttons = document.querySelectorAll('.theme-toggle'); // in the bar and in the menu
    var root = document.documentElement;
    var system = window.matchMedia('(prefers-color-scheme: dark)');

    function systemMode() {
      return system.matches ? 'dark' : 'light';
    }

    function show() {
      var active = root.getAttribute('data-theme') || systemMode();
      buttons.forEach(function (button) {
        var label = button.querySelector('[data-theme-label]');
        button.setAttribute('data-active', active);
        if (label) {
          label.textContent = active === 'dark' ? 'Heller Modus' : 'Dunkler Modus';
          return;
        }
        button.setAttribute('aria-label', active === 'dark' ? 'Zum hellen Modus wechseln' : 'Zum dunklen Modus wechseln');
        button.title = button.getAttribute('aria-label');
      });
    }

    function change() {
      var next = buttons[0].getAttribute('data-active') === 'dark' ? 'light' : 'dark';
      // Same as the system setting: forget the choice and follow the system again
      var follow = next === systemMode();
      if (follow) {
        root.removeAttribute('data-theme');
      } else {
        root.setAttribute('data-theme', next);
      }
      try {
        if (follow) {
          localStorage.removeItem('theme');
        } else {
          localStorage.setItem('theme', next);
        }
      } catch (e) { /* storage blocked: the choice lasts for this page only */ }
      show();
    }

    var spreading = null;

    /** The new colours spread from the button over the page */
    function spread(button, update) {
      // A second transition on top of a running one crashes Chrome 158, so a quick second click changes at once
      if (spreading) spreading.skipTransition();
      if (spreading || !document.startViewTransition || !canMove()) {
        update();
        return;
      }
      var box = button.getBoundingClientRect();
      var x = button.classList.contains('icon-button') ? box.left + box.width / 2 : box.left + 12;
      var y = box.top + box.height / 2;
      var radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
      root.classList.add('theme-change');
      spreading = document.startViewTransition(update);
      spreading.ready.then(function () {
        root.animate({ clipPath: ['circle(0 at ' + x + 'px ' + y + 'px)', 'circle(' + radius + 'px at ' + x + 'px ' + y + 'px)'] },
          { duration: 450, easing: 'ease-in-out', pseudoElement: '::view-transition-new(root)' });
      }).catch(function () {}); // skipped by a second click
      spreading.finished.finally(function () {
        spreading = null;
        root.classList.remove('theme-change');
      });
    }

    if (system.addEventListener) {
      system.addEventListener('change', show);
    }
    show();
    buttons.forEach(function (button) {
      button.addEventListener('click', function () { spread(button, change); });
      button.hidden = false;
    });
  }

  /** The lists below "Reisen" and "Orte" in the bar close again like a menu */
  function initTopnav() {
    var lists = document.querySelectorAll('.topnav details');
    function close(except) {
      lists.forEach(function (list) { if (list !== except) list.open = false; });
    }
    document.addEventListener('click', function (event) { close(event.target.closest('.topnav details')); });
    document.addEventListener('focusin', function (event) { close(event.target.closest('.topnav details')); });
    document.addEventListener('keydown', function (event) {
      var open = document.querySelector('.topnav details[open]');
      if (event.key !== 'Escape' || !open) return;
      close();
      open.querySelector('summary').focus();
    });
  }

  /** Menu on phones: the ring in the bar moves down and becomes the first station of the line, closing brings it back */
  function initMenu() {
    var toggle = document.querySelector('.menu-toggle');
    var menu = document.getElementById('site-menu');
    var main = document.getElementById('main-content');
    var barRing = document.querySelector('.topbar__ring');
    var station = menu.querySelector('.stop__ring');
    var arrive = null; // ends the move of the ring at once

    function isOpen() {
      return toggle.getAttribute('aria-expanded') === 'true';
    }

    function move(from, to, done) {
      if (!canMove()) {
        done();
        return;
      }
      var ring = document.createElement('span');
      ring.className = 'moving-ring';
      var frames = [from, to].map(function (element) {
        var box = element.getBoundingClientRect();
        var style = getComputedStyle(element);
        return {
          transform: 'translate(' + box.left + 'px, ' + box.top + 'px)',
          width: box.width + 'px',
          height: box.height + 'px',
          borderWidth: style.borderTopWidth,
          backgroundColor: style.backgroundColor
        };
      });
      document.body.appendChild(ring);
      document.body.classList.add('menu-moving');
      var moving = ring.animate(frames, { duration: 220, easing: 'cubic-bezier(0.3, 0, 0.1, 1)', fill: 'forwards' });
      arrive = moving.onfinish = function () {
        arrive = moving.onfinish = null;
        ring.remove();
        document.body.classList.remove('menu-moving');
        done();
      };
    }

    function setOpen(open, animated) {
      if (arrive) arrive();
      if (isOpen() === open) return;
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      toggle.setAttribute('aria-label', open ? 'Menü schließen' : 'Menü öffnen');
      main.inert = open;
      if (open) {
        document.body.classList.add('menu-open');
        menu.scrollTop = 0;
        move(barRing, station, function () {});
        menu.querySelector('a').focus({ preventScroll: true });
      } else if (animated) {
        document.body.classList.add('menu-closing');
        move(station, barRing, function () { document.body.classList.remove('menu-open', 'menu-closing'); });
        toggle.focus();
      } else {
        document.body.classList.remove('menu-open');
      }
    }

    toggle.addEventListener('click', function () { setOpen(!isOpen(), true); });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && isOpen() && !document.querySelector('dialog[open]')) setOpen(false, true);
    });
    // On wide screens the links are in the bar
    window.matchMedia('(min-width: 961px)').addEventListener('change', function () { setOpen(false); });
    // Back to a page the browser has kept as it was
    window.addEventListener('pageshow', function (event) { if (event.persisted) setOpen(false); });
  }

  document.addEventListener('DOMContentLoaded', function () {
    initLiveState();
    initOrderControls();
    initEntryPhotos();
    initPhotoButton();
    initGalleries();
    initTopnav();
    initMenu();
    initThemeToggle();
  });
})();
