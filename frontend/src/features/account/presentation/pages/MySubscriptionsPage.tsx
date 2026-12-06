import React, { useEffect, useMemo, useState } from 'react';
import { CalendarClock, KeyRound, RefreshCcw, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { usePaymentsQuery } from '@features/account/application/hooks/usePayments';
import { useAuthStore } from '@features/auth/application/useAuthStore';
import { useI18n } from '@core/i18n/useLanguageStore';
import { useSubscriptionsPolling } from '@features/subscriptions/application/hooks/useSubscriptionsPolling';
import { useSubscriptionPlansQuery } from '@features/subscriptions/application/hooks/useSubscriptionPlans';
import {
  getSubscriptionPlanLabel,
  type Subscription,
} from '@features/subscriptions/domain/entities/Subscription';
import { Badge } from '@shared/ui/Badge';
import { Button } from '@shared/ui/Button';
import { Card } from '@shared/ui/Card';
import { formatUsd } from '@shared/utils/formatters';
import type { MembershipPayment } from '@features/account/domain/entities/Payment';

function getTimeRemaining(expiresAt: string, now: number, isSpanish: boolean) {
  const remainingMs = new Date(expiresAt).getTime() - now;
  if (!Number.isFinite(remainingMs)) {
    return isSpanish ? 'No disponible' : 'Unavailable';
  }
  if (remainingMs <= 0) return isSpanish ? 'Vencida' : 'Expired';

  const totalMinutes = Math.ceil(remainingMs / 60_000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) {
    return isSpanish
      ? `${days} d ${hours} h restantes`
      : `${days} d ${hours} h remaining`;
  }
  if (hours > 0) {
    return isSpanish
      ? `${hours} h ${minutes} min restantes`
      : `${hours} h ${minutes} min remaining`;
  }
  return isSpanish ? `${minutes} min restantes` : `${minutes} min remaining`;
}

function paymentMethodLabel(payment: MembershipPayment) {
  if (payment.method === 'BINANCE') return 'Binance';
  if (payment.method === 'ZELLE') return 'Zelle';
  return 'Stripe';
}

export const MySubscriptionsPage: React.FC = () => {
  const { lang } = useI18n();
  const { user } = useAuthStore();
  const {
    data: subscriptions = [],
    isLoading: isLoadingSubscriptions,
    isError: isSubscriptionsError,
    error: subscriptionsError,
    refetch: refetchSubscriptions,
  } = useSubscriptionsPolling();
  const {
    data: payments = [],
    isLoading: isLoadingPayments,
    isError: isPaymentsError,
    error: paymentsError,
    refetch: refetchPayments,
  } = usePaymentsQuery();
  const { data: plans = [] } = useSubscriptionPlansQuery();
  const [now, setNow] = useState(() => Date.now());
  const isSpanish = lang === 'es';
  const text = (spanish: string, english: string) =>
    isSpanish ? spanish : english;

  useEffect(() => {
    const intervalId = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(intervalId);
  }, []);

  const mySubscriptions = useMemo(
    () =>
      subscriptions.filter(
        (subscription) =>
          subscription.email.toLowerCase() === user.email.toLowerCase()
      ),
    [subscriptions, user.email]
  );
  const pendingPayments = useMemo(
    () =>
      payments.filter(
        (payment) =>
          payment.status === 'PENDING_REVIEW' &&
          payment.paymentFor.type === 'SUBSCRIPTION_PLAN'
      ),
    [payments]
  );
  const isLoading = isLoadingSubscriptions || isLoadingPayments;

  const formatDateTime = (date: string) =>
    new Date(date).toLocaleString(isSpanish ? 'es-ES' : 'en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });

  const getSubscriptionName = (subscription: Subscription) =>
    plans.find((plan) => plan.id === subscription.subscriptionPlanId)?.name ||
    getSubscriptionPlanLabel(subscription).label;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            {text('Mis subscripciones', 'My subscriptions')}
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            {text(
              'Consulta tus membresías activas, las solicitudes pendientes y el tiempo restante.',
              'Review your active memberships, pending requests, and remaining time.'
            )}
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            void refetchSubscriptions();
            void refetchPayments();
          }}
          isLoading={isLoading}
        >
          <RefreshCcw className="h-4 w-4" />
          {text('Actualizar', 'Refresh')}
        </Button>
      </header>

      {isSubscriptionsError && (
        <div
          className="rounded-xl border border-rose-500/30 bg-slate-900 p-4 text-sm text-rose-300"
          role="alert"
        >
          {subscriptionsError instanceof Error
            ? subscriptionsError.message
            : text(
                'No se pudieron cargar tus membresías activas.',
                'Your active memberships could not be loaded.'
              )}
        </div>
      )}
      {isPaymentsError && (
        <div
          className="rounded-xl border border-rose-500/30 bg-slate-900 p-4 text-sm text-rose-300"
          role="alert"
        >
          {paymentsError instanceof Error
            ? paymentsError.message
            : text(
                'No se pudieron cargar tus solicitudes pendientes.',
                'Your pending requests could not be loaded.'
              )}
        </div>
      )}

      {isLoading ? (
        <Card className="p-8 text-center text-sm text-slate-400">
          {text('Cargando tus subscripciones...', 'Loading your subscriptions...')}
        </Card>
      ) : mySubscriptions.length === 0 &&
        pendingPayments.length === 0 &&
        !isSubscriptionsError &&
        !isPaymentsError ? (
        <Card className="space-y-4 p-8 text-center">
          <ShieldCheck className="mx-auto h-8 w-8 text-slate-500" />
          <div>
            <h2 className="font-semibold text-white">
              {text('Aún no tienes membresías', 'You do not have memberships yet')}
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              {text(
                'Cuando envíes un pago, aparecerá aquí como pendiente de aprobación. Al aprobarlo, verás tu licencia y su vencimiento.',
                'After submitting a payment, it will appear here as pending approval. Once approved, you will see your license and expiration.'
              )}
            </p>
          </div>
          <Link to="/my-subscriptions">
            <Button variant="primary">
              {text('Ver membresías disponibles', 'Browse memberships')}
            </Button>
          </Link>
        </Card>
      ) : (
        <div className="space-y-5">
          {pendingPayments.length > 0 && (
            <section className="space-y-3">
              <h2 className="flex items-center gap-2 text-base font-bold text-white">
                <CalendarClock className="h-4 w-4 text-amber-400" />
                {text('Pendientes de asignación', 'Pending assignment')}
              </h2>
              {pendingPayments.map((payment) => (
                <Card
                  key={payment.id}
                  className="border-amber-500/25 bg-amber-500/[0.04] p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-semibold text-white">
                          {payment.paymentFor.name || payment.description}
                        </h3>
                        <Badge variant="amber">{text('Pendiente', 'Pending')}</Badge>
                      </div>
                      <p className="mt-1 text-sm text-slate-400">
                        {payment.method === 'STRIPE'
                          ? text(
                              'Stripe aún no está conectado; esta solicitud no generó un cargo.',
                              'Stripe is not connected yet; this request did not create a charge.'
                            )
                          : text(
                              'El administrador revisará el pago antes de crear tu licencia.',
                              'An administrator will review your payment before creating your license.'
                            )}
                      </p>
                    </div>
                    <div className="text-right">
                      <div className="font-semibold text-white">
                        {formatUsd(payment.amount)}
                      </div>
                      <div className="text-xs text-slate-400">
                        {paymentMethodLabel(payment)}
                      </div>
                    </div>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 border-t border-slate-800 pt-3 text-xs text-slate-400">
                    <span>
                      {text('Enviado:', 'Submitted:')} {formatDateTime(payment.createdAt)}
                    </span>
                    {payment.reference && (
                      <span>
                        {text('Referencia:', 'Reference:')} {payment.reference}
                      </span>
                    )}
                    <span>
                      {payment.paymentFor.durationDays ?? '—'}{' '}
                      {text('días de membresía', 'membership days')}
                    </span>
                    <span>
                      {text(
                        'La licencia aún no ha sido creada',
                        'The license has not been created yet'
                      )}
                    </span>
                  </div>
                </Card>
              ))}
            </section>
          )}

          {mySubscriptions.length > 0 && (
            <section className="space-y-3">
              <h2 className="flex items-center gap-2 text-base font-bold text-white">
                <KeyRound className="h-4 w-4 text-emerald-400" />
                {text('Membresías con licencia', 'Licensed memberships')}
              </h2>
              {mySubscriptions.map((subscription) => {
                const remaining = getTimeRemaining(
                  subscription.expiresAt,
                  now,
                  isSpanish
                );
                const isExpired =
                  new Date(subscription.expiresAt).getTime() <= now;
                return (
                  <Card key={subscription.id} className="p-5">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-semibold text-white">
                            {getSubscriptionName(subscription)}
                          </h3>
                          <Badge variant={isExpired ? 'rose' : 'emerald'}>
                            {isExpired
                              ? text('Vencida', 'Expired')
                              : text('Activa', 'Active')}
                          </Badge>
                        </div>
                        <p className="mt-1 text-sm text-slate-400">
                          {isExpired
                            ? text('La membresía venció', 'Membership expired')
                            : text('Tiempo restante:', 'Time remaining:')}{' '}
                          <strong className={isExpired ? 'text-rose-300' : 'text-emerald-300'}>
                            {remaining}
                          </strong>
                        </p>
                      </div>
                      <div className="text-right text-xs text-slate-400">
                        <div>
                          {text('Vence:', 'Expires:')} {formatDateTime(subscription.expiresAt)}
                        </div>
                        <div className="mt-1">
                          {text('Estado de licencia:', 'License status:')}{' '}
                          {subscription.remoteEnabled
                            ? text('Habilitada', 'Enabled')
                            : text('Pausada', 'Paused')}
                        </div>
                      </div>
                    </div>
                    <div className="mt-4 grid gap-3 border-t border-slate-800 pt-3 sm:grid-cols-3">
                      <div>
                        <div className="text-xs text-slate-500">
                          {text('Licencia', 'License')}
                        </div>
                        <div className="mt-1 break-all font-mono text-sm text-emerald-300">
                          {subscription.licenseKey}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-slate-500">
                          {text('ID de membresía', 'Membership ID')}
                        </div>
                        <div className="mt-1 font-mono text-sm text-slate-300">
                          {subscription.subscriptionPlanId ||
                            text('No especificado', 'Not specified')}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-slate-500">HWID</div>
                        <div className="mt-1 break-all font-mono text-sm text-slate-300">
                          {subscription.boundMachineId ||
                            text('Sin vincular', 'Unbound')}
                        </div>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </section>
          )}
        </div>
      )}
    </div>
  );
};
