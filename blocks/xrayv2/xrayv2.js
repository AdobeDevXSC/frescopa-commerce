import { getSession } from '../../scripts/account.js';
import resolveProfile from './profile.js';

const DEFAULT_DATA_PATH = '/xray/xray-data.json';
const STORAGE_KEY = 'xray-live-events';
const MAX_LIVE_EVENTS = 20;
const SVG_NS = 'http://www.w3.org/2000/svg';

const TABS = ['Profile', 'Events'];
const ATTRIBUTES = [
  ['name', 'Name'],
  ['loyalty-level', 'Loyalty level'],
  ['loyalty-points', 'Loyalty points'],
  ['favorite-roast', 'Favorite roast'],
  ['preferred-brew', 'Preferred brew'],
];

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function icon(paths, size = 18) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  paths.forEach((d) => {
    const p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', d);
    svg.append(p);
  });
  return svg;
}

const ICONS = {
  profile: ['M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2', 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z'],
  refresh: ['M23 4v6h-6', 'M20.49 15a9 9 0 1 1-2.12-9.36L23 10'],
  chevron: ['M6 9l6 6 6-6'],
};

function loadLiveEvents() {
  try {
    return JSON.parse(sessionStorage.getItem(STORAGE_KEY) || '[]');
  } catch (e) {
    return [];
  }
}

function saveLiveEvents(events) {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(events));
  } catch (e) {
    // storage unavailable: live events just stay in memory for this page
  }
}

function eventStamp(now = new Date()) {
  return {
    date: now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
    time: now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }),
  };
}

function formatTimestamp(ts) {
  const d = new Date(ts);
  return Number.isNaN(d.getTime()) ? String(ts || '') : d.toLocaleString('en-US');
}

function eventItem(entry, live) {
  const item = el('div', live ? 'xray-event-item xray-event-live' : 'xray-event-item');
  const body = el('div', 'xray-event-body');
  body.append(
    el('div', 'xray-event-timestamp', [entry.date, entry.time].filter(Boolean).join(', ')),
    el('div', 'xray-event-data', entry.data || ''),
    el('div', 'xray-event-type', (entry['event-type'] || '').toUpperCase()),
  );
  item.append(el('div', 'xray-event-dot'), body);
  return item;
}

function section(title, ...children) {
  const wrap = el('div', 'xray-accordion expanded');
  const header = el('button', 'xray-accordion-header');
  header.type = 'button';
  header.setAttribute('aria-expanded', 'true');
  header.append(el('span', '', title), icon(ICONS.chevron, 14));
  const body = el('div', 'xray-accordion-body');
  body.append(...children);
  header.addEventListener('click', () => {
    const open = wrap.classList.toggle('expanded');
    header.setAttribute('aria-expanded', String(open));
  });
  wrap.append(header, body);
  return wrap;
}

function row(label, value, mono) {
  const wrap = el('div', 'xray-attr-row');
  wrap.append(el('div', 'xray-attr-label', label), el('div', mono ? 'xray-attr-value xray-mono' : 'xray-attr-value', value || '—'));
  return wrap;
}

function renderProfile(data) {
  const { state, profile } = resolveProfile(data.profile?.data || [], getSession());
  const panel = el('div', 'xray-tab-panel');
  panel.id = 'xray-panel-profile';
  panel.setAttribute('role', 'tabpanel');

  const sessionRows = el('div', 'xray-session');
  sessionRows.append(
    row('Status', state.status),
    row('Audience', state.group === 'member' ? 'Member' : 'Guest'),
    row('Price book', state.priceBook, true),
  );

  const identities = el('div');
  identities.append(row('Experience Cloud ID', profile.ecid, true), row('Email', profile.email));

  const attributes = el('div');
  const shown = ATTRIBUTES.filter(([key]) => profile[key]);
  if (shown.length) shown.forEach(([key, label]) => attributes.append(row(label, profile[key])));
  else attributes.append(el('div', 'xray-empty', 'Sign in to see profile attributes.'));

  const audiences = el('div');
  const audienceRows = state.group === 'member' ? (data.audiences?.data || []) : [];
  if (audienceRows.length) {
    audienceRows.forEach((a) => {
      const item = el('div', 'xray-audience-item');
      item.append(
        el('div', 'xray-audience-meta', `${formatTimestamp(a.timestamp)} (${(a.status || '').toUpperCase()})`),
        el('div', 'xray-audience-name', a.name || ''),
      );
      audiences.append(item);
    });
  } else {
    audiences.append(el('div', 'xray-empty', 'No audiences found.'));
  }

  panel.append(
    section('Session', sessionRows),
    section('Identities', identities),
    section('Attributes', attributes),
    section('Audiences', audiences),
  );
  return panel;
}

function renderEvents(data) {
  const panel = el('div', 'xray-tab-panel');
  panel.id = 'xray-panel-events';
  panel.setAttribute('role', 'tabpanel');
  const timeline = el('div', 'xray-timeline');
  const live = loadLiveEvents();
  const rows = live.length ? live : (data.events?.data || []);
  rows.forEach((r) => timeline.append(eventItem(r, live.length > 0)));
  if (!rows.length) timeline.append(el('div', 'xray-empty', 'No events found.'));
  panel.append(timeline);
  return panel;
}

let listenersStarted = false;
let onLiveEvent = () => {};

function addLiveEvent(entry) {
  const events = loadLiveEvents();
  events.unshift(entry);
  saveLiveEvents(events.slice(0, MAX_LIVE_EVENTS));
  onLiveEvent();
}

async function startLiveEvents() {
  if (listenersStarted) return;
  listenersStarted = true;

  const path = window.location.pathname;
  const [last] = loadLiveEvents();
  if (!last || last['event-type'] !== 'pageView' || last.path !== path) {
    addLiveEvent({
      ...eventStamp(), 'event-type': 'pageView', path, data: `Visited: ${document.title || path}`,
    });
  }

  try {
    const mod = await import('../../scripts/__dropins__/tools/event-bus.js');
    const bus = mod.default || mod.events;
    bus.on('pdp/data', (product) => {
      if (!product?.name) return;
      addLiveEvent({
        ...eventStamp(),
        'event-type': 'productPageView',
        data: `Viewed: ${product.name} (SKU: ${product.sku || ''})`,
      });
    }, { eager: true });
    bus.on('search/result', (res) => {
      const phrase = res?.request?.phrase;
      if (!phrase) return;
      addLiveEvent({ ...eventStamp(), 'event-type': 'searchRequestSent', data: `Searched: "${phrase}"` });
    }, { scope: 'popover' });
  } catch (e) {
    // no event bus on this build: only page views are recorded
  }
}

function whenIdle(fn) {
  if ('requestIdleCallback' in window) window.requestIdleCallback(fn, { timeout: 3000 });
  else setTimeout(fn, 1);
}

function build(block, dataUrl) {
  const trigger = el('button', 'xray-trigger');
  trigger.type = 'button';
  trigger.setAttribute('aria-label', 'Open X-ray profile panel');
  trigger.setAttribute('aria-expanded', 'false');
  trigger.setAttribute('aria-controls', 'xray-panel');
  trigger.append(icon(ICONS.profile, 22));

  const overlay = el('div', 'xray-overlay');
  const panel = el('div', 'xray-panel');
  panel.id = 'xray-panel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Real Time Customer Profile');
  panel.inert = true;

  const header = el('div', 'xray-header');
  const refresh = el('button', 'xray-icon-btn xray-btn-refresh');
  refresh.type = 'button';
  refresh.setAttribute('aria-label', 'Refresh');
  refresh.append(icon(ICONS.refresh, 16));
  const close = el('button', 'xray-icon-btn xray-btn-close', '×');
  close.type = 'button';
  close.setAttribute('aria-label', 'Close');
  const actions = el('div', 'xray-header-right');
  actions.append(refresh, close);
  header.append(el('span', 'xray-title', 'Real Time Customer Profile'), actions);

  const tabBar = el('div', 'xray-tab-bar');
  tabBar.setAttribute('role', 'tablist');
  TABS.forEach((name, i) => {
    const tab = el('button', i === 0 ? 'xray-tab active' : 'xray-tab', name);
    tab.type = 'button';
    tab.id = `xray-tab-${name.toLowerCase()}`;
    tab.dataset.tab = name.toLowerCase();
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-selected', String(i === 0));
    tab.setAttribute('aria-controls', `xray-panel-${name.toLowerCase()}`);
    tabBar.append(tab);
  });

  const content = el('div', 'xray-content');
  panel.append(header, tabBar, content);
  document.body.append(trigger, overlay, panel);

  let data = null;
  let active = 'profile';

  function paint() {
    if (!data) return;
    content.replaceChildren(renderProfile(data), renderEvents(data));
    tabBar.querySelectorAll('.xray-tab').forEach((t) => {
      const on = t.dataset.tab === active;
      t.classList.toggle('active', on);
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
    });
    content.querySelectorAll('.xray-tab-panel').forEach((p) => {
      p.classList.toggle('active', p.id === `xray-panel-${active}`);
    });
  }

  async function load() {
    content.replaceChildren(el('div', 'xray-loading', 'Loading profile data…'));
    try {
      const resp = await fetch(dataUrl);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      data = await resp.json();
      paint();
    } catch (e) {
      data = null;
      content.replaceChildren(el('div', 'xray-error', 'Failed to load profile data. Use refresh to retry.'));
    }
  }

  function open() {
    panel.classList.add('open');
    panel.inert = false;
    overlay.classList.add('visible');
    trigger.setAttribute('aria-expanded', 'true');
    // session state may have changed since the last open
    if (data) paint(); else load();
    close.focus();
  }

  function shut() {
    panel.classList.remove('open');
    panel.inert = true;
    overlay.classList.remove('visible');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.focus();
  }

  trigger.addEventListener('click', open);
  overlay.addEventListener('click', shut);
  close.addEventListener('click', shut);
  refresh.addEventListener('click', load);
  panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') shut(); });
  tabBar.addEventListener('click', (e) => {
    const tab = e.target.closest('.xray-tab');
    if (!tab) return;
    active = tab.dataset.tab;
    paint();
  });

  onLiveEvent = () => { if (data && panel.classList.contains('open')) paint(); };
  startLiveEvents();
}

export default function decorate(block) {
  const authored = block.querySelector(':scope > div:first-child > div')?.textContent?.trim();
  const dataUrl = authored ? `/${authored.replace(/^\//, '')}` : DEFAULT_DATA_PATH;
  block.hidden = true;
  // built on idle so the panel never competes with LCP
  whenIdle(() => build(block, dataUrl));
}
