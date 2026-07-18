/* ===================================================================
   LOGBOOK — app.js
   State, storage, rendering, event wiring.
   =================================================================== */

/* ---------- Storage ---------- */

const LS_LIBRARY = 'logbook_library_v1';
const LS_SETTINGS = 'logbook_settings_v1';

function loadLibrary() {
  try { return JSON.parse(localStorage.getItem(LS_LIBRARY)) || []; }
  catch { return []; }
}
function saveLibrary() { localStorage.setItem(LS_LIBRARY, JSON.stringify(state.library)); }
function loadSettings() {
  try { return JSON.parse(localStorage.getItem(LS_SETTINGS)) || {}; }
  catch { return {}; }
}
function saveSettings() { localStorage.setItem(LS_SETTINGS, JSON.stringify(state.settings)); }

/* ---------- State ---------- */

const state = {
  library: loadLibrary(),
  settings: loadSettings(),
  currentPanel: 'films',
  panelState: {
    movie: { statusFilter: 'all', tagFilter: null, sort: 'added_desc', favoriteOnly: false },
    tv: { statusFilter: 'all', tagFilter: null, sort: 'added_desc', favoriteOnly: false },
  },
  lastSearchResults: [],
};

function entryKey(tmdbId, mediaType) { return `${mediaType}_${tmdbId}`; }
function findEntry(key) { return state.library.find(e => e.key === key); }

const STATUS_OPTIONS = {
  movie: [['all', 'ALL'], ['watchlist', 'WATCHLIST'], ['watched', 'WATCHED']],
  tv: [['all', 'ALL'], ['watchlist', 'WATCHLIST'], ['in_progress', 'IN PROGRESS'], ['watched', 'WATCHED']],
};

const SORT_OPTIONS = [
  ['added_desc', 'Recently added'],
  ['rating_desc', 'Highest rated'],
  ['rating_asc', 'Lowest rated'],
  ['title_asc', 'Title A–Z'],
  ['year_desc', 'Newest release'],
];

/* ---------- Nav ---------- */

document.querySelectorAll('.nav-btn').forEach(btn => {
  btn.addEventListener('click', () => setPanel(btn.dataset.panel));
});

function setPanel(name) {
  state.currentPanel = name;
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.panel === name));
  document.querySelectorAll('.panel').forEach(p => p.classList.toggle('active', p.id === `panel-${name}`));
  if (name === 'films') renderLibraryPanel('movie');
  if (name === 'shows') renderLibraryPanel('tv');
  if (name === 'stats') renderStats();
}

/* ---------- Library panels (Films / Shows share this logic) ---------- */

function gridElId(mediaType) { return mediaType === 'movie' ? 'films-grid' : 'shows-grid'; }
function filterBarElId(mediaType) { return mediaType === 'movie' ? 'films-filter-bar' : 'shows-filter-bar'; }

function uniqueTagsFor(mediaType) {
  const map = new Map();
  state.library.filter(e => e.media_type === mediaType).forEach(e => {
    (e.tags || []).forEach(t => map.set(t.name + '|' + t.type, t));
  });
  return [...map.values()];
}

function renderFilterBar(mediaType) {
  const el = document.getElementById(filterBarElId(mediaType));
  const ps = state.panelState[mediaType];
  el.innerHTML = '';

  STATUS_OPTIONS[mediaType].forEach(([val, label]) => {
    const chip = document.createElement('div');
    chip.className = 'filter-chip' + (ps.statusFilter === val ? ' active' : '');
    chip.textContent = label;
    chip.addEventListener('click', () => { ps.statusFilter = val; renderLibraryPanel(mediaType); });
    el.appendChild(chip);
  });

  const favChip = document.createElement('div');
  favChip.className = 'filter-chip' + (ps.favoriteOnly ? ' active' : '');
  favChip.textContent = '★ FAVORITES';
  favChip.addEventListener('click', () => { ps.favoriteOnly = !ps.favoriteOnly; renderLibraryPanel(mediaType); });
  el.appendChild(favChip);

  const sortSel = document.createElement('select');
  sortSel.className = 'sort-select';
  SORT_OPTIONS.forEach(([val, label]) => {
    const opt = document.createElement('option');
    opt.value = val; opt.textContent = label;
    if (ps.sort === val) opt.selected = true;
    sortSel.appendChild(opt);
  });
  sortSel.addEventListener('change', () => { ps.sort = sortSel.value; renderLibraryPanel(mediaType); });
  el.appendChild(sortSel);

  uniqueTagsFor(mediaType).forEach(t => {
    const chip = document.createElement('div');
    chip.className = `tag-filter-chip type-${t.type}` + (ps.tagFilter === t.name ? ' active' : '');
    chip.textContent = t.name;
    chip.style.color = `var(--tag-${t.type}-text)`;
    chip.style.borderColor = `var(--tag-${t.type})`;
    chip.addEventListener('click', () => {
      ps.tagFilter = ps.tagFilter === t.name ? null : t.name;
      renderLibraryPanel(mediaType);
    });
    el.appendChild(chip);
  });
}

function renderLibraryPanel(mediaType) {
  renderFilterBar(mediaType);
  const ps = state.panelState[mediaType];
  const grid = document.getElementById(gridElId(mediaType));

  let items = state.library.filter(e => e.media_type === mediaType);
  if (ps.statusFilter !== 'all') items = items.filter(e => e.status === ps.statusFilter);
  if (ps.tagFilter) items = items.filter(e => (e.tags || []).some(t => t.name === ps.tagFilter));
  if (ps.favoriteOnly) items = items.filter(e => e.is_favorite);

  items = [...items].sort((a, b) => {
    if (ps.sort === 'added_desc') return b.dateAdded - a.dateAdded;
    if (ps.sort === 'rating_desc') return (b.rating || 0) - (a.rating || 0);
    if (ps.sort === 'rating_asc') return (a.rating ?? 99) - (b.rating ?? 99);
    if (ps.sort === 'title_asc') return a.title.localeCompare(b.title);
    if (ps.sort === 'year_desc') return (b.release_date || '').localeCompare(a.release_date || '');
    return 0;
  });

  if (!items.length) {
    grid.innerHTML = `<div class="empty-state"><div class="ring-accent"><div class="ring-accent-inner"></div></div><span class="big">Nothing here yet</span>${mediaType === 'movie' ? 'Search for a film and add it.' : 'Search for a show and add it.'}</div>`;
    return;
  }

  grid.innerHTML = '';
  let rank = 0;
  items.forEach(e => {
    let displayRank = null;
    if (ps.sort === 'rating_desc' && e.rating) {
      rank += 1;
      displayRank = rank;
    }
    grid.appendChild(buildLibraryCard(e, displayRank));
  });
}

function buildLibraryCard(e, rank) {
  const year = formatYear(e.release_date);
  const card = document.createElement('div');
  card.className = 'card';
  const visibleTags = (e.tags || []).slice(0, 2);
  const extraCount = (e.tags || []).length - visibleTags.length;

  card.innerHTML = `
    <div class="poster">
      ${e.poster_path ? `<img src="${TMDB_IMG}${e.poster_path}" alt="${escapeHtml(e.title)}">` : `<div class="no-poster">${escapeHtml(e.title)}</div>`}
      ${e.rating ? `<div class="badge rating">${e.rating}/10</div>` : ''}
      ${e.status ? `<div class="badge status ${e.status}">${e.status.replace('_', ' ')}</div>` : ''}
      ${e.is_favorite ? `<div class="badge star"><svg viewBox="0 0 24 24" width="11" height="11" fill="currentColor"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87L18.18 21 12 17.27 5.82 21 7 14.14 2 9.27l6.91-1.01L12 2z"/></svg></div>` : ''}
      ${rank ? `<div class="badge rank">#${rank}</div>` : ''}
    </div>
    <div class="meta">
      <div class="title">${escapeHtml(e.title)}</div>
      <div class="year">${year}</div>
      ${visibleTags.length ? `<div class="tag-row">${visibleTags.map(t => `<span class="mini-tag type-${t.type}">${escapeHtml(t.name)}</span>`).join('')}${extraCount > 0 ? `<span class="mini-tag" style="border-color:var(--border); color:var(--text-faint);">+${extraCount}</span>` : ''}</div>` : ''}
    </div>
  `;
  card.addEventListener('click', () => openEntrySheet(e.key));
  return card;
}

/* ---------- Search panel ---------- */

const searchInput = document.getElementById('search-input');
const searchGoBtn = document.getElementById('search-go');
const searchGrid = document.getElementById('search-grid');

searchGoBtn.addEventListener('click', runSearch);
searchInput.addEventListener('keydown', e => { if (e.key === 'Enter') runSearch(); });

let searchDebounceTimer = null;
let searchRequestId = 0;
searchInput.addEventListener('input', () => {
  clearTimeout(searchDebounceTimer);
  if (!searchInput.value.trim()) { searchGrid.innerHTML = ''; return; }
  searchDebounceTimer = setTimeout(runSearch, 450);
});

async function runSearch() {
  const q = searchInput.value.trim();
  if (!q) return;
  const myRequestId = ++searchRequestId;
  if (!state.settings.apiKey) {
    searchGrid.innerHTML = `<div class="empty-state"><div class="ring-accent"><div class="ring-accent-inner"></div></div><span class="big">No API key yet</span>Tap the gear icon on the Films tab and paste in your TMDB key first.</div>`;
    return;
  }
  searchGrid.innerHTML = `<div class="loading-line" style="grid-column:1/-1;">searching...</div>`;
  try {
    const results = await tmdbSearch(q, state.settings.apiKey);
    if (myRequestId !== searchRequestId) return; // a newer search superseded this one
    state.lastSearchResults = results;
    renderSearchResults(results);
  } catch (err) {
    if (myRequestId !== searchRequestId) return;
    searchGrid.innerHTML = `<div class="empty-state"><div class="ring-accent"><div class="ring-accent-inner"></div></div><span class="big">Search failed</span>Check that your API key is correct in settings.</div>`;
  }
}

function renderSearchResults(results) {
  if (!results.length) {
    searchGrid.innerHTML = `<div class="empty-state"><div class="ring-accent"><div class="ring-accent-inner"></div></div><span class="big">Nothing found</span>Try a different title.</div>`;
    return;
  }
  searchGrid.innerHTML = '';
  results.forEach(r => {
    const title = r.title || r.name || 'Untitled';
    const date = r.release_date || r.first_air_date || '';
    const key = entryKey(r.id, r.media_type);
    const inLibrary = !!findEntry(key);

    const card = document.createElement('div');
    card.className = 'card';
    card.innerHTML = `
      <div class="poster">
        ${r.poster_path ? `<img src="${TMDB_IMG}${r.poster_path}" alt="${escapeHtml(title)}">` : `<div class="no-poster">${escapeHtml(title)}</div>`}
        <button class="add-btn ${inLibrary ? 'added' : ''}">${inLibrary ? '✓' : '+'}</button>
      </div>
      <div class="meta">
        <div class="title">${escapeHtml(title)}</div>
        <div class="year">${formatYear(date)}</div>
      </div>
    `;
    const addBtn = card.querySelector('.add-btn');
    addBtn.addEventListener('click', async (ev) => {
      ev.stopPropagation();
      if (findEntry(key)) { openEntrySheet(key); return; }
      addBtn.textContent = '…';
      try {
        await addToLibraryFromSearchResult(r);
        addBtn.classList.add('added');
        addBtn.textContent = '✓';
      } catch (err) {
        addBtn.textContent = '+';
        alert('Could not add that title, check your API key in settings.');
      }
    });
    card.addEventListener('click', async () => {
      if (findEntry(key)) { openEntrySheet(key); return; }
      addBtn.textContent = '…';
      try {
        await addToLibraryFromSearchResult(r);
        addBtn.classList.add('added');
        addBtn.textContent = '✓';
        openEntrySheet(key);
      } catch (err) {
        addBtn.textContent = '+';
        alert('Could not add that title, check your API key in settings.');
      }
    });
    searchGrid.appendChild(card);
  });
}

async function addToLibraryFromSearchResult(r) {
  const details = await tmdbGetDetails(r.id, r.media_type, state.settings.apiKey);
  const key = entryKey(details.tmdb_id, details.media_type);
  const entry = {
    key,
    tmdb_id: details.tmdb_id,
    media_type: details.media_type,
    title: details.title,
    poster_path: details.poster_path,
    release_date: details.release_date,
    overview: details.overview,
    runtime_minutes: details.runtime_minutes,
    episode_runtime_minutes: details.episode_runtime_minutes,
    total_episodes: details.total_episodes,
    episodes_watched: 0,
    status: '',
    rating: null,
    watch_count: 0,
    tags: tagsFromDetails(details.genre_names, details.cast_names),
    notes: '',
    is_favorite: false,
    dateAdded: Date.now(),
  };
  state.library.unshift(entry);
  saveLibrary();
  return entry;
}

/* ---------- Entry sheet ---------- */

const entryOverlay = document.getElementById('entry-overlay');
const entryContent = document.getElementById('entry-content');
document.getElementById('entry-close').addEventListener('click', closeEntrySheet);
entryOverlay.addEventListener('click', e => { if (e.target === entryOverlay) closeEntrySheet(); });

function openEntrySheet(key) {
  const entry = findEntry(key);
  if (!entry) return;
  renderEntrySheet(entry);
  entryOverlay.classList.add('open');
}
function closeEntrySheet() { entryOverlay.classList.remove('open'); }

function renderEntrySheet(entry) {
  const isTv = entry.media_type === 'tv';
  const year = formatYear(entry.release_date);

  entryContent.innerHTML = `
    <div class="sheet-header">
      <div class="poster-wrap-sheet">
        ${entry.poster_path ? `<img src="${TMDB_IMG}${entry.poster_path}" alt="">` : `<div class="no-poster">no poster</div>`}
        <button class="star-btn ${entry.is_favorite ? 'active' : ''}" id="favorite-toggle" title="Favorite">
          <svg viewBox="0 0 24 24"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87L18.18 21 12 17.27 5.82 21 7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>
        </button>
      </div>
      <div>
        <h2>${escapeHtml(entry.title)}</h2>
        <div class="sub">${isTv ? 'TV Series' : 'Film'} · ${year}</div>
        ${entry.overview ? `<div class="overview">${escapeHtml(entry.overview.slice(0, 200))}${entry.overview.length > 200 ? '…' : ''}</div>` : ''}
      </div>
    </div>

    <div class="field-block">
      <label class="field-label">Your rating</label>
      <div class="dial-row">
        <svg id="rating-dial" class="dial-svg" width="110" height="110" viewBox="0 0 120 120"></svg>
        <div>
          <div class="dial-readout"><span id="dial-value">${entry.rating || '—'}</span><span class="of10">/10</span></div>
          <button class="dial-clear" id="dial-clear">clear</button>
        </div>
      </div>
      <input type="range" id="rating-slider" class="rating-slider" min="0" max="10" step="1" value="${entry.rating || 0}">
    </div>

    <div class="field-block">
      <label class="field-label">Watch count</label>
      <div class="watchcount-row">
        <button class="stepper-btn" id="wc-minus">−</button>
        <span class="watchcount-value" id="wc-value">${entry.watch_count}</span>
        <button class="stepper-btn" id="wc-plus">+</button>
      </div>
    </div>

    <div class="field-block">
      <label class="field-label">Favorite</label>
      <button class="favorite-pill ${entry.is_favorite ? 'active' : ''}" id="favorite-toggle-labeled">
        <svg viewBox="0 0 24 24"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87L18.18 21 12 17.27 5.82 21 7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>
        <span id="favorite-toggle-label">${entry.is_favorite ? 'Favorited' : 'Add to favorites'}</span>
      </button>
    </div>

    <div class="field-block">
      <label class="field-label">Status</label>
      <div class="status-row" id="status-row">
        ${STATUS_OPTIONS[entry.media_type].filter(([v]) => v !== 'all').map(([val, label]) =>
          `<div class="status-pill ${entry.status === val ? 'active-' + val : ''}" data-status="${val}">${label}</div>`
        ).join('')}
      </div>
    </div>

    ${isTv ? `
    <div class="field-block">
      <label class="field-label">Episodes watched</label>
      <div class="episode-row">
        <input type="number" id="episodes-input" min="0" value="${entry.episodes_watched || 0}">
        <span class="of-total">of ${entry.total_episodes || '?'}</span>
        <button class="stepper-btn" id="episode-plus-one" title="Log one more episode">+1</button>
      </div>
      <div id="episode-nudge-slot"></div>
    </div>` : ''}

    <div class="field-block">
      <label class="field-label">Tags</label>
      <div class="tag-input-row" id="tag-input-row">
        <input type="text" id="new-tag-input" placeholder="add a custom tag, press enter">
      </div>
    </div>

    <div class="field-block">
      <label class="field-label">Notes</label>
      <textarea class="notes" id="notes-input" placeholder="Anything you want to remember...">${escapeHtml(entry.notes || '')}</textarea>
    </div>

    <div class="sheet-footer">
      <button class="remove-link" id="remove-entry">Remove</button>
      <button class="save-btn" id="save-entry">Save</button>
    </div>
  `;

  // ----- local editable state -----
  let currentRating = entry.rating || 0;
  let currentWatchCount = entry.watch_count || 0;
  let currentStatus = entry.status;
  let currentEpisodes = entry.episodes_watched || 0;
  let currentTags = [...(entry.tags || [])];
  let currentFavorite = !!entry.is_favorite;

  // favorite toggle - two controls (poster corner star + labeled pill), kept in sync
  const favoriteBtn = document.getElementById('favorite-toggle');
  const favoriteLabeledBtn = document.getElementById('favorite-toggle-labeled');
  const favoriteLabelEl = document.getElementById('favorite-toggle-label');
  function setFavorite(v) {
    currentFavorite = v;
    favoriteBtn.classList.toggle('active', v);
    favoriteLabeledBtn.classList.toggle('active', v);
    favoriteLabelEl.textContent = v ? 'Favorited' : 'Add to favorites';
  }
  favoriteBtn.addEventListener('click', () => setFavorite(!currentFavorite));
  favoriteLabeledBtn.addEventListener('click', () => setFavorite(!currentFavorite));

  // rating: slider is the primary input (big, drag-friendly), dial is a synced visual readout
  // that's also tappable for people who prefer it, both stay in sync through setRating.
  const dialSvg = document.getElementById('rating-dial');
  const ratingSlider = document.getElementById('rating-slider');
  const dialValueEl = document.getElementById('dial-value');

  function setRating(v) {
    currentRating = v;
    dialValueEl.textContent = v || '—';
    ratingSlider.value = v;
    mountDial(dialSvg, v, setRating);
  }
  mountDial(dialSvg, currentRating, setRating);
  ratingSlider.addEventListener('input', () => setRating(parseInt(ratingSlider.value, 10)));
  document.getElementById('dial-clear').addEventListener('click', () => setRating(0));

  // watch count
  const wcValueEl = document.getElementById('wc-value');
  document.getElementById('wc-minus').addEventListener('click', () => {
    currentWatchCount = Math.max(0, currentWatchCount - 1);
    wcValueEl.textContent = currentWatchCount;
  });
  document.getElementById('wc-plus').addEventListener('click', () => {
    currentWatchCount += 1;
    wcValueEl.textContent = currentWatchCount;
    if (currentStatus !== 'watched') setStatus('watched');
  });

  // status pills
  const statusRow = document.getElementById('status-row');
  function setStatus(val) {
    currentStatus = val;
    statusRow.querySelectorAll('.status-pill').forEach(p => {
      p.classList.remove('active-watchlist', 'active-in_progress', 'active-watched');
      if (p.dataset.status === val) p.classList.add('active-' + val);
    });
  }
  statusRow.querySelectorAll('.status-pill').forEach(pill => {
    pill.addEventListener('click', () => setStatus(pill.dataset.status));
  });

  // episodes (tv only)
  if (isTv) {
    const episodesInput = document.getElementById('episodes-input');
    const plusOneBtn = document.getElementById('episode-plus-one');
    const nudgeSlot = document.getElementById('episode-nudge-slot');
    function refreshNudge() {
      nudgeSlot.innerHTML = '';
      const total = entry.total_episodes;
      if (total && currentEpisodes >= total && currentStatus !== 'watched') {
        const nudge = document.createElement('div');
        nudge.className = 'episode-nudge';
        nudge.innerHTML = `<span>All ${total} episodes logged</span><button>Mark watched</button>`;
        nudge.querySelector('button').addEventListener('click', () => {
          setStatus('watched');
          if (currentWatchCount === 0) { currentWatchCount = 1; wcValueEl.textContent = currentWatchCount; }
          refreshNudge();
        });
        nudgeSlot.appendChild(nudge);
      }
    }
    function applyEpisodeCount(n) {
      currentEpisodes = Math.max(0, n);
      episodesInput.value = currentEpisodes;
      if (currentEpisodes > 0 && (currentStatus === '' || currentStatus === 'watchlist')) {
        setStatus('in_progress');
      }
      refreshNudge();
    }
    episodesInput.addEventListener('input', () => {
      applyEpisodeCount(parseInt(episodesInput.value || '0', 10));
    });
    plusOneBtn.addEventListener('click', () => applyEpisodeCount(currentEpisodes + 1));
    refreshNudge();
  }

  // tags
  const tagInputRow = document.getElementById('tag-input-row');
  const newTagInput = document.getElementById('new-tag-input');
  function refreshTagPills() {
    tagInputRow.querySelectorAll('.tag-pill').forEach(p => p.remove());
    currentTags.forEach(t => {
      const pill = document.createElement('span');
      pill.className = `tag-pill type-${t.type}`;
      pill.innerHTML = `${escapeHtml(t.name)}<button>&times;</button>`;
      pill.querySelector('button').addEventListener('click', () => {
        currentTags = currentTags.filter(x => !(x.name === t.name && x.type === t.type));
        refreshTagPills();
      });
      tagInputRow.insertBefore(pill, newTagInput);
    });
  }
  refreshTagPills();
  newTagInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && newTagInput.value.trim()) {
      e.preventDefault();
      const name = newTagInput.value.trim().toLowerCase();
      if (!currentTags.some(t => t.name === name && t.type === 'custom')) {
        currentTags.push(makeTag(name, 'custom'));
      }
      newTagInput.value = '';
      refreshTagPills();
    }
  });

  // save
  document.getElementById('save-entry').addEventListener('click', () => {
    const notes = document.getElementById('notes-input').value;
    entry.rating = currentRating || null;
    entry.watch_count = currentWatchCount;
    entry.status = currentStatus;
    entry.tags = currentTags;
    entry.notes = notes;
    entry.is_favorite = currentFavorite;
    if (isTv) entry.episodes_watched = currentEpisodes;
    saveLibrary();
    closeEntrySheet();
    if (state.currentPanel === 'films' || state.currentPanel === 'shows') renderLibraryPanel(entry.media_type);
    if (state.currentPanel === 'search') renderSearchResults(state.lastSearchResults);
    if (state.currentPanel === 'stats') renderStats();
  });

  // remove
  document.getElementById('remove-entry').addEventListener('click', () => {
    state.library = state.library.filter(e => e.key !== entry.key);
    saveLibrary();
    closeEntrySheet();
    if (state.currentPanel === 'films' || state.currentPanel === 'shows') renderLibraryPanel(entry.media_type);
    if (state.currentPanel === 'search') renderSearchResults(state.lastSearchResults);
  });
}

/* ---------- Rating dial (SVG) ---------- */

function mountDial(svg, current, onChange) {
  svg.innerHTML = '';
  const ns = 'http://www.w3.org/2000/svg';
  const cx = 60, cy = 60, r = 48, start = -220, end = 40, ticks = 10;

  const base = document.createElementNS(ns, 'circle');
  base.setAttribute('cx', cx); base.setAttribute('cy', cy); base.setAttribute('r', r - 12);
  base.setAttribute('fill', '#0d0e10'); base.setAttribute('stroke', '#24272c');
  svg.appendChild(base);

  for (let i = 1; i <= ticks; i++) {
    const angle = start + ((end - start) * (i - 1)) / (ticks - 1);
    const rad = (angle * Math.PI) / 180;
    const x1 = cx + Math.cos(rad) * (r - 4), y1 = cy + Math.sin(rad) * (r - 4);
    const x2 = cx + Math.cos(rad) * r, y2 = cy + Math.sin(rad) * r;
    const line = document.createElementNS(ns, 'line');
    line.setAttribute('x1', x1); line.setAttribute('y1', y1);
    line.setAttribute('x2', x2); line.setAttribute('y2', y2);
    line.classList.add('tick');
    if (i <= current) line.classList.add('filled');
    if (i === current) line.classList.add('current');
    line.addEventListener('click', () => {
      onChange(i);
      svg.querySelectorAll('.tick').forEach((t, idx) => {
        const n = idx + 1;
        t.classList.toggle('filled', n <= i);
        t.classList.toggle('current', n === i);
      });
    });
    svg.appendChild(line);
  }

  const dot = document.createElementNS(ns, 'circle');
  dot.setAttribute('cx', cx); dot.setAttribute('cy', cy); dot.setAttribute('r', 2.5);
  dot.setAttribute('fill', '#e88a5c');
  svg.appendChild(dot);
}

/* ---------- Stats panel ---------- */

function computeStats() {
  const movies = state.library.filter(e => e.media_type === 'movie');
  const shows = state.library.filter(e => e.media_type === 'tv');

  const filmsWatched = movies.filter(e => e.status === 'watched').length;
  const showsWatched = shows.filter(e => e.status === 'watched').length;

  let totalMinutes = 0;
  movies.forEach(e => {
    if (e.status === 'watched' && e.runtime_minutes) {
      totalMinutes += e.runtime_minutes * Math.max(e.watch_count || 0, 1);
    }
  });
  shows.forEach(e => {
    if (e.episode_runtime_minutes && e.episodes_watched) {
      totalMinutes += e.episode_runtime_minutes * e.episodes_watched;
    }
  });

  const watchlistCount = state.library.filter(e => e.status === 'watchlist').length;
  const inProgressCount = shows.filter(e => e.status === 'in_progress').length;
  const ratedItems = state.library.filter(e => e.rating);
  const avgRating = ratedItems.length
    ? (ratedItems.reduce((sum, e) => sum + e.rating, 0) / ratedItems.length).toFixed(1)
    : '—';

  return { filmsWatched, showsWatched, totalMinutes, watchlistCount, inProgressCount, avgRating, totalEntries: state.library.length };
}

// Top genres/actors and a monthly trend. Based on entries you've actually engaged with
// (watched, or in-progress shows), not pure watchlist items you haven't started yet.
function computeRichStats() {
  const engaged = state.library.filter(e => e.status === 'watched' || e.status === 'in_progress');

  const genreCounts = new Map();
  const actorCounts = new Map();
  engaged.forEach(e => {
    (e.tags || []).forEach(t => {
      if (t.type === 'genre') genreCounts.set(t.name, (genreCounts.get(t.name) || 0) + 1);
      if (t.type === 'actor') actorCounts.set(t.name, (actorCounts.get(t.name) || 0) + 1);
    });
  });
  const topGenres = [...genreCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const topActors = [...actorCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);

  // Monthly trend, last 6 months. Uses dateAdded as a proxy for "when watched" -
  // exact for imports (carries TV Time's real history), approximate for anything
  // added and watched later in the app itself.
  const now = new Date();
  const months = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push({ key: `${d.getFullYear()}-${d.getMonth()}`, label: d.toLocaleString('en-US', { month: 'short' }), minutes: 0 });
  }
  const monthIndex = new Map(months.map((m, idx) => [m.key, idx]));
  function addMinutes(dateAdded, minutes) {
    const d = new Date(dateAdded);
    const key = `${d.getFullYear()}-${d.getMonth()}`;
    if (monthIndex.has(key)) months[monthIndex.get(key)].minutes += minutes;
  }
  state.library.forEach(e => {
    if (e.media_type === 'movie' && e.status === 'watched' && e.runtime_minutes) {
      addMinutes(e.dateAdded, e.runtime_minutes * Math.max(e.watch_count || 0, 1));
    }
    if (e.media_type === 'tv' && e.episode_runtime_minutes && e.episodes_watched) {
      addMinutes(e.dateAdded, e.episode_runtime_minutes * e.episodes_watched);
    }
  });

  return { topGenres, topActors, months };
}

function renderStats() {
  const s = computeStats();
  const hours = formatHours(s.totalMinutes);
  const daysEq = formatDaysEquivalent(s.totalMinutes);

  const cluster = document.getElementById('subdial-cluster');
  const rings = [
    { num: s.filmsWatched, lbl: 'FILMS', angle: 200 },
    { num: hours, lbl: 'HOURS', angle: 40, sub: daysEq },
    { num: s.showsWatched, lbl: 'SHOWS', angle: 320 },
  ];
  cluster.innerHTML = rings.map(rg => `
    <div class="subdial">
      <div class="ring-outer" style="background:conic-gradient(from ${rg.angle}deg, var(--ember-1), var(--ember-3), var(--ember-5), var(--ember-3), var(--ember-1));">
        <div class="ring-inner">
          <span class="num">${rg.num}</span>
          ${rg.sub ? `<span class="sub-lbl">${rg.sub}</span>` : ''}
        </div>
      </div>
      <div class="lbl">${rg.lbl}</div>
    </div>
  `).join('');

  const extra = document.getElementById('stats-extra');
  extra.innerHTML = `
    <div class="stats-row-line"><span class="lbl">Watchlist</span><span class="val">${s.watchlistCount}</span></div>
    <div class="stats-row-line"><span class="lbl">Currently watching</span><span class="val">${s.inProgressCount}</span></div>
    <div class="stats-row-line"><span class="lbl">Average rating</span><span class="val">${s.avgRating}</span></div>
    <div class="stats-row-line"><span class="lbl">Total logged</span><span class="val">${s.totalEntries}</span></div>
  `;

  const rich = computeRichStats();
  const richEl = document.getElementById('stats-rich');

  function rankListHtml(entries, type) {
    if (!entries.length) return `<div class="rank-empty">Nothing yet, watch a few things and check back.</div>`;
    const max = entries[0][1];
    return entries.map(([name, count]) => `
      <div class="rank-row">
        <span class="rank-name type-${type}">${escapeHtml(name)}</span>
        <div class="rank-bar-track"><div class="rank-bar-fill type-${type}" style="width:${Math.max((count / max) * 100, 8)}%"></div></div>
        <span class="rank-count">${count}</span>
      </div>
    `).join('');
  }

  const maxMinutes = Math.max(...rich.months.map(m => m.minutes), 1);
  const hasTrendData = rich.months.some(m => m.minutes > 0);
  const trendHtml = !hasTrendData
    ? `<div class="rank-empty">Nothing logged in the last 6 months yet.</div>`
    : rich.months.map(m => `
      <div class="trend-bar-col">
        <div class="trend-bar" style="height:${Math.max((m.minutes / maxMinutes) * 100, 3)}%"></div>
        <div class="trend-label">${m.label}</div>
      </div>
    `).join('');

  richEl.innerHTML = `
    <div class="stats-section">
      <div class="stats-section-title">Top genres</div>
      <div class="rank-list">${rankListHtml(rich.topGenres, 'genre')}</div>
    </div>
    <div class="stats-section">
      <div class="stats-section-title">Top actors</div>
      <div class="rank-list">${rankListHtml(rich.topActors, 'actor')}</div>
    </div>
    <div class="stats-section">
      <div class="stats-section-title">Last 6 months</div>
      <div class="trend-chart">${trendHtml}</div>
    </div>
  `;
}

/* ---------- Settings ---------- */

const settingsOverlay = document.getElementById('settings-overlay');
const apiKeyInput = document.getElementById('api-key-input');

document.getElementById('settings-btn-films').addEventListener('click', () => {
  apiKeyInput.value = state.settings.apiKey || '';
  settingsOverlay.classList.add('open');
});
document.getElementById('settings-close').addEventListener('click', () => settingsOverlay.classList.remove('open'));
settingsOverlay.addEventListener('click', e => { if (e.target === settingsOverlay) settingsOverlay.classList.remove('open'); });

document.getElementById('settings-save').addEventListener('click', () => {
  state.settings.apiKey = apiKeyInput.value.trim();
  saveSettings();
  settingsOverlay.classList.remove('open');
});

document.getElementById('export-btn').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(state.library, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `logbook-export-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
});

document.getElementById('import-file').addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const imported = JSON.parse(reader.result);
      if (!Array.isArray(imported)) throw new Error('bad format');
      const existingKeys = new Set(state.library.map(x => x.key));
      let count = 0;
      imported.forEach(item => {
        if (item.key && !existingKeys.has(item.key)) {
          state.library.push(item);
          existingKeys.add(item.key);
          count++;
        }
      });
      saveLibrary();
      renderLibraryPanel('movie');
      renderLibraryPanel('tv');
      alert(`Imported ${count} new entries.`);
    } catch (err) {
      alert('Could not read that file, make sure it is a Logbook export.');
    }
  };
  reader.readAsText(file);
  e.target.value = '';
});

/* ---------- Swipe-to-dismiss for sheets ---------- */

function setupSwipeToDismiss(sheetEl, closeFn) {
  const handle = sheetEl.querySelector('.sheet-handle');
  if (!handle) return;
  let startY = 0, currentY = 0, dragging = false;

  handle.addEventListener('touchstart', (e) => {
    dragging = true;
    startY = e.touches[0].clientY;
    sheetEl.style.transition = 'none';
  }, { passive: true });

  handle.addEventListener('touchmove', (e) => {
    if (!dragging) return;
    currentY = e.touches[0].clientY;
    const delta = Math.max(0, currentY - startY);
    sheetEl.style.transform = `translateY(${delta}px)`;
  }, { passive: true });

  handle.addEventListener('touchend', () => {
    if (!dragging) return;
    dragging = false;
    sheetEl.style.transition = '';
    const delta = Math.max(0, currentY - startY);
    sheetEl.style.transform = '';
    if (delta > 100) closeFn();
  });
}

setupSwipeToDismiss(document.getElementById('entry-sheet'), closeEntrySheet);
setupSwipeToDismiss(document.getElementById('settings-sheet'), () => settingsOverlay.classList.remove('open'));

/* ---------- Init ---------- */

renderLibraryPanel('movie');
