import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { QueryFailedError, Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { randomBytes, createHash } from 'crypto';
import { User } from '@/database/entities/user.entity';
import { AppConfig } from '@/config/configuration';
import { MailerService } from '@/modules/mailer/mailer.service';
import {
  SignupDto,
  LoginDto,
  ForgotPasswordDto,
  ResetPasswordDto,
  UpdateProfileDto,
} from './dto/auth.dto';

export interface AuthTokens {
  accessToken: string;
  user: {
    id: string;
    email: string;
    fullName: string;
    planType: string;
    isAdmin: boolean;
  };
}

export interface SafeUser {
  id: string;
  email: string;
  fullName: string;
  planType: string;
  auditQuotaDaily: number;
  emailQuotaDaily: number;
  isActive: boolean;
  isAdmin: boolean;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    private readonly jwtService: JwtService,
    private readonly mailer: MailerService,
    private readonly config: ConfigService<AppConfig>,
  ) {}

  /**
   * Lookup insensible à la casse. Les emails sont désormais normalisés
   * (trim + lowercase) à l'entrée par les DTOs, mais des comptes historiques
   * peuvent exister en base avec une casse mixte — LOWER() les garde
   * accessibles sans migration de données (table users petite, pas d'enjeu
   * d'index ici).
   */
  private findByEmailInsensitive(email: string): Promise<User | null> {
    return this.userRepo
      .createQueryBuilder('u')
      .where('LOWER(u.email) = :email', { email: email.trim().toLowerCase() })
      .getOne();
  }

  async signup(dto: SignupDto): Promise<AuthTokens> {
    const existing = await this.findByEmailInsensitive(dto.email);
    if (existing) {
      throw new ConflictException('Un compte existe déjà avec cette adresse email. Connectez-vous ou utilisez « Mot de passe oublié ».');
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);
    const user = this.userRepo.create({
      email: dto.email,
      passwordHash,
      fullName: dto.fullName,
    });
    try {
      await this.userRepo.save(user);
    } catch (err: unknown) {
      // Dernier rempart contre une course d'inscriptions concurrentes (cf.
      // idx_users_unique_email_lower, migration V25) : le check ci-dessus
      // (SELECT puis décision) n'est pas atomique — deux inscriptions
      // simultanées avec la même adresse peuvent toutes deux le franchir
      // avant qu'aucune n'ait committé son INSERT.
      if (err instanceof QueryFailedError && (err.driverError as { code?: string })?.code === '23505') {
        throw new ConflictException(
          'Un compte existe déjà avec cette adresse email. Connectez-vous ou utilisez « Mot de passe oublié ».',
        );
      }
      throw err;
    }

    return this.generateTokens(user);
  }

  async login(dto: LoginDto): Promise<AuthTokens> {
    const user = await this.findByEmailInsensitive(dto.email);
    if (!user) {
      throw new UnauthorizedException('Email ou mot de passe incorrect.');
    }

    const valid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('Email ou mot de passe incorrect.');
    }

    if (!user.isActive) {
      throw new UnauthorizedException('Ce compte a été désactivé. Contactez le support pour le réactiver.');
    }

    return this.generateTokens(user);
  }

  async forgotPassword(dto: ForgotPasswordDto): Promise<void> {
    const user = await this.findByEmailInsensitive(dto.email);
    if (!user) {
      // Return silently to avoid email enumeration
      return;
    }

    const rawToken = randomBytes(32).toString('hex');
    const hashedToken = createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + 1);

    user.resetToken = hashedToken;
    user.resetTokenExpiresAt = expiresAt;
    await this.userRepo.save(user);

    const frontendUrl = this.config.get('frontendUrl', { infer: true }) ?? 'http://localhost:3000';
    const resetUrl = `${frontendUrl.replace(/\/$/, '')}/reset-password?token=${rawToken}`;

    const result = await this.mailer.send({
      to: user.email,
      subject: 'Réinitialisation de votre mot de passe SEOProspect',
      text:
        `Bonjour ${user.fullName},\n\n` +
        `Vous avez demandé la réinitialisation de votre mot de passe SEOProspect. ` +
        `Cliquez sur le lien ci-dessous pour en choisir un nouveau (valable 1 heure) :\n\n${resetUrl}\n\n` +
        `Si vous n'êtes pas à l'origine de cette demande, ignorez cet email : votre mot de passe restera inchangé.\n\n` +
        `— L'équipe SEOProspect`,
      html:
        `<p>Bonjour ${user.fullName},</p>` +
        `<p>Vous avez demandé la réinitialisation de votre mot de passe SEOProspect. ` +
        `Cliquez sur le bouton ci-dessous pour en choisir un nouveau <strong>(valable 1 heure)</strong> :</p>` +
        `<p><a href="${resetUrl}" style="display:inline-block;padding:10px 20px;background:#7c3aed;color:#fff;` +
        `border-radius:8px;text-decoration:none;font-weight:600">Réinitialiser mon mot de passe</a></p>` +
        `<p style="color:#6b7280;font-size:13px">Ou copiez ce lien dans votre navigateur : ${resetUrl}</p>` +
        `<p style="color:#6b7280;font-size:13px">Si vous n'êtes pas à l'origine de cette demande, ignorez cet email : ` +
        `votre mot de passe restera inchangé.</p>` +
        `<p>— L'équipe SEOProspect</p>`,
    });

    if (result.delivered) {
      this.logger.log(`Password reset email sent to ${dto.email}`);
    } else {
      // Dev/unconfigured fallback: the token still works end-to-end, the URL is
      // just surfaced in the logs instead of an inbox so the flow stays testable.
      this.logger.warn(`SendGrid not configured — password reset link for ${dto.email}: ${resetUrl}`);
    }
  }

  async resetPassword(dto: ResetPasswordDto): Promise<void> {
    const hashedToken = createHash('sha256').update(dto.token).digest('hex');
    const user = await this.userRepo.findOne({ where: { resetToken: hashedToken } });

    if (!user || !user.resetTokenExpiresAt) {
      throw new BadRequestException(
        'Ce lien de réinitialisation est invalide. Demandez-en un nouveau depuis la page de connexion.',
      );
    }

    if (user.resetTokenExpiresAt < new Date()) {
      throw new BadRequestException(
        'Ce lien de réinitialisation a expiré (validité 1 heure). Demandez-en un nouveau depuis la page de connexion.',
      );
    }

    user.passwordHash = await bcrypt.hash(dto.password, 12);
    user.resetToken = null;
    user.resetTokenExpiresAt = null;
    await this.userRepo.save(user);
  }

  async getMe(userId: string): Promise<SafeUser> {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('Utilisateur introuvable.');
    }
    return this.toSafeUser(user);
  }

  async updateProfile(userId: string, dto: UpdateProfileDto): Promise<SafeUser> {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('Utilisateur introuvable.');
    }

    if (dto.email && dto.email.toLowerCase() !== user.email.toLowerCase()) {
      const existing = await this.findByEmailInsensitive(dto.email);
      if (existing && existing.id !== userId) {
        throw new ConflictException('Cet email est déjà utilisé par un autre compte');
      }
      user.email = dto.email;
    }

    if (dto.fullName && dto.fullName !== user.fullName) {
      user.fullName = dto.fullName;
    }

    try {
      await this.userRepo.save(user);
    } catch (err: unknown) {
      // Même dernier rempart que signup() ci-dessus (idx_users_unique_email_lower,
      // V25) : deux mises à jour de profil concurrentes vers la même nouvelle
      // adresse pourraient toutes deux franchir le check ci-dessus.
      if (err instanceof QueryFailedError && (err.driverError as { code?: string })?.code === '23505') {
        throw new ConflictException('Cet email est déjà utilisé par un autre compte');
      }
      throw err;
    }
    return this.toSafeUser(user);
  }

  async updateSmtp(
    userId: string,
    smtp: { smtpHost?: string | null; smtpPort?: number | null; smtpUser?: string | null; smtpPass?: string | null; smtpFrom?: string | null },
  ): Promise<void> {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('Utilisateur introuvable.');

    // Allow explicit null to clear a field
    if ('smtpHost' in smtp) user.smtpHost = smtp.smtpHost ?? null;
    if ('smtpPort' in smtp) user.smtpPort = smtp.smtpPort ?? null;
    if ('smtpUser' in smtp) user.smtpUser = smtp.smtpUser ?? null;
    if ('smtpPass' in smtp) user.smtpPass = smtp.smtpPass ?? null;
    if ('smtpFrom' in smtp) user.smtpFrom = smtp.smtpFrom ?? null;

    await this.userRepo.save(user);
    this.logger.log(`SMTP config updated for user ${userId} — host: ${user.smtpHost ?? 'cleared'}`);
  }

  async getSmtp(userId: string): Promise<{ smtpHost: string | null; smtpPort: number | null; smtpUser: string | null; smtpFrom: string | null }> {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('Utilisateur introuvable.');
    // Never return smtpPass for security
    return { smtpHost: user.smtpHost, smtpPort: user.smtpPort, smtpUser: user.smtpUser, smtpFrom: user.smtpFrom };
  }

  /** Send a test email via the user's SMTP config to verify it works. */
  async testSmtp(userId: string): Promise<{ success: boolean; message: string }> {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('Utilisateur introuvable.');
    if (!user.smtpHost || !user.smtpUser || !user.smtpPass) {
      throw new BadRequestException('Configurez d\'abord un SMTP avant de le tester.');
    }

    const nodemailer = await import('nodemailer');
    const transport = nodemailer.createTransport({
      host: user.smtpHost,
      port: user.smtpPort ?? 587,
      secure: (user.smtpPort ?? 587) === 465,
      auth: { user: user.smtpUser, pass: user.smtpPass },
      connectionTimeout: 8000,
      greetingTimeout: 5000,
    });

    try {
      await transport.verify();
      await transport.sendMail({
        from: user.smtpFrom ?? user.smtpUser,
        to: user.email,
        subject: 'SEOProspect — Test de configuration SMTP',
        text: `Votre configuration SMTP est correctement configurée.\n\nServeur : ${user.smtpHost}:${user.smtpPort ?? 587}\nUtilisateur : ${user.smtpUser}`,
      });
      this.logger.log(`SMTP test succeeded for user ${userId} — host: ${user.smtpHost}`);
      return { success: true, message: `Email de test envoyé à ${user.email}` };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur inconnue';
      this.logger.warn(`SMTP test failed for user ${userId}: ${msg}`);
      throw new BadRequestException(`Connexion SMTP échouée : ${msg}`);
    } finally {
      transport.close();
    }
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string): Promise<void> {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('Utilisateur introuvable');

    const valid = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!valid) {
      throw new BadRequestException('Mot de passe actuel incorrect. Vérifiez et réessayez.');
    }

    if (newPassword.length < 8) {
      throw new BadRequestException('Le nouveau mot de passe doit contenir au moins 8 caractères.');
    }

    user.passwordHash = await bcrypt.hash(newPassword, 12);
    await this.userRepo.save(user);
    this.logger.log(`Password changed for user ${userId}`);
  }

  /**
   * Liste blanche stricte — ne JAMAIS repasser à un spread avec exclusions :
   * l'ancienne version (`...safe` moins 4 champs) renvoyait sur le réseau
   * smtpPass (mot de passe SMTP en clair), smtpHost/smtpUser/smtpFrom et les
   * identifiants Stripe via GET/PATCH /auth/me. Tout nouveau champ exposé doit
   * être ajouté ici ET dans l'interface SafeUser, explicitement.
   */
  private toSafeUser(user: User): SafeUser {
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      planType: user.planType,
      auditQuotaDaily: user.auditQuotaDaily,
      emailQuotaDaily: user.emailQuotaDaily,
      isActive: user.isActive,
      isAdmin: this.isAdminEmail(user.email),
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }

  /** Même source de vérité que l'AdminGuard (env ADMIN_EMAILS). */
  private isAdminEmail(email: string): boolean {
    const adminEmails = this.config.get('adminEmails', { infer: true }) ?? [];
    return adminEmails.includes(email.toLowerCase());
  }

  private generateTokens(user: User): AuthTokens {
    const payload = { sub: user.id, email: user.email };
    return {
      accessToken: this.jwtService.sign(payload),
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        planType: user.planType,
        isAdmin: this.isAdminEmail(user.email),
      },
    };
  }
}
