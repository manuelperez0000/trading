import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { httpClient, type ApiResponse } from '@core/http/httpClient';
import type { MembershipPayment } from '@features/account/domain/entities/Payment';
import { SUBSCRIPTIONS_QUERY_KEY } from '@features/subscriptions/application/hooks/useSubscriptionsPolling';

export const USER_PAYMENTS_QUERY_KEY = ['payments', 'user'] as const;
export const PENDING_PAYMENTS_QUERY_KEY = ['payments', 'pending'] as const;

async function getPayments(path: string): Promise<MembershipPayment[]> {
  const response = await httpClient.get<ApiResponse<{ payments: MembershipPayment[] }>>(
    path
  );
  return response.body.payments;
}

export function usePaymentsQuery() {
  return useQuery({
    queryKey: USER_PAYMENTS_QUERY_KEY,
    queryFn: () => getPayments('/payments'),
    refetchInterval: 15_000,
  });
}

export function usePendingPaymentsQuery(enabled = true) {
  return useQuery({
    queryKey: PENDING_PAYMENTS_QUERY_KEY,
    queryFn: () => getPayments('/payments/pending'),
    enabled,
    refetchInterval: 15_000,
  });
}

export function useAssignPaymentLicenseMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (paymentId: string) =>
      httpClient.post<ApiResponse<{
        payment: MembershipPayment;
        subscription: { id: string; licenseKey: string; expiresAt: string };
        action: 'created' | 'extended' | 'already_processed';
      }>>(`/payments/${encodeURIComponent(paymentId)}/assign-license`),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: PENDING_PAYMENTS_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: USER_PAYMENTS_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: SUBSCRIPTIONS_QUERY_KEY });
    },
  });
}
