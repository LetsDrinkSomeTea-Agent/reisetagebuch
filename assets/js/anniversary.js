/*
 * Shows the postcard "Heute vor einem Jahr" on the start page (anniversary.html) when there is a day with today's date.
 * With days from several years the latest one counts. Runs right after the postcard, so that nothing moves.
 */
(function () {
  var NUMBERS = ['einem', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn'];
  var PLACE_WIDTH = 104; // longer names are squeezed to fit into the postmark

  var section = document.querySelector('.anniversary');
  var today = new Date();

  function parse(day) {
    var parts = day.date.split('-').map(Number);
    return new Date(parts[0], parts[1] - 1, parts[2]); // local midnight, the text alone would be read as UTC
  }

  // The list begins with the latest day
  var day = JSON.parse(section.querySelector('script').textContent).find(function (candidate) {
    var date = parse(candidate);
    return date.getDate() === today.getDate() && date.getMonth() === today.getMonth() && date.getFullYear() < today.getFullYear();
  });
  if (!day) return;

  var date = parse(day);
  var years = today.getFullYear() - date.getFullYear();
  var unit = years === 1 ? 'Jahr' : 'Jahren';
  var card = section.querySelector('.postcard');
  var lines = card.querySelectorAll('.stamp text');

  section.setAttribute('data-trip-color', day.color);
  section.querySelector('h2').textContent = 'Heute vor ' + (NUMBERS[years - 1] || years) + ' ' + unit;
  card.href = day.url;
  card.querySelector('img').src = day.photo;
  card.querySelector('b').textContent = day.title;
  lines[0].textContent = 'Vor ' + years + ' ' + unit;
  lines[1].textContent = day.place;
  if (day.place.length > 8) {
    lines[1].setAttribute('textLength', PLACE_WIDTH);
    lines[1].setAttribute('lengthAdjust', 'spacingAndGlyphs');
  }
  lines[2].textContent = date.toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: 'numeric' });
  section.hidden = false;
})();
