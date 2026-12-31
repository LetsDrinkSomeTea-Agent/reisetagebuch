/* Used by several scripts, loaded before them. */

/** False when the device is set to reduce motion, or the browser is too old: then everything changes at once */
window.canMove = function () {
  return 'animate' in Element.prototype && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
};

/** Calls the function once for every element when it comes into view */
window.onceVisible = function (elements, show) {
  var observer = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (!entry.isIntersecting) return;
      observer.unobserve(entry.target);
      show(entry.target);
    });
  }, { threshold: 0.4 });
  elements.forEach(function (element) { observer.observe(element); });
};

/**
 * What all dialogs have in common. setupDialog(dialog, key) takes care of closing: buttons with data-dialog-close, a click beside the dialog and,
 * with a key, the back button. Returns the function that opens the dialog, or null in very old browsers.
 */
window.setupDialog = function (dialog, key) {
  if (!dialog || !dialog.showModal) return null;

  dialog.querySelectorAll('[data-dialog-close]').forEach(function (button) {
    button.addEventListener('click', function () { dialog.close(); });
  });
  // Safari does not know closedby yet
  dialog.addEventListener('click', function (event) { if (event.target === dialog) dialog.close(); });

  // With a history entry of its own the back button closes the dialog and not the page
  if (key) {
    dialog.addEventListener('close', function () {
      if (history.state && history.state.dialog === key) history.back();
    });
    window.addEventListener('popstate', function () {
      if (dialog.open) dialog.close();
    });
  }

  return function () {
    if (key) history.pushState({ dialog: key }, '');
    dialog.showModal();
  };
};
