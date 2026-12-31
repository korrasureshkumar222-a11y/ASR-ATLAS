import { db } from './db';
import { apiRequest } from '../api/client';

let syncPromise = null;

export function syncPendingReports(userId) {
  if (syncPromise) return syncPromise;
  syncPromise = runSync(userId).finally(() => {
    syncPromise = null;
  });
  return syncPromise;
}

async function runSync(userId) {
  if (!navigator.onLine || !userId) return { synced: 0, failed: 0, authRequired: false };
  const localReports = await db.reports
    .where('userId')
    .equals(userId)
    .toArray();
  const candidates = localReports.filter((report) => report.status === 'PENDING_SYNC' || report.status === 'SYNCING');
  if (candidates.length) {
    const ids = candidates.map((report) => report.clientReportId).join(',');
    try {
      const statusResponse = await apiRequest(`/api/v1/field/reports/status?clientReportIds=${encodeURIComponent(ids)}`);
      const statuses = statusResponse.data || [];
      for (const status of statuses) {
        if (status.serverId) {
          await db.transaction('rw', db.reports, db.photos, async () => {
            await db.reports.delete(status.clientReportId);
            await db.photos.where('clientReportId').equals(status.clientReportId).delete();
          });
        }
      }
    } catch (error) {
      if (error.status === 401) return { synced: 0, failed: candidates.length, authRequired: true };
    }
  }
  const pending = await db.reports
    .where('userId')
    .equals(userId)
    .filter((report) => report.status === 'PENDING_SYNC')
    .toArray();
  let synced = 0;
  let failed = 0;
  let authRequired = false;

  for (const report of pending) {
    await db.reports.update(report.clientReportId, { status: 'SYNCING' });
    try {
      const photos = await db.photos.where('clientReportId').equals(report.clientReportId).toArray();
      const form = new FormData();
      form.append('report', JSON.stringify(report));
      photos.forEach((photo) => form.append('photos', photo.blob, `${photo.clientPhotoId}.jpg`));
      const response = await apiRequest('/api/v1/field/reports', { method: 'POST', body: form });
      if (response.data?.id) {
        await db.transaction('rw', db.reports, db.photos, async () => {
          await db.reports.delete(report.clientReportId);
          await db.photos.where('clientReportId').equals(report.clientReportId).delete();
        });
        synced += 1;
      }
    } catch (error) {
      if (error.status === 401) authRequired = true;
      await db.reports.update(report.clientReportId, {
        status: error.status === 409 ? 'FAILED' : error.status === 401 ? 'PENDING_SYNC' : 'PENDING_SYNC',
        syncError: error.message
      });
      failed += 1;
    }
  }

  return { synced, failed, authRequired };
}
