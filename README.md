# Kareem Almosafi — Portfolio

Personal portfolio of Kareem Almosafi, Java backend engineer and Software Engineering Team Lead at Maids.cc.

Plain HTML, CSS and JavaScript. No build step: open `index.html` or serve the folder.

## What's on the page

- **Live routing diagram** of ChatCC: messages flowing from WhatsApp, Telegram and Twilio through Kafka to agents and the AI responder, with a counter running at ChatCC's daily average of 186,000 messages.
- **Race condition replay**: Twilio status callbacks arriving out of order, with optimistic locking and Redis state caching switched on or off.
- Experience timeline, ventures (SouraPost, Erteqa), stack, recognition and contact.

Respects `prefers-reduced-motion`, keyboard accessible, responsive down to mobile.

## Run locally

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

## Deploy

Works as-is on GitHub Pages: Settings → Pages → Deploy from branch → `main` / root.
