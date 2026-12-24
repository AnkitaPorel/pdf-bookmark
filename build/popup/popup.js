const statusEl = document.getElementById("status");
const logsEl = document.getElementById("logs");
const pathInput = document.getElementById("pdfPath");
const savedEl = document.getElementById("saved");
const helperEl = document.getElementById("helper");
let entries = [];

function render() {
  logsEl.textContent = entries.length
    ? entries.map((e) => `${e.time} ${e.message}`).join("\n")
    : "(no logs yet)";
  logsEl.scrollTop = logsEl.scrollHeight;
}

function refreshSaved() {
  const path = pathInput.value.trim();
  if (!path) {
    savedEl.textContent = "Saved position: -";
    return;
  }
  browser.runtime
    .sendMessage({ type: "GET_SAVED_PAGE", path })
    .then((entry) => {
      savedEl.textContent = entry
        ? `Saved position: page ${entry.page} (${entry.updatedAt})`
        : "Saved position: none yet";
    })
    .catch(() => {});
}

function loadLogs() {
  browser.runtime
    .sendMessage({ type: "GET_LOGS" })
    .then((res) => {
      entries = res.logs;
      statusEl.textContent = "Extension is active";
      render();
    })
    .catch((err) => {
      statusEl.textContent = "Error: " + err.message;
    });
}

browser.runtime.onMessage.addListener((message) => {
  if (message && message.type === "LOG_ENTRY") {
    entries.push(message.entry);
    render();
  }
});

document.getElementById("open").addEventListener("click", () => {
  const path = pathInput.value.trim();
  if (!path) return;
  browser.runtime
    .sendMessage({ type: "OPEN_PDF", path })
    .then(() => window.close())
    .catch((err) => {
      statusEl.textContent = "Error: " + err.message;
    });
});

fetch("http://127.0.0.1:8765/")
  .then(() => {
    helperEl.textContent = "Local server: running";
  })
  .catch(() => {
    helperEl.textContent = "Local server: NOT running (run install.py)";
  });

pathInput.addEventListener("change", refreshSaved);

document.getElementById("ping").addEventListener("click", () => {
  browser.runtime
    .sendMessage({ type: "PING" })
    .then((res) => {
      statusEl.textContent = "PONG from background at " + res.time;
      loadLogs();
    })
    .catch((err) => {
      statusEl.textContent = "Error: " + err.message;
    });
});

document.getElementById("clear").addEventListener("click", () => {
  browser.runtime.sendMessage({ type: "CLEAR_LOGS" }).then(loadLogs).catch(loadLogs);
});

loadLogs();
refreshSaved();
