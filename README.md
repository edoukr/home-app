# home-app

Home management app for two people. Product rules: `PRODUCT.md`. Plan: `PLAN.md`. Dev notes: `CLAUDE.md`.

## Media bridge

A small program on the home PC. It moves movie and series requests from the app to Sonarr and Radarr,
and reports download status back. It only calls out (the app, Sonarr, Radarr); it opens no port.
It only adds titles: it never deletes or changes anything already in Sonarr/Radarr.

Needs Node 26 (runs `.ts` directly) and no `npm install`. Keep a local env file outside the repo:

```
APP_URL=https://<the app address>
MEDIA_BRIDGE_TOKEN=<same value as the app's MEDIA_BRIDGE_TOKEN>
SONARR_URL=http://localhost:8989
SONARR_API_KEY=...
SONARR_ROOT_FOLDER=D:\TV
SONARR_QUALITY_PROFILE_ID=...
RADARR_URL=http://localhost:7878
RADARR_API_KEY=...
RADARR_ROOT_FOLDER=D:\Movies
RADARR_QUALITY_PROFILE_ID=...
```

Run it (from a checkout of this repo):

```
node scripts/media-bridge.ts C:\path\to\media-bridge.env
```

Every 60 seconds it asks the app for new requests, adds them, and reports status. Every 10 minutes
it also sends the library lists. One line per action goes to stdout; the PC keeps the log.
A wrong token (401) stops it after one log line. After a restart it asks the app which requests are
still `sent` or `downloading`, finds them again in Sonarr/Radarr and keeps following them. A title
that is no longer there is reported `failed` ("הוסר מהמחשב בבית").
