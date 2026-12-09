# Hold My Mail – Save Links (Chrome Extension)

A Chrome extension for quickly saving links to your Hold My Mail account.

## File Overview

| File                | Purpose                                                                                            |
| ------------------- | -------------------------------------------------------------------------------------------------- |
| `manifest.json`     | Extension config (Manifest V3) — declares permissions, popup, icons, and background service worker |
| `popup.html`        | The UI that appears when you click the extension icon in the toolbar                               |
| `popup.css`         | Styles for the popup                                                                               |
| `popup.js`          | Popup logic — view toggling, form handling, saving links via the API                               |
| `background.js`     | Service worker that runs in the background — watches for the auth callback and stores the token    |
| `icons/`            | Extension icons (16, 48, 128px PNGs + source SVG)                                                  |
| `generate-icons.js` | Node script that renders the PNG icons from the source SVG                                   |

## How Authentication Works

The popup asks the service worker to open the Hold My Mail callback in a new tab. The worker records the tab ID, a random state value and a 15-minute expiry in session storage. After sign-in, the frontend returns the account ID and token in the URL fragment. The worker accepts the result only on the expected origin, path and tab with matching state, consumes the pending request, stores the credentials locally and closes the tab.

## Saving links

Open the popup to edit the URL, title, tags and description. The visibility control sets whether the link appears in the public feed. Adding a marking captures the entire visible tab and previews the screenshot before upload. Save Link submits the form to the Hold My Mail API. Opening a saved marked link scrolls to its marking. Visiting the page directly leaves the marking hidden.

## Development

1. Go to `chrome://extensions`
2. Enable **Developer Mode**
3. Click **Load unpacked** and select this `chrome-extension/` folder
4. Click the extension icon in the toolbar to use it

To regenerate icons, run `bun install --frozen-lockfile` and then `node generate-icons.js`.

### Configuration

[shared.js](shared.js) defines the API and frontend URLs in `API_BASE` and `APP_BASE`. If you change the API origin, also update `host_permissions` in [manifest.json](manifest.json).

## License

This extension is licensed under the [MIT License](LICENSE).
