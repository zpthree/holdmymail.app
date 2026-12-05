import { afterEach, describe, expect, mock, test } from "bun:test";
import { Hono } from "hono";
import { ObjectId } from "mongodb";
import { createMockMongo } from "../test/mockMongo";
import { authRoutes } from "./auth";

const app = new Hono().route("/auth", authRoutes);

function setupAuthMocks() {
  const user = {
    _id: new ObjectId(),
    email: "alice@example.test",
    username: "alice",
    name: "Alice Smith",
    passwordHash: "hashed",
    emailVerified: true,
    _creationTime: Date.now(),
  };

  const usersList: Array<Record<string, unknown> & { _id: ObjectId }> = [user];

  createMockMongo(
    {
      users: usersList,
      verificationTokens: [],
    },
    {
      tokens: {
        "alice-token": user._id.toHexString(),
      },
    },
  );

  return { user, usersList };
}

afterEach(() => mock.restore());

describe("user profile name", () => {
  test("GET /auth/:id returns name and PUT /auth/:id updates, trims, and validates name", async () => {
    const { user } = setupAuthMocks();
    const path = `/auth/${user._id.toHexString()}`;
    const headers = {
      "Content-Type": "application/json",
      Authorization: "Bearer alice-token",
    };

    const getRes = await app.request(path, { headers });
    expect(getRes.status).toBe(200);
    expect((await getRes.json()).name).toBe("Alice Smith");

    const updateRes = await app.request(path, {
      method: "PUT",
      headers,
      body: JSON.stringify({ name: "  Alice   Liddell  " }),
    });
    expect(updateRes.status).toBe(200);
    expect((await updateRes.json()).name).toBe("Alice Liddell");

    const getAfterUpdate = await app.request(path, { headers });
    expect((await getAfterUpdate.json()).name).toBe("Alice Liddell");

    const tooLongRes = await app.request(path, {
      method: "PUT",
      headers,
      body: JSON.stringify({ name: "a".repeat(101) }),
    });
    expect(tooLongRes.status).toBe(400);

    const clearRes = await app.request(path, {
      method: "PUT",
      headers,
      body: JSON.stringify({ name: "   " }),
    });
    expect(clearRes.status).toBe(200);
    expect((await clearRes.json()).name).toBe("");

    for (const invalidName of [null, 42, { first: "Alice" }, "Alice\u200B", "Ali\u202Ece", "A\u0000B"]) {
      const invalidRes = await app.request(path, {
        method: "PUT",
        headers,
        body: JSON.stringify({ name: invalidName }),
      });
      expect(invalidRes.status).toBe(400);
    }
  });

  test("POST /auth/register normalizes valid names and rejects invalid or invisible names", async () => {
    const { usersList } = setupAuthMocks();
    const headers = { "Content-Type": "application/json" };

    const validRes = await app.request("/auth/register", {
      method: "POST",
      headers,
      body: JSON.stringify({
        email: "bob@example.test",
        username: "bob",
        password: "password123",
        name: "  Bob   Builder  ",
      }),
    });
    expect(validRes.status).toBe(201);
    expect(usersList.find((u) => u.username === "bob")?.name).toBe("Bob Builder");

    const blankRes = await app.request("/auth/register", {
      method: "POST",
      headers,
      body: JSON.stringify({
        email: "carol@example.test",
        username: "carol",
        password: "password123",
        name: "   ",
      }),
    });
    expect(blankRes.status).toBe(201);
    expect(usersList.find((u) => u.username === "carol")?.name).toBeUndefined();

    for (const badName of [null, 123, "a".repeat(101), "\u200B", "Dan\u202E"]) {
      const badRes = await app.request("/auth/register", {
        method: "POST",
        headers,
        body: JSON.stringify({
          email: "dan@example.test",
          username: "dan",
          password: "password123",
          name: badName,
        }),
      });
      expect(badRes.status).toBe(400);
    }
  });
});
