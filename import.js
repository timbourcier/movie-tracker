/**
 * Logbook — TV Time importer
 *
 * Reads your TV Time exports, matches each title to TMDB, pulls runtime /
 * genres / cast, generates tags, and writes a single JSON file in the exact
 * shape Logbook's own Import button expects.
 *
 * USAGE:
 *   1. Put this file in the same folder as your three TV Time export files:
 *        TV_Time_-_Movies.json
 *        TV_Time_-_TV_Shows.json
 *        TV_Time_-_Progress.json
 *   2. Run:
 *        TMDB_API_KEY=your_key_here node import.js
 *   3. It writes logbook-import.json in the same folder.
 *   4. In the app: Films tab -> gear icon -> Import -> pick that file.
 *
 * Requires Node 18+ (uses the built-in fetch, no npm install needed).
 */

const fs = require('fs');
const path = require('path');

const API_KEY = process.env.TMDB_API_KEY;
if (!API_KEY) {
  console.error('Missing TMDB_API_KEY. Run like: TMDB_API_KEY=yourkey node import.js');
  process.exit(1);
}

const DIR = __dirname;
const MOVIES_FILE = path.join(DIR, 'TV_Time_-_Movies.json');
const SHOWS_FILE = path.join(DIR, 'TV_Time_-_TV_Shows.json');
const PROGRESS_FILE = path.join(DIR, 'TV_Time_-_Progress.json');
const OUT_FILE = path.join(DIR, 'logbook-import.json');

const ADD_FAVORITE_TAG = true; // TV Time's is_favorite -> a "favorite" custom tag

/* ---------- Mood lookup (kept in sync with the app's lib.js) ---------- */

const GENRE_TO_MOOD = {
  'action': 'intense', 'adventure': 'adventurous', 'animation': 'playful',
  'comedy': 'lighthearted', 'crime': 'gritty', 'documentary': 'thought-provoking',
  'drama': 'emotional', 'family': 'heartwarming', 'fantasy': 'whimsical',
  'history': 'reflective', 'horror': 'tense', 'music': 'uplifting',
  'mystery': 'suspenseful', 'romance': 'tender', 'science fiction': 'mind-bending',
  'sci-fi & fantasy': 'mind-bending', 'tv movie': 'cozy', 'thriller': 'tense',
  'war': 'harrowing', 'war & politics': 'tense', 'western': 'rugged',
  'kids': 'playful', 'news': 'informative', 'reality': 'dramatic',
  'soap': 'dramatic', 'talk': 'conversational', 'action & adventure': 'intense',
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
function makeTag(name, type) { return { name, type }; }

/* ---------- Fetch helpers (rate-limited, retries on 429/5xx) ---------- */

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function tmdbFetch(url, attempt = 1) {
  const res = await fetch(url);
  if (res.status === 429 && attempt <= 4) {
    const wait = 500 * attempt;
    await sleep(wait);
    return tmdbFetch(url, attempt + 1);
  }
  if (!res.ok) throw new Error(`TMDB ${res.status} for ${url}`);
  return res.json();
}

async function findByExternalId(externalId, source) {
  const url = `https://api.themoviedb.org/3/find/${externalId}?api_key=${API_KEY}&external_source=${source}`;
  return tmdbFetch(url);
}

async function getDetails(tmdbId, mediaType) {
  const url = `https://api.themoviedb.org/3/${mediaType}/${tmdbId}?api_key=${API_KEY}&append_to_response=credits`;
  return tmdbFetch(url);
}

/* ---------- Parsing TV Time records into a normalized shape ---------- */

function parseMovieRecord(obj) {
  const meta = obj.meta || {};
  const isWatched = (obj.filter || [])[0] === 'watched';
  const watchCount = isWatched ? 1 + (obj.rewatch_count || 0) : 0;
  return {
    imdb_id: meta.imdb_id || null,
    status: isWatched ? 'watched' : 'watchlist',
    watch_count: watchCount,
    dateAdded: obj.created_at ? Date.parse(obj.created_at) : Date.now(),
    fallback_title: meta.name || 'Untitled',
    fallback_runtime_minutes: meta.runtime ? Math.round(meta.runtime / 60) : null,
    fallback_overview: meta.overview || '',
    fallback_genres: meta.genres || [],
    fallback_release_date: meta.first_release_date || '',
  };
}

const PROGRESS_TO_STATUS = {
  not_started_yet: 'watchlist',
  watching: 'in_progress',
  stopped_watching: 'in_progress',
  finished: 'watched',
  up_to_date: 'watched',
};

function parseShowRecord(progressShow, followCreatedAtMap) {
  const filters = progressShow.filters || [];
  const progressFilter = filters.find(f => f.id === 'progress');
  const progressValues = progressFilter ? progressFilter.values : [];
  // values can include a co-flag like "all_time_favorites" alongside the real state,
  // so match against the first value that's a known key.
  let status = 'watchlist';
  for (const v of progressValues) {
    if (PROGRESS_TO_STATUS[v]) { status = PROGRESS_TO_STATUS[v]; break; }
  }
  return {
    tvdb_id: progressShow.id,
    status,
    episodes_watched: progressShow.watched_episode_count || 0,
    fallback_total_episodes: progressShow.aired_episode_count || null,
    is_favorite: !!progressShow.is_favorite,
    dateAdded: followCreatedAtMap.get(progressShow.id) || Date.now(),
    fallback_title: progressShow.name || 'Untitled',
  };
}

/* ---------- Building a final Logbook entry from TMDB details ---------- */

function buildEntry({ tmdbId, mediaType, details, status, watch_count, episodes_watched,
                       fallback_total_episodes, dateAdded, extraTags = [], fallback }) {
  const genreNames = (details.genres || []).map(g => g.name);
  const castNames = ((details.credits && details.credits.cast) || []).slice(0, 3).map(c => c.name);

  const tags = [];
  (genreNames.length ? genreNames : fallback.fallback_genres || []).forEach(g => tags.push(makeTag(g.toLowerCase(), 'genre')));
  castNames.forEach(name => tags.push(makeTag(name, 'actor')));
  moodsFromGenres(genreNames.length ? genreNames : (fallback.fallback_genres || [])).forEach(m => tags.push(makeTag(m, 'mood')));
  extraTags.forEach(t => tags.push(t));

  const runtime_minutes = mediaType === 'movie'
    ? (details.runtime || fallback.fallback_runtime_minutes || null)
    : null;
  const episode_runtime_minutes = mediaType === 'tv'
    ? ((details.episode_run_time && details.episode_run_time[0]) || null)
    : null;
  const total_episodes = mediaType === 'tv'
    ? (details.number_of_episodes || fallback_total_episodes || null)
    : null;

  return {
    key: `${mediaType}_${tmdbId}`,
    tmdb_id: tmdbId,
    media_type: mediaType,
    title: details.title || details.name || fallback.fallback_title,
    poster_path: details.poster_path || null,
    release_date: details.release_date || details.first_air_date || fallback.fallback_release_date || '',
    overview: details.overview || fallback.fallback_overview || '',
    runtime_minutes,
    episode_runtime_minutes,
    total_episodes,
    episodes_watched: episodes_watched || 0,
    status,
    rating: null,
    watch_count: watch_count || 0,
    tags,
    notes: '',
    dateAdded,
  };
}

/* ---------- Main ---------- */

async function main() {
  const movieObjs = JSON.parse(fs.readFileSync(MOVIES_FILE, 'utf8')).data.objects;
  const showObjs = JSON.parse(fs.readFileSync(SHOWS_FILE, 'utf8')).data.objects;
  const progressShows = JSON.parse(fs.readFileSync(PROGRESS_FILE, 'utf8')).shows;

  const followCreatedAtMap = new Map();
  showObjs.forEach(o => followCreatedAtMap.set(o.meta.id, Date.parse(o.created_at)));

  const output = [];
  const failed = [];
  const usedKeys = new Set();

  console.log(`Movies to process: ${movieObjs.length}`);
  console.log(`Shows to process: ${progressShows.length}`);
  console.log('');

  // ----- Movies -----
  for (let i = 0; i < movieObjs.length; i++) {
    const parsed = parseMovieRecord(movieObjs[i]);
    const label = `[movie ${i + 1}/${movieObjs.length}] ${parsed.fallback_title}`;
    if (!parsed.imdb_id) {
      failed.push({ title: parsed.fallback_title, reason: 'no imdb_id in export' });
      console.log(`${label} — SKIPPED (no imdb_id)`);
      continue;
    }
    try {
      const found = await findByExternalId(parsed.imdb_id, 'imdb_id');
      const match = (found.movie_results || [])[0];
      if (!match) {
        failed.push({ title: parsed.fallback_title, reason: 'no TMDB match for imdb_id ' + parsed.imdb_id });
        console.log(`${label} — SKIPPED (no TMDB match)`);
        continue;
      }
      await sleep(120);
      const details = await getDetails(match.id, 'movie');
      const entry = buildEntry({
        tmdbId: match.id,
        mediaType: 'movie',
        details,
        status: parsed.status,
        watch_count: parsed.watch_count,
        dateAdded: parsed.dateAdded,
        fallback: parsed,
      });
      if (usedKeys.has(entry.key)) {
        failed.push({ title: parsed.fallback_title, reason: 'duplicate TMDB match, skipped' });
        console.log(`${label} — SKIPPED (duplicate)`);
      } else {
        usedKeys.add(entry.key);
        output.push(entry);
        console.log(`${label} — OK`);
      }
      await sleep(120);
    } catch (err) {
      failed.push({ title: parsed.fallback_title, reason: err.message });
      console.log(`${label} — ERROR (${err.message})`);
    }
  }

  // ----- TV Shows -----
  for (let i = 0; i < progressShows.length; i++) {
    const parsed = parseShowRecord(progressShows[i], followCreatedAtMap);
    const label = `[show ${i + 1}/${progressShows.length}] ${parsed.fallback_title}`;
    try {
      const found = await findByExternalId(parsed.tvdb_id, 'tvdb_id');
      const match = (found.tv_results || [])[0];
      if (!match) {
        failed.push({ title: parsed.fallback_title, reason: 'no TMDB match for tvdb_id ' + parsed.tvdb_id });
        console.log(`${label} — SKIPPED (no TMDB match)`);
        continue;
      }
      await sleep(120);
      const details = await getDetails(match.id, 'tv');
      const extraTags = (ADD_FAVORITE_TAG && parsed.is_favorite) ? [makeTag('favorite', 'custom')] : [];
      const entry = buildEntry({
        tmdbId: match.id,
        mediaType: 'tv',
        details,
        status: parsed.status,
        watch_count: parsed.status === 'watched' ? 1 : 0,
        episodes_watched: parsed.episodes_watched,
        fallback_total_episodes: parsed.fallback_total_episodes,
        dateAdded: parsed.dateAdded,
        extraTags,
        fallback: parsed,
      });
      if (usedKeys.has(entry.key)) {
        failed.push({ title: parsed.fallback_title, reason: 'duplicate TMDB match, skipped' });
        console.log(`${label} — SKIPPED (duplicate)`);
      } else {
        usedKeys.add(entry.key);
        output.push(entry);
        console.log(`${label} — OK`);
      }
      await sleep(120);
    } catch (err) {
      failed.push({ title: parsed.fallback_title, reason: err.message });
      console.log(`${label} — ERROR (${err.message})`);
    }
  }

  fs.writeFileSync(OUT_FILE, JSON.stringify(output, null, 2));

  console.log('');
  console.log('='.repeat(50));
  console.log(`Done. ${output.length} entries written to ${path.basename(OUT_FILE)}`);
  if (failed.length) {
    console.log(`${failed.length} titles could not be matched, add these manually via Search:`);
    failed.forEach(f => console.log(`  - ${f.title} (${f.reason})`));
  }
}

if (require.main === module) {
  main().catch(err => {
    console.error('Import failed:', err);
    process.exit(1);
  });
}

module.exports = { parseMovieRecord, parseShowRecord, buildEntry, moodsFromGenres, PROGRESS_TO_STATUS };
