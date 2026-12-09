import { Reflector } from '@nestjs/core';
import { CanActivate, ExecutionContext, Injectable } from "@nestjs/common";
import { Observable } from 'rxjs';
import { ROLES_KEY } from '../decorators/roles.decorator.js';
import { UserRole } from '../../generated/prisma/enums.js';

@Injectable()
export class RolesGuard implements CanActivate {
    constructor(private reflector:Reflector){}

    canActivate(context: ExecutionContext): boolean {
     const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY,[
        context.getHandler(),
        context.getClass()
     ]);
     if(!requiredRoles){
        return true
     }
     const {user} = context.switchToHttp().getRequest();
     return requiredRoles.some((role) => user.role === role)
    }
}