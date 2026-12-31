# ASR Atlas server

## Setup

1. Install Node 20.19 or newer below Node 21.
2. Run `npm ci`.
3. Copy `.env.example` to `.env` and set MongoDB, JWT, storage, and approved AI provider values.
4. Start MongoDB replica set and MinIO using the repository compose file.
5. Run `npm run seed-test-users` only for the separate test database.
6. Start the API with `npm run dev` or `npm start`.
7. Production: build the Dockerfile, mount TLS certificate/key files, set `TLS_CERT_PATH` and `TLS_KEY_PATH`, and expose port 443. The Express server serves `client/dist` and `/api/v1` from the same HTTPS origin.

## Backup and restore

`POST /api/v1/admin/backups` creates a pending backup and starts `src/scripts/backup.js`.
The backup writes database collections as EJSON and private bucket objects under `BACKUP_DIR/<id>`.
Restore only into an empty database:

```sh
node src/scripts/restore.js --source ./backups/<id> --target-uri mongodb://.../asr_atlas_restore
```

Use `--skip-bucket` only when testing database restore without object storage.

## Known limitations

- Socket.IO uses the same authenticated cookie and joins mandal rooms; browser clients must use the same origin.
- Dashboard queue definitions are operational defaults and should be confirmed by district officials.
- The backup script copies collections and bucket objects but does not recreate MongoDB indexes; run application startup/index initialization after restore.
- Restore requires a truly empty target database.
- Live provider calls and live MinIO are not exercised by the test suite.
- HTTPS is provided by the server only when TLS certificate/key paths are configured; a reverse proxy is also supported.
