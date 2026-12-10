import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';

import { ToNumber, ToTrimmedString } from '../../../common/transforms/form-data.transforms.js';

export const AGENT_OPTIONS_DEFAULT_LIMIT = 20;

export class AgentOptionsQueryDto {
  @ApiPropertyOptional({
    example: 'ketan',
    description: 'Matches the agent name, agency name or email (case-insensitive).',
  })
  @IsOptional()
  @ToTrimmedString()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'The agent currently selected in the form. Returned first when there is no search, ' +
      'so the picker can always show its name even if it is not in the first page.',
  })
  @IsOptional()
  @IsUUID()
  selectedId?: string;

  @ApiPropertyOptional({ default: AGENT_OPTIONS_DEFAULT_LIMIT, minimum: 1, maximum: 50 })
  @IsOptional()
  @ToNumber()
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;
}
