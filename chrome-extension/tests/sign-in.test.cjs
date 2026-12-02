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
      onRemoved: event,
      sendMessage: async () => {},
      remove: async id => closed.push(id),
    },
    windows: { onFocusChanged: event },
    runtime: { onMessage: event, onInstalled: event, onStartup: event },
    storage: {
      onChanged: event,
      session: {
        get: async () => ({ pendingSignIn }),
        remove: async key => { if (key === "pendingSignIn") pendingSignIn = undefined; },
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

test("pin attempts are scoped to the current tab, URL and attempt ID", async () => {
  const events = {};
  const event = name => ({ addListener(fn) { events[name] = fn; } });
  const session = new Map();
  const url = "https://example.org/article";
  const popup = { id: "extension", url: "chrome-extension://extension/popup.html" };
  const chrome = {
    tabs: {
      onUpdated: event("updated"), onRemoved: event("removed"), onActivated: event("activated"),
      get: async id => ({ id, url }),
    },
    windows: { onFocusChanged: event("focus") },
    runtime: {
      id: popup.id, getURL: path => "chrome-extension://extension/" + path,
      onMessage: event("message"), onInstalled: event("installed"), onStartup: event("startup"),
    },
    storage: {
      onChanged: event("storage"),
      session: {
        get: async key =>
          key === null
            ? Object.fromEntries(session.entries())
            : { [key]: session.get(key) },
        set: async items => { for (const [key, value] of Object.entries(items)) session.set(key, value); },
        remove: async keys => {
          for (const key of Array.isArray(keys) ? keys : [keys]) session.delete(key);
        },
      },
    },
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../background.js"), "utf8"), {
    chrome, URL, URLSearchParams, importScripts() {}, APP_BASE: "https://holdmymail.app",
    isCheckableUrl: value => value.startsWith("https://"),
  });
  const send = (message, sender) => new Promise(resolve => events.message(message, sender, resolve));
  const tab = { id: 4, url };
  const page = { id: popup.id, frameId: 0, tab, url };
  assert.equal(await send({ type: "START_PIN_SESSION", tabId: tab.id, url, attempt: "one" }, popup), true);
  assert.equal(await send({ type: "START_PIN_SESSION", tabId: tab.id, url, attempt: "two" }, popup), true);
  await send({ type: "CANCEL_PIN", attempt: "one" }, page);
  assert.equal(session.has("pin:4:one"), false);
  assert.equal(session.get("pin:4:two").attempt, "two");
  await send({ type: "CANCEL_PIN", attempt: "two" }, page);
  assert.equal(session.has("pin:4:two"), false);
  await send({ type: "START_PIN_SESSION", tabId: tab.id, url, attempt: "three" }, popup);
  events.removed(tab.id);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(session.has("pin:4:three"), false);
});
