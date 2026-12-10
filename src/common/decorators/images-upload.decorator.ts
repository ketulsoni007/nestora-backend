import {
  applyDecorators,
  BadRequestException,
  Type,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiExtraModels, getSchemaPath } from '@nestjs/swagger';

interface ImagesUploadOptions {
  /** Multipart field name, repeated once per file. Default: 'images' */
  fieldName?: string;
  /** Max number of files in one request. */
  maxCount: number;
  /** Max size per file in MB. Default: 3 */
  maxSizeMb?: number;
  /** DTO whose fields should appear alongside the files in Swagger */
  dto?: Type<unknown>;
}

/**
 * Like @ImageUpload, for several images in one field. Read them with
 * `@UploadedFiles() files: Express.Multer.File[]`.
 */
export function ImagesUpload({
  fieldName = 'images',
  maxCount,
  maxSizeMb = 3,
  dto,
}: ImagesUploadOptions) {
  const filesSchema = {
    type: 'object',
    properties: {
      [fieldName]: {
        type: 'array',
        items: { type: 'string', format: 'binary' },
        maxItems: maxCount,
      },
    },
  };

  return applyDecorators(
    UseInterceptors(
      FilesInterceptor(fieldName, maxCount, {
        limits: { fileSize: maxSizeMb * 1024 * 1024, files: maxCount },
        fileFilter: (_req, file, cb) => {
          if (!/^image\/(png|jpe?g|webp)$/.test(file.mimetype)) {
            return cb(new BadRequestException('Only PNG, JPG or WEBP images are allowed'), false);
          }
          cb(null, true);
        },
      }),
    ),
    ApiConsumes('multipart/form-data'),
    ...(dto
      ? [
          ApiExtraModels(dto),
          ApiBody({ schema: { allOf: [{ $ref: getSchemaPath(dto) }, filesSchema] } }),
        ]
      : [ApiBody({ schema: filesSchema })]),
  );
}
