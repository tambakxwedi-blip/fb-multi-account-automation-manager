# FB Multi Account Automation Manager

Aplikasi web open-source (MIT) untuk mengelola **banyak akun Facebook** dan
**banyak Facebook Page** secara terpisah, dengan penjadwalan posting,
antrean konten, caption AI, dan auto-komentar AI — semuanya lewat
**Meta OAuth & Graph API resmi**.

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

## Teknologi

Next.js (App Router) + TypeScript · Node.js · PostgreSQL · Prisma ·
Redis + BullMQ · Tailwind CSS · Meta OAuth · Meta Graph API

## Arsitektur

```
app/            Halaman (dashboard, akun, Page, posting, kalender, antrean,
                auto-komentar, pengaturan AI, aktivitas) + API routes
components/     Komponen UI klien (composer posting, form aturan, dll)
lib/            db (Prisma), crypto (AES-256-GCM), auth (session),
                meta (Graph API client), ai (provider AI), queue (BullMQ),
                publish (publikasi posting), comments (auto-komentar),
                sync-pages, security (CSRF + rate limit), audit
worker/         Worker BullMQ: antrean posting, antrean balasan komentar,
                scheduler jadwal jatuh tempo, polling komentar tiap menit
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
   `pages_manage_posts`, `pages_read_engagement`, `pages_manage_engagement`.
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
Opsional: `META_GRAPH_VERSION`, `OPENAI_API_KEY`/`OPENAI_MODEL` (default AI
server), `UPLOAD_DIR`.

## Keamanan

- Token Facebook & API key AI terenkripsi AES-256-GCM saat disimpan;
  kata sandi Facebook tidak pernah diminta/disimpan; tidak ada cookie login.
- Isolasi data: semua query ter-scope `userId` (+ akun Facebook terkait).
- CSRF double-submit + pemeriksaan Origin untuk mutasi API, rate limit,
  validasi input Zod, header keamanan, audit log.
- Token/kata sandi/API key tidak pernah ditulis ke log.

## Lisensi

[MIT](LICENSE) — bebas dipakai, dimodifikasi, dan dijalankan sendiri.
