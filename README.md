<img src="https://capsule-render.vercel.app/api?type=waving&color=0:4F46E5,100:6366F1&height=180&section=header&text=TripVault&fontSize=58&fontColor=ffffff&fontAlignY=40&desc=Private%20Secret-Code%20Trip%20Photo%20Sharing%20Web%20App&descAlignY=65&descSize=18" alt="TripVault Banner" width="100%" />

A private, secret-code-based photo-sharing web application built for group trips. TripVault removes the need for user accounts or passwords—create an album, share an 8-character secret code, and upload or capture photos together in real time.

**Live Demo:** [https://tripvault-seven.vercel.app](https://tripvault-seven.vercel.app)  
**Repository:** [https://github.com/devendrakumar02/tripvault](https://github.com/devendrakumar02/tripvault)

---

## Table of Contents

- [Key Features](#key-features)
- [Tech Stack](#tech-stack)
- [System Architecture](#system-architecture)
- [Database Schema](#database-schema)
- [Getting Started](#getting-started)
- [Environment Variables](#environment-variables)
- [Deployment](#deployment)
- [Project Structure](#project-structure)
- [Troubleshooting](#troubleshooting)
- [License](#license)

---

## Key Features

- **Secret-Code Access (No Authentication Required):** Generates a unique 8-character uppercase code per album. Codes are hashed client-side using the Web Crypto API (`SHA-256`) prior to database storage, with optional 30-day expiry.
- **Real-Time Shared Gallery:** Subscribes to Supabase Realtime (`INSERT` and `DELETE` events) filtered by `album_id`, syncing new uploads across active clients without manual refreshes.
- **In-Browser Camera Capture:** Integrates `navigator.mediaDevices.getUserMedia` with front/rear camera switching (`facingMode`), live preview, and direct upload.
- **Multi-Image Upload & Compression:** Supports batch image selection with thumbnail previews and automatic client-side Canvas compression (max width `1600px`, JPEG quality `0.8`) to reduce bandwidth on mobile networks.
- **Single & Bulk Export:** Download individual images or export an entire album as a `.zip` archive using `jszip` and `file-saver`.
- **Responsive Light-Mode UI:** Mobile-first grid layout (2 columns on mobile, 4 columns on desktop) with sticky navigation and quick code copying.

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Frontend** | React, Vite, Tailwind CSS, Lucide React |
| **Database** | Supabase (PostgreSQL) |
| **File Storage** | Supabase Storage (`trip-photos` public bucket) |
| **Realtime Sync** | Supabase Realtime (`supabase_realtime` publication) |
| **Client APIs & Utilities** | Web Crypto API (`SHA-256`), HTML Canvas API, `jszip`, `file-saver` |
| **Deployment** | Vercel (HTTPS enabled for mobile camera access) |

---

## System Architecture

```text
Client Browser (React + Vite + Tailwind CSS)
 ├── Home.jsx        -> Album creation/joining, SHA-256 hashing via Web Crypto
 ├── Gallery.jsx     -> Responsive grid, Realtime listener, ZIP export
 ├── CameraModal.jsx -> Live getUserMedia stream with front/rear toggle
 └── UploadModal.jsx -> Batch file picker and Canvas JPEG compression (0.8)
          │
          │ HTTPS (@supabase/supabase-js)
          ▼
Supabase Backend
 ├── PostgreSQL      -> public.albums & public.photos (foreign key cascade)
 ├── Storage         -> trip-photos bucket (<albumId>/<timestamp>-<random>.jpg)
 └── Realtime        -> Broadcasts INSERT / DELETE events on public.photos
```

---

## Database Schema

Initialize the database by executing `supabase/schema.sql` in the Supabase SQL Editor.

### `public.albums`

| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `uuid` | Primary Key | Unique album identifier |
| `name` | `text` | Not Null | Album display name |
| `code_hash` | `text` | Unique, Not Null | SHA-256 hash of the 8-character secret code |
| `created_at` | `timestamptz` | Default `now()` | Record creation timestamp |
| `expires_at` | `timestamptz` | Nullable | Optional 30-day expiration timestamp |

### `public.photos`

| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `uuid` | Primary Key | Unique photo identifier |
| `album_id` | `uuid` | FK → `albums.id` (`ON DELETE CASCADE`) | Parent album reference |
| `image_url` | `text` | Not Null | Public URL of the uploaded image |
| `storage_path` | `text` | Not Null | Object path inside the `trip-photos` bucket |
| `uploaded_by` | `text` | Not Null | Uploader display name |
| `created_at` | `timestamptz` | Default `now()` | Upload timestamp |

---

## Getting Started

### Prerequisites

- Node.js v18 or higher
- `npm`
- A Supabase project

### Installation

1. **Clone the repository**
   ```bash
   git clone [https://github.com/devendrakumar02/tripvault.git](https://github.com/devendrakumar02/tripvault.git)
   cd tripvault
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Configure environment variables**  
   Copy `.env.example` to `.env` in the project root and populate your Supabase credentials (see [Environment Variables](#environment-variables)).

4. **Configure Supabase**
   - Run `supabase/schema.sql` in **SQL Editor → New Query**.
   - Under **Storage**, verify that the `trip-photos` bucket exists and is set to **Public**.
   - Under **Database → Publications → `supabase_realtime`**, enable Realtime for the `photos` table.

5. **Start the development server**
   ```bash
   npm run dev
   ```

---

## Environment Variables

Create a `.env` file in the root directory (ensure `.env` is listed in `.gitignore`):

```env
VITE_SUPABASE_URL=[https://your-project-id.supabase.co](https://your-project-id.supabase.co)
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
```

---

## Deployment

TripVault is configured for deployment on Vercel (required for HTTPS on mobile devices to enable `getUserMedia` camera access).

1. Push the repository to GitHub.
2. In Vercel, click **Add New Project** and import `tripvault`.
3. Verify the build configuration:
   - **Framework Preset:** Vite
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
4. Navigate to **Settings → Environment Variables** and add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` for Production, Preview, and Development.
5. Open **Deployments** and trigger a **Redeploy** so Vite bundles the environment variables into the production build.

---

## Project Structure

```text
TripVault/
├── src/
│   ├── components/
│   │   ├── CameraModal.jsx   # Live camera capture and lens toggle
│   │   └── UploadModal.jsx   # Multi-photo picker, previews, progress bar
│   ├── lib/
│   │   ├── compressImage.js  # HTML Canvas JPEG compression
│   │   ├── crypto.js         # Secret code generator and SHA-256 hashing
│   │   └── supabase.js       # Supabase client initialization
│   ├── pages/
│   │   ├── Gallery.jsx       # Shared album grid, Realtime sync, ZIP export
│   │   └── Home.jsx          # Create and join album flows
│   ├── App.jsx               # Session routing
│   ├── index.css             # Tailwind directives
│   └── main.jsx              # Application entry point
├── supabase/
│   └── schema.sql            # Tables, storage bucket, and RLS policies
├── .env.example
├── .gitignore
├── index.html
├── package.json
├── postcss.config.js
├── tailwind.config.js
└── vite.config.js
```

---

## Troubleshooting

- **Supabase environment variables are not set:** Confirm your variables are placed in `.env` (not `.env.example`) and named `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. Restart `npm run dev` locally, or trigger a **Redeploy** after adding them in Vercel.
- **`permission denied for table albums`:** Grant table permissions and enable RLS policies for the `anon` and `authenticated` roles in the Supabase SQL Editor.
- **Camera unavailable on mobile:** Ensure you are accessing the app over `https://` (such as your Vercel URL) and that browser camera permissions are enabled.
- **Port `5173` already in use:** Stop any running Vite instance (`Ctrl + C`) or use the alternate port printed in the terminal.

---

## License

This project is licensed under the MIT License.
