// ---------- Entry: one script, one module per kind of page ----------
if (window.top === window.self && !window.__psPlus) {
  window.__psPlus = true;
  const addSwitch = window.psPlusNative ? null : hideAds(); // the Android app hides the ads itself
  const start = () => {
    if (addSwitch) addSwitch();
    if (/^\/results\//i.test(location.pathname)) resultsModule();
    else if (/^\/dashboard(\/home)?\/?$/i.test(location.pathname)) dashboardModule();
    else if (/^\/[^/]+\/(squadding|shooter\/[^/]+)\/?$/i.test(location.pathname)) squadModule();
  };
  // The script runs at document-start because of the ads. Everything else waits for the page and the site's own handlers.
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(start), { once: true });
  else start();
}
