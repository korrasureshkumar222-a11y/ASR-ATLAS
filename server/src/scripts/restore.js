import "dotenv/config";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import mongoose from "mongoose";
import { EJSON } from "bson";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { env } from "../config/env.js";

const args = process.argv.slice(2);
const source = args[args.indexOf("--source") + 1];
const targetUri = args[args.indexOf("--target-uri") + 1] ?? env.MONGODB_URI;
const skipBucket = args.includes("--skip-bucket");
const bucketDir = args[args.indexOf("--bucket-dir") + 1];
if (!source) throw new Error("--source is required");

const connection = await mongoose.createConnection(targetUri).asPromise();
const collections = await connection.db.listCollections().toArray();
if (collections.length) throw new Error("Target database is not empty");
const databaseDir = path.join(path.resolve(source), "database");
const files = await readdir(databaseDir);
const counts = {};
for (const file of files.filter((item) => item.endsWith(".ejson"))) {
  const docs = EJSON.parse(await readFile(path.join(databaseDir, file), "utf8"));
  const name = file.slice(0, -6);
  if (docs.length) await connection.db.collection(name).insertMany(docs);
  counts[name] = docs.length;
}

if (!skipBucket && bucketDir) {
  const photosDir = path.join(path.resolve(source), "photos");
  async function walk(dir) {
    for (const item of await readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, item.name);
      if (item.isDirectory()) await walk(full);
      else {
        const key = path.relative(photosDir, full).split(path.sep).join("/");
        const target = path.join(path.resolve(bucketDir), key);
        await mkdir(path.dirname(target), { recursive: true });
        await writeFile(target, await readFile(full));
      }
    }
  }
  await walk(photosDir);
} else if (!skipBucket) {
  const credentials = env.S3_KEY && env.S3_SECRET
    ? { accessKeyId: env.S3_KEY, secretAccessKey: env.S3_SECRET } : undefined;
  const s3 = new S3Client({
    region: "us-east-1", endpoint: env.S3_ENDPOINT,
    forcePathStyle: true, credentials,
  });
  const photosDir = path.join(path.resolve(source), "photos");
  async function walk(dir) {
    for (const item of await readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, item.name);
      if (item.isDirectory()) await walk(full);
      else {
        const key = path.relative(photosDir, full).split(path.sep).join("/");
        await s3.send(new PutObjectCommand({
          Bucket: env.S3_BUCKET, Key: key, Body: await readFile(full),
        }));
      }
    }
  }
  await walk(photosDir);
}
console.log(JSON.stringify({ counts, restored: true }));
await connection.close();
