# Nestly — Family chats in. To-dos out.

Nestly is an installable mobile-first PWA & shared household task/reminder platform built with React, TypeScript, Tailwind CSS, Gemini AI structured JSON extraction, and dual backend support:

1. **Node + SQLite / Turso Backend (`server/`)**: Server-Sent Events (`/api/events`) real-time sync, server-side background reminder & overdue scheduler, multi-task AI extraction, shared checklists, rate-limited partner nudges, and persistent cloud SQLite via **Turso** (or zero-config local SQLite).
2. **Firebase Stack (`firebase.json`, `firestore.rules`, `functions/`, `public/firebase-messaging-sw.js`)**: Firebase Auth, Cloud Firestore with household-scoped security rules, Cloud Functions v2, and Firebase Cloud Messaging (FCM).

## Quick Start (Local Full-Stack Mode)

```bash
cd nestly
cp .env.example .env
# Optional: set GEMINI_API_KEY in .env to use Google AI Studio Gemini models
npm install
npm run dev
```

- Frontend: `http://localhost:5173`
- Backend API & SSE: `http://127.0.0.1:8787`
- Pre-seeded Demo Accounts (Household **"Our Home"**, invite code `HOME24`):
  - **Akash**: `akash@nestly.app` / `nestly123`
  - **Maya**: `maya@nestly.app` / `nestly123`

## Free Cloud Deployment (Render + Turso + Google AI Studio — \$0, No Card)

1. **Create a free Turso database** at [turso.tech](https://turso.tech):
   - Create a database (e.g. `nestly`), copy its `libsql://...` URL (`TURSO_DATABASE_URL`), and generate an auth token (`TURSO_AUTH_TOKEN`).
2. **Get a free Gemini API key** at [aistudio.google.com](https://aistudio.google.com) (`GEMINI_API_KEY`).
3. **Deploy to Render** using the included `render.yaml` Blueprint:
   - Push this folder to GitHub, open [dashboard.render.com](https://dashboard.render.com) → **New + → Blueprint** (or **Web Service**), and select the repo.
   - Paste `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, and `GEMINI_API_KEY` when prompted (`NESTLY_SESSION_SECRET` is auto-generated).
   - Render builds the PWA (`npm install && npm run build`) and starts the single-port server (`npm start`).

## Firebase Production Setup (Alternative)

1. Enable **Authentication (Email/Password)**, **Cloud Firestore**, **Cloud Functions**, and **Cloud Messaging**.
2. Fill in `VITE_FIREBASE_*` in `.env` and deploy:
   ```bash
   firebase functions:secrets:set GEMINI_API_KEY
   firebase deploy --only firestore,functions,hosting
   ```

## Testing & Verification

```bash
npm test       # End-to-end API, privacy, multi-task AI, checklists, nudges, recurrence & scheduler tests
npm run build  # TypeScript check (tsc --noEmit) + production Vite PWA build
```
