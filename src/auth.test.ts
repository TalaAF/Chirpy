import { describe, it, expect, beforeAll } from "vitest";
import type { Request } from "express";
import {
  hashPassword,
  checkPasswordHash,
  makeJWT,
  validateJWT,
  getBearerToken,
  getAPIKey,
} from "./auth.js";

describe("Password Hashing", () => {
  const password1 = "correctPassword123!";
  const password2 = "anotherPassword456!";
  let hash1: string;
  let hash2: string;

  beforeAll(async () => {
    hash1 = await hashPassword(password1);
    hash2 = await hashPassword(password2);
  });

  it("should return true for the correct password", async () => {
    const result = await checkPasswordHash(password1, hash1);
    expect(result).toBe(true);
  });

  it("should return false for the incorrect password", async () => {
    const result = await checkPasswordHash(password2, hash1);
    expect(result).toBe(false);
  });
});

describe("JWT", () => {
  const secret = "test-secret";
  const userID = "some-user-id";

  it("should create and validate a JWT", () => {
    const token = makeJWT(userID, 3600, secret);
    const sub = validateJWT(token, secret);
    expect(sub).toBe(userID);
  });

  it("should reject an expired token", () => {
    const token = makeJWT(userID, -1, secret);
    expect(() => validateJWT(token, secret)).toThrow();
  });

  it("should reject a token signed with the wrong secret", () => {
    const token = makeJWT(userID, 3600, secret);
    expect(() => validateJWT(token, "wrong-secret")).toThrow();
  });
});

describe("getBearerToken", () => {
  function makeReq(authHeader: string | undefined): Request {
    return {
      get: (name: string) =>
        name.toLowerCase() === "authorization" ? authHeader : undefined,
    } as unknown as Request;
  }

  it("should extract the token from a well-formed header", () => {
    const req = makeReq("Bearer abc.def.ghi");
    expect(getBearerToken(req)).toBe("abc.def.ghi");
  });

  it("should throw if the header is missing", () => {
    const req = makeReq(undefined);
    expect(() => getBearerToken(req)).toThrow();
  });

  it("should throw if the header is malformed", () => {
    const req = makeReq("Basic abc.def.ghi");
    expect(() => getBearerToken(req)).toThrow();
  });
});

describe("getAPIKey", () => {
  function makeReq(authHeader: string | undefined): Request {
    return {
      get: (name: string) =>
        name.toLowerCase() === "authorization" ? authHeader : undefined,
    } as unknown as Request;
  }

  it("should extract the key from a well-formed header", () => {
    const req = makeReq("ApiKey some-api-key");
    expect(getAPIKey(req)).toBe("some-api-key");
  });

  it("should throw if the header is missing", () => {
    const req = makeReq(undefined);
    expect(() => getAPIKey(req)).toThrow();
  });

  it("should throw if the header is malformed", () => {
    const req = makeReq("Bearer some-api-key");
    expect(() => getAPIKey(req)).toThrow();
  });
});
