import "dotenv/config";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import mongoose from "mongoose";
import { EJSON } from "bson";
import { ListObjectsV2Command, GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import * as models from "../models/index.js";
import { Backup } from "../models/Backup.js";
import { env } from "../config/env.js";

const args = process.argv.slice(2);
const backupId = args[args.indexOf("--backup-id") + 1];
if (!backupId) throw new Error("--backup-id is required");

const credentials = env.S3_KEY && env.S3_SECRET
  ? { accessKeyId: env.S3_KEY, secretAccessKey: env.S3_SECRET } : undefined;
const s3 = new S3Client({
  region: "us-east-1", endpoint: env.S3_ENDPOINT,
  forcePathStyle: true, credentials,
});

async function streamBuffer(body) {
  const chunks = [];
  for await (const chunk of body) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}

await mongoose.connect(env.MONGODB_URI);
const backup = await Backup.findById(backupId);
if (!backup) throw new Error("Backup record not found");
const dir = path.resolve(env.BACKUP_DIR, backupId);
await mkdir(path.join(dir, "database"), { recursive: true });
await mkdir(path.join(dir, "photos"), { recursive: true });
const counts = {};
try {
  for (const model of Object.values(models)) {
    if (!model?.collection?.name) continue;
    const docs = await model.collection.find({}).toArray();
    counts[model.collection.name] = docs.length;
    await writeFile(
      path.join(dir, "database", `${model.collection.name}.ejson`),
      EJSON.stringify(docs, { relaxed: false }),
    );
  }
  let continuation;
  let photoCount = 0;
  do {
    const list = await s3.send(new ListObjectsV2Command({
      Bucket: env.S3_BUCKET,
      ContinuationToken: continuation,
    }));
    for (const item of list.Contents ?? []) {
      const response = await s3.send(new GetObjectCommand({
        Bucket: env.S3_BUCKET, Key: item.Key,
      }));
      const file = path.join(dir, "photos", item.Key);
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, await streamBuffer(response.Body));
      photoCount += 1;
    }
    continuation = list.IsTruncated ? list.NextContinuationToken : undefined;
  } while (continuation);
  counts.photos = photoCount;
  backup.status = "DONE";
  backup.path = dir;
  backup.counts = counts;
  await backup.save();
} catch (error) {
  backup.status = "FAILED";
  backup.error = error.message;
  await backup.save();
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
