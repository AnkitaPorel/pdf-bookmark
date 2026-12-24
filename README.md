# PDF Bookmark

A Firefox extension that remembers the last page of a local PDF and reopens it on that page, using Firefox's built-in PDF viewer.

## How it works

Firefox's built-in PDF viewer is privileged browser UI, so extensions cannot read its internal page number directly. Firefox's PDF.js viewer only writes the current page into the URL fragment (`#page=N`) for `http(s)` URLs when `pdfjs.historyUpdateUrl` is enabled; `file:` URLs are excluded.

PDF Bookmark bridges this with a local-only HTTP server:

1. On load, the extension connects to the `pdf_bookmark_host` native messaging host. Firefox launches it automatically (no terminal session needed), and it starts a PDF server on `http://127.0.0.1:8765`.
2. Opening a `file://` PDF causes the extension to redirect that tab to `http://127.0.0.1:8765/pdf?path=<encoded-path>`, adding `#page=<saved>` when a position exists.
3. Firefox's built-in viewer renders the PDF with its normal interface and, on page changes, updates the tab URL to `...#page=N&zoom=...`.
4. `tabs.onUpdated` observes `#page=N` and saves `path -> page` in `storage.local` automatically. No click is required.

The helper limits requests to `.pdf` files inside allowed roots (`~`, `/media`, `/mnt` by default) and serves only `127.0.0.1`. Nothing is transmitted outside the machine.

## Requirements

- Firefox 153+ (local file access permission) on Linux; older versions can still use the popup's **Open PDF** button but will not auto-redirect `file://` tabs.
- Python 3.
- For permanently installed unsigned builds, Firefox ESR / Developer Edition with `xpinstall.signatures.required=false`; for standard Firefox Release, a Mozilla-signed XPI (see below).
- On Snap Firefox, `xdg-desktop-portal` with the `org.freedesktop.portal.WebExtensions` interface.

## Setup

### 1. Install the native messaging host (once)

```sh
python3 /home/ankita/pdf-bookmark/install.py
```

This writes `~/.mozilla/native-messaging-hosts/pdf_bookmark_host.json` and marks `native_host.py` executable. Firefox starts `native_host.py` on demand whenever the extension loads; you do not need to run a server manually.

To allow additional directories, edit `DEFAULT_ROOTS` in `helper.py` (or pass roots to `helper.py --root ...` when running it standalone for debugging).

### 2. Enable page tracking in Firefox

In `about:config`, set:

```
pdfjs.historyUpdateUrl = true
```

This persists in the Firefox profile. Without it, the built-in viewer does not emit `#page=N` URL updates and automatic saving will not work.

### 3. Install the extension

**Permanent (standard Firefox Release):**

```sh
python3 /home/ankita/pdf-bookmark/package.py
```

Submit `pdf-bookmark.xpi` as an unlisted add-on at `https://addons.mozilla.org/developers/addon/submit/1`, or sign from the clean `build/` directory with:

```sh
npx web-ext sign --source-dir=/home/ankita/pdf-bookmark/build \
  --artifacts-dir=/home/ankita/pdf-bookmark/signed --channel=unlisted \
  --api-key="$AMO_JWT_ISSUER" --api-secret="$AMO_JWT_SECRET"
```

Then install the signed `.xpi` once via `about:addons` -> gear menu -> **Install Add-on From File**. Because the extension uses `nativeMessaging` and `file:///*`, AMO may request source code review; provide a zip of this project excluding `signed/`.

**Development (temporary, resets on browser close):**

In `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on** and select `manifest.json`.

### 4. Grant permissions

In `about:addons` -> PDF Bookmark -> Permissions, enable **Access local files on your computer**. This permission is per-install and must be granted again after reinstalling or switching to a signed XPI.

If the popup log shows `native host disconnected` on Snap Firefox, set `widget.use-xdg-desktop-portal.native-messaging-proxy` to `2` in `about:config` and reload the extension.

## Usage

- **Automatic:** open any local PDF normally. The tab redirects to the local server (briefly showing page 1) and jumps to the last saved page. Scroll or change pages and the position is saved automatically. Close the tab and reopen the same PDF to resume.
- **Popup:** enter an absolute path and click **Open PDF** to open through the local server directly (also shows the saved position, server status, and live logs).
- **Logs:** the popup streams background events, including `native host connected`, `REDIRECT file:// PDF -> ...`, `AUTO-SAVED page N`, and `RESTORING page N`. Use **Run test (PING)** to verify messaging and **Clear logs** to reset the log buffer.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| No `REDIRECT file:// PDF` lines | Enable **Access local files on your computer** in `about:addons`. |
| `native host disconnected` | Run `install.py`; on Snap Firefox set `widget.use-xdg-desktop-portal.native-messaging-proxy=2`. |
| `Local server: NOT running` | Native host did not start; check the first log lines. |
| PDF opens, but page is not saved | `pdfjs.historyUpdateUrl` must be `true` in `about:config`. |
| `404` on a PDF | Path is outside allowed roots or not a `.pdf` file. |
| Duplicate instances | Remove the temporary add-on in `about:debugging` after installing the signed XPI. |

## Project files

- `manifest.json` - Manifest V2 extension manifest, permissions, popup, and data collection declaration.
- `background.js` - Tab monitoring, `#page=N` parsing, position storage, `file://` redirection, native host connection.
- `popup/popup.html`, `popup/popup.js` - Toolbar popup UI and live log viewer.
- `helper.py` - Root-restricted PDF HTTP server with HTTP Range (`206`) support; also runnable standalone with `--root` and `--port`.
- `native_host.py` - Stdio native messaging host that starts `helper.py`'s server and answers status messages.
- `install.py` - Installs the native messaging host manifest for the extension ID.
- `package.py` - Builds `pdf-bookmark.xpi` and the clean `build/` signing source.
- `icons/` - Add-on icons.

## Limitations

- Requires Firefox's built-in PDF viewer to be enabled for PDFs.
- Redirecting `file://` tabs through `tabs.update` causes a brief initial load of page 1 before jumping to the saved page.
- Positions are stored locally per absolute file path; renaming or moving a PDF starts a new position.
- The native messaging host stays alive while the extension is loaded and exits when Firefox closes it.
