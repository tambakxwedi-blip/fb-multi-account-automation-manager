# FB Multi Account Automation Manager

Aplikasi web open-source (MIT) untuk mengelola **banyak akun Facebook** dan
**banyak Facebook Page** secara terpisah, plus **Instagram Professional** dan
**Threads**, dengan penjadwalan posting, antrean konten, caption AI, dan
auto-komentar/auto-balasan AI — semuanya lewat **Meta OAuth & Graph/Threads
API resmi**.

> ⚠️ Aplikasi ini **tidak** memakai cookie mentah, pencurian sesi, atau bypass
> keamanan Facebook. Setiap akun terhubung lewat Facebook Login resmi dan
> tokennya disimpan terenkripsi. Gunakan sesuai Kebijakan Platform Meta.

## Fitur

### Multi-akun & Page
- Daftar/masuk multi-pengguna aplikasi (kata sandi di-hash bcrypt, session
  cookie httpOnly), data setiap pengguna terisolasi.
- **Connect Facebook** per akun via Meta OAuth: state CSRF, tukar code →
  short-lived → long-lived token, status koneksi + masa berlaku token,
  aktif/nonaktif akun, hapus koneksi + revoke izin.
- Token pengguna & Page disimpan **terenkripsi AES-256-GCM**, tidak pernah di-log.
- Page Manager: sinkron daftar Page dari `/me/accounts` (nama, foto, ID,
  kategori, permissions/tasks), kelola & aktif/nonaktifkan per Page,
  terpisah per akun Facebook.

### Otomatisasi posting
- Buat posting teks, gambar, atau video (upload file maks 50 MB atau URL publik).
- Pilih **banyak Page** sekaligus sebagai tujuan; status per target Page.
- Jadwal posting, kalender posting, antrean konten (BullMQ + Redis),
  pengulangan harian/mingguan/setiap N jam (dengan tanggal berakhir opsional).
- Preview sebelum publikasi, retry otomatis 3× dengan exponential backoff
  bila API gagal (target yang sudah sukses tidak diulang).
- Dashboard: total akun, Page, posting, berhasil, gagal, jadwal berikutnya,
  balasan komentar AI, dan riwayat aktivitas/audit log per akun.

### AI — semua fitur bisa konek provider AI pilihan Anda
Satu lapisan provider AI untuk **semua** fitur AI (caption, hashtag,
auto-komentar). Setiap pengguna mengatur providernya sendiri di menu
**Pengaturan AI**; API key disimpan terenkripsi AES-256-GCM per pengguna:

| Provider | Catatan |
|---|---|
| **OpenAI** | mis. `gpt-4o-mini` |
| **Anthropic (Claude)** | mis. `claude-sonnet-4-5` |
| **Google Gemini** | mis. `gemini-2.5-flash` |
| **OpenAI-compatible kustom** | base URL + API key + model — OpenRouter, Groq, DeepSeek, Ollama lokal, dll |

Ada tombol **Tes Koneksi**. Bila pengguna belum mengatur provider,
`OPENAI_API_KEY` di `.env` dipakai sebagai default server. Bila tidak ada
kunci apa pun, aplikasi memakai **generator template lokal yang dilabeli
jujur bukan AI**.

### Auto-komentar AI
- Aktifkan per Page dengan aturan: kata kunci pemicu (opsional), nada/gaya,
  bahasa, batas balasan per jam/hari, kata terlarang, mode persetujuan
  **manual** (default) atau **otomatis**, jeda balasan acak yang wajar.
- Worker memeriksa komentar baru pada posting Page tiap menit lewat Graph API
  resmi, AI menyusun balasan kontekstual, lalu mempostingnya sebagai Page.
- Riwayat komentar + balasan + status (menunggu persetujuan/terkirim/gagal/
  dilewati/ditolak) tersimpan dan tampil di UI; balasan bisa diedit,
  disetujui, ditolak, atau dicoba lagi.
- Anti-spam: tidak membalas komentar Page sendiri, idempotensi via ID
  komentar (tidak pernah membalas dua kali), rate limit per jam/hari,
  jeda acak, kata terlarang memicu persetujuan manual.

> 🔐 **Izin yang dibutuhkan:** membaca komentar memakai
> `pages_read_engagement`; **membalas komentar sebagai Page membutuhkan
> `pages_manage_engagement`** (dan/atau `pages_manage_posts` sesuai
> persetujuan Meta). Izin-izin Page ini wajib lolos **App Review Meta**
> sebelum aplikasi dipakai akun di luar peran pengembang/penguji Meta App
> Anda. Tanpa persetujuan itu, Graph API akan menolak publikasi/balasan
> untuk akun publik.

### Instagram (menu "Instagram")
- Akun **Instagram Professional (Business/Creator)** yang terhubung ke
  Facebook Page ditemukan otomatis dari Page (`instagram_business_account`)
  memakai Page Access Token terenkripsi — tidak ada token IG tersendiri.
  Klik **Sinkronkan Instagram dari Page**; aktif/nonaktif & hapus dari aplikasi
  per akun. Syarat: akun IG harus Professional dan terhubung ke Page yang
  dikelola akun Facebook yang terhubung.
- Posting **gambar, video/Reels, dan carousel (2–10 media)** dengan caption +
  hashtag AI (provider pilihan pengguna), jadwal + pengulangan, antrean,
  retry backoff, status per akun. Alur resmi container
  `POST /{ig-user-id}/media` → cek status container (video/carousel) →
  `POST /{ig-user-id}/media_publish`. Instagram tidak mendukung posting teks
  saja.
- **Media wajib URL publik** yang bisa dibuka server Meta tanpa login; file
  lokal/upload tidak bisa dipakai untuk Instagram (dan Threads).
- **Auto-komentar AI** per akun IG dengan aturan yang sama seperti Facebook
  (kata kunci, nada, bahasa, batas/jam & /hari, kata terlarang, mode
  manual/otomatis, jeda acak). Worker polling komentar media terbaru, AI
  menyusun balasan, dikirim via `POST /{ig-comment-id}/replies`; riwayat +
  persetujuan manual di UI; anti-spam/idempotensi via ID komentar unik,
  komentar akun sendiri tidak dibalas.

> 🔐 **Izin Instagram:** `instagram_basic`, `instagram_content_publish`,
> `instagram_manage_comments` (selain `pages_show_list` &
> `pages_read_engagement`). Scope ini kini diminta pada alur Connect Facebook,
> jadi **akun Facebook yang sudah terhubung perlu reconnect** agar menyetujui
> izin Instagram yang baru. Semua izin ini wajib lolos **App Review Meta**
> sebelum dipakai akun di luar peran pengembang/penguji.

### Threads (menu "Threads")
- **Connect Threads terpisah** via OAuth Threads resmi
  (`threads.net/oauth/authorize`, scope `threads_basic`,
  `threads_content_publish`, `threads_manage_replies`, `threads_read_replies`).
  Code ditukar menjadi short-lived lalu long-lived token (~60 hari) di
  `graph.threads.net`, disimpan **terenkripsi AES-256-GCM**; username, foto,
  status, dan masa berlaku token tampil di UI; aktif/nonaktif & hapus koneksi.
- Posting **teks, gambar, dan video** (media URL publik) dengan caption AI,
  jadwal + pengulangan, antrean, retry backoff, status per akun. Alur resmi
  `POST /{threads-user-id}/threads` (container) →
  `POST /{threads-user-id}/threads_publish`.
- **Auto-balasan AI** per akun Threads dengan aturan yang sama: worker polling
  replies pada posting sendiri, AI menyusun balasan, dikirim sebagai reply
  Threads (container `reply_to_id` + publish); riwayat + persetujuan manual;
  anti-spam/idempotensi, balasan akun sendiri tidak dibalas lagi.

> 🔐 **Setup Threads:** buat/aktifkan **Threads API** pada aplikasi di
> [Meta for Developers](https://developers.facebook.com/apps), catat
> **Threads App ID/Secret** ke `.env` (`THREADS_APP_ID`, `THREADS_APP_SECRET`),
> dan daftarkan redirect URI `https://DOMAIN-ANDA/api/threads/callback`
> (development lokal: `http://localhost:3000/api/threads/callback` bila
> diizinkan konfigurasi aplikasi Anda). Scope Threads juga membutuhkan
> **App Review** untuk akun publik. Bagian yang perlu diverifikasi ulang saat
> App Review/uji akun nyata: nama field profil Threads
> (`threads_profile_picture_url`), perilaku jeda pemrosesan container video
> Threads, dan batas rate limit posting/balasan yang berlaku untuk aplikasi
> Anda — implementasi mengikuti dokumentasi resmi Threads API, tetapi Meta
> dapat mengubah detail ini.

## Teknologi

Next.js (App Router) + TypeScript · Node.js · PostgreSQL · Prisma ·
Redis + BullMQ · Tailwind CSS · Meta OAuth · Meta Graph API

## Arsitektur

```
app/            Halaman (dashboard, akun, Page, posting, kalender, antrean,
                auto-komentar, Instagram, Threads, pengaturan AI, aktivitas)
                + API routes
components/     Komponen UI klien (composer posting FB/IG/Threads, form aturan, dll)
lib/            db (Prisma), crypto (AES-256-GCM), auth (session),
                meta (Graph API client), threads (Threads API client),
                instagram (sinkron + container IG), ai (provider AI),
                queue (BullMQ), publish (posting FB), social-publish (IG/Threads),
                comments (auto-komentar FB), social-comments (IG/Threads),
                sync-pages, security (CSRF + rate limit), audit
worker/         Worker BullMQ: antrean posting FB/IG/Threads, antrean balasan
                komentar, scheduler jadwal jatuh tempo, polling komentar
                Facebook/Instagram/Threads tiap menit
prisma/         Skema + migrations SQL
docs/VPS.md     Dokumentasi instalasi VPS
```

## Menyiapkan Meta App

1. Buat aplikasi di [Meta for Developers](https://developers.facebook.com/apps)
   (tipe *Business* disarankan), tambahkan produk **Facebook Login**.
2. Isi **App Domains** dengan domain Anda dan **Valid OAuth Redirect URIs**
   dengan `https://DOMAIN-ANDA/api/facebook/callback`
   (development lokal: `http://localhost:3000/api/facebook/callback`).
3. Catat **App ID** dan **App Secret** ke `.env` (`META_APP_ID`, `META_APP_SECRET`).
4. Izin yang diminta aplikasi: `public_profile`, `email`, `pages_show_list`,
   `pages_manage_posts`, `pages_read_engagement`, `pages_manage_engagement`,
   `instagram_basic`, `instagram_content_publish`, `instagram_manage_comments`.
   Tambahkan produk **Instagram** pada Meta App dan pastikan akun Instagram
   Professional terhubung ke Facebook Page. Untuk Threads, aktifkan
   **Threads API**, isi `THREADS_APP_ID`/`THREADS_APP_SECRET`, dan daftarkan
   redirect URI `https://DOMAIN-ANDA/api/threads/callback`.
5. Untuk pemakaian publik, ajukan **App Review** untuk izin Page di atas
   beserta verifikasi bisnis bila diminta Meta. Selama pengembangan, akun
   dengan peran Admin/Developer/Tester pada Meta App dapat memakai semua fitur.

## Menjalankan secara lokal

Prasyarat: Node.js 20+, PostgreSQL, Redis.

```bash
cp .env.example .env
# Edit .env: DATABASE_URL, REDIS_URL, APP_URL,
# TOKEN_ENCRYPTION_KEY (openssl rand -base64 32), META_APP_ID, META_APP_SECRET

npm install
npx prisma migrate deploy   # atau: npx prisma migrate dev
npm run build
npm run start               # aplikasi web di http://localhost:3000
npm run worker              # terminal terpisah: worker antrean
```

Mode pengembangan: `npm run dev` (+ `npm run worker` di terminal lain).
Tes enkripsi token: `npm test`.

## Menjalankan dengan Docker (disarankan untuk VPS)

```bash
cp .env.example .env   # isi APP_URL, TOKEN_ENCRYPTION_KEY, META_APP_ID/SECRET
docker compose up -d --build
```

Menjalankan `app` + `worker` + `postgres` + `redis`; migrasi database
otomatis saat container app start. Panduan lengkap HTTPS & operasional:
[docs/VPS.md](docs/VPS.md).

## Variabel lingkungan

Lihat [.env.example](.env.example). Yang wajib: `DATABASE_URL`, `REDIS_URL`,
`APP_URL`, `TOKEN_ENCRYPTION_KEY`, `META_APP_ID`, `META_APP_SECRET`.
Untuk menu Threads: `THREADS_APP_ID`, `THREADS_APP_SECRET` (opsional
`THREADS_GRAPH_VERSION`). Opsional lain: `META_GRAPH_VERSION`,
`OPENAI_API_KEY`/`OPENAI_MODEL` (default AI server), `UPLOAD_DIR`.

## Keamanan

- Token Facebook, token Threads, & API key AI terenkripsi AES-256-GCM saat disimpan;
  kata sandi Facebook tidak pernah diminta/disimpan; tidak ada cookie login.
- Isolasi data: semua query ter-scope `userId` (+ akun Facebook terkait).
- CSRF double-submit + pemeriksaan Origin untuk mutasi API, rate limit,
  validasi input Zod, header keamanan, audit log.
- Token/kata sandi/API key tidak pernah ditulis ke log.

## Lisensi

[MIT](LICENSE) — bebas dipakai, dimodifikasi, dan dijalankan sendiri.
