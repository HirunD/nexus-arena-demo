# NEXUS Gaming Arena: live demo

A clickable demo of a Nico Labs venue system for gaming centres and sports venues: player IDs and QR check-in, live station status, front-desk billing, reservations, memberships, event billing, analytics and an owner dashboard.

**Everything runs in the browser on sample data.** There is no backend: the Firebase calls are swapped for an in-browser sandbox (`src/demo`) that saves to `localStorage`. Each visitor gets their own private copy, and the **Tour → Reset demo data** button restores the starting data.

## Logins

| Who | Where | Login |
|---|---|---|
| Player | Login page | phone `0770000001`, password `demo123` |
| Front desk | `/admin`, `/reserve`, `/members`, `/users`, `/eventbilling`, `/admin/analytics`, … | password `demo` |
| Owner | `/owner` | password `demo` |

The **Tour** button at the bottom of every page links to every screen.

## Run locally

```bash
npm install
npm run dev
```

## Deploy

```bash
npm run deploy
```

Builds the site and publishes it to the `gh-pages` branch, which GitHub Pages serves. The build sets the base path to `/<repo-name>/` and copies `index.html` to `404.html` so deep links work. Commit and push your changes to `main` as usual; `deploy` only updates the live site.

## Rebrand for a prospect

- Name and WhatsApp number: `src/config/venue.js`
- Logo: `public/logo.svg`, `public/favicon.svg`
- Stations, prices and offers: edit them live on `/owner`, or change the defaults in `src/config/stations.js` and `src/demo/seed.js`
- Sample players, history and events: `src/demo/seed.js` (bump the storage key in `src/demo/store.js` after changing it so returning visitors get the new data)
