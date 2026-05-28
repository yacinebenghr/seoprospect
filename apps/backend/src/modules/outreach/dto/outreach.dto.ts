import { IsString, IsUUID } from 'class-validator';

export class SendEmailDto {
  @IsUUID()
  leadId!: string;

  @IsUUID()
  messageId!: string;
}
