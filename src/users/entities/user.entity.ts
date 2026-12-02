import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

@Entity({name:'users'})
export class User{
    //uuid
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({type:'varchar', length:100})
    nama: string;
    
    @Column({type:'varchar', length:100})
    email: string;

    @Column({type:'varchar'})
    password: string;

    @Column({type:'varchar', length:65})
    phone: string;

    @Column({type:'varchar'})
    alamat: string;

    @CreateDateColumn({name:'created_at'})
    createdAt: Date;
    
    @CreateDateColumn({name:'updated_at'})
    updatedAt: Date;
    
    @CreateDateColumn({name:'deleted_at', nullable: true})
    deletedAt: Date;

}