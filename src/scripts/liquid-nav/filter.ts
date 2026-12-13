const FILTER_ID = 'liquid-nav-refract';
const WOBBLE_ID = 'liquid-nav-wobble';

export const WOBBLE_MAP_ID = 'liquid-nav-wobble-map';

/** Inject the shared refraction + jelly filters once per page. */
export function ensureFilter(): void {
  if (
    document.getElementById(FILTER_ID) &&
    document.getElementById(WOBBLE_ID)
  ) {
    return;
  }

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.setAttribute('aria-hidden', 'true');
  svg.style.cssText =
    'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none';

  // The rim is masked inside the filter: a CSS mask on the same element would
  // cancel backdrop-filter in Chromium.
  const mask =
    '<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="200" viewBox="0 0 1 1" preserveAspectRatio="none">' +
    '<defs><radialGradient id="liquid-nav-rim" cx="0.5" cy="0.5" r="0.5">' +
    '<stop offset="0.55" stop-color="#000" stop-opacity="0"/>' +
    '<stop offset="0.99" stop-color="#000" stop-opacity="1"/>' +
    '</radialGradient></defs><rect width="1" height="1" fill="url(#liquid-nav-rim)"/></svg>';

  svg.innerHTML =
    `<filter id="${FILTER_ID}" x="-30%" y="-30%" width="160%" height="160%" ` +
    'color-interpolation-filters="sRGB">' +
    '<feTurbulence type="fractalNoise" baseFrequency="0.02 0.045" numOctaves="2" seed="7" result="noise"/>' +
    '<feGaussianBlur in="noise" stdDeviation="1.6" result="soft"/>' +
    '<feDisplacementMap in="SourceGraphic" in2="soft" scale="60" ' +
    'xChannelSelector="R" yChannelSelector="G" result="warp"/>' +
    `<feImage href="data:image/svg+xml,${encodeURIComponent(mask)}" ` +
    'x="0" y="0" width="100%" height="100%" preserveAspectRatio="none" result="rimMask"/>' +
    '<feComposite in="warp" in2="rimMask" operator="in" result="rimWarp"/>' +
    '<feComposite in="rimWarp" in2="SourceGraphic" operator="over"/>' +
    '</filter>' +
    `<filter id="${WOBBLE_ID}" x="-20%" y="-40%" width="140%" height="180%" ` +
    'color-interpolation-filters="sRGB">' +
    '<feTurbulence type="fractalNoise" baseFrequency="0.028 0.055" numOctaves="2" seed="4" result="jelly"/>' +
    '<feGaussianBlur in="jelly" stdDeviation="1.4" result="jellySoft"/>' +
    `<feDisplacementMap id="${WOBBLE_MAP_ID}" in="SourceGraphic" in2="jellySoft" scale="0" ` +
    'xChannelSelector="R" yChannelSelector="G"/>' +
    '</filter>';

  document.body.appendChild(svg);
}
