/* Movements that start when something comes into view: bars of the statistics, stamp at the end of a journey. */
(function () {
  if (!canMove()) return;
  var DURATION = 800; // as in _sass/_motion.scss

  /** "50 Tage, 20 Orte" counts up to 50 */
  function countUp(element) {
    var text = element.textContent;
    var number = parseInt(text, 10);
    var start = performance.now();
    // Keeps its final width, otherwise the line would break while the number grows
    element.style.cssText = 'white-space: nowrap; text-align: right; flex-shrink: 0; width: ' + element.getBoundingClientRect().width + 'px';
    (function step(now) {
      var share = Math.min(1, Math.max(0, now - start) / DURATION);
      element.textContent = share < 1 ? text.replace(/\d+/, Math.round(number * (1 - Math.pow(1 - share, 3)))) : text;
      if (share < 1) requestAnimationFrame(step);
      else element.style.cssText = '';
    })(start);
  }

  var bars = document.querySelectorAll('.bar');
  bars.forEach(function (bar) { bar.classList.add('is-waiting'); });
  // Not before the font is there, the width of the text depends on it
  document.fonts.ready.then(function () {
    onceVisible(bars, function (bar) {
      bar.classList.replace('is-waiting', 'is-moving');
      countUp(bar.querySelector('.bar__value'));
    });
  });

  var stamps = document.querySelectorAll('.stamp');
  stamps.forEach(function (stamp) { stamp.classList.add('is-waiting'); });
  onceVisible(stamps, function (stamp) { stamp.classList.replace('is-waiting', 'is-moving'); });
})();
