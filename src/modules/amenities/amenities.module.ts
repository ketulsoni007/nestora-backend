import { Module } from '@nestjs/common';
import { AmenitiesController } from './amenities.controller.js';
import { AmenitiesService } from './amenities.service.js';
import { FileUploadModule } from '../../common/file-upload/file-upload.module.js';

@Module({
  imports: [FileUploadModule],
  controllers: [AmenitiesController],
  providers: [AmenitiesService]
})
export class AmenitiesModule {}
