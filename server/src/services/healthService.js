import mongoose from "mongoose";
import { env } from "../config/env.js";

async function checkStorage() {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2000);

  try {
    const response = await fetch(env.STORAGE_HEALTH_URL, { signal: controller.signal });
    return response.ok ? "ok" : "down";
  } catch (error) {
    if (error.name === "AbortError" || error instanceof TypeError) {
      return "down";
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export async function getHealth() {
  const db = mongoose.connection.readyState === 1 ? "ok" : "down";
  const storage = await checkStorage();
  return {
    ok: db === "ok" && storage === "ok",
    db,
    storage,
    queue: "mongo",
  };
}
