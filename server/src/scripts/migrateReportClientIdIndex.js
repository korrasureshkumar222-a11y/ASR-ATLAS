import mongoose from "mongoose";
import { env } from "../config/env.js";
import { WeeklyReport } from "../models/WeeklyReport.js";

mongoose.set("autoIndex", false);

try {
  await mongoose.connect(env.MONGODB_URI);
  const collectionExists = await mongoose.connection.db
    .listCollections({ name: WeeklyReport.collection.collectionName })
    .hasNext();
  if (!collectionExists) await WeeklyReport.createCollection();

  const duplicateIds = await WeeklyReport.aggregate([
    {
      $group: {
        _id: { engineer: "$engineer", clientReportId: "$clientReportId" },
        count: { $sum: 1 },
      },
    },
    { $match: { count: { $gt: 1 } } },
    { $limit: 1 },
  ]);
  if (duplicateIds.length) {
    throw new Error("Cannot create per-engineer report ID index while duplicate IDs exist");
  }

  const indexes = await WeeklyReport.collection.indexes();
  const legacyIndex = indexes.find((index) => (
    index.unique
    && Object.keys(index.key).length === 1
    && index.key.clientReportId === 1
  ));
  if (legacyIndex) await WeeklyReport.collection.dropIndex(legacyIndex.name);
  await WeeklyReport.collection.createIndex(
    { engineer: 1, clientReportId: 1 },
    { unique: true },
  );
  process.stdout.write("WeeklyReport clientReportId index now scopes uniqueness by engineer.\n");
} finally {
  await mongoose.disconnect();
}
