# Build instructions

Requirements: Node.js 20+ (built/tested with Node 24), npm.

```
npm ci
npm run typecheck
npm test
npm run build
npm run start        # production server, http://localhost:3000
# or for development:
npm run dev
```

Kart game route: /games/kart-smash
Reports + QA screenshots: REPORTS-29DEC/ folder.
No .env needed for guest/offline play (Firebase optional, as before).
