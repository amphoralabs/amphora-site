// Cookie banner. Google Analytics (through Google Tag Manager) loads only after the visitor accepts;
// until then nothing is requested from Google. The choice is asked again after 12 months.
(function () {
  "use strict";
  var CONTAINER = "GTM-TVD3JP9W";
  var MEASUREMENT_ID = "G-5WLR3EQSRJ";
  var KEY = "cookie-consent";
  var MAX_AGE = 365 * 24 * 60 * 60 * 1000;
  var banner = null;
  var loaded = false;

  function readChoice() {
    try {
      var saved = JSON.parse(localStorage.getItem(KEY));
      if (saved && Date.now() - saved.time < MAX_AGE) return saved.choice;
    } catch (e) { /* no storage or unreadable: ask */ }
    return null;
  }

  function saveChoice(choice) {
    try {
      localStorage.setItem(KEY, JSON.stringify({ choice: choice, time: Date.now() }));
    } catch (e) { /* no storage: the choice holds for this page only */ }
  }

  function loadAnalytics() {
    // Only the live site counts: local previews send nothing.
    if (loaded || location.hostname !== "amphora.sh") return;
    loaded = true;
    window.dataLayer = window.dataLayer || [];
    function gtag() { window.dataLayer.push(arguments); }
    gtag("consent", "default", {
      analytics_storage: "granted",
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied"
    });
    gtag("js", new Date());
    var script = document.createElement("script");
    script.async = true;
    script.src = "https://www.googletagmanager.com/gtm.js?id=" + CONTAINER;
    document.head.appendChild(script);
  }

  function deleteCookies() {
    document.cookie.split(";").forEach(function (pair) {
      var name = pair.split("=")[0].trim();
      if (name !== "_ga" && name.indexOf("_ga_") !== 0) return;
      ["", "; domain=" + location.hostname].forEach(function (domain) {
        document.cookie = name + "=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/" + domain;
      });
    });
  }

  function choose(choice) {
    saveChoice(choice);
    banner.remove();
    banner = null;
    if (choice === "accepted") {
      loadAnalytics();
      return;
    }
    // Google's switch to stop measuring, so that the running script cannot write the cookies again.
    window["ga-disable-" + MEASUREMENT_ID] = true;
    deleteCookies();
    // A script that is already running can only be stopped by loading the page again.
    if (loaded) location.reload();
  }

  function button(label, onClick) {
    var element = document.createElement("button");
    element.type = "button";
    element.className = "btn";
    element.textContent = label;
    element.addEventListener("click", onClick);
    return element;
  }

  function showBanner() {
    if (banner) return;
    banner = document.createElement("section");
    banner.className = "consent";
    banner.setAttribute("aria-label", "Cookies");
    var text = document.createElement("p");
    text.textContent = "May we use Google Analytics cookies to see which pages are read? The site works the same if you decline. ";
    var link = document.createElement("a");
    link.href = "/privacy/#google-analytics";
    link.textContent = "Privacy notice";
    text.appendChild(link);
    var actions = document.createElement("div");
    actions.className = "consent-actions";
    actions.appendChild(button("Decline", function () { choose("declined"); }));
    actions.appendChild(button("Accept", function () { choose("accepted"); }));
    banner.appendChild(text);
    banner.appendChild(actions);
    document.body.appendChild(banner);
  }

  var footer = document.querySelector("footer nav div:last-child");
  if (footer) {
    var settings = document.createElement("button");
    settings.type = "button";
    settings.className = "cookie-settings";
    settings.textContent = "Cookie settings";
    settings.addEventListener("click", function () {
      showBanner();
      banner.querySelector("button").focus();
    });
    footer.appendChild(settings);
  }

  var choice = readChoice();
  if (choice === "accepted") loadAnalytics();
  else {
    // Also removes cookies that another open tab wrote after the choice, or that are older than 12 months.
    deleteCookies();
    if (choice !== "declined") showBanner();
  }
})();
