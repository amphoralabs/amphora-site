// Filters the table on /models/ by model name.
(function () {
  "use strict";
  var input = document.getElementById("filter");
  var rows = document.querySelectorAll("#models tbody tr");
  input.parentNode.hidden = false;
  input.addEventListener("input", function () {
    var wanted = input.value.trim().toLowerCase(), shown = 0;
    rows.forEach(function (row) {
      row.hidden = row.cells[0].textContent.toLowerCase().indexOf(wanted) < 0;
      if (!row.hidden) shown++;
    });
    document.getElementById("none").hidden = shown > 0;
  });
})();
