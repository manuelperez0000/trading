import { useState } from 'react';
import { CalendarClock, Eye, KeyRound, RefreshCcw, X } from 'lucide-react';
import { env } from '@core/config/env';
import { Button } from '@shared/ui/Button';
import { Card } from '@shared/ui/Card';
import { toast } from '@shared/ui/toast/toastStore';
import { formatUsd } from '@shared/utils/formatters';
import {
  useAssignPaymentLicenseMutation,
  usePendingPaymentsQuery,
} from '@features/account/application/hooks/usePayments';
import type { MembershipPayment } from '@features/account/domain/entities/Payment';

function paymentMethodLabel(method: MembershipPayment['method']) {
  return method === 'BINANCE' ? 'Binance' : method === 'ZELLE' ? 'Zelle' : 'Stripe';
}

function formatPaymentDate(date: string) {
  return new Date(date).toLocaleString('es-ES', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function getProofImageUrl(proofImageId: string) {
  const apiBaseUrl = new URL(env.apiBaseUrl, window.location.origin)
    .toString()
    .replace(/\/$/, '');
  return `${apiBaseUrl}/images/${encodeURIComponent(proofImageId)}`;
}

export const PaymentReviewQueue: React.FC = () => {
  const {
    data: payments = [],
    isLoading,
    isError,
    error,
    refetch,
  } = usePendingPaymentsQuery();
  const assignLicenseMutation = useAssignPaymentLicenseMutation();
  const [selectedPayment, setSelectedPayment] =
    useState<MembershipPayment | null>(null);

  const assignLicense = (payment: MembershipPayment) => {
    if (payment.method === 'STRIPE') return;
    assignLicenseMutation.mutate(payment.id, {
      onSuccess: (response) => {
        const license = response.body.subscription;
        toast.success(
          response.body.action === 'extended'
            ? 'Membresía renovada'
            : response.body.action === 'already_processed'
              ? 'Este pago ya había sido procesado'
              : 'Pago aprobado y licencia asignada',
          `${license.licenseKey} · vence ${formatPaymentDate(license.expiresAt)}`
        );
        setSelectedPayment(null);
      },
      onError: (mutationError) => {
        toast.danger(
          'No se pudo asignar la licencia',
          mutationError instanceof Error
            ? mutationError.message
            : 'Inténtalo de nuevo.'
        );
      },
    });
  };

  return (
    <>
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-4">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-white">
              <CalendarClock className="h-4 w-4 text-amber-400" />
              Pagos pendientes de aprobación
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Si ya existe una membresía vigente del mismo plan, se suma el tiempo comprado.
            </p>
          </div>
          <Button
            variant="secondary"
            size="xs"
            onClick={() => void refetch()}
            isLoading={isLoading}
          >
            <RefreshCcw className="h-3.5 w-3.5" />
            Actualizar
          </Button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <th className="px-4 py-3">Cliente</th>
                <th className="px-4 py-3">Membresía</th>
                <th className="px-4 py-3">Pago</th>
                <th className="px-4 py-3">Recibido</th>
                <th className="px-4 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 text-sm">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                    Cargando pagos pendientes...
                  </td>
                </tr>
              ) : isError ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-rose-300">
                    {error instanceof Error
                      ? error.message
                      : 'No se pudieron cargar los pagos pendientes.'}
                  </td>
                </tr>
              ) : payments.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                    No hay pagos pendientes de revisión.
                  </td>
                </tr>
              ) : (
                payments.map((payment) => {
                  const stripeUnverified = payment.method === 'STRIPE';
                  return (
                    <tr key={payment.id} className="hover:bg-slate-800/30">
                      <td className="px-4 py-3.5">
                        <div className="font-semibold text-white">
                          {payment.clientName || 'Cliente'}
                        </div>
                        <div className="text-xs text-slate-400">{payment.email}</div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="font-medium text-white">
                          {payment.paymentFor.name || payment.description}
                        </div>
                        <div className="text-xs text-slate-400">
                          {payment.paymentFor.billingCycle || 'Membresía'} ·{' '}
                          {payment.paymentFor.durationDays ?? '—'} días
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="font-semibold text-white">
                          {formatUsd(payment.amount)}
                        </div>
                        <div className="text-xs text-slate-400">
                          {paymentMethodLabel(payment.method)}
                          {payment.reference ? ` · Ref. ${payment.reference}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-300">
                        {formatPaymentDate(payment.createdAt)}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          <Button
                            variant="secondary"
                            size="xs"
                            onClick={() => setSelectedPayment(payment)}
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Ver pago
                          </Button>
                          <Button
                            variant="primary"
                            size="xs"
                            disabled={stripeUnverified || assignLicenseMutation.isPending}
                            isLoading={
                              assignLicenseMutation.isPending &&
                              assignLicenseMutation.variables === payment.id
                            }
                            onClick={() => assignLicense(payment)}
                            tooltip={
                              stripeUnverified
                                ? 'Stripe todavía no confirma cobros en esta aplicación.'
                                : 'Aprobar el pago y asignar la membresía.'
                            }
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                            Asignar membresía
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {selectedPayment && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center overflow-y-auto bg-black/75 p-4 backdrop-blur-sm"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSelectedPayment(null);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="payment-review-title"
            className="my-auto w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
          >
            <header className="flex items-start justify-between gap-4 border-b border-slate-800 px-6 py-5">
              <div>
                <h2 id="payment-review-title" className="text-lg font-bold text-white">
                  Detalle del pago #{selectedPayment.id}
                </h2>
                <p className="mt-1 text-sm text-slate-400">
                  {selectedPayment.clientName} · {selectedPayment.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPayment(null)}
                aria-label="Cerrar"
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </header>
            <div className="grid gap-5 p-6 sm:grid-cols-2">
              <div>
                <div className="text-xs text-slate-400">Membresía</div>
                <div className="mt-1 font-semibold text-white">
                  {selectedPayment.paymentFor.name || selectedPayment.description}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Importe</div>
                <div className="mt-1 font-semibold text-white">
                  {formatUsd(selectedPayment.amount)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Método de pago</div>
                <div className="mt-1 font-semibold text-white">
                  {paymentMethodLabel(selectedPayment.method)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Fecha y hora</div>
                <div className="mt-1 font-semibold text-white">
                  {formatPaymentDate(selectedPayment.createdAt)}
                </div>
              </div>
              <div className="sm:col-span-2">
                <div className="text-xs text-slate-400">Número de referencia</div>
                <div className="mt-1 break-all font-mono text-sm text-white">
                  {selectedPayment.reference || 'No proporcionado'}
                </div>
              </div>
              <div className="sm:col-span-2">
                <div className="mb-2 text-xs text-slate-400">Captura del comprobante</div>
                {selectedPayment.proofImageId ? (
                  <a
                    href={getProofImageUrl(selectedPayment.proofImageId)}
                    target="_blank"
                    rel="noreferrer"
                    className="block rounded-xl border border-slate-700 bg-slate-950 p-2"
                  >
                    <img
                      src={getProofImageUrl(selectedPayment.proofImageId)}
                      alt={`Comprobante del pago ${selectedPayment.id}`}
                      className="mx-auto max-h-[50vh] max-w-full object-contain"
                    />
                  </a>
                ) : (
                  <div className="rounded-lg border border-slate-700 bg-slate-950 p-4 text-sm text-slate-400">
                    Este método no incluye captura de comprobante.
                  </div>
                )}
              </div>
              {selectedPayment.method === 'STRIPE' && (
                <p className="sm:col-span-2 text-sm text-amber-300">
                  No se puede asignar una licencia: esta solicitud no tiene una confirmación de cobro de Stripe.
                </p>
              )}
            </div>
            <footer className="flex justify-end gap-3 border-t border-slate-800 px-6 py-4">
              <Button variant="secondary" onClick={() => setSelectedPayment(null)}>
                Cerrar
              </Button>
              <Button
                variant="primary"
                disabled={
                  selectedPayment.method === 'STRIPE' ||
                  assignLicenseMutation.isPending
                }
                isLoading={
                  assignLicenseMutation.isPending &&
                  assignLicenseMutation.variables === selectedPayment.id
                }
                onClick={() => assignLicense(selectedPayment)}
              >
                <KeyRound className="h-3.5 w-3.5" />
                Aprobar y asignar membresía
              </Button>
            </footer>
          </section>
        </div>
      )}
    </>
  );
};
