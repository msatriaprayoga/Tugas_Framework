import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CreateOrderDto } from './dto/create-orders.dto.js';
import { Order } from './entities/orders-entity.js';
import { Book } from '../books/entities/book-entity.js';
import { OrderItem } from '../order_items/entities/order-item.entity.js';

@Injectable()
export class OrdersService {
    constructor(
        private readonly dataSource: DataSource,
    ) {}

    //fungsi untuk menambahkan order baru
    async create(orderData : CreateOrderDto){
        return this.dataSource.transaction(
            async (manager) => {
                //buat order baru
                const order = manager.create(Order,{
                    customer_id: orderData.customerId,
                    orderNumber: orderData.order_number,
                    shippingRecipientName: orderData.shippingRecipientName,
                    shippingPhone: orderData.shippingPhone,
                    shippingAddress: orderData.shippingAddress,
                    shippingCity: orderData.shippingCity,
                    shippingPostalCode: orderData.shippingPostalCode,
                });

                //simpan order
                const saveOrder = await manager.save(order);

                //membuat order detail untuk setiam item
                for(const item of orderData.items){
                    //cek dulu apakah buku ada di database
                    const book = await manager.findOne(Book, {
                        where: { id: item.bookId },
                    });

                    //jika buku tidak ditemukan, lempar error
                    if(!book){
                        throw new Error(`Buku dengan ID ${item.bookId} tidak ditemukan`);
                    }

                    //periksa apakah stok buku cukup
                    if(book.stock < item.quantity){
                        throw new Error(`Not enough stock for book with id ${item.bookId}`);
                    }

                    //jika stok cukup, maka kurangi stok buku
                    book.stock -= item.quantity;
                    const bookStock = await manager.save(book);

                    //buat order detail baru
                    const orderDetail = manager.create(OrderItem, {
                        order_id: saveOrder.id,
                        book_id: item.bookId,
                        quantity: item.quantity,
                        price: item.price,
                        subtotal: item.price * item.quantity,
                    });
                    
                    //simpan order detail
                    const saveOrderDetail = await manager.save(orderDetail);
                }

                return saveOrder;
             }

        );
    }
}