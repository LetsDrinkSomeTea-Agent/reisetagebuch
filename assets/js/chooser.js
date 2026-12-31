/*
 * Limits a page to one journey or place, see _includes/chooser.html. The choice is part of the address
 * (?journey=…&city=… or ?country=…), so it survives reloading and other pages can link to it.
 */
(function () {
  var FIELDS = ['journey', 'city', 'country'];

  document.querySelectorAll('[data-chooser]').forEach(function (chooser) {
    var target = document.getElementById(chooser.getAttribute('data-chooser'));
    var dialog = chooser.querySelector('dialog');
    var open = setupDialog(dialog);
    if (!target || !open) return;

    var items = Array.prototype.slice.call(target.querySelectorAll('[data-choice-item]'));
    var options = Array.prototype.slice.call(dialog.querySelectorAll('[data-choose]'));
    var sign = chooser.querySelector('[data-chooser-open]');
    var label = chooser.querySelector('[data-chooser-label]');
    var total = document.querySelector('[data-chooser-total]');
    var flipping = 0;
    var moves = false; // not while the page is loading

    function matching(choice) {
      return items.filter(function (item) {
        return FIELDS.every(function (field) {
          return !choice[field] || (item.getAttribute('data-' + field) || '').split(' ').indexOf(choice[field]) >= 0;
        });
      });
    }

    function count(list) {
      return list.reduce(function (sum, item) { return sum + Number(item.getAttribute('data-count') || 0); }, 0);
    }

    function choiceOf(option) {
      return { journey: option.getAttribute('data-journey'), city: option.getAttribute('data-city') };
    }

    function countryName(item, key) {
      var keys = item.getAttribute('data-country').split(' ');
      return item.getAttribute('data-country-names').split('|')[keys.indexOf(key)];
    }

    function unfold(more, open) {
      more.setAttribute('aria-expanded', open ? 'true' : 'false');
      more.nextElementSibling.hidden = !open;
    }

    /** Letters flip like on the board of a station until the new name is there */
    function flipTo(text) {
      var old = label.textContent;
      clearInterval(flipping);
      sign.style.width = '';
      if (!moves || old === text || !canMove()) {
        label.textContent = text;
        return;
      }
      var letters = 'ABDEGIKLNORSTUabdeginorstu';
      var step = 0;
      label.textContent = text;
      sign.style.width = sign.offsetWidth + 'px'; // the letters are not equally wide
      var last = 6 + Math.ceil(text.length / 3); // the first letters settle first
      flipping = setInterval(function () {
        step++;
        label.textContent = step >= last ? text : text.split('').map(function (letter, i) {
          return letter === ' ' || step > 5 + i / 3 ? letter : letters[Math.floor(Math.random() * letters.length)];
        }).join('');
        if (step < last) return;
        clearInterval(flipping);
        sign.style.width = '';
      }, 32);
    }

    function apply(choice) {
      var shown = matching(choice);
      if (!shown.length) { // an old or mistyped address
        choice = {};
        shown = items;
      }
      items.forEach(function (item) { item.hidden = shown.indexOf(item) < 0; });
      target.querySelectorAll('[data-choice-section]').forEach(function (section) {
        section.hidden = !section.querySelector('[data-choice-item]:not([hidden])');
      });
      var current = options[0];
      options.forEach(function (option) {
        var own = choiceOf(option);
        var same = (own.journey || '') === (choice.journey || '') && (own.city || '') === (choice.city || '');
        // An address with a city alone belongs to the first journey that has been there
        if (same || (!choice.journey && choice.city && own.city === choice.city && current === options[0])) current = option;
      });
      options.forEach(function (option) { option.setAttribute('aria-pressed', option === current && !choice.country ? 'true' : 'false'); });
      flipTo(choice.country ? countryName(shown[0], choice.country) : current.querySelector('span:not(.stop__ring)').textContent);
      var colored = choice.country ? shown[0].closest('[data-trip-color]') : current.closest('[data-trip-color]');
      if (colored) chooser.setAttribute('data-trip-color', colored.getAttribute('data-trip-color'));
      else chooser.removeAttribute('data-trip-color');
      if (total) total.textContent = count(shown) + ' Fotos aus ' + shown.length + (shown.length === 1 ? ' Tag' : ' Tagen');
      dialog.querySelectorAll('.choice-more').forEach(function (more) {
        unfold(more, !choice.country && more.parentNode.contains(current));
      });
    }

    function remember(choice) {
      var params = new URLSearchParams(location.search);
      FIELDS.forEach(function (field) {
        if (choice[field]) params.set(field, choice[field]);
        else params.delete(field);
      });
      var query = params.toString();
      history.replaceState(history.state, '', location.pathname + (query ? '?' + query : ''));
    }

    options.forEach(function (option) {
      var sum = count(matching(choiceOf(option)));
      if (sum) option.querySelector('small').textContent = sum;
      option.addEventListener('click', function () {
        var choice = choiceOf(option);
        dialog.close();
        apply(choice);
        remember(choice);
        // The sign may be stuck to the top far down the page: start with the first result
        if (chooser.getBoundingClientRect().top < target.getBoundingClientRect().top) return;
        target.scrollIntoView();
      });
    });
    dialog.querySelectorAll('.choice-more').forEach(function (more) {
      more.addEventListener('click', function () { unfold(more, more.getAttribute('aria-expanded') !== 'true'); });
    });
    sign.addEventListener('click', function () {
      open();
      var current = dialog.querySelector('[aria-pressed="true"]');
      if (current) current.focus();
    });

    var params = new URLSearchParams(location.search);
    var start = {};
    FIELDS.forEach(function (field) { start[field] = params.get(field); });
    apply(start);
    moves = true;
    chooser.hidden = false;
  });
})();
