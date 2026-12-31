/*
 * Movement between two pages (view transitions across documents). Only two cases move, everything else changes at once:
 * - along the line of a journey (days, cities): the line travels on by one station
 * - a ticket is opened: the stub is torn off, the coloured part becomes the head of the journey, and back again
 * This file only gives the parts their names, the movement itself is in _sass/_motion.scss. It has to run before the
 * first paint, so it is not deferred. Browsers without the feature change pages as always.
 */
(function () {
  if (!('onpagereveal' in window) || !window.navigation) return;
  var named = [];

  function name(element, property, value) {
    if (!element) return;
    element.style.setProperty(property, value);
    named.push([element, property]);
  }

  function clear() {
    named.forEach(function (entry) { entry[0].style.removeProperty(entry[1]); });
    named = [];
    document.querySelectorAll('.is-torn').forEach(function (ticket) { ticket.classList.remove('is-torn'); });
  }

  function path(url) {
    return url ? new URL(url, location.href).pathname : '';
  }

  function inView(element) {
    var box = element.getBoundingClientRect();
    return box.height > 0 && box.bottom > 0 && box.top < innerHeight;
  }

  /** 1 when the other page is the next station of this one, -1 for the one before, otherwise 0 */
  function stepTo(url) {
    var next = document.querySelector('.day-line [rel="next"]');
    var previous = document.querySelector('.day-line [rel="prev"]');
    if (next && path(next.href) === path(url)) return 1;
    return previous && path(previous.href) === path(url) ? -1 : 0;
  }

  /** Stations keep their number on both pages, so the browser moves them; first is the number of the left one */
  function nameLine(first) {
    var line = document.querySelector('.day-line');
    name(document.querySelector('.topbar'), '--move', 'topbar');
    if (!inView(line)) return;
    name(line, '--move-line', 'line');
    Array.prototype.forEach.call(line.children, function (stop, i) {
      name(stop, '--move', 'stop-' + (first + i));
      name(stop, '--move-ring', 'ring-' + (first + i));
    });
  }

  /** The coloured part of a ticket, on the page of the journey it is the head */
  function nameHead(head) {
    name(document.querySelector('.topbar'), '--move', 'topbar');
    name(head, '--move', 'ticket');
    name(head.querySelector('h1, h2, h3'), '--move', 'ticket-name');
    name(document.documentElement, '--ticket', getComputedStyle(head).backgroundColor);
  }

  function nameTicket(url) {
    var link = Array.prototype.find.call(document.querySelectorAll('.travel-ticket a.card-target'), function (a) {
      return path(a.href) === path(url) && inView(a.closest('.travel-ticket'));
    });
    if (!link || !link.offsetParent) return false;
    var ticket = link.closest('.travel-ticket');
    ticket.classList.add('is-torn');
    nameHead(ticket.querySelector('.travel-ticket__main'));
    name(ticket.querySelector('.travel-ticket__stub'), '--move', 'stub');
    return true;
  }

  function nameJourney() {
    var head = document.querySelector('.journey-head');
    if (!head || !inView(head)) return false;
    nameHead(head);
    return true;
  }

  /** Names the parts of this page, returns the kind of movement or nothing */
  function prepare(url, arriving) {
    clear();
    var step = stepTo(url);
    if (step) {
      if (arriving) step = -step;
      nameLine(arriving ? 1 + step : 1);
      return step > 0 ? 'forward' : 'back';
    }
    var overview = document.querySelector('.travel-ticket a.card-target');
    if (arriving) return overview ? nameTicket(url) && 'close' : nameJourney() && 'open';
    return overview ? nameTicket(url) : nameJourney();
  }

  window.addEventListener('pageswap', function (event) {
    if (!event.viewTransition) return;
    var to = event.activation && event.activation.entry;
    if (!to || !prepare(to.url, false)) event.viewTransition.skipTransition();
    event.viewTransition.finished.catch(function () {}).then(clear);
  });

  window.addEventListener('pagereveal', function (event) {
    if (!event.viewTransition) {
      clear(); // back to a page the browser has kept
      return;
    }
    var from = navigation.activation && navigation.activation.from;
    var kind = from && prepare(from.url, true);
    if (kind) event.viewTransition.types.add(kind);
    else event.viewTransition.skipTransition();
    event.viewTransition.finished.catch(function () {}).then(clear);
  });
})();
