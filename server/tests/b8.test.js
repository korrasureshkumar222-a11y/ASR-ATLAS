import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import mongoose from "mongoose";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { env } from "../src/config/env.js";
import * as models from "../src/models/index.js";
import { hashPassword } from "../src/services/authService.js";

const { User } = models;
const roles = ["ADMIN", "DISTRICT_OFFICER", "EE", "DEE", "REVIEWER", "ENGINEER"];
const roleCodes = {
  A: "ADMIN", O: "DISTRICT_OFFICER", E: "EE", D: "DEE", R: "REVIEWER", G: "ENGINEER",
};
const passwords = Object.fromEntries(roles.map((role) => [
  role,
  process.env[`TEST_PASSWORD_${role === "DISTRICT_OFFICER" ? "DISTRICT_OFFICER" : role}`],
]));
const csrf = { "X-Requested-With": "asr-atlas" };

function contractPath() {
  const candidates = [
    process.env.API_CONTRACT_PATH,
    path.resolve(process.cwd(), "../docs/API_CONTRACT.md"),
    path.resolve(process.cwd(), "../../docs/API_CONTRACT.md"),
    "C:/Users/YTC CHINTAPALLI/Downloads/API_CONTRACT.md",
    "C:/Users/YTC CHINTAPALLI/Desktop/ASR-ATLAS/docs/API_CONTRACT.md",
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  throw new Error("API_CONTRACT.md not found");
}

function contractRoutes() {
  const text = readFileSync(contractPath(), "utf8");
  return [...text.matchAll(/^(GET|POST|PATCH|PUT|DELETE)\s+(\/api\/v1\/\S+)/gm)]
    .map((match) => `${match[1]} ${match[2]}`);
}

function expressRoutes() {
  const result = [];
  function walk(stack, prefix = "") {
    for (const layer of stack) {
      if (layer.route?.path) {
        const methods = Object.keys(layer.route.methods);
        for (const method of methods) {
          const routePath = `${prefix}${layer.route.path}`;
          result.push(`${method.toUpperCase()} ${routePath === "/" ? "/" : routePath.replace(/\/$/, "")}`);
        }
      } else if (layer.handle?.stack && layer.rawPath) {
        walk(layer.handle.stack, prefix + layer.rawPath);
      }
    }
  }
  walk(app.router.stack);
  return result;
}

function contractRoleMap() {
  const text = readFileSync(contractPath(), "utf8");
  const map = new Map();
  for (const match of text.matchAll(/^(GET|POST|PATCH|PUT|DELETE)\s+(\/api\/v1\/\S+)\s+\[([^\]]*)\]/gm)) {
    const rolesForRoute = match[3] === "public"
      ? []
      : match[3].trim().split(/\s+/).map((code) => roleCodes[code]).filter(Boolean);
    map.set(`${match[1]} ${match[2]}`, rolesForRoute);
  }
  return map;
}

async function createUser(role) {
  const password = passwords[role];
  if (!password || password.length < 12) throw new Error(`TEST_PASSWORD_${role} missing`);
  return User.create({
    name: `TEST B8 ${role}`,
    username: `test_b8_${role.toLowerCase()}`,
    passwordHash: await hashPassword(password),
    role,
    mandals: ["Paderu"],
    department: role === "ADMIN" || role === "DISTRICT_OFFICER" ? null : "TEST Department",
  });
}

async function login(role, ip = "10.0.0.1") {
  const agent = request.agent(app);
  const response = await agent.post("/api/v1/auth/login").set(csrf).send({
    username: `test_b8_${role.toLowerCase()}`,
    password: passwords[role],
  }).set("X-Forwarded-For", ip);
  expect(response.status).toBe(200);
  return agent;
}

function requestPath(route) {
  return route
    .replace(/:appId/g, "OTHER-AREA-WORK")
    .replace(/:id/g, "0123456789abcdef01234567")
    .replace(/:key/g, "missing_reports")
    .replace(/:mandal/g, "Ananthagiri");
}

function genericRequest(agent, method, route, ip = "10.0.0.1") {
  let action = agent[method.toLowerCase()](requestPath(route));
  action = action.set("X-Forwarded-For", ip);
  if (method !== "GET") action = action.set(csrf).send({});
  return action;
}

beforeAll(async () => {
  app.set("trust proxy", true);
  await mongoose.connect(env.TEST_MONGODB_URI);
  await Promise.all(Object.values(models).map((model) => model.init()));
});

afterEach(async () => {
  await Promise.all(Object.values(models).map((model) => model.deleteMany({})));
});

afterAll(async () => {
  await mongoose.disconnect();
});

describe("B8 route and role security", () => {
  it("lists every Express route and compares it with B1-B7 contract routes", () => {
    const expected = new Set([
      ...contractRoutes(),
      "GET /health",
    ]);
    const actual = new Set(expressRoutes());
    const missing = [...expected].filter((route) => !actual.has(route));
    const extra = [...actual].filter((route) => !expected.has(route));
    expect(missing).toEqual([]);
    expect(extra).toEqual([]);
  });

  it("calls every contract endpoint as every role and rejects denied roles", async () => {
    await Promise.all(roles.map(createUser));
    const agents = Object.fromEntries(await Promise.all(
      roles.map(async (role) => [role, await login(role)]),
    ));
    const roleMap = contractRoleMap();
    for (const [route, allowed] of roleMap) {
      const [method, routePath] = route.split(" ");
      const publicRoute = allowed.length === 0;
      if (publicRoute) {
        const response = await genericRequest(request(app), method, routePath, "10.9.1.1");
        expect(response.status, `public ${route}`).not.toBe(403);
        continue;
      }
      for (const role of roles) {
        const ip = `10.${roles.indexOf(role) + 1}.1.1`;
        const response = await genericRequest(agents[role], method, routePath, ip);
        if (allowed.includes(role)) {
          expect(response.status).not.toBe(403);
        } else {
          expect(response.status, `${role} ${route}`).toBe(403);
        }
        if (route === "POST /api/v1/auth/logout" && allowed.includes(role)) {
          agents[role] = await login(role, ip);
        }
      }
    }
  });

  it("sends another-area IDs to every endpoint and keeps scope failures out of 403", async () => {
    await Promise.all(roles.map(createUser));
    const agents = Object.fromEntries(await Promise.all(
      roles.map(async (role) => [role, await login(role)]),
    ));
    const roleMap = contractRoleMap();
    for (const [route, allowed] of roleMap) {
      const [method, routePath] = route.split(" ");
      if (!allowed.length) continue;
      for (const role of roles) {
        const ip = `10.${roles.indexOf(role) + 1}.2.1`;
        let action = agents[role][method.toLowerCase()](
          requestPath(routePath).replace(/([?&])[^=]+=/g, "$1other-area="),
        );
        action = action.set("X-Forwarded-For", ip);
        if (method !== "GET") {
          action = action.set(csrf).send({
            workAppId: "OTHER-AREA-WORK",
            appId: "OTHER-AREA-WORK",
            habitationAppId: "OTHER-AREA-HABITATION",
            engineerId: "0123456789abcdef01234567",
            userId: "0123456789abcdef01234567",
            ownerId: "0123456789abcdef01234567",
            contractorId: "0123456789abcdef01234567",
            billId: "0123456789abcdef01234567",
            actionId: "0123456789abcdef01234567",
            photoId: "0123456789abcdef01234567",
            documentId: "0123456789abcdef01234567",
          });
        }
        const response = await action;
        if (allowed.includes(role)) {
          expect(response.status, `${role} ${route}`).not.toBe(403);
        } else {
          expect(response.status, `${role} ${route}`).toBe(403);
        }
        if (route === "POST /api/v1/auth/logout" && allowed.includes(role)) {
          agents[role] = await login(role, ip);
        }
      }
    }
  });
});
