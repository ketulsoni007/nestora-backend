import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';

import { ModerateThrottle } from '../../common/decorators/custom-throttler.decorator.js';
import { GetUser } from '../../common/decorators/get-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../../common/guard/jwt-auth-guard.js';
import { RolesGuard } from '../../common/guard/roles.guard.js';
import { UserRole } from '../../generated/prisma/enums.js';
import type { AuthenticatedUser } from '../auth/auth.utils.js';
import {
  DeleteMessageQueryDto,
  EditMessageDto,
  MessagesQueryDto,
  RequestAttachmentUploadDto,
  SendMessageDto,
} from './dto/message-request.dto.js';
import { AttachmentUploadDto, MessageDto, MessagePageDto } from './dto/message-response.dto.js';
import { EnquiryMessagesService } from './enquiry-messages.service.js';

/** Writing is for the enquiry's buyer and agent; admin and superAdmin can read. */
const PARTICIPANTS = [UserRole.user, UserRole.agent] as const;

@ApiTags('Enquiry messages')
@ApiBearerAuth()
@Controller('enquiries/:id')
@UseGuards(JwtAuthGuard, RolesGuard)
export class EnquiryMessagesController {
  constructor(private readonly messagesService: EnquiryMessagesService) {}

  @Get('messages')
  @Roles(UserRole.user, UserRole.agent, UserRole.admin, UserRole.superAdmin)
  @ApiOperation({
    summary: 'Conversation, newest first',
    description: 'Admins also get deleted and edited content under `moderation`.',
  })
  @ApiResponse({ status: 200, type: MessagePageDto })
  async list(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: MessagesQueryDto,
    @GetUser() user: AuthenticatedUser,
  ): Promise<MessagePageDto> {
    return this.messagesService.list(id, query, user);
  }

  @Post('messages/attachments')
  @Roles(...PARTICIPANTS)
  @ModerateThrottle()
  @ApiOperation({
    summary: 'Get a one-time upload link for an attachment',
    description:
      'PUT the file to signedUrl (or supabase-js uploadToSignedUrl with path + token), then send the message with path. Images (jpeg, png, webp, heic) and PDF, up to 10 MB.',
  })
  @ApiResponse({ status: 201, type: AttachmentUploadDto })
  async requestUpload(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RequestAttachmentUploadDto,
    @GetUser() user: AuthenticatedUser,
  ): Promise<AttachmentUploadDto> {
    return this.messagesService.requestUpload(id, dto, user);
  }

  @Post('messages')
  @Roles(...PARTICIPANTS)
  @ModerateThrottle()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Send a message (text and/or up to 5 attachments)' })
  @ApiResponse({ status: 201, type: MessageDto })
  @ApiResponse({ status: 403, description: 'Enquiry closed, or not a participant' })
  async send(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SendMessageDto,
    @GetUser() user: AuthenticatedUser,
  ): Promise<MessageDto> {
    return this.messagesService.send(id, dto, user);
  }

  @Patch('messages/:messageId')
  @Roles(...PARTICIPANTS)
  @ApiOperation({ summary: 'Edit my message (within 15 minutes)' })
  @ApiResponse({ status: 200, type: MessageDto })
  async edit(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('messageId', ParseUUIDPipe) messageId: string,
    @Body() dto: EditMessageDto,
    @GetUser() user: AuthenticatedUser,
  ): Promise<MessageDto> {
    return this.messagesService.edit(id, messageId, dto, user);
  }

  @Delete('messages/:messageId')
  @Roles(...PARTICIPANTS)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete a message',
    description: 'scope=me hides it for me. scope=everyone: my own message, within 24 hours.',
  })
  @ApiResponse({ status: 204 })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('messageId', ParseUUIDPipe) messageId: string,
    @Query() query: DeleteMessageQueryDto,
    @GetUser() user: AuthenticatedUser,
  ): Promise<void> {
    await this.messagesService.remove(id, messageId, query.scope, user);
  }

  @Post('read')
  @Roles(UserRole.user, UserRole.agent, UserRole.admin, UserRole.superAdmin)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Mark the conversation read (admins: no effect)' })
  @ApiResponse({ status: 204 })
  async markRead(
    @Param('id', ParseUUIDPipe) id: string,
    @GetUser() user: AuthenticatedUser,
  ): Promise<void> {
    await this.messagesService.markRead(id, user);
  }
}
