import { Body, Controller, Delete, Get, Post, Put } from '@nestjs/common';
import { AuthorsService } from './authors.service.js';
import { CreateAuthorDto } from './dto/create-author.dto.js';

@Controller('authors')
export class AuthorsController {
    constructor(
            private readonly authorsService: AuthorsService
    ) {}

    //mencari semua data penulis
        @Get()
        findAll() {
            return this.authorsService.findAll()
        }
    
        //mencari data penulis berdasarkan id
        @Get(':id')
        findOne(id: string) {
            return this.authorsService.findOne(id)
        }
    
        //menambahkan data penulis baru
        @Post()
        create(@Body() author: CreateAuthorDto) {
            return this.authorsService.create(author)
        }
        //mengubah data penulis berdasrkan id
        @Put(':id')
        update( id: string,  updateAuthor: CreateAuthorDto) {
            return this.authorsService.update(id, updateAuthor)
        }
    
        //menghapus data penulis berdasarkan id
        @Delete(':id')
        remove( id: string) {
            return this.authorsService.remove(id)
        }
}