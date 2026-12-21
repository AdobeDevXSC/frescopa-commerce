/* eslint-disable */
/* global WebImporter */

/**
 * Live "home" cards -> Story (tasting) and Story (personal).
 * Each: row 1 image(s), row 2 h2 + paragraph + CTA. Tasting's CTA is the ember
 * (bold italic) pill. The live page repeats "Coffee Made Personal" four times;
 * it is used once. Photos are the live product images
 * (docs/migration/content-inventory.md, "Assets").
 */
export default function parse(element, { document }) {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const PRODUCTS = {
    bag: ['https://delivery-p127526-e1367718.adobeaemcloud.com/adobe/assets/urn:aaid:aem:a61e3c88-d311-4d68-8922-d916fe317a82', 'Noche Buena Dark Roast'],
    pod: ['https://delivery-p127526-e1367718.adobeaemcloud.com/adobe/assets/urn:aaid:aem:2e8ba173-be2c-40d3-9d83-2d1e545266e0', 'Casa Dorada Single-Serve Pods 24 ct'],
    mug: ['https://delivery-p127526-e1367718.adobeaemcloud.com/adobe/assets/urn:aaid:aem:3de34a8d-5929-4df9-aa32-8f0e141951f5', 'Linden Ceramic Mug 12 oz'],
  };
  const img = ([src, alt]) => {
    const i = document.createElement('img');
    i.src = src;
    i.alt = alt;
    return i;
  };
  const copy = (li, accent) => {
    const h2 = document.createElement('h2');
    h2.textContent = text(li.querySelector('h1, h2, h3, h4, h5, h6'));
    const p = document.createElement('p');
    p.textContent = text(li.querySelector('p:not(.button-container)'));
    const link = li.querySelector('a');
    const a = document.createElement('a');
    a.href = link ? link.getAttribute('href') : '';
    a.textContent = text(link);
    const strong = document.createElement('strong');
    if (accent) {
      const em = document.createElement('em');
      em.append(a);
      strong.append(em);
    } else {
      strong.append(a);
    }
    const ctaP = document.createElement('p');
    ctaP.append(strong);
    return [h2, p, ctaP];
  };
  const scene = (order, style, block) => {
    const wrap = document.createElement('div');
    wrap.dataset.d1Order = order;
    wrap.dataset.d1Style = style;
    wrap.append(block);
    return wrap;
  };

  const cards = [...element.querySelectorAll('li')];
  const find = (re) => cards.find((li) => re.test(text(li.querySelector('h1, h2, h3, h4, h5, h6'))));
  const out = [];

  const tasting = find(/^Elevate Your Coffee Game/);
  if (tasting) {
    out.push(scene('3', 'crema', WebImporter.DOMUtils.createTable([
      ['Story (tasting)'],
      [img(PRODUCTS.bag)],
      [copy(tasting, true)],
    ], document)));
  }
  const personal = find(/^Coffee Made Personal/);
  if (personal) {
    out.push(scene('4', 'coral', WebImporter.DOMUtils.createTable([
      ['Story (personal)'],
      [[img(PRODUCTS.pod), img(PRODUCTS.mug)]],
      [copy(personal, false)],
    ], document)));
  }
  element.replaceWith(...out);
}
