import { IsEmail, IsString, MinLength, IsOptional } from 'class-validator';
import { Transform } from 'class-transformer';

/**
 * Normalise une adresse email saisie par l'utilisateur : trim + lowercase.
 * Sans cette normalisation, un compte créé avec « Yacine@Gmail.com » était
 * introuvable au login avec « yacine@gmail.com » (lookup exact en base),
 * le mot de passe oublié ne partait jamais, et deux comptes ne différant
 * que par la casse pouvaient coexister.
 */
const normalizeEmail = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

export class SignupDto {
  @Transform(normalizeEmail)
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(8)
  password!: string;

  @IsString()
  @MinLength(2)
  fullName!: string;
}

export class LoginDto {
  @Transform(normalizeEmail)
  @IsEmail()
  email!: string;

  @IsString()
  password!: string;
}

export class ForgotPasswordDto {
  @Transform(normalizeEmail)
  @IsEmail()
  email!: string;
}

export class ResetPasswordDto {
  @IsString()
  token!: string;

  @IsString()
  @MinLength(8)
  password!: string;
}

export class RefreshTokenDto {
  @IsString()
  @IsOptional()
  refreshToken?: string;
}

export class UpdateProfileDto {
  @IsString()
  @MinLength(2)
  @IsOptional()
  fullName?: string;

  @Transform(normalizeEmail)
  @IsEmail()
  @IsOptional()
  email?: string;
}

export class ChangePasswordDto {
  @IsString()
  currentPassword!: string;

  @IsString()
  @MinLength(8)
  newPassword!: string;
}

export class UpdateSmtpDto {
  @IsString()
  @IsOptional()
  smtpHost?: string | null;

  @IsOptional()
  smtpPort?: number | null;

  @IsString()
  @IsOptional()
  smtpUser?: string | null;

  @IsString()
  @IsOptional()
  smtpPass?: string | null;

  @IsEmail()
  @IsOptional()
  smtpFrom?: string | null;
}
