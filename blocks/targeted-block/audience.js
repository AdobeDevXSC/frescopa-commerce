const AUDIENCES = ['member', 'guest', 'all'];

export function normalizeAudience(value) {
  const v = String(value || '').trim().toLowerCase();
  return AUDIENCES.includes(v) ? v : 'all';
}

export function currentAudience(session, priceBookFor) {
  return session ? priceBookFor(session.shopper?.group) : 'guest';
}

export function audienceMatches(audience, current) {
  return audience === 'all' || audience === current;
}

// Rows named audience/fragment are config; the last other row is the content.
export function parseRows(rows) {
  const config = {};
  let content = null;
  rows.forEach((row) => {
    const cells = [...row.children];
    const key = cells[0]?.textContent.trim().toLowerCase();
    if ((key === 'audience' || key === 'fragment') && cells.length > 1) {
      const link = cells[1].querySelector('a');
      config[key] = (link ? link.getAttribute('href') : cells[1].textContent).trim();
    } else {
      content = row;
    }
  });
  return { audience: normalizeAudience(config.audience), fragment: config.fragment || '', content };
}
