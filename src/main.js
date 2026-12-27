// ---------- Entry: one script, one module per kind of page ----------
if (window.top === window.self && !window.__psPlus) {
  window.__psPlus = true;
  if (/^\/results\//i.test(location.pathname)) resultsModule();
  else if (/^\/dashboard(\/home)?\/?$/i.test(location.pathname)) dashboardModule();
  else if (/^\/[^/]+\/(squadding|shooter\/[^/]+)\/?$/i.test(location.pathname)) squadModule();
}
