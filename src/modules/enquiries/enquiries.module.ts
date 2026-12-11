import { Module } from '@nestjs/common';

import { ChatAttachmentsService } from './chat-attachments.service.js';
import { EnquiriesController } from './enquiries.controller.js';
import { EnquiriesService } from './enquiries.service.js';
import { EnquiryMessagesController } from './enquiry-messages.controller.js';
import { EnquiryMessagesService } from './enquiry-messages.service.js';

@Module({
  controllers: [EnquiriesController, EnquiryMessagesController],
  providers: [EnquiriesService, EnquiryMessagesService, ChatAttachmentsService],
})
export class EnquiriesModule {}
