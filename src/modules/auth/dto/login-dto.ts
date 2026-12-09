import { ApiProperty } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import { IsEmail, IsNotEmpty, IsString } from "class-validator";

import { normalizeEmail } from "../auth.utils.js";

export class LoginDto {
    @ApiProperty({
        description:'User email address',
        example: 'john.doe@example.com'
    })
    @Transform(({ value }) => normalizeEmail(value))
    @IsEmail({}, {message:'Please provide a valid email address'})
    @IsNotEmpty({message: 'Email is required'})
    email:string;


    @ApiProperty({
        description:'User password',
        example: 'StrongP@ssw0rd!'
    })
    @IsString()
    @IsNotEmpty({message: 'Password is required'})
    password:string;
}
