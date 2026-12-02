import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Customer } from './entities/customer.entity.js';
import { CreateCustomerDto } from './dto/create-customer.dto.js';

@Injectable()
export class CustomersService {
    constructor(
        @InjectRepository(Customer)
        private customerRepository: Repository<Customer>,
    ) {}

    async create(dto: CreateCustomerDto): Promise<Customer> {
        return await this.customerRepository.save(this.customerRepository.create(dto));
    }

    async findAll(): Promise<Customer[]> {
        return await this.customerRepository.find({ order: { createdAt: 'DESC' } });
    }
}