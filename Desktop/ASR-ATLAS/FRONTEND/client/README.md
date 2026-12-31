# ASR Atlas client

React/Vite frontend for the ASR Atlas API. It uses contract-defined endpoints and real backend responses; no mock or hard-coded records are bundled.

## Run

1. Copy `.env.example` to `.env`.
2. Set `VITE_API_PROXY_TARGET` to the backend origin.
3. Set `VITE_MAP_STYLE_URL` to an approved MapLibre style.
4. Run `npm install`, then `npm run dev`.

The frontend requires the backend to serve `/api/v1`, authenticate through cookies, and allow same-origin requests.

## F7 validation status

- No MSW handlers or fake records are present.
- API calls are centralized in `src/api`; data is loaded from the contract endpoints.
- The PWA field flow stores reports/photos in IndexedDB and does not use file or gallery inputs.
- Automated device, slow-network, real HTTPS offline, and 20-village/20-work cross-mandal testing require a running backend and physical devices.
- Real API response shapes may differ if the backend is not at contract v2.
- A backend server and MongoDB are not included in this frontend workspace.
- The production bundle currently shows a large-chunk warning; split/route chunks can be considered after backend validation.

## Known limitations

- Live backend integration tests are pending because no backend is running in this workspace.
- Map feature rendering depends on the configured external MapLibre style and network availability.
- Socket.IO live updates depend on the backend's cookie-authenticated Socket.IO configuration.
- Offline field reports can only be submitted once the user has authenticated and assignment data has been cached.
- Documents and signed photo URLs depend on private storage configured on the backend.
- Real 360px, slow-network, offline-restart, expired-login and cross-mandal acceptance tests remain manual device checks.
- Optional extras are isolated on `/extras`; disabling their backend services does not remove core routes.
- 3D terrain is disabled unless `VITE_TERRAIN_SOURCE_URL` is configured.

## Core API coverage

All core API endpoints in `API_CONTRACT.md` (excluding `/health`) are represented in `src/api` and used by a frontend screen or offline sync flow. No core API endpoint is currently unused. The F8 extras are intentionally not included.

## Offline field reports

Field reports and photo blobs are stored in IndexedDB by Dexie. Pending reports sync when the app opens, when connectivity returns, or when Sync pending is selected. Local records are removed only after a successful server response.
