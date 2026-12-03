import { randomBytes } from 'crypto';
import {
    BadRequestException,
    ConflictException,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { CreateOrderDto } from './dto/create-orders.dto.js';
import { Order } from './entities/orders-entity.js';
import { Book } from '../books/entities/book-entity.js';
import { Customer } from '../customers/entities/customer.entity.js';
import { OrderItem } from '../order_items/entities/order-item.entity.js';
import { OrderStatus } from '../config/enum.js';

// Transisi status yang diizinkan
const ALLOWED_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
    [OrderStatus.PENDING]: [OrderStatus.PAID, OrderStatus.CANCELLED],
    [OrderStatus.PAID]: [
        OrderStatus.PROCESSING,
        OrderStatus.SHIPPED,
        OrderStatus.CANCELLED,
    ],
    [OrderStatus.PROCESSING]: [OrderStatus.SHIPPED, OrderStatus.CANCELLED],
    [OrderStatus.SHIPPED]: [OrderStatus.COMPLETED],
    [OrderStatus.COMPLETED]: [],
    [OrderStatus.CANCELLED]: [],
};

@Injectable()
export class OrdersService {
    constructor(
        private readonly dataSource: DataSource,
        @InjectRepository(Order)
        private readonly orderRepository: Repository<Order>,
    ) {}

    // ------------------------------------------------------------------
    // 1. Membuat pesanan
    //    Semua langkah ada dalam SATU transaksi: jika ada satu langkah
    //    yang gagal, semuanya dibatalkan (rollback), tidak ada yang tersimpan.
    // ------------------------------------------------------------------
    async create(dto: CreateOrderDto) {
        const orderId = await this.dataSource.transaction(async (manager) => {
            // Langkah 1: cek customer
            const customer = await manager.findOne(Customer, {
                where: { id: dto.customerId },
            });
            if (!customer) {
                throw new NotFoundException('Customer tidak ditemukan');
            }

            // Gabungkan item dengan buku yang sama
            const qtyByBook = new Map<string, number>();
            for (const item of dto.items) {
                qtyByBook.set(
                    item.bookId,
                    (qtyByBook.get(item.bookId) ?? 0) + item.quantity,
                );
            }
            const bookIds = [...qtyByBook.keys()].sort();

            // Langkah 2: cek buku ada dan tersedia
            const books = await manager.find(Book, {
                where: { id: In(bookIds) },
                order: { id: 'ASC' },
            });
            const bookMap = new Map(books.map((b) => [b.id, b]));

            // Hitung total dalam sen (menghindari error desimal).
            // Harga SELALU diambil dari database, bukan dari client.
            let totalCents = 0;
            const itemsData: Array<{
                book: Book;
                quantity: number;
                priceCents: number;
            }> = [];

            for (const bookId of bookIds) {
                const book = bookMap.get(bookId);
                if (!book) {
                    throw new NotFoundException(`Buku ${bookId} tidak ditemukan`);
                }
                if (!book.isAvailable) {
                    throw new BadRequestException(
                        `Buku "${book.title}" tidak tersedia`,
                    );
                }
                const quantity = qtyByBook.get(bookId)!;
                const priceCents = Math.round(Number(book.price) * 100);
                totalCents += priceCents * quantity;
                itemsData.push({ book, quantity, priceCents });
            }

            // Langkah 3: buat header order (status PENDING + snapshot alamat)
            const order = await manager.save(
                manager.create(Order, {
                    customerId: customer.id,
                    orderNumber: this.generateOrderNumber(),
                    status: OrderStatus.PENDING,
                    totalAmount: totalCents / 100,
                    shippingRecipientName: dto.shippingRecipientName,
                    shippingPhone: dto.shippingPhone,
                    shippingAddress: dto.shippingAddress,
                    shippingCity: dto.shippingCity,
                    shippingPostalCode: dto.shippingPostalCode,
                }),
            );

            // Langkah 4-5: buat detail order (snapshot harga), lalu kurangi stok.
            // Cek stok dilakukan atomik lewat "UPDATE ... WHERE stock >= qty".
            // Jika stok tidak cukup, exception dilempar dan SELURUH transaksi
            // di-rollback (header order dan item yang sudah dibuat ikut batal).
            for (const { book, quantity, priceCents } of itemsData) {
                await manager.save(
                    manager.create(OrderItem, {
                        orderId: order.id,
                        bookId: book.id,
                        quantity,
                        price: priceCents / 100,
                        subtotal: (priceCents * quantity) / 100,
                    }),
                );

                const result = await manager
                    .createQueryBuilder()
                    .update(Book)
                    .set({ stock: () => `stock - ${Number(quantity)}` })
                    .where('id = :id', { id: book.id })
                    .andWhere('stock >= :qty', { qty: quantity })
                    .execute();

                if (!result.affected) {
                    throw new BadRequestException(
                        `Stok buku "${book.title}" tidak cukup untuk jumlah ${quantity}`,
                    );
                }
            }

            return order.id;
        });

        return this.findOne(orderId);
    }

    // ------------------------------------------------------------------
    // 2. Mengubah status pesanan
    //    PENDING -> PAID -> (PROCESSING) -> SHIPPED -> COMPLETED
    //    CANCELLED: stok dikembalikan
    // ------------------------------------------------------------------
    async updateStatus(id: string, newStatus: OrderStatus) {
        await this.dataSource.transaction(async (manager) => {
            const order = await manager.findOne(Order, {
                where: { id },
                lock: { mode: 'pessimistic_write' },
            });
            if (!order) {
                throw new NotFoundException('Pesanan tidak ditemukan');
            }

            if (!ALLOWED_TRANSITIONS[order.status].includes(newStatus)) {
                throw new BadRequestException(
                    `Transisi status ${order.status} -> ${newStatus} tidak valid`,
                );
            }

            if (newStatus === OrderStatus.CANCELLED) {
                await this.restoreStock(manager, order.id);
            }

            order.status = newStatus;
            await manager.save(order);
        });

        return this.findOne(id);
    }

    // ------------------------------------------------------------------
    // 3. Menghapus pesanan (hanya PENDING atau CANCELLED)
    // ------------------------------------------------------------------
    async remove(id: string) {
        await this.dataSource.transaction(async (manager) => {
            const order = await manager.findOne(Order, {
                where: { id },
                lock: { mode: 'pessimistic_write' },
            });
            if (!order) {
                throw new NotFoundException('Pesanan tidak ditemukan');
            }

            if (
                order.status !== OrderStatus.PENDING &&
                order.status !== OrderStatus.CANCELLED
            ) {
                throw new ConflictException(
                    'Hanya pesanan PENDING atau CANCELLED yang boleh dihapus',
                );
            }

            // PENDING: stok masih tertahan, kembalikan.
            // CANCELLED: stok sudah dikembalikan saat dibatalkan.
            if (order.status === OrderStatus.PENDING) {
                await this.restoreStock(manager, order.id);
            }

            // order_items ikut terhapus lewat ON DELETE CASCADE
            await manager.delete(Order, { id: order.id });
        });

        return { message: 'Pesanan berhasil dihapus' };
    }

    // ------------------------------------------------------------------
    // Query
    // ------------------------------------------------------------------
    findAll() {
        return this.orderRepository.find({
            relations: { customer: true, items: { book: true } },
            order: { createdAt: 'DESC' },
        });
    }

    async findOne(id: string) {
        const order = await this.orderRepository.findOne({
            where: { id },
            relations: { customer: true, items: { book: true } },
        });
        if (!order) {
            throw new NotFoundException('Pesanan tidak ditemukan');
        }
        return order;
    }

    // ------------------------------------------------------------------
    // Helper
    // ------------------------------------------------------------------
    private async restoreStock(manager: EntityManager, orderId: string) {
        const items = await manager.find(OrderItem, { where: { orderId } });
        for (const item of items) {
            await manager
                .createQueryBuilder()
                .update(Book)
                .set({ stock: () => `stock + ${Number(item.quantity)}` })
                .where('id = :id', { id: item.bookId })
                .execute();
        }
    }

    private generateOrderNumber(): string {
        const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
        const rand = randomBytes(3).toString('hex').toUpperCase();
        return `ORD-${date}-${rand}`;
    }
}
