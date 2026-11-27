export class SubscriptionResponseDto {
  id!: string;
  organizationId!: string;
  planId!: string;
  planSlug!: string;
  planName!: string;
  billingCycle!: string;
  status!: string;
  seatCount?: number | null;
  startDate?: Date;
  endDate?: Date;
  trialEndsAt?: Date;
  cancelledAt?: Date;
  razorpaySubscriptionId?: string;
  daysRemaining?: number;
  isTrialExpired?: boolean;
  /** Set when the workspace is billed on Corporate360: where to change the plan. */
  managedBy?: { name: string; url: string | null };
}
