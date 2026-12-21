/* eslint-disable */
/* global WebImporter */

/**
 * Live "card-tiles" cards -> Cards (arch), preceded by the section heading.
 * One row per card: image | h3 with the link. Approved correction 3:
 * "Bundles!!!" -> "Bundles". Links per homepage-spec.md §7. Product photos are
 * the live product images; Bundles has no photo, so it keeps its live line icon.
 */
export default function parse(element, { document }) {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const abs = (u) => new URL(u, document.location ? document.location.href : 'https://frescopa.coffee/').href.split('?')[0];
  const TILES = {
    'Coffee Machines': ['/machines', 'https://delivery-p127526-e1367718.adobeaemcloud.com/adobe/assets/urn:aaid:aem:494fd476-2907-4d21-9a52-a512bfff6c61', 'Tamperline 15-Bar Espresso Machine'],
    'Bagged Coffee': ['/coffee', 'https://delivery-p127526-e1367718.adobeaemcloud.com/adobe/assets/urn:aaid:aem:ca884780-bbdd-4406-9231-c78a7065cd8c', 'Casa Dorada Blend'],
    'Coffee Pods': ['/coffee', 'https://delivery-p127526-e1367718.adobeaemcloud.com/adobe/assets/urn:aaid:aem:2e8ba173-be2c-40d3-9d83-2d1e545266e0', 'Casa Dorada Single-Serve Pods 24 ct'],
    Bundles: ['/tea'],
    Accessories: ['/accessories', 'https://delivery-p127526-e1367718.adobeaemcloud.com/adobe/assets/urn:aaid:aem:3de34a8d-5929-4df9-aa32-8f0e141951f5', 'Linden Ceramic Mug 12 oz'],
  };

  const rows = [...element.querySelectorAll('li')].map((li) => {
    const label = text(li.querySelector('h1, h2, h3, h4, h5, h6')).replace(/!+$/, '');
    const [href = '', photo, alt = ''] = TILES[label] || [];
    const image = document.createElement('img');
    const icon = li.querySelector('img');
    image.src = photo || (icon ? abs(icon.getAttribute('src')) : '');
    image.alt = photo ? alt : '';
    const h3 = document.createElement('h3');
    const a = document.createElement('a');
    a.href = href;
    a.textContent = label;
    h3.append(a);
    return [image, h3];
  });

  const wrap = document.createElement('div');
  wrap.dataset.d1Order = '5';
  wrap.dataset.d1Style = 'roast';
  const section = element.closest('.section');
  const heading = section ? section.querySelector('h1, h2') : null;
  if (heading) {
    const h2 = document.createElement('h2');
    h2.textContent = text(heading);
    wrap.append(h2);
    heading.remove();
  }
  wrap.append(WebImporter.DOMUtils.createTable([['Cards (arch)'], ...rows], document));
  element.replaceWith(wrap);
}
