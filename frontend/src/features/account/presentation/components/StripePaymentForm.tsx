import { useState } from 'react';
import {
  CheckoutElementsProvider,
  PaymentElement,
  useCheckoutElements,
} from '@stripe/react-stripe-js/checkout';
import { loadStripe } from '@stripe/stripe-js';
import { Button } from '@shared/ui/Button';

interface StripePaymentFormProps {
  clientSecret: string;
  publishableKey: string;
  isSpanish: boolean;
  isSubmitting: boolean;
  onSubmittingChange: (isSubmitting: boolean) => void;
  onPaymentComplete: () => void;
}

const stripePromises = new Map<string, ReturnType<typeof loadStripe>>();

const getStripePromise = (publishableKey: string) => {
  let stripePromise = stripePromises.get(publishableKey);
  if (!stripePromise) {
    stripePromise = loadStripe(publishableKey);
    stripePromises.set(publishableKey, stripePromise);
  }
  return stripePromise;
};

const StripePaymentFormContent: React.FC<
  Omit<StripePaymentFormProps, 'clientSecret' | 'publishableKey'>
> = ({
  isSpanish,
  isSubmitting,
  onSubmittingChange,
  onPaymentComplete,
}) => {
  const checkoutState = useCheckoutElements();
  const [paymentError, setPaymentError] = useState<string | null>(null);

  const confirmPayment = async () => {
    if (checkoutState.type !== 'success') return;

    setPaymentError(null);
    onSubmittingChange(true);
    try {
      const result = await checkoutState.checkout.confirm({
        redirect: 'if_required',
      });
      if (result.type === 'error') {
        setPaymentError(result.error.message);
        return;
      }
      onPaymentComplete();
    } catch (error) {
      setPaymentError(
        error instanceof Error
          ? error.message
          : isSpanish
            ? 'No se pudo confirmar el pago. Inténtalo de nuevo.'
            : 'Payment could not be confirmed. Please try again.'
      );
    } finally {
      onSubmittingChange(false);
    }
  };

  if (checkoutState.type === 'loading') {
    return (
      <p className="text-sm text-slate-400" role="status">
        {isSpanish
          ? 'Cargando formulario seguro de Stripe...'
          : 'Loading Stripe secure payment form...'}
      </p>
    );
  }

  if (checkoutState.type === 'error') {
    return (
      <p className="text-sm text-rose-300" role="alert">
        {checkoutState.error.message}
      </p>
    );
  }

  const { checkout } = checkoutState;

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-slate-700 bg-slate-900 p-3">
        <PaymentElement options={{ layout: 'accordion' }} />
      </div>
      {paymentError && (
        <p className="text-sm text-rose-300" role="alert" aria-live="polite">
          {paymentError}
        </p>
      )}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-slate-300">
          {isSpanish ? 'Total a pagar: ' : 'Total due: '}
          <span className="font-semibold text-white">
            {checkout.total.total.amount}
          </span>
        </p>
        <Button
          type="button"
          variant="primary"
          disabled={!checkout.canConfirm}
          isLoading={isSubmitting}
          onClick={() => void confirmPayment()}
        >
          {isSpanish ? 'Pagar ahora' : 'Pay now'}
        </Button>
      </div>
    </div>
  );
};

export const StripePaymentForm: React.FC<StripePaymentFormProps> = ({
  clientSecret,
  publishableKey,
  ...formProps
}) => (
  <CheckoutElementsProvider
    stripe={getStripePromise(publishableKey)}
    options={{
      clientSecret,
      elementsOptions: { appearance: { theme: 'night' } },
    }}
  >
    <StripePaymentFormContent {...formProps} />
  </CheckoutElementsProvider>
);
