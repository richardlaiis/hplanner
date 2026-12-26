const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="28" height="28" aria-hidden="true">
  <defs>
    <linearGradient id="hp-ui-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#13192b"/>
      <stop offset="55%" stop-color="#0b1020"/>
      <stop offset="100%" stop-color="#060913"/>
    </linearGradient>
    <linearGradient id="hp-ui-rim" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#64748b" stop-opacity="0.45"/>
      <stop offset="100%" stop-color="#1e293b" stop-opacity="0.25"/>
    </linearGradient>
    <linearGradient id="hp-ui-pillar" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#ffffff"/>
      <stop offset="100%" stop-color="#cbd5e1"/>
    </linearGradient>
    <linearGradient id="hp-ui-slash" x1="0" y1="1" x2="1" y2="0">
      <stop offset="0%" stop-color="#f43f5e"/>
      <stop offset="52%" stop-color="#f97316"/>
      <stop offset="100%" stop-color="#fbbf24"/>
    </linearGradient>
  </defs>
  <rect x="8" y="8" width="496" height="496" rx="116" fill="url(#hp-ui-bg)"/>
  <g stroke="#94a3b8" stroke-opacity="0.16" stroke-width="5">
    <line x1="172" y1="24" x2="172" y2="488"/>
    <line x1="340" y1="24" x2="340" y2="488"/>
    <line x1="24" y1="172" x2="488" y2="172"/>
    <line x1="24" y1="340" x2="488" y2="340"/>
  </g>
  <rect x="116" y="106" width="58" height="176" rx="22" fill="url(#hp-ui-pillar)"/>
  <rect x="116" y="302" width="58" height="104" rx="22" fill="#64748b" fill-opacity="0.72"/>
  <rect x="338" y="106" width="58" height="104" rx="22" fill="#64748b" fill-opacity="0.72"/>
  <rect x="338" y="230" width="58" height="176" rx="22" fill="url(#hp-ui-pillar)"/>
  <path d="M110 338 L372 130 C388 117 411 120 422 136 C433 152 428 175 412 187 L150 395 C134 408 111 405 100 389 C89 373 94 350 110 338 Z" fill="url(#hp-ui-slash)"/>
  <circle cx="386" cy="158" r="24" fill="#ffffff" fill-opacity="0.28"/>
  <circle cx="386" cy="158" r="13" fill="#ffffff"/>
  <rect x="11" y="11" width="490" height="490" rx="113" fill="none" stroke="url(#hp-ui-rim)" stroke-width="8"/>
</svg>`;

export function createBrandLogo(): HTMLElement {
  const wrapper = document.createElement('span');
  wrapper.className = 'brand-icon';
  wrapper.innerHTML = LOGO_SVG;
  return wrapper;
}
