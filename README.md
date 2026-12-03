# BookStore E-Commerce: Database Relasional

| | |
|---|---|
| **Nama** | Muhammad Satria Prayoga |
| **NIM** | 24090108 |
| **Mata Kuliah** | Framework Programming |

Perancangan database relasional untuk aplikasi toko buku online (BookStore)
yang memenuhi prinsip normalisasi, menjaga integritas data, dan
diimplementasikan menggunakan NestJS dan TypeORM.

## Teknologi

- NestJS
- TypeORM
- PostgreSQL 16 (Docker)
- DBeaver (untuk melihat database dan ERD)

## Cara Menjalankan

1. Clone repository dan install dependency:
   ```bash
   git clone <url-repository>
   cd <nama-folder-project>
   npm install
   ```
2. Buat file `.env` di root project:
   ```env
   DB_HOST=localhost
   DB_PORT=5432
   DB_USERNAME=root
   DB_PASSWORD=secret
   DB_DATABASE=bookstore
   ```
3. Jalankan PostgreSQL dengan Docker (pastikan Docker Desktop sudah berjalan):
   ```bash
   docker compose up -d
   ```
   Isi `docker-compose.yml`:
   ```yaml
   services:
     postgres-db:
       image: postgres:16-alpine
       container_name: harkat_postgres
       restart: always
       environment:
         POSTGRES_USER: root
         POSTGRES_PASSWORD: secret
         POSTGRES_DB: bookstore
       ports:
         - "5432:5432"
       volumes:
         - postgres_data_volume:/var/lib/postgresql/data

   volumes:
     postgres_data_volume:
   ```
4. Jalankan aplikasi:
   ```bash
   npm run start:dev
   ```
   Tabel dibuat otomatis oleh TypeORM.
5. Buka database di DBeaver (host `localhost`, port `5432`, database
   `bookstore`, user `root`, password `secret`), lalu cek 11 tabel di
   `bookstore` → `Schemas` → `public` → `Tables`.
6. (Opsional) Jalankan tes transaksi pesanan di terminal kedua, saat server
   masih berjalan:
   ```bash
   node test-orders.mjs
   ```

## Daftar Tabel

| No | Tabel | Fungsi |
|---|---|---|
| 1 | `customers` | Menyimpan data pelanggan |
| 2 | `customer_addresses` | Menyimpan alamat pelanggan |
| 3 | `categories` | Menyimpan kategori buku |
| 4 | `publishers` | Menyimpan data penerbit |
| 5 | `books` | Menyimpan informasi buku |
| 6 | `authors` | Menyimpan data penulis |
| 7 | `book_authors` | Menghubungkan buku dan penulis |
| 8 | `orders` | Menyimpan transaksi pesanan |
| 9 | `order_items` | Menyimpan detail buku dalam pesanan |
| 10 | `payments` | Menyimpan informasi pembayaran |
| 11 | `shipments` | Menyimpan informasi pengiriman |

## ERD

ERD di bawah ini dihasilkan dari DBeaver (database `bookstore`, schema `public`).

![ERD BookStore](docs/erd.png)

## Ringkasan Relasi

| Parent | Child | Relasi |
|---|---|---|
| customers | customer_addresses | One-to-Many |
| customers | orders | One-to-Many |
| categories | books | One-to-Many |
| publishers | books | One-to-Many |
| books | authors | Many-to-Many (lewat `book_authors`) |
| orders | order_items | One-to-Many |
| books | order_items | One-to-Many |
| orders | payments | One-to-One |
| orders | shipments | One-to-One |

## Penjelasan Desain

- **Penulis dipisah ke tabel sendiri.** Tabel `books` tidak menyimpan nama
  penulis. Relasi buku dan penulis dikelola lewat `authors` dan `book_authors`
  (many-to-many) agar tidak ada redundansi dan satu buku bisa punya banyak
  penulis.
- **Kategori dan penerbit** dihubungkan lewat `category_id` dan `publisher_id`
  di tabel `books` (one-to-many).
- **Harga disimpan di `order_items`.** Kolom `price` pada `order_items` adalah
  snapshot harga saat transaksi, sehingga riwayat pesanan tidak berubah
  ketika harga buku di `books` diubah.
- **Alamat pengiriman disimpan di `orders`.** Kolom `shipping_*` menyimpan
  alamat saat checkout, sehingga perubahan alamat pelanggan tidak mengubah
  pesanan lama.
- **Pembayaran dan pengiriman** dipisah ke tabel `payments` dan `shipments`
  yang masing-masing terhubung ke `orders` lewat `order_id`.
- **Soft delete** memakai kolom `deleted_at` pada `customers` dan `books`.
- **CHECK constraint** menjaga data tetap masuk akal di level database:
  `books.price >= 0`, `books.stock >= 0`, dan `order_items.quantity > 0`.

## API Endpoint

| Modul | Endpoint |
|---|---|
| Books | `GET /books`, `GET /books/:id`, `POST /books`, `PUT /books/:id`, `DELETE /books/:id` (soft delete) |
| Categories | `GET /categories`, `GET /categories/:id`, `POST /categories`, `PUT /categories/:id`, `DELETE /categories/:id` |
| Authors | `GET /authors`, `GET /authors/:id`, `POST /authors`, `PUT /authors/:id`, `DELETE /authors/:id` |
| Customers | `GET /customers`, `POST /customers` |
| Publishers | `GET /publishers`, `POST /publishers` |
| Orders | `POST /orders`, `GET /orders`, `GET /orders/:id`, `PATCH /orders/:id/status`, `DELETE /orders/:id` |

### Contoh `POST /orders`

Harga **tidak dikirim** oleh client. Harga diambil dari `books.price`, dan
total dihitung oleh server.

```json
{
  "customerId": "<uuid customer>",
  "items": [
    { "bookId": "<uuid buku>", "quantity": 2 }
  ],
  "shippingRecipientName": "Budi Santoso",
  "shippingPhone": "081234567890",
  "shippingAddress": "Jl. Pandanaran No. 10",
  "shippingCity": "Semarang",
  "shippingPostalCode": "50134"
}
```

### Contoh `PATCH /orders/:id/status`

```json
{ "status": "paid" }
```

## Alur Pesanan

**Membuat pesanan (`POST /orders`)**

1. Sistem mengecek customer ada atau tidak.
2. Sistem mengecek buku ada dan tersedia.
3. Header order dibuat (status `pending`, nomor pesanan digenerate server,
   total dihitung server, snapshot alamat pengiriman).
4. Detail order dibuat untuk setiap item (harga saat transaksi dan subtotal).
5. Stok buku dikurangi sebesar jumlah yang dibeli.
6. Jika ada satu langkah yang gagal, **semua dibatalkan (rollback)**.

**Mengubah status (`PATCH /orders/:id/status`)**

- Transisi yang diizinkan:
  `pending → paid → (processing) → shipped → completed`.
- `cancelled` boleh dari `pending`, `paid`, atau `processing`, dan **stok
  dikembalikan**.
- Transisi yang tidak valid ditolak dengan status 400.

**Menghapus pesanan (`DELETE /orders/:id`)**

- Hanya pesanan `pending` atau `cancelled` yang boleh dihapus (selain itu
  ditolak dengan status 409).
- Jika `pending`, stok dikembalikan. Jika `cancelled`, stok sudah
  dikembalikan saat pembatalan.
- Order dan detail order dihapus (`ON DELETE CASCADE`).

## Penerapan Prinsip ACID

| Prinsip | Penerapan |
|---|---|
| **Atomicity** | Pembuatan, perubahan status, dan penghapusan pesanan dibungkus dalam satu transaksi (`dataSource.transaction`). Jika satu langkah gagal, semua perubahan dibatalkan. |
| **Consistency** | Foreign key, UNIQUE, CHECK constraint, dan validasi DTO. Harga diambil dari database (bukan dari client), total dihitung server, dan transisi status divalidasi. |
| **Isolation** | Pengurangan stok memakai `UPDATE ... WHERE stock >= qty` yang atomik, dan perubahan status memakai row lock (`pessimistic_write`). Dua pesanan yang berebut stok tidak bisa membuat stok menjadi minus. |
| **Durability** | Data disimpan oleh PostgreSQL dan tetap ada setelah container di-restart berkat volume Docker (`postgres_data_volume`). |

## Pengujian

Tes otomatis ada di `test-orders.mjs` (butuh server yang sedang berjalan):

```bash
node test-orders.mjs
```

Skrip ini memanggil API, lalu memeriksa isi database secara langsung untuk
memastikan data salah **tidak tersimpan** dan data benar **tersimpan**.

**Data salah (database harus tidak berubah)**

- Customer tidak ada.
- Salah satu buku tidak ada.
- Stok tidak cukup pada item kedua (pembuktian rollback).
- Payload tidak valid (items kosong, quantity 0, alamat kosong).
- Client mencoba mengirim harga sendiri.

**Data benar (database harus berubah sesuai harapan)**

- Membuat pesanan: order, item, total, snapshot harga, dan stok berkurang.
- Mengubah status dan menolak transisi yang tidak valid.
- Membatalkan pesanan: stok dikembalikan.
- Menghapus pesanan `cancelled` dan `pending`, serta menolak penghapusan
  pesanan `shipped`.
- Dua pesanan yang berebut stok: hanya satu yang berhasil.

**Hasil: 38 pengecekan lulus, 0 gagal.**

> Tes membuat data uji (customer "Budi Santoso", kategori "Programming", dan
> dua buku) di database, lalu mereset stok kedua buku tersebut.