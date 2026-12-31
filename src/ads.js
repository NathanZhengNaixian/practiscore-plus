// ---------- Ads: hidden on every page of the site ----------
// Only with CSS: nothing is removed from the page. One rule per ad, so an old browser without :has() only skips that rule.
const ADS_CSS = `
  .ps-sponsor-ad-slot{display:none!important}
  div:has(> div > .text-center > a > img[src*="//practiscore-sponsors."]){display:none!important}
  [style*="//practiscore-sponsors."]{background-image:none!important}
  #trusted-gun-exchange-container,[id^="div-gpt-ad"]{display:none!important}
  iframe[src*="//pewcentric.com/"],iframe[src*="trustedgunexchange.com/"]{display:none!important}
  /* "Community Feed" on the Dashboard holds nothing but shop offers */
  [class*="col-"]:has(> .card iframe[src*="//pewcentric.com/"]){display:none!important}
  .row:has(> [class*="col-"] > .card iframe[src*="//pewcentric.com/"]) > [class*="col-"]:has(> .card #matchesTable){flex:0 0 100%;width:100%}
`;

// Returns a function that puts the switch into the site's own settings (gear menu, on every page), once the page is ready.
function hideAds() {
  const style = document.createElement('style');
  style.id = 'psp-ads-css';
  style.textContent = ADS_CSS;
  const wanted = () => store.get('hideAds', true) !== false;
  const apply = () => { style.media = wanted() ? 'all' : 'not all'; };
  apply();
  // As early as possible, so no ad flashes by. At document-start there may be no <html> element yet.
  const add = () => {
    if (!document.documentElement) return false;
    document.documentElement.append(style);
    return true;
  };
  if (!add()) new MutationObserver((_, o) => { if (add()) o.disconnect(); }).observe(document, { childList: true });

  return () => {
    const menu = document.querySelector('#pageSettings .card-body');
    if (!menu) return;
    const row = document.createElement('div');
    row.className = 'form-check form-switch mb-0 notranslate';
    row.innerHTML = '<input class="form-check-input" type="checkbox" role="switch" id="psp-ads"><label class="form-check-label" for="psp-ads">Hide ads <small class="text-body-secondary">PractiScore Plus</small></label>';
    const box = row.firstChild;
    box.checked = wanted();
    box.addEventListener('change', () => { store.set('hideAds', box.checked); apply(); });
    window.addEventListener('storage', (e) => { if (e.key === 'psplus_hideAds') { box.checked = wanted(); apply(); } }); // changed in another tab
    menu.append(row);
  };
}

