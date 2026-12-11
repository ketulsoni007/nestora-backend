import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional } from 'class-validator';

import { PaginationQueryDto } from '../../../common/dto/pagination.dto.js';
import { ToBoolean } from '../../../common/transforms/form-data.transforms.js';

export class NotificationQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ default: false, description: 'Only unread ones' })
  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  unreadOnly?: boolean;
}
