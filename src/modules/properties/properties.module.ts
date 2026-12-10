import { Module } from '@nestjs/common';

import { FileUploadModule } from '../../common/file-upload/file-upload.module.js';
import { PropertiesController } from './properties.controller.js';
import { PropertiesService } from './properties.service.js';

@Module({
  imports: [FileUploadModule],
  controllers: [PropertiesController],
  providers: [PropertiesService],
})
export class PropertiesModule {}
