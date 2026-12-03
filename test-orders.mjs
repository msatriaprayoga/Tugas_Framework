// Tes otomatis: data SALAH tidak boleh tersimpan, data BENAR harus tersimpan.
// Cara pakai (server NestJS harus sedang jalan):  node test-orders.mjs
import pg from 'pg';

const API = process.env.API_URL ?? 'http://localhost:3000';
const db = new pg.Client({
  host: process.env.DB_HOST ?? 'localhost',
  port: Number(process.env.DB_PORT ?? 5432),
  user: process.env.DB_USERNAME ?? 'root',
  password: process.env.DB_PASSWORD ?? 'secret',
  database: process.env.DB_DATABASE ?? 'bookstore',
});

const CUSTOMER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CATEGORY = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const BOOK1 = '11111111-1111-4111-8111-111111111111'; // Rp150.000, stok 10
const BOOK2 = '22222222-2222-4222-8222-222222222222'; // Rp200.000, stok 5
const RANDOM = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'; // tidak ada di database

const SHIPPING = {
  shippingRecipientName: 'Budi Santoso',
  shippingPhone: '081234567890',
  shippingAddress: 'Jl. Pandanaran No. 10',
  shippingCity: 'Semarang',
  shippingPostalCode: '50134',
};

let passed = 0;
let failed = 0;

function check(name, ok, detail = '') {
  if (ok) { passed++; console.log(`   ✅ ${name}`); }
  else { failed++; console.log(`   ❌ ${name} ${detail}`); }
}

// Response sukses dibungkus interceptor: { success, message, statusCode, data }
async function call(method, path, body) {
  const res = await fetch(API + path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try { json = await res.json(); } catch { /* tanpa body */ }
  return { status: res.status, body: json, data: json?.data };
}

async function snapshot() {
  const o = await db.query('SELECT COUNT(*)::int AS n FROM orders');
  const i = await db.query('SELECT COUNT(*)::int AS n FROM order_items');
  const b = await db.query('SELECT id, stock FROM books WHERE id = ANY($1)', [[BOOK1, BOOK2]]);
  const stock = Object.fromEntries(b.rows.map((r) => [r.id, r.stock]));
  return { orders: o.rows[0].n, items: i.rows[0].n, stock1: stock[BOOK1], stock2: stock[BOOK2] };
}

const sameState = (a, b) => JSON.stringify(a) === JSON.stringify(b);

async function orderRow(id) {
  const r = await db.query('SELECT * FROM orders WHERE id = $1', [id]);
  return r.rows[0];
}
async function itemRows(id) {
  const r = await db.query('SELECT * FROM order_items WHERE order_id = $1', [id]);
  return r.rows;
}

async function resetData() {
  await db.query('DELETE FROM orders WHERE customer_id = $1', [CUSTOMER]);
  await db.query(
    `INSERT INTO customers (id, name, email, phone)
     VALUES ($1, 'Budi Santoso', 'budi@example.com', '081234567890') ON CONFLICT DO NOTHING`, [CUSTOMER]);
  await db.query(
    `INSERT INTO categories (id, name) VALUES ($1, 'Programming') ON CONFLICT DO NOTHING`, [CATEGORY]);
  await db.query(
    `INSERT INTO books (id, title, isbn, price, stock, category_id) VALUES
     ($1, 'Clean Code', '9780132350884', 150000, 10, $3),
     ($2, 'Database System Concepts', '9780078022159', 200000, 5, $3) ON CONFLICT DO NOTHING`,
    [BOOK1, BOOK2, CATEGORY]);
  await db.query('UPDATE books SET stock = 10, price = 150000, deleted_at = NULL WHERE id = $1', [BOOK1]);
  await db.query('UPDATE books SET stock = 5, price = 200000, deleted_at = NULL WHERE id = $1', [BOOK2]);
}

const validPayload = () => ({
  customerId: CUSTOMER,
  items: [{ bookId: BOOK1, quantity: 2 }, { bookId: BOOK2, quantity: 1 }],
  ...SHIPPING,
});

const createValidOrder = () => call('POST', '/orders', validPayload());

async function main() {
  await db.connect();
  await resetData();
  console.log(`API: ${API}\nData uji di-reset (stok: Clean Code=10, Database System Concepts=5)\n`);

  console.log('=== A. DATA SALAH (tidak boleh tersimpan) ===');
  let before, after, res;

  console.log('\n1. Customer tidak ada');
  before = await snapshot();
  res = await call('POST', '/orders', { ...validPayload(), customerId: RANDOM });
  after = await snapshot();
  check('ditolak (404)', res.status === 404, `status=${res.status}`);
  check('database tidak berubah', sameState(before, after), JSON.stringify({ before, after }));

  console.log('\n2. Item 1 valid, item 2 buku tidak ada');
  before = await snapshot();
  res = await call('POST', '/orders', {
    ...validPayload(),
    items: [{ bookId: BOOK1, quantity: 2 }, { bookId: RANDOM, quantity: 1 }],
  });
  after = await snapshot();
  check('ditolak (404)', res.status === 404, `status=${res.status}`);
  check('stok buku 1 tidak berkurang & tidak ada order', sameState(before, after), JSON.stringify({ before, after }));

  console.log('\n3. Item 1 valid, item 2 stok TIDAK CUKUP (gagal di langkah terakhir)');
  before = await snapshot();
  res = await call('POST', '/orders', {
    ...validPayload(),
    items: [{ bookId: BOOK1, quantity: 2 }, { bookId: BOOK2, quantity: 99 }],
  });
  after = await snapshot();
  check('ditolak (400)', res.status === 400, `status=${res.status}`);
  check('ROLLBACK: order, order_items, dan stok kembali seperti semula', sameState(before, after), JSON.stringify({ before, after }));

  console.log('\n4. Payload tidak valid');
  before = await snapshot();
  const r1 = await call('POST', '/orders', { ...validPayload(), items: [] });
  const r2 = await call('POST', '/orders', { ...validPayload(), items: [{ bookId: BOOK1, quantity: 0 }] });
  const r3 = await call('POST', '/orders', { ...validPayload(), shippingCity: '' });
  after = await snapshot();
  check('items kosong ditolak (400)', r1.status === 400, `status=${r1.status}`);
  check('quantity 0 ditolak (400)', r2.status === 400, `status=${r2.status}`);
  check('alamat kosong ditolak (400)', r3.status === 400, `status=${r3.status}`);
  check('database tidak berubah', sameState(before, after));

  console.log('\n5. Client mencoba mengirim harga sendiri (manipulasi harga)');
  before = await snapshot();
  res = await call('POST', '/orders', {
    ...validPayload(),
    items: [{ bookId: BOOK1, quantity: 1, price: 1 }],
  });
  after = await snapshot();
  check('ditolak (400), harga tidak boleh dikirim client', res.status === 400, `status=${res.status}`);
  check('database tidak berubah', sameState(before, after));

  console.log('\n=== B. DATA BENAR (harus tersimpan) ===');

  console.log('\n6. Buat pesanan: 2x Clean Code + 1x Database System Concepts');
  res = await createValidOrder();
  after = await snapshot();
  const orderA = res.data?.id;
  check('berhasil (201)', res.status === 201, `status=${res.status} ${JSON.stringify(res.body)}`);
  const rowA = orderA ? await orderRow(orderA) : null;
  const itemsA = orderA ? await itemRows(orderA) : [];
  check('order tersimpan dengan status pending', rowA?.status === 'pending');
  check('nomor pesanan digenerate server', /^ORD-\d{8}-[0-9A-F]{6}$/.test(rowA?.order_number ?? ''), `order_number=${rowA?.order_number}`);
  check('total = 500.000 (dihitung server)', Number(rowA?.total_amount) === 500000, `total=${rowA?.total_amount}`);
  check('alamat pengiriman tersimpan (snapshot)', rowA?.shipping_city === 'Semarang');
  check('2 order_items tersimpan', itemsA.length === 2, `jumlah=${itemsA.length}`);
  check('harga snapshot dari database (150.000, subtotal 300.000)',
    itemsA.some((x) => x.book_id === BOOK1 && Number(x.price) === 150000 && Number(x.subtotal) === 300000));
  check('stok berkurang (10->8, 5->4)', after.stock1 === 8 && after.stock2 === 4, JSON.stringify(after));

  console.log('\n7. Ubah status');
  res = await call('PATCH', `/orders/${orderA}/status`, { status: 'paid' });
  check('pending -> paid berhasil (200)', res.status === 200, `status=${res.status}`);
  check('status di database = paid', (await orderRow(orderA))?.status === 'paid');

  res = await call('PATCH', `/orders/${orderA}/status`, { status: 'completed' });
  check('paid -> completed ditolak (400)', res.status === 400, `status=${res.status}`);
  check('status di database tetap paid', (await orderRow(orderA))?.status === 'paid');

  res = await call('PATCH', `/orders/${orderA}/status`, { status: 'ngawur' });
  check('status tidak dikenal ditolak (400)', res.status === 400, `status=${res.status}`);

  console.log('\n8. Batalkan pesanan -> stok dikembalikan');
  res = await call('PATCH', `/orders/${orderA}/status`, { status: 'cancelled' });
  after = await snapshot();
  check('paid -> cancelled berhasil (200)', res.status === 200, `status=${res.status}`);
  check('stok kembali (10 dan 5)', after.stock1 === 10 && after.stock2 === 5, JSON.stringify(after));
  res = await call('PATCH', `/orders/${orderA}/status`, { status: 'paid' });
  check('cancelled -> paid ditolak (400)', res.status === 400, `status=${res.status}`);

  console.log('\n9. Hapus pesanan CANCELLED');
  res = await call('DELETE', `/orders/${orderA}`);
  after = await snapshot();
  check('berhasil dihapus (200)', res.status === 200, `status=${res.status}`);
  check('order dan order_items hilang', !(await orderRow(orderA)) && (await itemRows(orderA)).length === 0);
  check('stok tidak bertambah dua kali (tetap 10 dan 5)', after.stock1 === 10 && after.stock2 === 5, JSON.stringify(after));

  console.log('\n10. Hapus pesanan PENDING -> stok dikembalikan');
  res = await createValidOrder();
  const orderB = res.data?.id;
  check('stok berkurang dulu (8 dan 4)', (await snapshot()).stock1 === 8);
  res = await call('DELETE', `/orders/${orderB}`);
  after = await snapshot();
  check('berhasil dihapus (200)', res.status === 200, `status=${res.status}`);
  check('order hilang & stok kembali (10 dan 5)', !(await orderRow(orderB)) && after.stock1 === 10 && after.stock2 === 5, JSON.stringify(after));

  console.log('\n11. Hapus pesanan SHIPPED -> harus ditolak');
  res = await createValidOrder();
  const orderC = res.data?.id;
  await call('PATCH', `/orders/${orderC}/status`, { status: 'paid' });
  await call('PATCH', `/orders/${orderC}/status`, { status: 'shipped' });
  before = await snapshot();
  res = await call('DELETE', `/orders/${orderC}`);
  after = await snapshot();
  check('ditolak (409)', res.status === 409, `status=${res.status}`);
  check('order masih ada & stok tidak berubah', !!(await orderRow(orderC)) && sameState(before, after));

  console.log('\n12. Dua pesanan bersamaan berebut stok (Isolation)');
  await resetData(); // Database System Concepts stok = 5
  const rush = () => call('POST', '/orders', {
    ...validPayload(),
    items: [{ bookId: BOOK2, quantity: 3 }], // 2 x 3 = 6 > stok 5
  });
  const results = await Promise.all([rush(), rush()]);
  const ok = results.filter((r) => r.status === 201).length;
  after = await snapshot();
  check('hanya 1 pesanan yang berhasil', ok === 1, `berhasil=${ok}, status=${results.map((r) => r.status)}`);
  check('stok tidak minus (sisa 2)', after.stock2 === 2, JSON.stringify(after));

  await resetData();

  console.log(`\n=== HASIL: ${passed} lulus, ${failed} gagal ===`);
  await db.end();
  process.exit(failed ? 1 : 0);
}

main().catch(async (e) => {
  console.error('\nTes berhenti karena error:', e.message);
  console.error('Pastikan server NestJS jalan (npm run start:dev) dan Docker PostgreSQL aktif.');
  try { await db.end(); } catch { /* abaikan */ }
  process.exit(1);
});
