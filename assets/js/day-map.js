/*
 * Map of the day or plan of the city above the page. The map page is shown in a frame and only draws the map there (karte.js, "ansicht=eintrag").
 * Like the photos (modal.js) it adds a history entry, so the back button closes the map and not the page.
 */
(function () {
  var dialog = document.querySelector('[data-day-map]');
  var opener = document.querySelector('[data-open-map]');
  if (!dialog || !dialog.showModal || !opener) return; // the link leads to the map page instead

  var place = dialog.querySelector('[data-day-map-frame]');

  opener.addEventListener('click', function (event) {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    // A new frame each time: it starts with the current colour mode and leaves no history entry behind
    var frame = document.createElement('iframe');
    frame.title = dialog.querySelector('h2').textContent;
    frame.src = place.getAttribute('data-src');
    place.replaceChildren(frame);
    history.pushState({ map: true }, '');
    dialog.showModal();
  });

  dialog.querySelector('[data-day-map-close]').addEventListener('click', function () { dialog.close(); });
  // Safari does not know closedby yet
  dialog.addEventListener('click', function (event) { if (event.target === dialog) dialog.close(); });
  // The escape key inside of the frame, sent by karte.js
  document.addEventListener('day-map:close', function () { dialog.close(); });

  dialog.addEventListener('close', function () {
    place.replaceChildren();
    if (history.state && history.state.map) history.back();
  });
  window.addEventListener('popstate', function () {
    if (dialog.open) dialog.close();
  });
})();
