import { Injectable, NotFoundException } from '@nestjs/common';
import { CreateAuthorDto } from './dto/create-author.dto.js';
import { Author } from './entities/author-entity.js';
import { Repository } from 'typeorm';
import { InjectRepository } from '@nestjs/typeorm';

@Injectable()
export class AuthorsService {
    constructor(
            @InjectRepository(Author)
            private authorRepository: Repository<Author>
        ){}
    
        //mencari semua data penulis
        async findAll(): Promise<Author[]> {
            return await this.authorRepository.find({
                order:{createdAt:'DESC'}
            })
        }
    
        //mencari data author berdasarkan id
        async findOne(id: string): Promise<Author> {
            const author = await this.authorRepository.findOne({
                where: { id }
            })
    
            //jika tidak
            if(!author){
                //tampilkan error
                throw new NotFoundException(`Penulis ${id} tidak ditemukan`)
            }
            return author
        }
    
        //membuat data penulis baru
        async create(author: CreateAuthorDto): Promise<Author> {
            const newAuthor = this.authorRepository.create(author)
        
            return await this.authorRepository.save(newAuthor)
        }
    
        //mengupdate data penulis berdsarkan id
        async update(id: string, updateAuthor: CreateAuthorDto) : Promise<Author> {
            const author = await this.findOne(id)
        
            const updatedAuthor = this.authorRepository.merge(author, updateAuthor);
                
            return await this.authorRepository.save(updatedAuthor);
        }
    
        //menghapus data penulis berdasarkan id
        async remove(id: string): Promise<{message:string, deletedId:string}> {
            await this.findOne(id)
    
            await this.authorRepository.softDelete(id)
    
            return{
                message:`Penulis ${id} berhasil dihapus`,
                deletedId:id
            }
        }
}
