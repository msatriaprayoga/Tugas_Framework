import { IsEnum } from "class-validator";
import { OrderStatus } from "../../config/enum.js";

export class UpdateOrderStatusDto {
    @IsEnum(OrderStatus, {
        message: "Status harus salah satu dari: pending, paid, processing, shipped, completed, cancelled",
    })
    readonly status: OrderStatus;
}
