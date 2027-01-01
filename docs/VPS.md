# Instalasi di VPS

Panduan menjalankan FB Multi Account Automation Manager di VPS (Ubuntu/Debian)
dengan Docker Compose, di belakang reverse proxy HTTPS (wajib untuk OAuth Facebook).

## 1. Prasyarat

- VPS dengan Docker Engine + plugin Docker Compose.
- Domain yang mengarah ke VPS, mis. `fb.example.com`.
- Meta App (lihat README bagian "Menyiapkan Meta App").

```bash
curl -fsSL https://get.docker.com | sh
docker compose version
```

## 2. Ambil kode & konfigurasi

```bash
git clone <repo-anda> fb-manager
cd fb-manager
cp .env.example .env
```

Edit `.env`:

```dotenv
APP_URL="https://fb.example.com"
TOKEN_ENCRYPTION_KEY="<hasil: openssl rand -base64 32>"
META_APP_ID="..."
META_APP_SECRET="..."
# Untuk menu Threads (opsional, dari Threads API di Meta App Anda):
THREADS_APP_ID="..."
THREADS_APP_SECRET="..."
# Opsional, default AI server:
OPENAI_API_KEY=""
```

> `DATABASE_URL` dan `REDIS_URL` di dalam Docker Compose sudah diarahkan ke
> service `postgres` dan `redis`; nilai di `.env` hanya dipakai untuk
> menjalankan aplikasi di luar Docker.

## 3. Jalankan

```bash
docker compose up -d --build
docker compose logs -f app worker
```

Service yang berjalan: `app` (Next.js, port 3000), `worker` (BullMQ:
posting terjadwal Facebook/Instagram/Threads + auto-komentar/auto-balasan AI), `postgres`, `redis`. Migrasi Prisma
dijalankan otomatis oleh container `app` saat start (`prisma migrate deploy`).

## 4. HTTPS dengan Caddy (paling sederhana)

```bash
apt install -y caddy
```

`/etc/caddy/Caddyfile`:

```
fb.example.com {
    reverse_proxy localhost:3000
}
```

```bash
systemctl reload caddy
```

Alternatif: Nginx + Certbot. Pastikan header `Host` dan `X-Forwarded-For`
diteruskan, dan `APP_URL` sama persis dengan domain HTTPS Anda.

## 5. Konfigurasi Meta App

Di [Meta for Developers](https://developers.facebook.com/apps):

1. Tambahkan produk **Facebook Login**.
2. **Valid OAuth Redirect URIs**: `https://fb.example.com/api/facebook/callback`
3. **App Domains**: `fb.example.com`
4. Minta izin `pages_show_list`, `pages_manage_posts`,
   `pages_read_engagement`, `pages_manage_engagement` (auto-komentar
   Facebook), serta `instagram_basic`, `instagram_content_publish`, dan
   `instagram_manage_comments` (Instagram Professional terhubung ke Page)
   melalui **App Review** sebelum dipakai akun di luar peran
   pengembang/penguji aplikasi. Akun Facebook lama perlu reconnect untuk
   menyetujui izin Instagram yang baru.
5. Untuk Threads: aktifkan **Threads API** pada Meta App, isi
   `THREADS_APP_ID`/`THREADS_APP_SECRET` di `.env`, daftarkan redirect URI
   `https://fb.example.com/api/threads/callback`, dan ajukan scope
   `threads_basic`, `threads_content_publish`, `threads_manage_replies`,
   `threads_read_replies` melalui App Review.

## 6. Operasional

```bash
docker compose ps                 # status
docker compose logs -f worker     # log worker/antrean
docker compose pull && docker compose up -d --build   # update
docker compose down               # berhenti (data tetap di volume)
```

Backup database:

```bash
docker compose exec postgres pg_dump -U fbmanager fbmanager > backup.sql
```

Volume persisten: `postgres-data`, `redis-data`, `uploads` (media upload).

## Keamanan produksi

- Ganti kata sandi PostgreSQL bawaan di `docker-compose.yml`.
- Jangan ekspos port PostgreSQL/Redis ke internet (bawaan compose tidak mengeksposnya).
- Simpan `.env` hanya di server; jangan commit. `TOKEN_ENCRYPTION_KEY` yang
  hilang berarti token Facebook & API key AI tersimpan tidak bisa didekripsi —
  cadangkan dengan aman.
- Batasi akses SSH, aktifkan firewall (hanya 22/80/443).
