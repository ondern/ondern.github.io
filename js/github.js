import { GITHUB_USER, GITHUB_EXCLUDE, GITHUB_LIVE_URL, MAX_ITEMS, GITHUB_STALE_DAYS } from './config.js';
import { t } from './i18n.js';
import { formatDate } from './ui.js';

// Repository information is first drawn from data/projects.json (stored on this site). Then one request to the site's own
// Worker (GITHUB_LIVE_URL, filled from KV) may replace it with newer data. The browser never contacts GitHub, and every
// failure of the live request is silent: the saved data stays.
const $ = (id) => document.getElementById(id);

function node(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  Object.assign(n, props);
  kids.forEach((k) => n.append(k));
  return n;
}

const isGithubUrl = (u) => typeof u === 'string' && u.startsWith('https://github.com/');
const repoUrl = (name) => `https://github.com/${GITHUB_USER}/${encodeURIComponent(name)}`;

function projectCard(entry) {
  const card = node('article', { className: 'card proj-card' }, node('h3', { textContent: entry.name }));
  if (entry.fork) card.append(node('span', { className: 'tag', textContent: t('proj.fork') }));
  card.append(node('p', { textContent: entry.snapshot?.description || t('proj.noDesc') }));
  const up = entry.upstream;
  const bits = [up?.language ? t('proj.upstreamLang', { lang: up.language }) : null,
    entry.snapshot?.pushedAt ? t('proj.updated', { date: formatDate(entry.snapshot.pushedAt) }) : null].filter(Boolean);
  if (bits.length) card.append(node('p', { className: 'meta', textContent: bits.join(' · ') }));
  // The fork line and the GitHub link sit in one footer that is pinned to the bottom of the card.
  const foot = node('div', { className: 'proj-foot' });
  if (entry.fork && up && isGithubUrl(up.url)) {
    foot.append(node('p', { className: 'meta' }, document.createTextNode(`${t('proj.forkOf')} `),
      node('a', { href: up.url, target: '_blank', rel: 'noopener', textContent: up.fullName })));
  }
  // The repo name is read out by screen readers only, so each card's link has a distinct name (same visible text on every card).
  foot.append(node('a', { href: repoUrl(entry.name), target: '_blank', rel: 'noopener' }, document.createTextNode(t('proj.view')),
    node('span', { className: 'visually-hidden', textContent: ` (${entry.name})` })));
  card.append(foot);
  return node('li', {}, card);
}

// Pull requests and issues come from the same saved file. Only well-formed entries with github.com links are shown:
// created on or after 2026-01-01, pull requests when open, merged or closed, issues when open or closed.
const ACTIVITY_SINCE = '2026-01-01';
const isActivity = (a) => a && (a.type === 'pr' || a.type === 'issue')
  && /^[\w.-]+\/[\w.-]+$/.test(a.repo) && Number.isInteger(a.number) && typeof a.title === 'string'
  && isGithubUrl(a.url) && typeof a.createdAt === 'string' && a.createdAt >= ACTIVITY_SINCE
  && (a.type === 'pr' ? ['open', 'merged', 'closed'].includes(a.state) : ['open', 'closed'].includes(a.state));

function activityItem(a) {
  const typeLabel = t(a.type === 'pr' ? 'act.type.pr' : 'act.type.issue');
  const stateKey = a.type === 'pr'
    ? (a.state === 'open' ? 'pr.open' : a.state === 'merged' ? 'pr.merged' : 'issue.closed')
    : (a.state === 'open' ? 'issue.open' : 'issue.closed');
  return node('li', { className: `activity-item type-${a.type}` },
    node('span', { className: `badge badge-${a.type}`, textContent: typeLabel }),
    node('span', { className: `state state-${a.state}`, textContent: t(stateKey) }),
    node('a', { href: a.url, target: '_blank', rel: 'noopener', textContent: a.title }),
    node('span', { className: 'meta', textContent: [`${a.repo}#${a.number}`, a.updatedAt ? t('proj.updated', { date: formatDate(a.updatedAt) }) : null].filter(Boolean).join(' \u00b7 ') }));
}

const STATE_RANK = { open: 0, merged: 1, closed: 2 };
// Open first, then merged, then closed; newest created first within a group. Then the shared cap.
const sortActivity = (list) => list.sort((a, b) => (STATE_RANK[a.state] - STATE_RANK[b.state]) || b.createdAt.localeCompare(a.createdAt)).slice(0, MAX_ITEMS);
const sortCards = (list) => list.sort((a, b) => (b.snapshot?.pushedAt || '').localeCompare(a.snapshot?.pushedAt || '')).slice(0, MAX_ITEMS);
// Applies the same validators, exclusion, order and cap to saved and live data.
function normalize(data) {
  const hidden = new Set(GITHUB_EXCLUDE.map((n) => n.toLowerCase()));
  const featured = (Array.isArray(data.featured) ? data.featured : [])
    .filter((f) => f && typeof f.name === 'string' && /^[\w.-]+$/.test(f.name) && !hidden.has(f.name.toLowerCase()));
  const activity = (Array.isArray(data.activity) ? data.activity : [])
    .filter((a) => isActivity(a) && a.repo.split('/')[0].toLowerCase() !== GITHUB_USER.toLowerCase() && !hidden.has(a.repo.split('/')[1].toLowerCase()));
  return { featured: sortCards(featured), activity: sortActivity(activity) };
}
const time = (iso) => (typeof iso === 'string' ? Date.parse(iso) : NaN);
export async function initGithub() {
  if (!$('proj-grid')) return;
  let featured = [];
  let activity = [];
  // stamp: time of the data in use (ISO); shown: the date the label displays.
  let stamp = '';
  let shown = '';
  let signature = '';
  try {
    const res = await fetch('/data/projects.json');
    if (res.ok) {
      const data = await res.json();
      ({ featured, activity } = normalize(data));
      const retrieved = featured.map((f) => f.snapshot?.retrieved).filter(Boolean).sort().pop();
      if (time(data.updated) > 0) { stamp = data.updated; shown = data.updated; }
      else if (retrieved) { stamp = `${retrieved}T23:59:59Z`; shown = retrieved; }
    }
  } catch (e) { /* treated as no featured projects */ }
  const track = $('proj-grid');
  const cPrev = $('proj-prev');
  const cNext = $('proj-next');
  const wrap = $('pr-wrap');
  const list = $('pr-list');
  const pager = $('pr-pager');
  const pPrev = $('pr-prev');
  const pNext = $('pr-next');
  const counter = $('pr-counter');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const PAGE = 10;
  const pageCount = () => Math.max(1, Math.ceil(activity.length / PAGE));
  let page = 0;
  // Projects carousel: arrows appear only when more cards exist than fit, and the one at the end is disabled.
  const updateCarousel = () => {
    if (!track || !cPrev || !cNext) return;
    const scrollable = track.scrollWidth - track.clientWidth > 1;
    cPrev.hidden = cNext.hidden = !scrollable;
    if (!scrollable) return;
    const atStart = track.scrollLeft <= 1;
    const atEnd = track.scrollLeft >= track.scrollWidth - track.clientWidth - 1;
    cPrev.disabled = atStart;
    cPrev.setAttribute('aria-disabled', String(atStart));
    cNext.disabled = atEnd;
    cNext.setAttribute('aria-disabled', String(atEnd));
  };
  const scrollCards = (dir) => {
    if (track) track.scrollBy({ left: dir * track.clientWidth, behavior: reduce.matches ? 'auto' : 'smooth' });
  };

  // Activity pager: ten entries per page; the previous ten are replaced, not accumulated; the counter is announced.
  const renderPage = (dir) => {
    if (!list) return;
    const start = page * PAGE;
    const slice = activity.slice(start, start + PAGE);
    // Every entry stays in the page; entries outside the current page are hidden on screen and shown again when printing.
    list.replaceChildren(...activity.map((a, i) => { const li = activityItem(a); li.hidden = i < start || i >= start + PAGE; return li; }));
    if (counter) counter.textContent = activity.length
      ? t('pr.counter', { from: start + 1, to: start + slice.length, total: activity.length })
      : '';
    if (pPrev) { pPrev.disabled = page === 0; pPrev.setAttribute('aria-disabled', String(page === 0)); }
    if (pNext) { pNext.disabled = page >= pageCount() - 1; pNext.setAttribute('aria-disabled', String(page >= pageCount() - 1)); }
    if (dir && !reduce.matches) {
      list.classList.remove('is-paging-next', 'is-paging-prev');
      void list.offsetWidth; // restart the slide animation
      list.classList.add(dir > 0 ? 'is-paging-next' : 'is-paging-prev');
    }
  };

  // force: rebuild even when the data is unchanged (language change). A data update keeps the card scroll position and the page.
  const render = (force = true) => {
    const next = JSON.stringify([featured, activity]);
    const changed = force || next !== signature;
    signature = next;
    const label = $('gh-updated');
    if (label) { label.hidden = !shown; label.textContent = shown ? t('gh.updated', { date: formatDate(shown) }) : ''; }
    if (!changed) return;
    const left = track.scrollLeft;
    // A data update must not move keyboard focus: remember the focused link (card or list entry) and focus its twin afterwards.
    const active = document.activeElement;
    const focusHref = !force && active?.tagName === 'A' && (track.contains(active) || list?.contains(active)) ? { href: active.href, inList: !!list?.contains(active) } : null;
    $('proj-status').textContent = featured.length ? '' : t('proj.empty');
    track.replaceChildren(...featured.map(projectCard));
    track.scrollLeft = left;
    // Recent activity: the five most recently pushed repositories.
    const recent = featured.filter((f) => f.snapshot?.pushedAt).slice(0, 5);
    $('act-intro').textContent = t('act.intro');
    $('act-list').replaceChildren(...recent.map((f) => node('li', {},
      node('a', { href: repoUrl(f.name), target: '_blank', rel: 'noopener', textContent: f.fork ? `${f.name} (${t('proj.fork')})` : f.name }),
      node('span', { className: 'meta', textContent: t('proj.updated', { date: formatDate(f.snapshot.pushedAt) }) }))));
    if (wrap) {
      wrap.hidden = !activity.length;
      $('pr-intro').textContent = t('pr.intro');
      if (pager) pager.hidden = activity.length <= PAGE;
      list.classList.toggle('is-full', activity.length > PAGE);
      page = Math.min(page, pageCount() - 1);
      // The counter is a polite live region for paging; a data update must stay silent, so it is switched off while its text changes.
      if (!force && counter) { counter.setAttribute('aria-live', 'off'); setTimeout(() => counter.setAttribute('aria-live', 'polite'), 300); }
      renderPage(0);
    }
    if (focusHref) {
      const again = [...(focusHref.inList ? list : track).querySelectorAll('a')].find((a) => a.href === focusHref.href && !a.closest('[hidden]'));
      if (again) again.focus({ preventScroll: true });
    }
    // A focused pager arrow that became disabled hands its focus to the other arrow instead of dropping it.
    if (!force && document.activeElement === document.body) {
      if (active === pNext && pNext?.disabled && pPrev && !pPrev.disabled) pPrev.focus({ preventScroll: true });
      else if (active === pPrev && pPrev?.disabled && pNext && !pNext.disabled) pNext.focus({ preventScroll: true });
    }
    requestAnimationFrame(updateCarousel);
  };
  if (cPrev) cPrev.addEventListener('click', () => scrollCards(-1));
  if (cNext) cNext.addEventListener('click', () => scrollCards(1));
  if (track) track.addEventListener('scroll', updateCarousel, { passive: true });
  if ('ResizeObserver' in window && track) new ResizeObserver(updateCarousel).observe(track);
  addEventListener('resize', updateCarousel);
  if (pPrev) pPrev.addEventListener('click', () => { if (page > 0) { page -= 1; renderPage(-1); } });
  if (pNext) pNext.addEventListener('click', () => { if (page < pageCount() - 1) { page += 1; renderPage(1); } });

  render();
  document.addEventListener('languagechange', () => render(true));
  // One live request, made once when the section approaches the viewport (or after load when IntersectionObserver is missing).
  // Accepted only when well-formed and newer than the data in use. Older than GITHUB_STALE_DAYS: applied, but without the label.
  const loadLive = async () => {
    try {
      const res = await fetch(GITHUB_LIVE_URL, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
      if (!res.ok) return;
      const data = await res.json();
      if (!data || !Array.isArray(data.featured) || !data.featured.length || !Array.isArray(data.activity)) return;
      const when = time(data.updated);
      if (!(when > 0) || (stamp && !(when > time(stamp)))) return;
      ({ featured, activity } = normalize(data));
      stamp = data.updated;
      shown = Date.now() - when > GITHUB_STALE_DAYS * 86400000 ? '' : data.updated;
      render(false);
    } catch (e) { /* the saved data stays */ }
  };
  const section = $('projects');
  if (section && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      loadLive();
    }, { rootMargin: '600px 0px' });
    io.observe(section);
  } else if (document.readyState === 'complete') {
    setTimeout(loadLive, 0);
  } else {
    addEventListener('load', () => setTimeout(loadLive, 0), { once: true });
  }
}
