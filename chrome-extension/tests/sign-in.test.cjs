const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

test("only the pending Hold My Mail callback can complete sign-in", async () => {
  let updated;
  let pendingSignIn;
  const credentials = [];
  const closed = [];
  const event = { addListener() {} };
  const chrome = {
    tabs: {
      onUpdated: { addListener(listener) { updated = listener; } },
      onActivated: event,
      sendMessage: async () => {},
      remove: async id => closed.push(id),
    },
    windows: { onFocusChanged: event },
    runtime: { onMessage: event, onInstalled: event, onStartup: event },
    storage: {
      onChanged: event,
      session: {
        get: async () => ({ pendingSignIn }),
        remove: async () => { pendingSignIn = undefined; },
      },
      local: { set: async value => { credentials.push(value); } },
    },
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../background.js"), "utf8"), {
    chrome, URL, URLSearchParams, importScripts() {}, APP_BASE: "https://holdmymail.app",
    isCheckableUrl: () => true, getAuth: async () => null,
  });

  const callback = "https://holdmymail.app/auth/extension-callback?state=random#hmm_user=user&hmm_token=token";
  async function navigate(tabId, url) {
    updated(tabId, { url });
    await new Promise(resolve => setImmediate(resolve));
  }
  await navigate(42, callback);
  pendingSignIn = { tabId: 42, state: "random", expires: Date.now() - 1 };
  await navigate(42, callback);
  pendingSignIn.expires = Date.now() + 60_000;
  await navigate(42, callback.replace("holdmymail.app", "example.org"));
  await navigate(42, callback.replace("extension-callback", "other"));
  await navigate(43, callback);
  await navigate(42, callback.replace("random", "wrong"));
  assert.equal(credentials.length, 0);
  assert.deepEqual(closed, []);
  await navigate(42, callback);
  await navigate(42, callback);
  assert.equal(credentials.length, 1);
  assert.equal(credentials[0].token, "token");
  assert.deepEqual(closed, [42]);
});
