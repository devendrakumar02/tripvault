# TripVault — AGENT.md

> Private Trip Photo Album Web App • Architecture, Features & Implementation Guide

## Purpose

Build a mobile-first private photo-sharing web app called **TripVault** where friends can create a trip album, join with a secret code (no email/password login), capture live camera photos or upload multiple gallery photos, and view all images in a shared common gallery.

---

## 1. Tech Stack & UI Direction

| Layer | Technology | Responsibility |
| :--- | :--- | :--- |
| Frontend | React.js (Vite) + Tailwind CSS | Responsive UI, live camera capture, compression, gallery grid |
| Icons & Utilities | Lucide React, `jszip`, `file-saver` | Outline icons and client-side "Download All (ZIP)" export |
| Backend / Database | Supabase (PostgreSQL + Realtime) | Album records, photo metadata, live gallery updates |
| Storage | Supabase Storage (`trip-photos`) | Store uploaded camera and gallery image files |
| Hosting | Vercel | Production deployment with automatic HTTPS for mobile camera access |

**UI Design Rule:** Clean, bright, professional light mode (white background, soft neutral card surfaces, subtle borders, indigo/blue primary accent, rounded corners). No dark mode.

---

## 2. Environment & Database Schema

Read `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from `.env`. Provision the following two tables in Supabase SQL Editor along with the `trip-photos` storage bucket:

| Table | Columns & Purpose |
| :--- | :--- |
| `albums` | `id` (uuid PK), `name` (text), `code_hash` (text unique), `created_at` (timestamptz), `expires_at` (timestamptz, optional 30-day expiry) |
| `photos` | `id` (uuid PK), `album_id` (FK -> `albums.id`), `image_url` (text), `storage_path` (text), `uploaded_by` (text), `created_at` (timestamptz) |

---

## 3. Core Features & Screens

1. **Home / Entry Screen (No Login Required)**

   * **Create Trip Album:** Inputs for Trip Name and Your Name. Generates a random 8-character uppercase secret code, hashes it using Web Crypto API (`SHA-256`), saves to `albums` (with optional 30-day expiry), and stores the session (`albumId`, `albumName`, `userName`, `secretCode` for creator) in `localStorage`.
   * **Join Album:** Inputs for Secret Code and Your Name. Hashes the entered code, verifies against `albums` (checking expiry), and loads the album gallery.

2. **Common Trip Gallery**

   * Sticky header displaying Album Name, copyable Secret Code badge (if available), Refresh button, **Download All (ZIP)** button, and Exit button (clears session).
   * Responsive photo grid (2 columns on mobile, 4 columns on desktop) showing thumbnail, `uploaded_by` label, single Download button, and Delete button (removes from both Storage and database).
   * Sticky bottom bar / floating actions for **Open Camera** and **Upload Photos**.

3. **Live Camera Capture Modal**

   * Uses `navigator.mediaDevices.getUserMedia` with front/rear camera toggle (`facingMode`), live preview, shutter button, snapshot preview, and upload confirmation.
   * Handles permission and HTTPS errors cleanly with user-friendly messages.

4. **Multi-Photo Upload Modal**

   * Multiple gallery selection with thumbnail previews and remove (`X`) controls.
   * Client-side image compression via HTML Canvas (max width `1600px`, JPEG quality \~`0.8`) before uploading to `trip-photos/<albumId>/<timestamp>-<random>.jpg`.
   * Shows upload progress bar and status.

5. **Realtime Updates**

   * Subscribe to Supabase Realtime `INSERT` and `DELETE` events on `photos` filtered by `album_id` so friends see new uploads automatically without refreshing.

---

## 4. Security & Implementation Guidelines

* **Code Hashing:** Never store plain-text secret codes in `albums`; store only the `SHA-256` `code_hash`.
* **HTTPS Requirement:** Mobile camera access works only on `localhost` or HTTPS (provided automatically on Vercel).
* **File Validation:** Accept only image MIME types (`image/jpeg`, `image/png`, `image/webp`) and compress before uploading on slow trip networks.
* **Storage Hygiene:** Always delete the file from Supabase Storage alongside the corresponding row in `photos`.

---

## 5. Expected Project Output

```text
tripvault/
├── .env.example              # VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY
├── package.json              # react, vite, tailwindcss, lucide-react, @supabase/supabase-js, jszip, file-saver
├── supabase/schema.sql       # albums & photos tables + RLS & storage policies
└── src/
    ├── lib/supabase.js       # Supabase client initialization
    ├── lib/crypto.js         # Secret code generator & SHA-256 helper
    ├── components/           # CameraModal, UploadModal, GalleryGrid, HomeScreen
    └── App.jsx               # Session routing & Realtime subscription
```