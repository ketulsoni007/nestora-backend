import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

import { PaginationQueryDto } from '../../../common/dto/pagination.dto.js';
import { UserStatus } from '../../../generated/prisma/enums.js';

/** Accounts this module manages. Admin accounts are never listed or changed here. */
export const MANAGED_ROLES = ['user', 'agent'] as const;
export type ManagedRole = (typeof MANAGED_ROLES)[number];

export const USER_SORTS = ['newest', 'oldest', 'name', 'last_login'] as const;
export type UserSort = (typeof USER_SORTS)[number];

export class UserRoleQueryDto {
  @ApiPropertyOptional({ enum: MANAGED_ROLES, default: 'user', description: 'Buyers ("user") or agents' })
  @IsOptional()
  @IsIn(MANAGED_ROLES)
  role: ManagedRole = 'user';
}

export class UserQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: MANAGED_ROLES, default: 'user', description: 'Buyers ("user") or agents' })
  @IsOptional()
  @IsIn(MANAGED_ROLES)
  role: ManagedRole = 'user';

  @ApiPropertyOptional({ example: 'ketul', description: 'Name, email, phone or agency (partial, case-insensitive)' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: UserStatus })
  @IsOptional()
  @IsEnum(UserStatus)
  status?: UserStatus;

  @ApiPropertyOptional({ enum: USER_SORTS, default: 'newest' })
  @IsOptional()
  @IsIn(USER_SORTS)
  sort: UserSort = 'newest';
}
