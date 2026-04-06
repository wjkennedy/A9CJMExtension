Customer Journey Mapper (Browser Extension)

Quick start
- Load as an unpacked extension:
  - Chrome: chrome://extensions → Enable Developer mode → Load unpacked → select the `extension/` folder.
  - Firefox (WebExtension MV2 compatibility may vary): about:debugging → This Firefox → Load Temporary Add-on → select `manifest.json`.
- Open Options and set Jira details if you want to test submit.
- Click the toolbar icon:
  - Start to begin recording events and network.
  - Mark Success/Failure to annotate; failures also capture a screenshot.
  - Stop & Export to download `journey.json` and `network.har`.
  - Submit to Jira to create a parent Journey issue and Bug subtasks for failures.

Notes
- DevTools HAR: Open DevTools to enable richer network capture. With Options → “Prefer DevTools capture” on, the exported HAR will use DevTools entries when available.
- Allowlist: Set domains in Options to restrict capture. If empty, all domains are allowed.
- Redaction: Regex patterns in Options apply to URLs (and later may apply to headers/bodies if enabled).
- Jira attachments: On submit, the extension attaches journey.json, network.har, and any screenshots to the parent issue.
- Jira entity properties: Optionally writes structured metadata to the parent issue (and each failure sub-issue) via Jira Cloud Issue Properties (default keys: `cjm.session`, `cjm.failure`). Intended for consumption by a Jira Forge control-plane app.
- QR code: Generated offline in the extension as an SVG image and attached to the parent issue. The popup can display it immediately after submission. External QR is optional and off by default.
- Forge control plane (notify): Optionally POST a summary payload to your Forge app webtrigger after Jira submission. Configure URL and a bearer secret in Options. The sample Forge app in `forge-app/` stores the payload in `cjm.control` on the parent issue.
- Geolocation and VPN detection are not automatic; you can extend the content script to prompt and include those details.
- This is an MVP scaffold intended for iterative hardening and PII-safe redaction.
