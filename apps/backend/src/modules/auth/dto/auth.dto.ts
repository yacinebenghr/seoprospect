import {
  IsEmail,
  IsString,
  MinLength,
  IsOptional,
  registerDecorator,
  ValidationOptions,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { PASSWORD_MAX_LENGTH } from '@/common/utils/password.util';

/**
 * Normalise une adresse email saisie par l'utilisateur : trim + lowercase.
 * Sans cette normalisation, un compte créé avec « Yacine@Gmail.com » était
 * introuvable au login avec « yacine@gmail.com » (lookup exact en base),
 * le mot de passe oublié ne partait jamais, et deux comptes ne différant
 * que par la casse pouvaient coexister.
 */
const normalizeEmail = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

/**
 * Plafonne un mot de passe **à la limite réelle de bcrypt, en octets**.
 *
 * `@MaxLength(72)` de class-validator ne conviendrait pas : il compte des
 * caractères. Un mot de passe de 72 emojis le franchit et pèse 288 octets,
 * dont bcrypt ignorerait silencieusement les 216 derniers.
 *
 * Refuser plutôt que tronquer, et le dire : une troncature silencieuse crée un
 * mot de passe que l'utilisateur ne connaît pas (ses 72 premiers octets), et
 * rend interchangeables deux mots de passe partageant ce préfixe.
 *
 * ⚠️ À poser sur les mots de passe **choisis** (inscription, réinitialisation,
 * nouveau mot de passe), jamais sur ceux **saisis pour se connecter** : un
 * compte historique créé avant ce garde-fou a pu être haché à partir d'un mot
 * de passe plus long, que son propriétaire retape en entier. bcrypt tronquant
 * aussi le candidat, la comparaison réussit — un plafond au login le
 * verrouillerait dehors.
 */
function IsBcryptSafeLength(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string): void {
    registerDecorator({
      name: 'isBcryptSafeLength',
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: {
        validate: (value: unknown) =>
          typeof value === 'string' && Buffer.byteLength(value, 'utf8') <= PASSWORD_MAX_LENGTH,
        defaultMessage: () =>
          `Le mot de passe ne doit pas dépasser ${PASSWORD_MAX_LENGTH} octets ` +
          `(les caractères accentués et emojis comptent pour plusieurs octets).`,
      },
    });
  };
}

export class SignupDto {
  @Transform(normalizeEmail)
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(8)
  @IsBcryptSafeLength()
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
  @IsBcryptSafeLength()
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
  /** Pas de plafond ici : c'est un mot de passe saisi pour s'authentifier. */
  @IsString()
  currentPassword!: string;

  @IsString()
  @MinLength(8)
  @IsBcryptSafeLength()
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
