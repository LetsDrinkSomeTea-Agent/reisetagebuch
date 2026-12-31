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

  function initOrderControls() {
    document.querySelectorAll('[data-order-control]').forEach(function (control) {
      var list = document.getElementById(control.getAttribute('data-order-control'));
      if (!list || list.querySelectorAll('.day-row, .stop, .photo-day').length < 2) return;
      var buttons = control.querySelectorAll('[data-order-value]');
      function show() {
        buttons.forEach(function (button) {
          button.setAttribute('aria-pressed', button.getAttribute('data-order-value') === list.getAttribute('data-order') ? 'true' : 'false');
        });
      }
      buttons.forEach(function (button) {
        button.addEventListener('click', function () {
          setOrder(list, button.getAttribute('data-order-value'));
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
    var button = document.querySelector('.theme-toggle');
    if (!button || !window.matchMedia) return;
    var root = document.documentElement;
    var system = window.matchMedia('(prefers-color-scheme: dark)');

    function systemMode() {
      return system.matches ? 'dark' : 'light';
    }

    function show() {
      var active = root.getAttribute('data-theme') || systemMode();
      button.setAttribute('data-active', active);
      button.setAttribute('aria-label', active === 'dark' ? 'Zum hellen Modus wechseln' : 'Zum dunklen Modus wechseln');
      button.title = button.getAttribute('aria-label');
    }

    button.addEventListener('click', function () {
      var next = button.getAttribute('data-active') === 'dark' ? 'light' : 'dark';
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
    });

    if (system.addEventListener) {
      system.addEventListener('change', show);
    }
    show();
    button.hidden = false;
  }

  function initSidebarToggle() {
    var toggle = document.querySelector('.sidebar-toggle');
    var sidebar = document.getElementById('site-sidebar');
    var overlay = document.querySelector('.sidebar-overlay');
    var main = document.getElementById('main-content');
    if (!toggle || !sidebar) return;

    var BREAKPOINT = 960;

    function setExpanded(expanded) {
      toggle.setAttribute('aria-expanded', expanded ? 'true' : 'false');
      toggle.setAttribute('aria-label', expanded ? 'Navigation schließen' : 'Navigation öffnen');
      if (overlay) {
        overlay.hidden = !expanded;
      }
      document.body.classList.toggle('sidebar-open', expanded);
      if (main) main.inert = expanded;
    }

    /** Brings the current page into view, without scrolling the page itself */
    function showCurrent() {
      var current = sidebar.querySelector('[aria-current="page"], .nav-link.related');
      if (!current) return;
      var box = sidebar.getBoundingClientRect();
      var target = current.getBoundingClientRect();
      if (target.top < box.top || target.bottom > box.bottom) sidebar.scrollTop += target.top - box.top - box.height / 3;
    }
    showCurrent();

    function openSidebar() {
      setExpanded(true);
      if (sidebar) {
        showCurrent();
        var firstLink = sidebar.querySelector('a, button');
        if (firstLink) {
          firstLink.focus({ preventScroll: true });
        }
      }
    }

    function closeSidebar(shouldFocus) {
      setExpanded(false);
      if (shouldFocus !== false) {
        toggle.focus();
      }
    }

    toggle.addEventListener('click', function () {
      var expanded = toggle.getAttribute('aria-expanded') === 'true';
      if (expanded) {
        closeSidebar();
      } else {
        openSidebar();
      }
    });

    if (overlay) {
      overlay.addEventListener('click', function () {
        closeSidebar(false);
      });
    }

    sidebar.addEventListener('click', function (event) {
      if (document.body.classList.contains('sidebar-open') && event.target.closest('a')) {
        closeSidebar(false);
      }
    });

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && document.body.classList.contains('sidebar-open')) {
        closeSidebar();
      }
    });

    window.addEventListener('resize', function () {
      if (window.innerWidth > BREAKPOINT && document.body.classList.contains('sidebar-open')) {
        setExpanded(false);
      }
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    initLiveState();
    initOrderControls();
    initEntryPhotos();
    initPhotoButton();
    initGalleries();
    initSidebarToggle();
    initThemeToggle();
  });
})();
