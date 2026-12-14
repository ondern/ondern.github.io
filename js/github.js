import { GITHUB_USER, GITHUB_EXCLUDE, GITHUB_LIVE_URL, MAX_ITEMS, MAX_RELEASES, GITHUB_STALE_DAYS } from './config.js';
import { t } from './i18n.js';
import { formatDate } from './ui.js';

// Pull requests and issues are first drawn from data/projects.json (stored on this site). Then one request to the site's own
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

// Only well-formed entries with github.com links are shown:
// created on or after 2026-01-01, pull requests when open, queued (merge queue), draft, merged or closed, issues when open or closed.
const ACTIVITY_SINCE = '2026-01-01';
const isActivity = (a) => a && (a.type === 'pr' || a.type === 'issue')
  && /^[\w.-]+\/[\w.-]+$/.test(a.repo) && Number.isInteger(a.number) && typeof a.title === 'string'
  && isGithubUrl(a.url) && typeof a.createdAt === 'string' && a.createdAt >= ACTIVITY_SINCE
  && (a.type === 'pr' ? ['open', 'queued', 'draft', 'merged', 'closed'].includes(a.state) : ['open', 'closed'].includes(a.state));

function activityItem(a) {
  const typeLabel = t(a.type === 'pr' ? 'act.type.pr' : 'act.type.issue');
  const stateKey = a.type === 'pr'
    ? ({ open: 'pr.open', queued: 'pr.queued', draft: 'pr.draft', merged: 'pr.merged' }[a.state] || 'issue.closed')
    : (a.state === 'open' ? 'issue.open' : 'issue.closed');
  return node('li', { className: `activity-item type-${a.type}` },
    node('span', { className: `badge badge-${a.type}`, textContent: typeLabel }),
    node('span', { className: `state state-${a.state}`, textContent: t(stateKey) }),
    node('a', { href: a.url, target: '_blank', rel: 'noopener', textContent: a.title }),
    node('span', { className: 'meta', textContent: [`${a.repo}#${a.number}`, a.updatedAt ? t('proj.updated', { date: formatDate(a.updatedAt) }) : null].filter(Boolean).join(' \u00b7 ') }));
}

// Releases whose notes name the owner (built by the Worker from other people's release notes, so every field is checked again here and shown as plain text).
const isRelease = (r) => r && typeof r.repo === 'string' && /^[\w.-]+\/[\w.-]+$/.test(r.repo) && isGithubUrl(r.url) && typeof r.publishedAt === 'string' && r.publishedAt >= ACTIVITY_SINCE
  && typeof r.name === 'string' && r.name.length > 0 && r.name.length <= 100 && (typeof r.excerpt === 'string' ? r.excerpt.length <= 200 : r.excerpt === undefined);

function releaseItem(r) {
  // A break opportunity after the slash, so a long owner/name wraps there and not in the middle of a word.
  const [owner, name] = r.repo.split('/');
  const card = node('article', { className: 'card rel-card' }, node('p', { className: 'meta rel-repo' }, document.createTextNode(owner + '/'), document.createElement('wbr'), document.createTextNode(name)));
  // The repository name is read out by screen readers only after the link text, so each card's link has a distinct name.
  card.append(node('h4', {}, node('a', { href: r.url, target: '_blank', rel: 'noopener' }, document.createTextNode(r.name),
    node('span', { className: 'visually-hidden', textContent: ` (${r.repo})` }))));
  const tags = [r.first === true ? t('rel.first') : null, r.prerelease === true ? t('rel.pre') : null].filter(Boolean);
  if (tags.length) card.append(node('div', { className: 'rel-tags' }, ...tags.map((x) => node('span', { className: 'tag', textContent: x }))));
  if (r.excerpt) card.append(node('p', { className: 'rel-note', textContent: r.excerpt }));
  card.append(node('p', { className: 'meta rel-date', textContent: t('rel.date', { date: formatDate(r.publishedAt) }) }));
  return node('li', {}, card);
}
const sortReleases = (list) => list.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)).slice(0, MAX_RELEASES);

const STATE_RANK = { open: 0, queued: 1, draft: 2, merged: 3, closed: 4 };
// Open first, then queued, draft, merged and closed; newest created first within a group. Then the shared cap.
const sortActivity = (list) => list.sort((a, b) => (STATE_RANK[a.state] - STATE_RANK[b.state]) || b.createdAt.localeCompare(a.createdAt)).slice(0, MAX_ITEMS);
// Applies the same validators, exclusion, order and cap to saved and live data.
function normalize(data) {
  const hidden = new Set(GITHUB_EXCLUDE.map((n) => n.toLowerCase()));
  const activity = (Array.isArray(data.activity) ? data.activity : [])
    .filter((a) => isActivity(a) && a.repo.split('/')[0].toLowerCase() !== GITHUB_USER.toLowerCase() && !hidden.has(a.repo.split('/')[1].toLowerCase()));
  const releases = (Array.isArray(data.releases) ? data.releases : [])
    .filter((r) => isRelease(r) && r.repo.split('/')[0].toLowerCase() !== GITHUB_USER.toLowerCase() && !hidden.has(r.repo.split('/')[1].toLowerCase()));
  return { activity: sortActivity(activity), releases: sortReleases(releases) };
}
const time = (iso) => (typeof iso === 'string' ? Date.parse(iso) : NaN);
export async function initGithub() {
  if (!$('pr-list')) return;
  let activity = [];
  let releases = [];
  // stamp: time of the data in use (ISO); shown: the date the label displays.
  let stamp = '';
  let shown = '';
  let signature = '';
  try {
    const res = await fetch('/data/projects.json');
    if (res.ok) {
      const data = await res.json();
      ({ activity, releases } = normalize(data));
      if (time(data.updated) > 0) { stamp = data.updated; shown = data.updated; }
    }
  } catch (e) { /* treated as no entries */ }
  const wrap = $('pr-wrap');
  const relWrap = $('rel-wrap');
  const relList = $('rel-list');
  const list = $('pr-list');
  const pager = $('pr-pager');
  const pPrev = $('pr-prev');
  const pNext = $('pr-next');
  const counter = $('pr-counter');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const PAGE = 10;
  const pageCount = () => Math.max(1, Math.ceil(activity.length / PAGE));
  let page = 0;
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

  // force: rebuild even when the data is unchanged (language change). A data update keeps the page.
  const render = (force = true) => {
    const next = JSON.stringify([activity, releases]);
    const changed = force || next !== signature;
    signature = next;
    const label = $('gh-updated');
    if (label) { label.hidden = !shown; label.textContent = shown ? t('gh.updated', { date: formatDate(shown) }) : ''; }
    if (!changed) return;
    // A data update must not move keyboard focus: remember the focused link and focus its twin afterwards.
    const active = document.activeElement;
    const box = [list, relList].find((c) => c && c.contains(active));
    const focusHref = !force && active?.tagName === 'A' && box ? { href: active.href, id: box.id } : null;
    if (relWrap && relList) {
      relWrap.hidden = !releases.length;
      relList.replaceChildren(...releases.map(releaseItem));
    }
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
      const again = [...$(focusHref.id).querySelectorAll('a')].find((a) => a.href === focusHref.href && !a.closest('[hidden]'));
      if (again) again.focus({ preventScroll: true });
    }
    // A focused pager arrow that became disabled hands its focus to the other arrow instead of dropping it.
    if (!force && document.activeElement === document.body) {
      if (active === pNext && pNext?.disabled && pPrev && !pPrev.disabled) pPrev.focus({ preventScroll: true });
      else if (active === pPrev && pPrev?.disabled && pNext && !pNext.disabled) pNext.focus({ preventScroll: true });
    }
  };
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
      if (!data || !Array.isArray(data.activity) || !data.activity.length) return;
      const when = time(data.updated);
      if (!(when > 0) || (stamp && !(when > time(stamp)))) return;
      const fresh = normalize(data);
      activity = fresh.activity;
      if (Array.isArray(data.releases)) releases = fresh.releases; // an older feed without releases keeps the saved ones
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
