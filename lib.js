/* ===================================================================
   LOGBOOK — lib.js
   Pure helpers: TMDB API calls, tag generation, formatting.
   No DOM access in this file.
   =================================================================== */

const TMDB_IMG = 'https://image.tmdb.org/t/p/w342';

/* ---------- Mood lookup (rule-based, genre -> mood) ---------- */

const GENRE_TO_MOOD = {
  'action': 'intense',
  'adventure': 'adventurous',
  'animation': 'playful',
  'comedy': 'lighthearted',
  'crime': 'gritty',
  'documentary': 'thought-provoking',
  'drama': 'emotional',
  'family': 'heartwarming',
  'fantasy': 'whimsical',
  'history': 'reflective',
  'horror': 'tense',
  'music': 'uplifting',
  'mystery': 'suspenseful',
  'romance': 'tender',
  'science fiction': 'mind-bending',
  'sci-fi & fantasy': 'mind-bending',
  'tv movie': 'cozy',
  'thriller': 'tense',
  'war': 'harrowing',
  'war & politics': 'tense',
  'western': 'rugged',
  'kids': 'playful',
  'news': 'informative',
  'reality': 'dramatic',
  'soap': 'dramatic',
  'talk': 'conversational',
  'action & adventure': 'intense',
};

function moodsFromGenres(genreNames) {
  const moods = [];
  for (const g of genreNames) {
    const mood = GENRE_TO_MOOD[g.toLowerCase()];
    if (mood && !moods.includes(mood)) moods.push(mood);
    if (moods.length >= 2) break;
  }
  return moods;
}

/* ---------- Tag object builder ---------- */

function makeTag(name, type) {
  return { name, type };
}

function tagsFromDetails(genreNames, castNames) {
  const tags = [];
  genreNames.forEach(g => tags.push(makeTag(g.toLowerCase(), 'genre')));
  castNames.slice(0, 3).forEach(name => tags.push(makeTag(name, 'actor')));
  moodsFromGenres(genreNames).forEach(m => tags.push(makeTag(m, 'mood')));
  return tags;
}

/* ---------- TMDB calls ---------- */

async function tmdbSearch(query, apiKey) {
  const url = `https://api.themoviedb.org/3/search/multi?api_key=${encodeURIComponent(apiKey)}&query=${encodeURIComponent(query)}&include_adult=false`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('TMDB_ERROR');
  const data = await res.json();
  return (data.results || []).filter(r => r.media_type === 'movie' || r.media_type === 'tv');
}

// Fetches full details + credits in one call, returns a normalized shape
// used to build a library entry.
async function tmdbGetDetails(tmdbId, mediaType, apiKey) {
  const url = `https://api.themoviedb.org/3/${mediaType}/${tmdbId}?api_key=${encodeURIComponent(apiKey)}&append_to_response=credits`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('TMDB_ERROR');
  const d = await res.json();

  const genreNames = (d.genres || []).map(g => g.name);
  const castNames = ((d.credits && d.credits.cast) || []).map(c => c.name);

  let runtimeMinutes = null;
  let episodeRuntimeMinutes = null;
  let totalEpisodes = null;

  if (mediaType === 'movie') {
    runtimeMinutes = d.runtime || null;
  } else {
    const ert = d.episode_run_time || [];
    episodeRuntimeMinutes = ert.length ? ert[0] : null;
    totalEpisodes = d.number_of_episodes || null;
  }

  return {
    tmdb_id: d.id,
    media_type: mediaType,
    title: d.title || d.name || 'Untitled',
    poster_path: d.poster_path || null,
    release_date: d.release_date || d.first_air_date || '',
    overview: d.overview || '',
    runtime_minutes: runtimeMinutes,
    episode_runtime_minutes: episodeRuntimeMinutes,
    total_episodes: totalEpisodes,
    genre_names: genreNames,
    cast_names: castNames,
  };
}

/* ---------- Formatting ---------- */

function formatYear(dateStr) {
  return dateStr ? dateStr.slice(0, 4) : '—';
}

function formatHours(totalMinutes) {
  return Math.round(totalMinutes / 60);
}

function formatDaysEquivalent(totalMinutes) {
  const days = totalMinutes / 60 / 24;
  if (days < 1) return null;
  if (days < 30) return `≈ ${Math.round(days)} days`;
  return `≈ ${(days / 30).toFixed(1)} months`;
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str == null ? '' : String(str);
  return div.innerHTML;
}
