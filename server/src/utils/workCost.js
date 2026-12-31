export function sumUniqueWorkCosts(works) {
  const costsByWorkId = new Map();
  for (const work of works) {
    if (work.appId && Number.isSafeInteger(work.estimateCost) && work.estimateCost >= 0) {
      costsByWorkId.set(work.appId, work.estimateCost);
    }
  }
  if (!costsByWorkId.size) return null;
  return [...costsByWorkId.values()].reduce((total, cost) => total + cost, 0);
}
