// common/decorators/image-upload.decorator.ts
import {
    applyDecorators,
    BadRequestException,
    Type,
    UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
    ApiBody,
    ApiConsumes,
    ApiExtraModels,
    getSchemaPath,
} from '@nestjs/swagger';

interface ImageUploadOptions {
    /** Multipart field name. Default: 'file' */
    fieldName?: string;
    /** Max size in MB. Default: 2 */
    maxSizeMb?: number;
    /** DTO whose fields should appear alongside the file in Swagger */
    dto?: Type<unknown>;
    /** Mark the file as required in Swagger. Default: false */
    required?: boolean;
}

export function ImageUpload({
    fieldName = 'file',
    maxSizeMb = 2,
    dto,
    required = false,
}: ImageUploadOptions = {}) {
    const fileSchema = {
        type: 'object',
        properties: {
            [fieldName]: { type: 'string', format: 'binary' },
        },
        ...(required && { required: [fieldName] }),
    };

    return applyDecorators(
        UseInterceptors(
            FileInterceptor(fieldName, {
                limits: { fileSize: maxSizeMb * 1024 * 1024, files: 1 },
                fileFilter: (_req, file, cb) => {
                    if (!/^image\/(png|jpe?g|webp)$/.test(file.mimetype)) {
                        return cb(
                            new BadRequestException(
                                'Only PNG, JPG or WEBP images are allowed',
                            ),
                            false,
                        );
                    }
                    cb(null, true);
                },
            }),
        ),
        ApiConsumes('multipart/form-data'),
        ...(dto
            ? [
                  ApiExtraModels(dto),
                  ApiBody({
                      schema: {
                          allOf: [{ $ref: getSchemaPath(dto) }, fileSchema],
                      },
                  }),
              ]
            : [ApiBody({ schema: fileSchema })]),
    );
}