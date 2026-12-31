/*
 * What all dialogs have in common, loaded before the other scripts.
 * setupDialog(dialog, key) takes care of closing: buttons with data-dialog-close, a click beside the dialog and,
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
