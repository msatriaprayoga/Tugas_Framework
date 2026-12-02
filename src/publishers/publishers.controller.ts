import { Body, Controller, Get, Post } from '@nestjs/common';
import { PublishersService } from './publishers.service.js';
import { CreatePublisherDto } from './dto/create-publishers.dto.js';

@Controller('publishers')
export class PublishersController {
    constructor(private readonly publishersService: PublishersService) {}

    @Post()
    create(@Body() dto: CreatePublisherDto) {
        return this.publishersService.create(dto);
    }

    @Get()
    findAll() {
        return this.publishersService.findAll();
    }
}