# Gentleman Gym — Express.js Backend Deployment Guide (Render Web Service)

This directory (`backend/`) contains a standalone **Node.js + Express.js** REST API integrated with your existing **Supabase PostgreSQL** database, **Row Level Security (RLS)** policies, and **Supabase Auth**.

> Your existing React + Vite frontend repository (`gentleman-gym-main/`) and all SQL migrations (`gentleman-gym-main/supabase/`) are preserved untouched.

---

## 1. Architecture & Security Model

- **Server:** Express 4 (`src/app.js`, `src/server.js`) binding to `0.0.0.0:$PORT`
- **Supabase Integration:** Uses `SUPABASE_URL` and `SUPABASE_ANON_KEY` **only** (`src/config/env.js` refuses to start if a `service_role` or `sb_secret_` key is supplied).
- **RLS Enforcement:** Authenticated requests verify the caller's Supabase JWT via `auth.getUser(token)` and execute queries using a per-request scoped client (`Authorization: Bearer <token>`), so PostgreSQL RLS (`is_admin()`, `auth.uid() = id`) is enforced at the database layer.
- **Admin Protection:** All admin endpoints check `requireAuth` + `requireAdmin` (verifying an active row in `public.admin_profiles`), returning `401` without a valid token and `403` for normal users.
- **Validation & Rate Limiting:** Zod schema validation (`src/utils/validation.js`), Helmet headers, strict CORS allowlisting, redacted JSON logs (`src/utils/logger.js`), and `express-rate-limit` on `/api`, `/api/auth/*`, and `POST /api/enquiries`.

---

## 2. API Endpoints Summary

| Resource | Public Endpoints | Protected / Admin Endpoints |
| --- | --- | --- |
| **Health** | `GET /health` | — |
| **Auth / User** | `POST /api/auth/register`, `/login`, `/refresh`, `/forgot-password` | `GET /api/auth/me`, `PATCH /api/auth/me`, `POST /api/auth/reset-password`, `POST /api/auth/logout` |
| **Enquiries** | `POST /api/enquiries` *(calls `submit_enquiry` RPC)* | Admin: `GET /api/enquiries`, `GET /api/enquiries/stats`, `PATCH /api/enquiries/:id`, `DELETE /api/enquiries/:id` |
| **Members** | — | Admin: `GET/POST /api/members`, `PATCH/DELETE /api/members/:id`, `PATCH /api/members/:id/status`, `GET /api/members/:id/history`, `POST /api/members/:id/memberships` |
| **Memberships** | `GET /api/memberships/public` | Admin: `GET/POST /api/memberships`, `PATCH/DELETE /api/memberships/:id`, `PATCH /api/memberships/:id/active` |
| **Trainers** | `GET /api/trainers/public` | Admin: `GET/POST /api/trainers`, `PATCH/DELETE /api/trainers/:id`, `PATCH /api/trainers/:id/active` |
| **Gallery** | `GET /api/gallery/public`, `GET /api/gallery/categories` | Admin: `GET/POST /api/gallery`, `PATCH/DELETE /api/gallery/:id`, `POST/PATCH/DELETE /api/gallery/categories` |
| **FAQs** | `GET /api/faqs/public` | Admin: `GET/POST /api/faqs`, `PATCH/DELETE /api/faqs/:id`, `PATCH /api/faqs/:id/active` |

---

## 3. Run & Test Locally

```bash
cd backend
cp .env.example .env    # fill in SUPABASE_URL, SUPABASE_ANON_KEY, and CORS_ALLOWED_ORIGINS
npm ci
npm test
npm run dev
```

Verify locally:

```bash
curl http://localhost:10000/health
```

---

## 4. Deploy to Render as a Web Service

### Option A: Standard Node.js Web Service (Recommended)

Push `backend/` to GitHub (either inside `gentleman-gym-fullstack` or as its own backend repository), then in **Render Dashboard → New + → Web Service**:

| Setting | Value |
| --- | --- |
| **Name** | `gentleman-gym-api` |
| **Runtime** | `Node` |
| **Branch** | `main` *(or your backend repo branch)* |
| **Root Directory** | `backend` *(leave blank if `backend/` is pushed as its own repository root)* |
| **Build Command** | `npm ci` |
| **Start Command** | `npm start` |
| **Health Check Path** | `/health` |

### Option B: Docker Web Service

A production `Dockerfile` is also included (`node:22-alpine`, non-root user, `npm ci --omit=dev`). Choose **Runtime: Docker** in Render if you prefer container builds.

### Required Environment Variables in Render

| Variable | Example / Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `NODE_VERSION` | `22` |
| `TRUST_PROXY` | `1` |
| `SUPABASE_URL` | `https://<your-project-ref>.supabase.co` |
| `SUPABASE_ANON_KEY` | Your Supabase **anon / publishable** key *(never `service_role`)* |
| `CORS_ALLOWED_ORIGINS` | `https://your-frontend.vercel.app,https://www.yourdomain.com` |
| `FRONTEND_URL` | `https://your-frontend.vercel.app` |

---

## 5. Post-Deploy Verification

1. **Health Check:** Open `https://<your-service>.onrender.com/health` → expect HTTP `200` with `{"status":"ok",...}`.
2. **Public Data:** `GET https://<your-service>.onrender.com/api/trainers/public` and `/api/faqs/public`.
3. **RBAC Check:** Call `GET /api/members` without a token (`401`) and with a normal user JWT (`403`).
4. **CORS Check:** Confirm requests from your Vercel frontend origin succeed and unknown origins are rejected (`403`).
