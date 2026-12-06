export type PaymentStatus = 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED';

export interface MembershipPayment {
  id: string;
  userId: string;
  subscriptionPlanId: string | null;
  method: 'BINANCE' | 'ZELLE' | 'STRIPE';
  amount: number;
  currency: string;
  paymentFor: {
    type?: 'SUBSCRIPTION_PLAN';
    name?: string;
    code?: string;
    billingCycle?: string;
    durationDays?: number;
  };
  description: string;
  reference: string | null;
  proofImageId: string | null;
  status: PaymentStatus;
  subscriptionId: string | null;
  clientName: string | null;
  email: string | null;
  createdAt: string;
  updatedAt: string;
}
