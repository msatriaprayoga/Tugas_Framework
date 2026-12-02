import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Category } from './entities/categories-entity.js';
import { CreateCategoryDto } from './dto/create-categories.dto.js';

@Injectable()
export class CategoriesService {
    constructor(
        @InjectRepository(Category)
        private categoryRepository: Repository<Category>
    ){}

    //mencari semua data kategori
    async findAll(): Promise<Category[]> {
        return await this.categoryRepository.find({
            order:{createdAt:'DESC'}
        })
    }

    //mencari data category berdasarkan id
    async findOne(id: string): Promise<Category> {
        const category = await this.categoryRepository.findOne({
            where: { id }
        })

        //jika tidak
        if(!category){
            //tampilkan error
            throw new NotFoundException(`Kategori ${id} tidak ditemukan`)
        }
        return category
    }

    //membuat data kategori baru
    async create(category: CreateCategoryDto): Promise<Category> {
        const newCategory = this.categoryRepository.create(category)
    
        return await this.categoryRepository.save(newCategory)
    }

    //mengupdate data kategori berdsarkan id
    async update(id: string, updateCategory: CreateCategoryDto) : Promise<Category> {
        const category = await this.findOne(id)
    
        const updatedCategory = this.categoryRepository.merge(category, updateCategory);
            
        return await this.categoryRepository.save(updatedCategory);
    }

    //menghapus data kategori berdasarkan id
    async remove(id: string): Promise<{message:string, deletedId:string}> {
        await this.findOne(id)

        await this.categoryRepository.softDelete(id)

        return{
            message:`Kategori ${id} berhasil dihapus`,
            deletedId:id
        }
    }
}
