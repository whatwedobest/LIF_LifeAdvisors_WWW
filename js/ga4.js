(function () {
  // Google Analytics 4 for lifead.com. Paste the property's Measurement ID ("G-…") below.
  // While it is empty, nothing loads.
  var GA4_ID = "G-RGGKRPGERB";
  window.GA4_ID = GA4_ID;
  if (!GA4_ID) return;

  var s = document.createElement("script");
  s.async = true;
  s.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(GA4_ID);
  document.head.appendChild(s);

  window.dataLayer = window.dataLayer || [];
  window.gtag = function () { window.dataLayer.push(arguments); };
  window.gtag("js", new Date());
  window.gtag("config", GA4_ID);
})();
