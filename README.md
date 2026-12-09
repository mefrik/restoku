# Restoku

Restoku adalah aplikasi pengelolaan restoran untuk pemilik dan tim operasional. Aplikasi menyediakan ruang kerja per restoran untuk kasir, pesanan, dapur, katalog menu, meja, inventori, finance, pengaturan, serta pengelolaan karyawan dan izin.

## Menjalankan aplikasi

1. Pasang dependensi dengan `npm install`.
2. Salin `.env.example` menjadi `.env` dan isi `VITE_SUPABASE_URL` serta `VITE_SUPABASE_PUBLISHABLE_KEY` dari proyek Supabase yang benar.
3. Jalankan `npm run dev`.
4. Periksa tipe dan build dengan `npm run build`.

Jangan memasukkan secret key atau service-role key ke variabel `VITE_*`, karena variabel tersebut dikirim ke browser.

## Acuan pengembangan

- [Panduan proyek, alur bisnis, dan struktur teknis](docs/RESTOKU_PROJECT_GUIDE.md)
- [Prompt transisi untuk akun ChatGPT berikutnya](docs/PROMPT_TRANSISI_CHATGPT.md)

Dokumen ini membantu orientasi. Saat implementasi, kode aktif dan schema/migration Supabase tetap menjadi sumber kebenaran.
