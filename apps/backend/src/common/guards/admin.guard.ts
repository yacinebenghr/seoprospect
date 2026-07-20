import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '@/database/entities/user.entity';
import { AppConfig } from '@/config/configuration';
import { JwtUser } from '@/common/decorators/current-user.decorator';

interface RequestWithUser {
  user: JwtUser;
}

@Injectable()
export class AdminGuard implements CanActivate {
  constructor(
    private readonly config: ConfigService<AppConfig>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const jwtUser = request.user;
    if (!jwtUser?.userId) throw new ForbiddenException('Accès refusé');

    const user = await this.userRepo.findOne({ where: { id: jwtUser.userId } });
    if (!user) throw new ForbiddenException('Accès refusé');

    const adminEmails = this.config.get('adminEmails', { infer: true }) ?? [];
    if (!adminEmails.includes(user.email.toLowerCase())) {
      throw new ForbiddenException('Réservé aux administrateurs');
    }
    return true;
  }
}
