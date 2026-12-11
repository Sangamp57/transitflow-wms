"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  hashPassword, verifyPassword, createToken, hashToken,
  permissionsOf, can, publicUser
} = require("../server/security");

test("passwords are hashed with scrypt and verify correctly", () => {
  const hash = hashPassword("correct horse battery staple");
  assert.match(hash, /^scrypt\$[0-9a-f]+\$[0-9a-f]+$/);
  assert.equal(verifyPassword("correct horse battery staple", hash), true);
  assert.equal(verifyPassword("wrong password", hash), false);
  assert.equal(verifyPassword("anything", "not-a-hash"), false);
});

test("tokens are unique and hashed deterministically", () => {
  const first = createToken();
  const second = createToken();
  assert.notEqual(first, second);
  assert.ok(first.length >= 40);
  assert.equal(hashToken(first), hashToken(first));
  assert.equal(hashToken(first).length, 64);
  assert.notEqual(hashToken(first), hashToken(second));
});

test("permissionsOf accepts JSON strings and arrays", () => {
  assert.deepEqual(permissionsOf({ permissions: '["inventory","reports"]' }), ["inventory", "reports"]);
  assert.deepEqual(permissionsOf({ permissions: ["*"] }), ["*"]);
  assert.deepEqual(permissionsOf({ permissions: "not-json" }), []);
  assert.deepEqual(permissionsOf(null), []);
});

test("can honours wildcard and specific permissions", () => {
  assert.equal(can({ permissions: ["*"] }, "admin"), true);
  assert.equal(can({ permissions: ["inventory"] }, "inventory"), true);
  assert.equal(can({ permissions: ["inventory"] }, "admin"), false);
  assert.equal(can({ permissions: [] }, null), true);
});

test("publicUser exposes only safe display fields", () => {
  const user = publicUser({
    id: 7,
    name: "Sangam Paudel",
    role: "Warehouse Manager",
    email: "manager@transitflow.local",
    title: "Operations lead",
    password_hash: "never-return-this",
    permissions: '["inventory","reports"]'
  });
  assert.deepEqual(user, {
    id: 7,
    name: "Sangam Paudel",
    initials: "SP",
    role: "Warehouse Manager",
    email: "manager@transitflow.local",
    title: "Operations lead",
    permissions: ["inventory", "reports"]
  });
  assert.equal("password_hash" in user, false);
});
