import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsString, MaxLength, MinLength, ValidateIf } from 'class-validator';

export const SETTABLE_STATUSES = ['active', 'blocked', 'inactive'] as const;
export type SettableStatus = (typeof SETTABLE_STATUSES)[number];

export class UpdateUserStatusDto {
  @ApiProperty({
    enum: SETTABLE_STATUSES,
    description: 'active = allow / approve / unblock, blocked = ban with a reason, inactive = deactivate',
  })
  @IsIn(SETTABLE_STATUSES)
  status: SettableStatus;

  @ApiPropertyOptional({
    example: 'Posting spam enquiries',
    description: 'Required when blocking. The user sees it when they try to sign in.',
    minLength: 3,
    maxLength: 300,
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @ValidateIf((dto: UpdateUserStatusDto) => dto.status === 'blocked' || dto.reason !== undefined)
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reason?: string;
}
