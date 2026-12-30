(function () {
  function initNavToggles() {
    var toggles = document.querySelectorAll('.nav-toggle');

    toggles.forEach(function (toggle) {
      var targetId = toggle.getAttribute('data-target');
      if (!targetId) return;
      var target = document.getElementById(targetId);
      if (!target) return;

      var isExpanded = toggle.getAttribute('aria-expanded') === 'true';
      target.classList.toggle('expanded', isExpanded);

      var icon = toggle.querySelector('.toggle-icon');
      if (icon) {
        icon.classList.toggle('expanded', isExpanded);
      }

      toggle.addEventListener('click', function () {
        var expanded = toggle.getAttribute('aria-expanded') === 'true';
        var nextState = !expanded;
        toggle.setAttribute('aria-expanded', nextState ? 'true' : 'false');
        target.classList.toggle('expanded', nextState);

        if (icon) {
          icon.classList.toggle('expanded', nextState);
        }
      });
    });
  }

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
    [list].concat(Array.prototype.slice.call(list.querySelectorAll('.day-list'))).forEach(function (parent) {
      Array.prototype.slice.call(parent.children).reverse().forEach(function (child) { parent.appendChild(child); });
    });
  }

  function initOrderButtons() {
    document.querySelectorAll('[data-order-button]').forEach(function (button) {
      var list = document.getElementById(button.getAttribute('data-order-button'));
      if (!list || list.querySelectorAll('.day-row').length < 2) return;
      function label() {
        button.textContent = list.getAttribute('data-order') === 'asc' ? 'Neueste zuerst' : 'Von Anfang an';
      }
      button.addEventListener('click', function () {
        setOrder(list, list.getAttribute('data-order') === 'asc' ? 'desc' : 'asc');
        label();
      });
      label();
      button.hidden = false;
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

  function initGalleries() {
    document.querySelectorAll('[data-gallery]').forEach(function (gallery) {
      gallery.addEventListener('click', function (event) {
        var link = event.target.closest('.gallery__link');
        if (!link || event.ctrlKey || event.metaKey || event.shiftKey) return;
        // Only the photos the filter shows right now
        var links = Array.prototype.slice.call(gallery.querySelectorAll('.gallery__link')).filter(function (other) {
          return !other.closest('[hidden]');
        });
        // The title picture of an entry appears again further down with its description: count it once
        links = links.filter(function (other, index) {
          return !links.slice(index + 1).some(function (later) { return later.href === other.href; });
        });
        var index = links.findIndex(function (other) { return other.href === link.href; });
        var opened = !document.dispatchEvent(new CustomEvent('gallery:open', {
          cancelable: true,
          detail: {
            index: index,
            items: links.map(function (other) {
              return {
                src: other.href,
                alt: other.getAttribute('data-gallery-alt') || '',
                title: other.getAttribute('data-gallery-title') || '',
                dayUrl: other.getAttribute('data-gallery-day-url') || '',
                dayLabel: other.getAttribute('data-gallery-day-label') || ''
              };
            })
          }
        }));
        if (opened) event.preventDefault();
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

  function parseFilterValues(element, key) {
    var raw = element.getAttribute('data-' + key);
    if (!raw) return [];
    return raw
      .split(/\s+/)
      .map(function (value) {
        return value.trim();
      })
      .filter(Boolean);
  }

  function parseFilterLabels(element, key) {
    var raw = element.getAttribute('data-' + key + '-names');
    if (!raw) return [];
    return raw.split('|').map(function (value) {
      return value.trim();
    });
  }

  function buildFilterMetadata(items) {
    var labelMaps = {
      journey: {},
      country: {},
      city: {}
    };

    var records = items.map(function (element) {
      var record = {
        element: element,
        values: {}
      };

      ['journey', 'country', 'city'].forEach(function (key) {
        var values = parseFilterValues(element, key);
        var labels = parseFilterLabels(element, key);
        record.values[key] = values;

        values.forEach(function (value, index) {
          if (!value) return;
          if (!labelMaps[key][value]) {
            var label = labels[index] || labels[0] || value;
            labelMaps[key][value] = label;
          }
        });
      });

      return record;
    });

    return {
      items: records,
      labels: labelMaps
    };
  }

  function populateSelectOptions(select, optionMap) {
    while (select.options.length > 1) {
      select.remove(1);
    }

    var keys = Object.keys(optionMap);
    var collator = typeof Intl !== 'undefined' && Intl.Collator ? new Intl.Collator('de', { sensitivity: 'base' }) : null;

    keys.sort(function (a, b) {
      var labelA = optionMap[a];
      var labelB = optionMap[b];
      if (collator) {
        return collator.compare(labelA, labelB);
      }
      return labelA.localeCompare(labelB);
    });

    keys.forEach(function (key) {
      var option = document.createElement('option');
      option.value = key;
      option.textContent = optionMap[key];
      select.appendChild(option);
    });
  }

  function hideMinimalGroups(selects, labelMaps, bar) {
    var visibleGroupCount = 0;

    selects.forEach(function (select) {
      var key = select.getAttribute('data-filter');
      var group = select.closest('.filter-bar__group');
      if (!group) return;

      var optionCount = Object.keys(labelMaps[key] || {}).length;
      if (optionCount <= 1) {
        group.hidden = true;
        select.value = '';
      } else {
        group.hidden = false;
        visibleGroupCount += 1;
      }
    });

    if (visibleGroupCount === 0) {
      bar.hidden = true;
    }

    return visibleGroupCount;
  }

  function getActiveFilters(selects) {
    var filters = {};
    selects.forEach(function (select) {
      var key = select.getAttribute('data-filter');
      var value = select.value;
      if (key && value) {
        filters[key] = value;
      }
    });
    return filters;
  }

  function matchesFilters(record, filters, skipKey) {
    var keys = Object.keys(filters);
    if (!keys.length) return true;

    for (var i = 0; i < keys.length; i += 1) {
      var key = keys[i];
      if (key === skipKey) continue;
      var filterValue = filters[key];
      if (!filterValue) continue;
      var values = record.values[key] || [];
      if (values.indexOf(filterValue) === -1) {
        return false;
      }
    }

    return true;
  }

  function updateAvailableOptions(selects, items, activeFilters) {
    selects.forEach(function (select) {
      var key = select.getAttribute('data-filter');
      if (!key) return;

      var available = new Set();

      items.forEach(function (record) {
        if (!matchesFilters(record, activeFilters, key)) return;
        var values = record.values[key] || [];
        values.forEach(function (value) {
          if (value) {
            available.add(value);
          }
        });
      });

      Array.prototype.slice.call(select.options).forEach(function (option, index) {
        if (index === 0) return;
        var value = option.value;
        var isAvailable = available.has(value);
        option.disabled = !isAvailable;
        option.hidden = !isAvailable;
      });

      if (select.value && !available.has(select.value)) {
        select.value = '';
      }
    });
  }

  /** Lower case without accents (Kyōto → kyoto), keeps the length so that positions still fit */
  function fold(text) {
    return text.replace(/[\u00c0-\u017f]/g, function (c) { return c === 'ß' ? c : c.normalize('NFD').charAt(0); }).toLowerCase();
  }

  /** Text of all entries, loaded when the search is used for the first time */
  var searchTexts = null;
  function loadSearchTexts(url) {
    if (!searchTexts) {
      searchTexts = fetch(url).then(function (response) {
        if (!response.ok) throw new Error(response.status);
        return response.json();
      }).then(function (days) {
        Object.keys(days).forEach(function (key) {
          // What is left of Markdown and Liquid
          var text = days[key]
            .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
            .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
            .replace(/\{\{.*?\}\}/g, ' ')
            .replace(/[`*#>]|_(?=\d)|(\d)_/g, '$1')
            .replace(/\s+/g, ' ')
            .normalize('NFC');
          days[key] = { text: text, folded: fold(text) };
        });
        return days;
      });
      searchTexts.catch(function () { searchTexts = null; });
    }
    return searchTexts;
  }

  /** {day: position of the first word} for all days that contain every word */
  function searchDays(days, query) {
    var words = fold(query.normalize('NFC')).split(/\s+/).filter(Boolean);
    var found = {};
    Object.keys(days).forEach(function (key) {
      var positions = words.map(function (word) { return days[key].folded.indexOf(word); });
      if (positions.every(function (position) { return position >= 0; })) found[key] = { at: positions[0], length: words[0].length };
    });
    return found;
  }

  function showSnippet(element, day, hit) {
    var body = element.querySelector('.card__body');
    var old = element.querySelector('.card__snippet');
    if (old) old.remove();
    if (!body || !hit) return;
    var from = hit.at < 45 ? 0 : day.text.indexOf(' ', hit.at - 45) + 1;
    if (from > hit.at) from = hit.at;
    var snippet = document.createElement('p');
    var mark = document.createElement('mark');
    snippet.className = 'card__snippet';
    mark.textContent = day.text.substr(hit.at, hit.length);
    snippet.append((from ? '… ' : '') + day.text.slice(from, hit.at), mark, day.text.substr(hit.at + hit.length, 60) + ' …');
    body.appendChild(snippet);
  }

  function filterItems(metadata, activeFilters, found) {
    var visibleCount = 0;
    metadata.items.forEach(function (record) {
      var isMatch = matchesFilters(record, activeFilters) && (!found || !!found[record.element.getAttribute('data-day')]);
      record.element.classList.toggle('is-filtered-out', !isMatch);
      if (isMatch) {
        record.element.removeAttribute('hidden');
        visibleCount += 1;
      } else {
        record.element.setAttribute('hidden', '');
      }
    });
    return visibleCount;
  }

  function updateSections(target, collapseSelector) {
    if (!collapseSelector) return;
    var sections = target.querySelectorAll(collapseSelector);
    sections.forEach(function (section) {
      var hasVisibleItem = section.querySelector('[data-filter-item]:not([hidden])');
      if (hasVisibleItem) {
        section.removeAttribute('hidden');
        section.classList.remove('is-filter-empty');
      } else {
        section.setAttribute('hidden', '');
        section.classList.add('is-filter-empty');
      }
    });
  }

  function updateEmptyState(target, visibleCount) {
    var emptyIndicator = target.querySelector('[data-filter-empty]');
    if (!emptyIndicator) return;
    if (visibleCount > 0) {
      emptyIndicator.setAttribute('hidden', '');
    } else {
      emptyIndicator.removeAttribute('hidden');
    }
  }

  function updateResetButton(resetButton, activeFilters) {
    if (!resetButton) return;
    var hasFilters = Object.keys(activeFilters).length > 0;
    if (hasFilters) {
      resetButton.removeAttribute('hidden');
    } else {
      resetButton.setAttribute('hidden', '');
    }
  }

  function getQueryParams() {
    var result = {};
    if (typeof URLSearchParams === 'undefined') return result;
    var params = new URLSearchParams(window.location.search);
    params.forEach(function (value, key) {
      result[key] = value;
    });
    return result;
  }

  function updateQueryParams(updates) {
    if (typeof URLSearchParams === 'undefined' || !window.history || !window.history.replaceState) return;
    var params = new URLSearchParams(window.location.search);
    Object.keys(updates).forEach(function (key) {
      var value = updates[key];
      if (value === null || value === undefined || value === '') {
        params.delete(key);
      } else {
        params.set(key, value);
      }
    });
    var queryString = params.toString();
    var newUrl = window.location.pathname + (queryString ? '?' + queryString : '') + window.location.hash;
    window.history.replaceState({}, '', newUrl);
  }

  function initSortButton(bar, target) {
    var sortButton = bar.querySelector('[data-filter-sort]');
    if (!sortButton) return null;

    var collection = target.querySelector('[data-filter-collection]') || target;
    var initialOrder = Array.prototype.slice.call(collection.querySelectorAll('[data-filter-item]'));
    if (!initialOrder.length) {
      sortButton.hidden = true;
      return null;
    }

    var params = getQueryParams();
    var currentSort = params.sort === 'asc' ? 'asc' : 'desc';
    var labelEl = sortButton.querySelector('[data-filter-sort-label]');
    var iconEl = sortButton.querySelector('[data-filter-sort-icon]');

    function render() {
      var ordered = currentSort === 'asc' ? initialOrder.slice().reverse() : initialOrder.slice();
      ordered.forEach(function (item) {
        collection.appendChild(item);
      });
      sortButton.setAttribute('aria-pressed', currentSort === 'asc' ? 'true' : 'false');
      if (labelEl) labelEl.textContent = currentSort === 'asc' ? 'Älteste zuerst' : 'Neueste zuerst';
      if (iconEl) iconEl.textContent = currentSort === 'asc' ? '↑' : '↓';
    }

    render();

    sortButton.addEventListener('click', function () {
      currentSort = currentSort === 'asc' ? 'desc' : 'asc';
      render();
      updateQueryParams({ sort: currentSort === 'desc' ? null : 'asc' });
    });

    return sortButton;
  }

  function initFilters() {
    var bars = document.querySelectorAll('[data-filter-target]');
    if (!bars.length) return;

    Array.prototype.slice.call(bars).forEach(function (bar) {
      if (bar.hidden) return;

      var targetSelector = bar.getAttribute('data-filter-target');
      if (!targetSelector) return;

      var target = document.querySelector(targetSelector);
      if (!target) return;

      var rawItems = target.querySelectorAll('[data-filter-item]');
      if (!rawItems.length) {
        bar.hidden = true;
        return;
      }

      var selects = Array.prototype.slice.call(bar.querySelectorAll('select[data-filter]'));
      if (!selects.length) {
        initSortButton(bar, target);
        return;
      }

      var metadata = buildFilterMetadata(Array.prototype.slice.call(rawItems));

      selects.forEach(function (select) {
        var key = select.getAttribute('data-filter');
        if (!key) return;
        populateSelectOptions(select, metadata.labels[key] || {});
      });

      var visibleGroups = hideMinimalGroups(selects, metadata.labels, bar);
      if (!visibleGroups) {
        initSortButton(bar, target);
        return;
      }

      var initialParams = getQueryParams();
      selects.forEach(function (select) {
        var key = select.getAttribute('data-filter');
        if (!key) return;
        var desired = initialParams[key];
        if (!desired) return;
        var match = Array.prototype.slice.call(select.options).some(function (opt) {
          return opt.value === desired;
        });
        if (match) {
          select.value = desired;
        }
      });

      var collapseSelector = bar.getAttribute('data-filter-collapse');
      var resetButton = bar.querySelector('[data-filter-reset]');

      var searchInput = bar.querySelector('[data-filter-text]');
      var searchNote = target.querySelector('[data-filter-empty]');
      var countNote = bar.querySelector('[data-filter-count]');
      var emptyText = searchNote ? searchNote.textContent : '';
      var found = null; // days with the search text, null without search

      function search() {
        var query = searchInput.value.trim();
        if (query.length < 2) {
          found = null;
          metadata.items.forEach(function (record) { showSnippet(record.element); });
          applyFilters();
          return;
        }
        loadSearchTexts(searchInput.getAttribute('data-filter-text')).then(function (days) {
          if (searchInput.value.trim() !== query) return; // already typed on
          found = searchDays(days, query);
          if (searchNote) searchNote.textContent = emptyText;
          metadata.items.forEach(function (record) {
            var key = record.element.getAttribute('data-day');
            showSnippet(record.element, days[key], found[key]);
          });
          applyFilters();
        }).catch(function () {
          if (!searchNote) return;
          searchNote.textContent = 'Die Suche konnte nicht geladen werden. Prüfe die Verbindung und tippe noch einmal.';
          searchNote.hidden = false;
        });
      }

      function syncUrl() {
        var updates = {};
        if (searchInput) updates.q = searchInput.value.trim() || null;
        selects.forEach(function (s) {
          var key = s.getAttribute('data-filter');
          if (!key) return;
          updates[key] = s.value || null;
        });
        updateQueryParams(updates);
      }

      function applyFilters() {
        var activeFilters = getActiveFilters(selects);
        updateAvailableOptions(selects, metadata.items, activeFilters);
        activeFilters = getActiveFilters(selects);
        var visibleCount = filterItems(metadata, activeFilters, found);
        updateSections(target, collapseSelector);
        updateEmptyState(target, visibleCount);
        updateResetButton(resetButton, found ? { q: true } : activeFilters);
        if (countNote) countNote.textContent = found || Object.keys(activeFilters).length ? visibleCount + ' von ' + metadata.items.length : '';
      }

      if (searchInput) {
        if (initialParams.q) searchInput.value = initialParams.q;
        searchInput.addEventListener('input', function () {
          search();
          syncUrl();
        });
      }

      selects.forEach(function (select) {
        select.addEventListener('change', function () {
          applyFilters();
          syncUrl();
        });
      });

      if (resetButton) {
        resetButton.addEventListener('click', function () {
          selects.forEach(function (select) {
            select.value = '';
          });
          if (searchInput) searchInput.value = '';
          if (searchInput) search();
          else applyFilters();
          syncUrl();
        });
      }

      applyFilters();
      if (searchInput && searchInput.value) search();
      initSortButton(bar, target);
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    initLiveState();
    initOrderButtons();
    initNavToggles();
    initEntryPhotos();
    initGalleries();
    initSidebarToggle();
    initThemeToggle();
    initFilters();
  });
})();
