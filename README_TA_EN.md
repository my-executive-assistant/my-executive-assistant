# MY EXECUTIVE ASSISTANT — Website (Offline-first)

## Included in this starter
- Responsive desktop/mobile dashboard
- Tamil / English interface toggle
- Dark / light theme toggle
- Appointments and meetings
- Pending works with priority
- Call reminders with click-to-call link
- Follow-up tracker
- Local browser storage (no Supabase/Firebase)
- Monthly appointment report using browser Print → Save as PDF
- Basic PWA service worker cache for offline reopening after first load

## Run locally
For service worker/offline support, serve this folder through a local web server (not by opening index.html directly).
Examples:
- VS Code: install Live Server, right-click `index.html` → Open with Live Server
- Python: `python -m http.server 8000`, then open `http://localhost:8000`

## Important limitations
- Records are stored in the browser on this device. Clearing browser data can erase them.
- This starter does not sync between devices and has no cloud backup.
- Browser notifications are best-effort and require permission. Reminders are checked while the app page is open; reliable background reminders need a hosted push-notification backend or native app.
- PDF export opens a printable report; choose “Save as PDF” in the print dialog.
- The Google Fonts import improves Tamil typography when online; system fallback fonts are used offline.
- Use the app on a personal, locked device. Add export/import backup before relying on it for critical records.
