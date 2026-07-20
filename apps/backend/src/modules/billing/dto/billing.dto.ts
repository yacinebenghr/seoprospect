import { IsIn } from 'class-validator';

export const PAID_PLANS = ['STARTER', 'PRO', 'AGENCY'] as const;
export type PaidPlan = (typeof PAID_PLANS)[number];

export class CreateCheckoutDto {
  @IsIn(PAID_PLANS, { message: 'Plan invalide. Choisissez STARTER, PRO ou AGENCY.' })
  plan!: PaidPlan;
}
