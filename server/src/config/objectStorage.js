import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "./env.js";

const credentials = env.S3_KEY && env.S3_SECRET
  ? { accessKeyId: env.S3_KEY, secretAccessKey: env.S3_SECRET }
  : undefined;

const client = new S3Client({
  region: "us-east-1",
  endpoint: env.S3_ENDPOINT,
  forcePathStyle: true,
  credentials,
});

export async function uploadPrivateObject(key, file) {
  await client.send(new PutObjectCommand({
    Bucket: env.S3_BUCKET,
    Key: key,
    Body: file.buffer,
    ContentLength: file.size,
    ContentType: file.mimetype,
  }));
}

export async function deletePrivateObject(key) {
  await client.send(new DeleteObjectCommand({
    Bucket: env.S3_BUCKET,
    Key: key,
  }));
}

export async function getPrivateObject(key) {
  const response = await client.send(new GetObjectCommand({
    Bucket: env.S3_BUCKET,
    Key: key,
  }));
  const chunks = [];
  for await (const chunk of response.Body) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}

export async function signPrivateObjectUrl(key, expiresIn = 300) {
  return getSignedUrl(client, new GetObjectCommand({
    Bucket: env.S3_BUCKET,
    Key: key,
  }), { expiresIn });
}

export const objectStorage = {
  uploadPrivateObject,
  deletePrivateObject,
  getPrivateObject,
  signPrivateObjectUrl,
};
