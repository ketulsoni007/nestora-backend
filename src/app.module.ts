import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { AmenitiesModule } from './modules/amenities/amenities.module.js';
import { EnquiriesModule } from './modules/enquiries/enquiries.module.js';
import { UsersModule } from './modules/users/users.module.js';
import { RealtimeModule } from './modules/realtime/realtime.module.js';
import { PropertiesModule } from './modules/properties/properties.module.js';
import { DashboardModule } from './modules/dashboard/dashboard.module.js';
import { NotificationsModule } from './modules/notifications/notifications.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    AuthModule,
    AmenitiesModule,
    PropertiesModule,
    EnquiriesModule,
    UsersModule,
    RealtimeModule,
    NotificationsModule,
    DashboardModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}