import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';

import { FileUploadModule } from '../../common/file-upload/file-upload.module.js';
import { AccountController } from './account.controller.js';
import { AccountService } from './account.service.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { parseExpiresIn } from './auth.utils.js';
import { RefreshTokenGuard } from './guards/refresh-token.guard.js';
import { JwtStrategy } from './strategies/jwt.strategy.js';
import { RefreshTokenStrategy } from './strategies/refresh-token-strategy.js';

@Module({
    imports: [
        FileUploadModule,

        PassportModule.register({
            defaultStrategy: 'jwt',
        }),

        // Defaults used for ACCESS tokens. Refresh tokens pass their own
        // secret and expiry in AuthService.
        JwtModule.registerAsync({
            inject: [ConfigService],
            useFactory: (configService: ConfigService) => ({
                secret: configService.getOrThrow<string>('JWT_SECRET'),
                signOptions: {
                    expiresIn: parseExpiresIn(
                        configService.get<string>('JWT_EXPIRES_IN'),
                        '15m',
                    ),
                },
            }),
        }),
    ],

    controllers: [AuthController, AccountController],

    providers: [
        AuthService,
        AccountService,
        JwtStrategy,
        RefreshTokenStrategy,
        RefreshTokenGuard,
    ],
})
export class AuthModule {}
