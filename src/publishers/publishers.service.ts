import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Publisher } from './entities/publishers-entity.js';
import { CreatePublisherDto } from './dto/create-publishers.dto.js';

@Injectable()
export class PublishersService {
    constructor(
        @InjectRepository(Publisher)
        private publisherRepository: Repository<Publisher>,
    ) {}

    async create(dto: CreatePublisherDto): Promise<Publisher> {
        return await this.publisherRepository.save(this.publisherRepository.create(dto));
    }

    async findAll(): Promise<Publisher[]> {
        return await this.publisherRepository.find({ order: { createdAt: 'DESC' } });
    }
}