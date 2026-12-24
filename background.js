const LOG_KEY = "pdf-bookmark:logs";
const POSITIONS_KEY = "pdf-bookmark:positions";
const HELPER_ORIGIN = "http://127.0.0.1:8765";
const NATIVE_HOST = "pdf_bookmark_host";
const MAX_LOGS = 100;
let logs = [];
let positions = {};
let nativePort = null;
const restoredTabs = new Set();
const redirectedTabs = new Set();

function formatArgs(args) {
  return args
    .map((arg) => {
      if (typeof arg === "string") return arg;
      try {
        return JSON.stringify(arg);
      } catch (e) {
        return String(arg);
      }
    })
    .join(" ");
}

function log(...args) {
  const entry = {
    time: new Date().toISOString(),
    message: formatArgs(args)
  };
  console.log("[pdf-bookmark]", entry.time, ...args);
  logs.push(entry);
  if (logs.length > MAX_LOGS) logs.shift();
  browser.storage.local.set({ [LOG_KEY]: logs.slice(-MAX_LOGS) }).catch(() => {});
  browser.runtime.sendMessage({ type: "LOG_ENTRY", entry }).catch(() => {});
}

function isPdfUrl(url) {
  return typeof url === "string" && /\.pdf(\?|#|$)/i.test(url);
}

function helperBaseUrl(path) {
  return `${HELPER_ORIGIN}/pdf?path=${encodeURIComponent(path)}`;
}

function pageFromHash(hash) {
  const match = /(?:^|&)page=(\d+)/.exec((hash || "").replace(/^#/, ""));
  return match ? Number(match[1]) : null;
}

function parseHelperUrl(rawUrl) {
  if (typeof rawUrl !== "string") return null;
  try {
    const url = new URL(rawUrl);
    if (url.origin !== HELPER_ORIGIN || url.pathname !== "/pdf") return null;
    const path = url.searchParams.get("path");
    if (!path) return null;
    return {
      path,
      page: pageFromHash(url.hash),
      base: `${url.origin}${url.pathname}${url.search}`
    };
  } catch (e) {
    return null;
  }
}

function parseFilePdfUrl(rawUrl) {
  if (typeof rawUrl !== "string" || !rawUrl.startsWith("file://")) return null;
  try {
    const url = new URL(rawUrl);
    const path = decodeURIComponent(url.pathname);
    return /\.pdf$/i.test(path) ? { path, page: pageFromHash(url.hash) } : null;
  } catch (e) {
    return null;
  }
}

function savePosition(path, page) {
  const entry = { page, updatedAt: new Date().toISOString() };
  positions[path] = entry;
  browser.storage.local.set({ [POSITIONS_KEY]: positions }).catch(() => {});
  log("AUTO-SAVED page", page, "for", path);
}

function handleTabUrl(tabId, url) {
  const helper = parseHelperUrl(url);
  if (helper) {
    redirectedTabs.delete(tabId);
    if (helper.page) {
      savePosition(helper.path, helper.page);
      return;
    }
    if (restoredTabs.has(tabId)) return;
    const saved = positions[helper.path];
    if (saved && saved.page) {
      restoredTabs.add(tabId);
      const restoreUrl = `${helper.base}#page=${saved.page}`;
      log("RESTORING page", saved.page, "for", helper.path);
      browser.tabs.update(tabId, { url: restoreUrl }).catch((err) => log("restore error:", String(err)));
    }
    return;
  }

  const filePdf = parseFilePdfUrl(url);
  if (filePdf && !redirectedTabs.has(tabId)) {
    redirectedTabs.add(tabId);
    const page = filePdf.page || (positions[filePdf.path] && positions[filePdf.path].page);
    const redirectUrl = helperBaseUrl(filePdf.path) + (page ? `#page=${page}` : "");
    log("REDIRECT file:// PDF ->", redirectUrl);
    browser.tabs.update(tabId, { url: redirectUrl }).catch((err) => {
      redirectedTabs.delete(tabId);
      log("redirect error:", String(err));
    });
    return;
  }

  if (!filePdf) {
    restoredTabs.delete(tabId);
    redirectedTabs.delete(tabId);
  }
}

function connectNativeHost() {
  try {
    nativePort = browser.runtime.connectNative(NATIVE_HOST);
    nativePort.onMessage.addListener((msg) => {
      log("native host:", JSON.stringify(msg));
    });
    nativePort.onDisconnect.addListener(() => {
      const err = browser.runtime.lastError;
      log("native host disconnected:", err ? err.message : "closed");
      nativePort = null;
    });
    nativePort.postMessage({ type: "status" });
    log("native host connected");
  } catch (err) {
    log("native host connect failed:", String(err), "- run install.py");
  }
}

browser.storage.local
  .get([LOG_KEY, POSITIONS_KEY])
  .then((data) => {
    logs = Array.isArray(data[LOG_KEY]) ? data[LOG_KEY] : [];
    positions = data[POSITIONS_KEY] && typeof data[POSITIONS_KEY] === "object" ? data[POSITIONS_KEY] : {};
    log("background script loaded");
    if (typeof browser.extension.isAllowedFileSchemeAccess === "function") {
      log("local file access:", browser.extension.isAllowedFileSchemeAccess());
    }
  })
  .catch(() => log("background script loaded"));

connectNativeHost();

browser.runtime.onInstalled.addListener((details) => {
  log("onInstalled:", details.reason);
});

browser.runtime.onStartup.addListener(() => {
  log("onStartup: extension loaded");
});

browser.tabs.onCreated.addListener((tab) => {
  log("tabs.onCreated:", tab.id, tab.url);
});

browser.tabs.onRemoved.addListener((tabId) => {
  restoredTabs.delete(tabId);
  redirectedTabs.delete(tabId);
});

browser.tabs.onActivated.addListener((info) => {
  browser.tabs
    .get(info.tabId)
    .then((tab) => {
      log("tabs.onActivated:", tab.id, tab.url);
      handleTabUrl(tab.id, tab.url);
    })
    .catch((err) => log("tabs.onActivated error:", String(err)));
});

browser.tabs.onCreated.addListener((tab) => {
  log("tabs.onCreated:", tab.id, tab.url);
  if (tab.url) handleTabUrl(tab.id, tab.url);
});

browser.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  const url = changeInfo.url || tab.url;
  if (changeInfo.url || changeInfo.status === "complete") {
    log("tabs.onUpdated:", tabId, changeInfo.status || "url-changed", url);
  }
  if (isPdfUrl(changeInfo.url)) {
    log("PDF detected:", changeInfo.url);
  }
  handleTabUrl(tabId, url);
});

browser.runtime.onMessage.addListener((message, sender) => {
  if (!message || typeof message.type !== "string") return;

  if (message.type === "GET_LOGS") {
    return Promise.resolve({ logs: logs.slice() });
  }
  if (message.type === "PING") {
    log("PING received from", sender.url || "unknown sender");
    return Promise.resolve({ ok: true, time: new Date().toISOString() });
  }
  if (message.type === "CLEAR_LOGS") {
    logs = [];
    browser.storage.local.remove(LOG_KEY).catch(() => {});
    log("logs cleared");
    return Promise.resolve({ ok: true });
  }
  if (message.type === "GET_SAVED_PAGE") {
    const entry = positions[message.path] || null;
    log("GET_SAVED_PAGE:", message.path, "->", entry ? entry.page : "none");
    return Promise.resolve(entry);
  }
  if (message.type === "OPEN_PDF") {
    const path = message.path;
    if (!path) return Promise.resolve({ ok: false });
    const saved = positions[path];
    const url = helperBaseUrl(path) + (saved && saved.page ? `#page=${saved.page}` : "");
    log("OPEN_PDF:", url);
    return browser.tabs.create({ url }).then(() => ({ ok: true, url }));
  }
});
