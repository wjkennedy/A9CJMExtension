Customer Journey Mapper – Forge App

What it provides
- Issue panel (UI Kit) on Jira issues titled "Customer Journey" that reads the parent issue property `cjm.session` and displays a concise summary (runId, counts, attachments, link to open the issue).
- Webtrigger endpoint to receive notifications from the browser extension after submission. It validates an optional bearer secret and writes a control-plane property `cjm.control` on the parent issue with the payload for auditing/action.

Install and run
1) Install Forge CLI and log in
   - npm i -g @forge/cli
   - forge login
2) Update manifest app id
   - Edit `manifest.yml` → set `app.id` to a generated app id (forge register).
3) Deploy and install
   - forge deploy
   - forge install --product jira
4) Set webhook secret (optional but recommended)
   - forge variables set FORGE_WEBHOOK_SECRET "your-secret"
5) Get the webhook URL
   - forge webtrigger create --function notify
   - Copy the URL and paste it into the extension Options → Forge Webhook URL. If you set a secret, paste it as the Forge Webhook Secret.

Scopes
- read/write issue and properties, attachments.

Notes
- The panel uses UI Kit and reads property `cjm.session` written by the extension. You can change the property key in code if you customize it.
- The webtrigger currently stores the notification payload under `cjm.control`. Extend this to kick off workflows, transition issues, or sync to external systems.

