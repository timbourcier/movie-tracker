# Movie Tracker 

A personal, mobile-first film and TV tracker. Search movies and shows, rate them 1-10,
tag them, track episode progress, and see your own watch stats, no account, no backend,
your library lives in your browser.

## Features

- Search via TMDB, add to your library with one tap
- Rate 1-10, log rewatches, mark favorites
- Separate status models for movies (watchlist/watched) and shows (watchlist/in
  progress/watched), with episode-count tracking for shows
- Tags: auto-generated genre/actor/mood tags plus your own custom tags, color-coded by type
- Stats panel: totals, top genres/actors, a 6-month watch-time trend
- Installable to your phone's home screen (manifest + icons included)

## Running it locally

No build step, no dependencies. Just open `index.html` in a browser, or serve the folder:

```
npx serve
```

Then, in the app: tap the gear icon on the Films tab and paste in a free TMDB API key
(get one at [themoviedb.org/settings/api](https://www.themoviedb.org/settings/api)).

## Deploying

This is a plain static site, so it deploys to Vercel with zero configuration:

```
npm i -g vercel   # once
vercel            # from this folder
```

Or connect the repo to Vercel from their dashboard for automatic deploys on push.

## Importing from TV Time

`scripts/import.js` is a one-time migration tool that reads TV Time's export files,
matches each title to TMDB, and writes a file the app can import directly.

1. Export your data from TV Time (Movies, TV Shows, and Progress).
2. Put those three JSON files in `scripts/`, alongside `import.js`, using these exact names:
   - `TV_Time_-_Movies.json`
   - `TV_Time_-_TV_Shows.json`
   - `TV_Time_-_Progress.json`
3. Run it (requires Node 18+):
   ```
   cd scripts
   TMDB_API_KEY=your_key_here node import.js
   ```
4. It writes `scripts/logbook-import.json`. In the app: gear icon -> Import -> pick that file.

The three TV Time export files and the generated import file are gitignored on purpose,
they contain your personal watch history and have no reason to live in the repo.

## Data & privacy

Your library lives entirely in your browser's local storage. There's no server, no
account, nothing synced anywhere. That also means: if you clear site data or switch
devices, you lose your library unless you've exported it first (Settings -> Export).
Worth doing that occasionally.

## Structure

```
index.html            entry point
styles.css             design system + component styles
app.js                 state, rendering, all app logic
lib.js                 TMDB calls, tag generation, formatting helpers
manifest.json           home screen / PWA metadata
apple-touch-icon.png    various icon sizes for home screen + favicon
icon-192.png / icon-512.png / favicon-32.png
scripts/import.js       one-time TV Time -> Logbook migration script
```
