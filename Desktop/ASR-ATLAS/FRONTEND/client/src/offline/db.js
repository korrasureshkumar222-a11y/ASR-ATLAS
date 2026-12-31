import Dexie from 'dexie';

export const db = new Dexie('asr-atlas-field');

db.version(2).stores({
  reports: 'clientReportId,userId,status,capturedAt',
  photos: 'clientPhotoId,clientReportId',
  assignments: 'id,userId,appId'
});

export async function saveOfflineReport(report, photos) {
  await db.transaction('rw', db.reports, db.photos, async () => {
    await db.reports.put(report);
    await db.photos.bulkPut(photos.map((photo) => ({ ...photo, clientReportId: report.clientReportId })));
  });
}

export async function getPendingReportCount(userId) {
  if (!userId) return 0;
  return db.reports.where({ userId }).filter((report) => report.status === 'PENDING_SYNC' || report.status === 'SYNCING').count();
}

export async function requestPersistentStorage() {
  if (!navigator.storage?.persist) return false;
  return navigator.storage.persist();
}
