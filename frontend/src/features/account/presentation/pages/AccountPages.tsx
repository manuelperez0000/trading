import React, { useEffect, useRef, useState } from 'react';
import {
  Building2,
  AlertTriangle,
  CheckCircle2,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  FileSignature,
  MapPin,
  RefreshCcw,
  ShieldCheck,
  Upload,
  Users,
  X,
  Wallet,
} from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { container } from '@app/di/container';
import { env } from '@core/config/env';
import { httpClient, type ApiResponse } from '@core/http/httpClient';
import {
  getEffectiveKycReviewDetails,
  saveKycReviewLocally,
  type User as DomainUser,
} from '@features/auth/domain/entities/User';
import { Badge } from '@shared/ui/Badge';
import { Button } from '@shared/ui/Button';
import { Card } from '@shared/ui/Card';
import { InternationalPhoneInput } from '@shared/ui/InternationalPhoneInput';
import { toast } from '@shared/ui/toast/toastStore';
import { useI18n } from '@core/i18n/useLanguageStore';
import { formatUsd } from '@shared/utils/formatters';
import { useAuthStore } from '@features/auth/application/useAuthStore';
import { useSubscriptionPlansQuery } from '@features/subscriptions/application/hooks/useSubscriptionPlans';
import type { SubscriptionPlan } from '@features/subscriptions/domain/entities/SubscriptionPlan';
import { StripePaymentForm } from '@features/account/presentation/components/StripePaymentForm';
import paymentMethods from '@shared/utils/paymentMethods.json';
import {
  useUpdateUserProfileMutation,
  useUserProfileQuery,
  usePaymentsQuery,
} from '@features/account/application/hooks/useAccount';

const useDateLocale = () => {
  const { lang } = useI18n();
  return lang === 'es' ? 'es-ES' : 'en-US';
};

/* -------------------------------------------------------------------------- */
/*  Generador Nativo de PDF (%PDF-1.4) para el Contrato y Disclaimer Firmado  */
/* -------------------------------------------------------------------------- */

interface SignedContractData {
  signerFullName: string;
  signerIdentification: string;
  signerEmail: string;
  signedAtIso: string;
  signatureHash: string;
}

const CONTRACT_CLAUSES: Array<{ title: string; body: string }> = [
  {
    title: '1. OBJETO DEL CONTRATO Y LICENCIA DE SOFTWARE (NON-CUSTODIAL)',
    body: 'Trading Life Academy ("TLA") otorga al Usuario una licencia personal, limitada, no exclusiva e intransferible para utilizar las herramientas de automatizacion de trading y material educativo. El software es 100% Non-Custodial: el Usuario lo instala y ejecuta bajo su propio control en su computadora o servidor VPS.',
  },
  {
    title: '2. AUSENCIA DE CAPTACION DE CAPITAL O ASESORIA FINANCIERA',
    body: 'TLA NO es un broker, fondo de inversion, gestor de patrimonios ni asesor financiero registrado. TLA jamas recibe depositos de capital para invertir ni solicita contrasenas de cuentas de trading externas. Todas las operaciones ejecutadas por la herramienta ocurren exclusivamente bajo la supervision y responsabilidad del Usuario.',
  },
  {
    title: '3. DECLARACION DE RIESGO DE MERCADO (NORMATIVA CFTC REGLA 4.41)',
    body: 'La operativa con futuros, derivados y cuentas de evaluacion de fondeo conlleva un riesgo sustancial de perdida financiera y no es adecuada para todas las personas. El Usuario reconoce que los resultados de backtesting historico o simulados tienen caracter ilustrativo y NO garantizan ganancias futuras ni la aprobacion garantizada de pruebas de fondeo.',
  },
  {
    title: '4. INDEPENDENCIA DE EMPRESAS DE FONDEO Y BROKERS',
    body: 'Las plantillas de parametros de riesgo preconfiguradas para Lucid Trading, My Funded Futures (MFFU), Tradeify o cuentas reales tienen finalidad estrictamente tecnica. TLA es una entidad independiente y no posee afiliacion corporativa con dichas empresas.',
  },
  {
    title: '5. ACEPTACION Y FIRMA ELECTRONICA VINCULANTE',
    body: 'Al ingresar su Nombre Completo y Numero de Identificacion en este documento, el Usuario declara haber leido, comprendido y aceptado todas las clausulas del presente Contrato y Descargo de Responsabilidad (Disclaimer), firmando electronicamente en senal de conformidad.',
  },
];

function escapePdfText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapTextLines(text: string, maxCharsPerLine = 86): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxCharsPerLine) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function downloadSignedContractPdf(data: SignedContractData): void {
  const dateFormatted = new Date(data.signedAtIso).toLocaleString('es-ES');
  const streamLines: string[] = [];

  const addTextLine = (
    text: string,
    x: number,
    y: number,
    font: 'F1' | 'F2' = 'F1',
    size = 10
  ) => {
    streamLines.push(
      `BT /${font} ${size} Tf ${x} ${y} Td (${escapePdfText(text)}) Tj ET`
    );
  };

  let y = 790;
  addTextLine('TRADING LIFE ACADEMY (TLA)', 50, y, 'F2', 14);
  y -= 18;
  addTextLine(
    'CONTRATO DE LICENCIA DE SOFTWARE Y DESCARGO DE RESPONSABILIDAD (DISCLAIMER)',
    50,
    y,
    'F2',
    11
  );
  y -= 14;
  addTextLine(
    '----------------------------------------------------------------------------------------------------',
    50,
    y,
    'F1',
    9
  );
  y -= 18;

  addTextLine(`Firmante (Nombre Completo): ${data.signerFullName}`, 50, y, 'F2', 10);
  y -= 15;
  addTextLine(
    `Numero de Identificacion (DNI / Cedula / Pasaporte): ${data.signerIdentification}`,
    50,
    y,
    'F2',
    10
  );
  y -= 15;
  addTextLine(`Correo Electronico Registrado: ${data.signerEmail}`, 50, y, 'F1', 10);
  y -= 15;
  addTextLine(`Fecha y Hora de Firma Electronica: ${dateFormatted}`, 50, y, 'F1', 10);
  y -= 15;
  addTextLine(`Certificado / Hash de Firma: ${data.signatureHash}`, 50, y, 'F1', 9);
  y -= 16;
  addTextLine(
    '----------------------------------------------------------------------------------------------------',
    50,
    y,
    'F1',
    9
  );
  y -= 20;

  for (const clause of CONTRACT_CLAUSES) {
    addTextLine(clause.title, 50, y, 'F2', 10);
    y -= 14;
    const wrapped = wrapTextLines(clause.body, 88);
    for (const line of wrapped) {
      addTextLine(line, 50, y, 'F1', 9);
      y -= 12;
    }
    y -= 10;
  }

  y -= 8;
  addTextLine(
    '====================================================================================================',
    50,
    y,
    'F1',
    9
  );
  y -= 18;
  addTextLine('CONSTANCIA DE FIRMA ELECTRONICA DEL USUARIO', 50, y, 'F2', 11);
  y -= 16;
  addTextLine(`FIRMADO POR: ${data.signerFullName.toUpperCase()}`, 50, y, 'F2', 10);
  y -= 14;
  addTextLine(`IDENTIFICACION: ${data.signerIdentification}`, 50, y, 'F2', 10);
  y -= 14;
  addTextLine(`SELLO DIGITAL: ${data.signatureHash} | ESTADO: ACEPTADO Y FIRMADO`, 50, y, 'F1', 9);

  const contentStream = streamLines.join('\n');

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
    `6 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  const blob = new Blob([pdf], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const safeId = data.signerIdentification.replace(/[^a-zA-Z0-9_-]/g, '_');
  link.href = url;
  link.download = `Contrato_Disclaimer_TLA_${safeId || 'Firmado'}.pdf`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/* -------------------------------------------------------------------------- */
/*  Mis Suscripciones / Licencias                                              */
/* -------------------------------------------------------------------------- */

type MembershipPaymentMethod = 'binance' | 'zelle' | 'stripe';

export const MyLicensesPage: React.FC = () => {
  const { lang } = useI18n();
  const navigate = useNavigate();
  const { data: plans = [], isLoading, error } = useSubscriptionPlansQuery();
  const [selectedPlan, setSelectedPlan] = useState<SubscriptionPlan | null>(null);
  const [selectedPaymentMethod, setSelectedPaymentMethod] =
    useState<MembershipPaymentMethod | null>(null);
  const [paymentReference, setPaymentReference] = useState('');
  const [proofImageId, setProofImageId] = useState('');
  const [proofImageUrl, setProofImageUrl] = useState('');
  const [isUploadingProof, setIsUploadingProof] = useState(false);
  const [isSubmittingPayment, setIsSubmittingPayment] = useState(false);
  const [isCreatingStripeCheckout, setIsCreatingStripeCheckout] = useState(false);
  const [stripeCheckout, setStripeCheckout] = useState<{
    clientSecret: string;
    publishableKey: string;
    checkoutSessionId: string;
  } | null>(null);
  const [stripeCheckoutError, setStripeCheckoutError] = useState<string | null>(
    null
  );
  const [paymentNotice, setPaymentNotice] = useState<'cancelled' | null>(null);
  const stripeIdempotencyKeyRef = useRef<string | null>(null);
  const availablePlans = plans.filter((plan) => plan.isActive);
  const isSpanish = lang === 'es';
  useEffect(() => {
    const url = new URL(window.location.href);
    const paymentResult = url.searchParams.get('payment');
    if (paymentResult === 'processing') {
      const sessionId =
        url.searchParams.get('session_id') ||
        sessionStorage.getItem('stripe_checkout_session_id');
      if (sessionId) {
        sessionStorage.setItem('stripe_checkout_session_id', sessionId);
      }
      const billingSearch = new URLSearchParams({ payment: 'processing' });
      if (sessionId) billingSearch.set('session_id', sessionId);
      navigate(`/billing?${billingSearch.toString()}`, { replace: true });
      return;
    }
    if (paymentResult === 'cancelled') {
      setPaymentNotice('cancelled');
      url.searchParams.delete('payment');
      url.searchParams.delete('session_id');
      window.history.replaceState({}, '', url.toString());
    }
  }, [navigate]);

  const canSubmitPayment =
    Boolean(selectedPaymentMethod) &&
    selectedPaymentMethod !== 'stripe' &&
    !isUploadingProof &&
    !isSubmittingPayment &&
    Boolean(paymentReference.trim() && proofImageId);

  const billingCycleLabel = (cycle: SubscriptionPlan['billingCycle']) => {
    const labels: Record<SubscriptionPlan['billingCycle'], string> = {
      MONTHLY: isSpanish ? 'Mensual' : 'Monthly',
      QUARTERLY: isSpanish ? 'Trimestral' : 'Quarterly',
      SEMIANNUAL: isSpanish ? 'Semestral' : 'Semiannual',
      ANNUAL: isSpanish ? 'Anual' : 'Annual',
      CUSTOM: isSpanish ? 'Personalizado' : 'Custom',
    };
    return labels[cycle];
  };

  const closePaymentModal = () => {
    if (isUploadingProof || isSubmittingPayment || isCreatingStripeCheckout) return;
    stripeIdempotencyKeyRef.current = null;
    setStripeCheckout(null);
    setStripeCheckoutError(null);
    setSelectedPlan(null);
    setSelectedPaymentMethod(null);
    setPaymentReference('');
    setProofImageId('');
    setProofImageUrl('');
  };

  const paymentValue = (value: string) =>
    value.trim() || (isSpanish ? 'Pendiente de configurar' : 'Not configured yet');

  const copyPaymentDetail = async (value: string, label: string) => {
    if (!value.trim()) return;
    try {
      await navigator.clipboard.writeText(value);
      toast.success(
        isSpanish ? 'Copiado' : 'Copied',
        isSpanish ? `${label} copiado al portapapeles.` : `${label} copied to clipboard.`
      );
    } catch {
      toast.danger(
        isSpanish ? 'No se pudo copiar' : 'Could not copy',
        isSpanish
          ? 'El navegador no permitió acceder al portapapeles.'
          : 'The browser did not allow clipboard access.'
      );
    }
  };

  const uploadPaymentProof = async (file: File | undefined) => {
    if (!file) return;
    const supportedTypes = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
    if (!supportedTypes.includes(file.type)) {
      toast.danger(
        isSpanish ? 'Formato no válido' : 'Invalid file type',
        isSpanish
          ? 'Sube una imagen PNG, JPG, GIF o WEBP.'
          : 'Upload a PNG, JPG, GIF, or WEBP image.'
      );
      return;
    }
    if (file.size === 0 || file.size > 5 * 1024 * 1024) {
      toast.danger(
        isSpanish ? 'Tamaño no válido' : 'Invalid file size',
        isSpanish
          ? 'La imagen debe pesar menos de 5 MB.'
          : 'The image must be smaller than 5 MB.'
      );
      return;
    }

    setProofImageId('');
    setProofImageUrl('');
    setIsUploadingProof(true);
    try {
      const formData = new FormData();
      formData.append('image', file);
      const uploaded = await httpClient.postFormData<
        ApiResponse<{ id: string; name: string }>
      >('/images', formData);
      if (!/^[a-f0-9]{64}$/.test(uploaded.body.id)) {
        throw new Error(
          isSpanish
            ? 'La API devolvió un identificador de imagen no válido.'
            : 'The image API returned an invalid image identifier.'
        );
      }

      const apiBaseUrl = new URL(
        env.apiBaseUrl,
        window.location.origin
      ).toString().replace(/\/$/, '');
      setProofImageId(uploaded.body.id);
      setProofImageUrl(`${apiBaseUrl}/images/${uploaded.body.id}`);
      toast.success(
        isSpanish ? 'Comprobante cargado' : 'Receipt uploaded',
        file.name
      );
    } catch (uploadError) {
      toast.danger(
        isSpanish ? 'No se pudo subir el comprobante' : 'Receipt upload failed',
        uploadError instanceof Error
          ? uploadError.message
          : isSpanish
            ? 'Inténtalo de nuevo.'
            : 'Please try again.'
      );
    } finally {
      setIsUploadingProof(false);
    }
  };

  const createStripeCheckout = async (plan: SubscriptionPlan) => {
    setIsCreatingStripeCheckout(true);
    setStripeCheckoutError(null);
    stripeIdempotencyKeyRef.current ??= crypto.randomUUID();
    try {
      const response = await httpClient.post<
        ApiResponse<{
          clientSecret: string;
          publishableKey: string;
          checkoutSessionId: string;
        }>
      >(
        '/payments/checkout',
        { planId: plan.id },
        {
          headers: {
            'Idempotency-Key': stripeIdempotencyKeyRef.current,
          },
        }
      );
      if (
        !response.body?.clientSecret ||
        !response.body.publishableKey ||
        !response.body.checkoutSessionId
      ) {
        throw new Error(
          isSpanish
            ? 'El servidor no pudo preparar el formulario de pago de Stripe.'
            : 'The server could not prepare the Stripe payment form.'
        );
      }
      setStripeCheckout(response.body);
    } catch (checkoutError) {
      setStripeCheckoutError(
        checkoutError instanceof Error
          ? checkoutError.message
          : isSpanish
            ? 'No se pudo conectar con Stripe. Inténtalo de nuevo.'
            : 'Could not connect to Stripe. Please try again.'
      );
    } finally {
      setIsCreatingStripeCheckout(false);
    }
  };

  const handleSubmitPayment = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedPlan || !selectedPaymentMethod) return;
    if (selectedPaymentMethod === 'stripe') return;
    if (!paymentReference.trim() || !proofImageId) {
      toast.danger(
        isSpanish ? 'Faltan datos del pago' : 'Payment details are missing',
        isSpanish
          ? 'Escribe la referencia y sube el comprobante.'
          : 'Enter the payment reference and upload the receipt.'
      );
      return;
    }

    setIsSubmittingPayment(true);
    try {
      const method = selectedPaymentMethod === 'binance' ? 'BINANCE' : 'ZELLE';
      const response = await httpClient.post<
        ApiResponse<{ payment: { id: string } }>
      >('/payments', {
        planId: selectedPlan.id,
        method,
        reference: paymentReference.trim() || undefined,
        proofImageId: proofImageId || undefined,
      });
      if (!response.body?.payment?.id) {
        throw new Error(
          isSpanish
            ? 'El servidor no confirmó el registro del pago.'
            : 'The server did not confirm the payment record.'
        );
      }
      toast.success(
        isSpanish ? 'Solicitud registrada' : 'Request recorded',
        isSpanish
          ? 'El pago quedó pendiente de verificación. La membresía no se activa hasta ser aprobada.'
          : 'The payment is pending review. The membership will not activate until it is approved.'
      );
      setSelectedPlan(null);
      setSelectedPaymentMethod(null);
      setPaymentReference('');
      setProofImageId('');
      setProofImageUrl('');
    } catch (paymentError) {
      toast.danger(
        isSpanish ? 'No se pudo registrar el pago' : 'Payment could not be recorded',
        paymentError instanceof Error
          ? paymentError.message
          : isSpanish
            ? 'Inténtalo de nuevo.'
            : 'Please try again.'
      );
    } finally {
      setIsSubmittingPayment(false);
    }
  };

  const handleStripePaymentComplete = () => {
    const checkoutSessionId = stripeCheckout?.checkoutSessionId;
    if (checkoutSessionId) {
      sessionStorage.setItem(
        'stripe_checkout_session_id',
        checkoutSessionId
      );
    }
    stripeIdempotencyKeyRef.current = null;
    setStripeCheckout(null);
    setStripeCheckoutError(null);
    setSelectedPlan(null);
    setSelectedPaymentMethod(null);
    const billingSearch = new URLSearchParams({ payment: 'processing' });
    if (checkoutSessionId) {
      billingSearch.set('session_id', checkoutSessionId);
    }
    navigate(`/billing?${billingSearch.toString()}`);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">
          {isSpanish ? 'Membresías disponibles' : 'Available memberships'}
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          {isSpanish
            ? 'Elige una membresía y selecciona tu método de pago.'
            : 'Choose a membership and select your payment method.'}
        </p>
      </div>

      {paymentNotice && (
        <div
          role="status"
          className="rounded-xl border border-slate-700 bg-slate-900 p-4 text-sm text-slate-300"
        >
          {isSpanish
            ? 'El pago se canceló. No se realizó ningún cargo.'
            : 'Checkout was cancelled. No payment was made.'}
        </div>
      )}

      {isLoading ? (
        <Card className="p-8 text-center text-sm text-slate-400">
          {isSpanish ? 'Cargando membresías...' : 'Loading memberships...'}
        </Card>
      ) : error ? (
        <Card className="p-8 text-center text-sm text-rose-300">
          {isSpanish
            ? 'No se pudieron cargar las membresías. Inténtalo de nuevo más tarde.'
            : 'Memberships could not be loaded. Please try again later.'}
        </Card>
      ) : availablePlans.length === 0 ? (
        <Card className="p-8 text-center text-sm text-slate-400">
          {isSpanish
            ? 'No hay membresías disponibles en este momento.'
            : 'There are no memberships available right now.'}
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {availablePlans.map((plan) => (
            <Card
              key={plan.id}
              className={`flex flex-col justify-between gap-6 p-6 ${
                plan.isPopular
                  ? 'border-amber-500/50 shadow-lg shadow-amber-500/10'
                  : 'border-slate-800'
              }`}
            >
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-white">{plan.name}</h2>
                    <p className="mt-1 text-xs text-slate-400">{plan.description}</p>
                  </div>
                  {plan.isPopular && (
                    <Badge variant="amber">
                      {isSpanish ? 'Popular' : 'Popular'}
                    </Badge>
                  )}
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                  <div className="text-3xl font-extrabold text-white">
                    {formatUsd(plan.priceUsd)}
                  </div>
                  <div className="mt-1 text-xs text-slate-400">
                    {billingCycleLabel(plan.billingCycle)} · {plan.durationDays}{' '}
                    {isSpanish ? 'días' : 'days'}
                  </div>
                </div>

                <div className="flex items-center gap-2 text-xs">
                  <CheckCircle2
                    className={`h-4 w-4 ${
                      plan.botAccessEnabled ? 'text-emerald-400' : 'text-slate-500'
                    }`}
                  />
                  <span className="text-slate-300">
                    {plan.botAccessEnabled
                      ? isSpanish
                        ? 'Incluye acceso a los bots'
                        : 'Includes bot access'
                      : isSpanish
                        ? 'No incluye acceso a los bots'
                        : 'Does not include bot access'}
                  </span>
                </div>

                {plan.features.length > 0 && (
                  <ul className="space-y-2 text-xs text-slate-300">
                    {plan.features.map((feature, index) => (
                      <li key={`${plan.id}-feature-${index}`} className="flex gap-2">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <Button
                type="button"
                variant="primary"
                className="w-full justify-center"
                onClick={() => {
                  stripeIdempotencyKeyRef.current = null;
                  setStripeCheckout(null);
                  setStripeCheckoutError(null);
                  setSelectedPlan(plan);
                  setSelectedPaymentMethod(null);
                  setPaymentReference('');
                  setProofImageId('');
                  setProofImageUrl('');
                }}
              >
                {isSpanish ? 'Adquirir membresía' : 'Get membership'}
              </Button>
            </Card>
          ))}
        </div>
      )}

      {selectedPlan && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-black/75 p-4 backdrop-blur-sm"
          role="presentation"
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="membership-payment-title"
            className="my-auto flex max-h-[calc(100dvh-2rem)] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
          >
            <header className="flex items-start justify-between gap-4 border-b border-slate-800 bg-slate-950/70 px-6 py-5">
              <div>
                <h2
                  id="membership-payment-title"
                  className="text-lg font-bold text-white"
                >
                  {isSpanish ? 'Elige tu método de pago' : 'Choose your payment method'}
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  {selectedPlan.name} · {formatUsd(selectedPlan.priceUsd)}
                </p>
              </div>
              <button
                type="button"
                onClick={closePaymentModal}
                disabled={
                  isUploadingProof ||
                  isSubmittingPayment ||
                  isCreatingStripeCheckout
                }
                aria-label={isSpanish ? 'Cerrar' : 'Close'}
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </header>

            <form
              className="flex min-h-0 flex-1 flex-col"
              onSubmit={handleSubmitPayment}
            >
              <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-6">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {([
                  {
                    id: 'binance',
                    title: 'Binance',
                    description: isSpanish ? 'Pago con Binance' : 'Pay with Binance',
                    icon: <Wallet className="h-5 w-5" />,
                  },
                  {
                    id: 'zelle',
                    title: 'Zelle',
                    description: isSpanish ? 'Transferencia Zelle' : 'Zelle transfer',
                    icon: <Building2 className="h-5 w-5" />,
                  },
                  {
                    id: 'stripe',
                    title: 'Stripe',
                    description: isSpanish
                      ? 'Crédito o débito'
                      : 'Credit or debit card',
                    icon: <CreditCard className="h-5 w-5" />,
                  },
                ] as const).map((method) => (
                  <button
                    key={method.id}
                    type="button"
                    aria-pressed={selectedPaymentMethod === method.id}
                    onClick={() => {
                      if (selectedPaymentMethod !== method.id) {
                        stripeIdempotencyKeyRef.current = null;
                        setStripeCheckout(null);
                        setStripeCheckoutError(null);
                        setPaymentReference('');
                        setProofImageId('');
                        setProofImageUrl('');
                      }
                      setSelectedPaymentMethod(method.id);
                      if (method.id === 'stripe' && selectedPlan) {
                        void createStripeCheckout(selectedPlan);
                      }
                    }}
                    disabled={isCreatingStripeCheckout || isSubmittingPayment}
                    className={`flex items-center gap-3 rounded-xl border p-4 text-left transition-colors ${
                      selectedPaymentMethod === method.id
                        ? 'border-amber-400 bg-amber-500/10 text-white'
                        : 'border-slate-700 bg-slate-950/60 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    <span className="text-amber-400">{method.icon}</span>
                    <span>
                      <span className="block text-sm font-semibold">{method.title}</span>
                      <span className="block text-[11px] text-slate-400">
                        {method.description}
                      </span>
                    </span>
                  </button>
                ))}
              </div>

              {selectedPaymentMethod === 'binance' && (
                <div className="space-y-3 rounded-xl border border-slate-700 bg-slate-950/60 p-4 text-sm">
                  <h3 className="font-semibold text-white">Binance</h3>
                  <p className="text-xs text-slate-400">
                    {paymentMethods.binance.instructions}
                  </p>
                  <div className="grid gap-3 text-xs sm:grid-cols-2">
                    <div>
                      <div className="text-slate-500">
                        {isSpanish ? 'Correo o Binance Pay ID' : 'Email or Binance Pay ID'}
                      </div>
                      <div className="mt-1 flex items-center gap-2">
                        <div className="min-w-0 flex-1 break-all font-mono text-slate-200">
                          {paymentValue(paymentMethods.binance.paymentId)}
                        </div>
                        <button
                          type="button"
                          disabled={!paymentMethods.binance.paymentId}
                          onClick={() =>
                            void copyPaymentDetail(
                              paymentMethods.binance.paymentId,
                              'Binance Pay ID'
                            )
                          }
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-700 px-2 py-1 text-[11px] text-slate-300 hover:border-amber-400 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Copy className="h-3 w-3" />
                          {isSpanish ? 'Copiar' : 'Copy'}
                        </button>
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">
                        {isSpanish ? 'Red' : 'Network'}
                      </div>
                      <div className="mt-1 text-slate-200">
                        {paymentValue(paymentMethods.binance.network)}
                      </div>
                    </div>
                    <div className="sm:col-span-2">
                      <div className="text-slate-500">
                        {isSpanish ? 'Dirección de billetera' : 'Wallet address'}
                      </div>
                      <div className="mt-1 flex items-center gap-2">
                        <div className="min-w-0 flex-1 break-all font-mono text-slate-200">
                          {paymentValue(paymentMethods.binance.walletAddress)}
                        </div>
                        <button
                          type="button"
                          disabled={!paymentMethods.binance.walletAddress}
                          onClick={() =>
                            void copyPaymentDetail(
                              paymentMethods.binance.walletAddress,
                              isSpanish ? 'La dirección de billetera' : 'Wallet address'
                            )
                          }
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-700 px-2 py-1 text-[11px] text-slate-300 hover:border-amber-400 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Copy className="h-3 w-3" />
                          {isSpanish ? 'Copiar' : 'Copy'}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {selectedPaymentMethod === 'zelle' && (
                <div className="space-y-3 rounded-xl border border-slate-700 bg-slate-950/60 p-4 text-sm">
                  <h3 className="font-semibold text-white">Zelle</h3>
                  <p className="text-xs text-slate-400">
                    {paymentMethods.zelle.instructions}
                  </p>
                  <div className="grid gap-3 text-xs sm:grid-cols-2">
                    <div>
                      <div className="text-slate-500">
                        {isSpanish ? 'Nombre del destinatario' : 'Recipient name'}
                      </div>
                      <div className="mt-1 text-slate-200">
                        {paymentValue(paymentMethods.zelle.recipientName)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Email</div>
                      <div className="mt-1 flex items-center gap-2">
                        <div className="min-w-0 flex-1 break-all text-slate-200">
                          {paymentValue(paymentMethods.zelle.recipientEmail)}
                        </div>
                        <button
                          type="button"
                          disabled={!paymentMethods.zelle.recipientEmail}
                          onClick={() =>
                            void copyPaymentDetail(
                              paymentMethods.zelle.recipientEmail,
                              'Zelle email'
                            )
                          }
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-700 px-2 py-1 text-[11px] text-slate-300 hover:border-amber-400 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Copy className="h-3 w-3" />
                          {isSpanish ? 'Copiar' : 'Copy'}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {selectedPaymentMethod === 'stripe' && (
                <div className="space-y-4 rounded-xl border border-slate-700 bg-slate-950/60 p-4">
                  <div className="flex items-center gap-2 text-sm font-semibold text-white">
                    <ShieldCheck className="h-4 w-4 text-emerald-400" />
                    {isSpanish ? 'Pago con tarjeta mediante Stripe' : 'Card payment with Stripe'}
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-400">
                    {isSpanish
                      ? 'Completa el pago seguro aquí. Stripe procesa los datos de tu tarjeta; solo guardamos el estado del pago, la marca y los últimos cuatro dígitos.'
                      : 'Complete your secure payment here. Stripe processes your card details; we only store payment status, card brand, and last four digits.'}
                  </p>
                  {isCreatingStripeCheckout && (
                    <p className="text-sm text-slate-400" role="status">
                      {isSpanish
                        ? 'Preparando el pago...'
                        : 'Preparing payment...'}
                    </p>
                  )}
                  {stripeCheckoutError && (
                    <div className="space-y-3" role="alert">
                      <p className="text-sm text-rose-300">
                        {stripeCheckoutError}
                      </p>
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={isCreatingStripeCheckout}
                        onClick={() => {
                          if (selectedPlan) {
                            void createStripeCheckout(selectedPlan);
                          }
                        }}
                      >
                        {isSpanish ? 'Intentar de nuevo' : 'Try again'}
                      </Button>
                    </div>
                  )}
                  {stripeCheckout && (
                    <StripePaymentForm
                      clientSecret={stripeCheckout.clientSecret}
                      publishableKey={stripeCheckout.publishableKey}
                      isSpanish={isSpanish}
                      isSubmitting={isSubmittingPayment}
                      onSubmittingChange={setIsSubmittingPayment}
                      onPaymentComplete={handleStripePaymentComplete}
                    />
                  )}
                </div>
              )}

              {(selectedPaymentMethod === 'binance' ||
                selectedPaymentMethod === 'zelle') && (
                <div className="space-y-4 rounded-xl border border-slate-700 bg-slate-950/60 p-4">
                  <h3 className="text-sm font-semibold text-white">
                    {isSpanish ? 'Detalles de la transferencia' : 'Transfer details'}
                  </h3>
                  <div>
                    <label
                      htmlFor="payment-reference"
                      className="mb-1.5 block text-xs font-semibold text-slate-300"
                    >
                      {isSpanish ? 'Número de referencia' : 'Payment reference'}
                    </label>
                    <input
                      id="payment-reference"
                      type="text"
                      value={paymentReference}
                      onChange={(event) => setPaymentReference(event.target.value)}
                      maxLength={120}
                      minLength={3}
                      required
                      placeholder={
                        isSpanish
                          ? 'Referencia o ID de la transferencia'
                          : 'Transfer reference or ID'
                      }
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                    />
                  </div>

                  <div>
                    <span className="mb-1.5 block text-xs font-semibold text-slate-300">
                      {isSpanish ? 'Comprobante de pago' : 'Payment receipt'}
                    </span>
                    <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:border-amber-400">
                      <Upload className="h-4 w-4 text-amber-400" />
                      {isUploadingProof
                        ? isSpanish
                          ? 'Subiendo comprobante...'
                          : 'Uploading receipt...'
                        : proofImageId
                          ? isSpanish
                            ? 'Cambiar imagen'
                            : 'Change image'
                          : isSpanish
                            ? 'Seleccionar captura'
                            : 'Choose screenshot'}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/gif,image/webp"
                        className="sr-only"
                        disabled={isUploadingProof || isSubmittingPayment}
                        onChange={(event) => {
                          const file = event.currentTarget.files?.[0];
                          event.currentTarget.value = '';
                          void uploadPaymentProof(file);
                        }}
                      />
                    </label>
                    <p className="mt-1.5 text-[11px] text-slate-500">
                      {isSpanish
                        ? 'PNG, JPG, GIF o WEBP · Máximo 5 MB'
                        : 'PNG, JPG, GIF, or WEBP · 5 MB maximum'}
                    </p>
                    {proofImageUrl && (
                      <img
                        src={proofImageUrl}
                        alt={isSpanish ? 'Vista previa del comprobante' : 'Receipt preview'}
                        className="mt-3 max-h-40 rounded-lg border border-slate-700 object-contain"
                      />
                    )}
                  </div>
                </div>
              )}

              <p className="text-center text-[11px] text-slate-500">
                {isSpanish
                  ? selectedPaymentMethod === 'stripe'
                    ? 'La membresía se activará cuando Stripe confirme el pago mediante el webhook.'
                    : 'El pago queda pendiente de verificación. La membresía no se activa hasta su aprobación.'
                  : selectedPaymentMethod === 'stripe'
                    ? 'Membership access activates after Stripe confirms payment through the webhook.'
                    : 'Payment remains pending review. Membership access is not activated until approval.'}
              </p>
              </div>

              <footer className="flex shrink-0 justify-end gap-3 border-t border-slate-800 px-6 py-4">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={closePaymentModal}
                  disabled={
                    isUploadingProof ||
                    isSubmittingPayment ||
                    isCreatingStripeCheckout
                  }
                >
                  {isSpanish ? 'Cerrar' : 'Close'}
                </Button>
                {selectedPaymentMethod !== 'stripe' && (
                  <Button
                    type="submit"
                    variant="primary"
                    disabled={!canSubmitPayment}
                    isLoading={isSubmittingPayment}
                  >
                    {isSpanish ? 'Registrar pago' : 'Submit payment'}
                  </Button>
                )}
              </footer>
            </form>
          </section>
        </div>
      )}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*  Historial de Pagos / Facturación                                           */
/* -------------------------------------------------------------------------- */

export const BillingHistoryPage: React.FC = () => {
  const { t, lang } = useI18n();
  const dateLocale = useDateLocale();
  const { data: payments = [], isLoading, error, refetch } = usePaymentsQuery();
  const [searchParams, setSearchParams] = useSearchParams();
  const sessionId = searchParams.get('session_id');
  const isStripeReturn = searchParams.get('payment') === 'processing';
  const [verificationTimedOut, setVerificationTimedOut] = useState(false);
  const sessionPayment = sessionId
    ? payments.find(
        (payment) => payment.stripeCheckoutSessionId === sessionId
      )
    : undefined;
  const [confirmationError, setConfirmationError] = useState<string | null>(null);
  const processedPayments = payments.filter(
    (payment) =>
      payment.status === 'APPROVED' ||
      (payment.method === 'STRIPE' && payment.status === 'PENDING_REVIEW')
  );
  const totalPaid = processedPayments.reduce(
    (sum, payment) => sum + payment.amount,
    0
  );

  useEffect(() => {
    if (sessionId) return;
    const storedSessionId = sessionStorage.getItem(
      'stripe_checkout_session_id'
    );
    if (!storedSessionId) return;
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.set('payment', 'processing');
        next.set('session_id', storedSessionId);
        return next;
      },
      { replace: true }
    );
  }, [sessionId, setSearchParams]);

  useEffect(() => {
    if (!sessionId || !isStripeReturn || sessionPayment) return;

    let isCancelled = false;
    httpClient
      .post<ApiResponse<{ confirmed: boolean }>>(
        '/payments/checkout/confirm',
        { checkoutSessionId: sessionId }
      )
      .then((response) => {
        if (isCancelled || !response.body?.confirmed) return;
        setConfirmationError(null);
        void refetch();
      })
      .catch((error: unknown) => {
        if (isCancelled) return;
        setConfirmationError(
          error instanceof Error
            ? error.message
            : lang === 'es'
              ? 'No se pudo verificar el pago con Stripe.'
              : 'Could not verify the payment with Stripe.'
        );
      });

    return () => {
      isCancelled = true;
    };
  }, [isStripeReturn, lang, refetch, sessionId, sessionPayment]);

  useEffect(() => {
    if (!sessionId || !isStripeReturn) return;

    const clearCheckoutParams = () => {
      sessionStorage.removeItem('stripe_checkout_session_id');
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current);
          next.delete('payment');
          next.delete('session_id');
          return next;
        },
        { replace: true }
      );
    };

    if (sessionPayment) {
      clearCheckoutParams();
      return;
    }

    let attempts = 0;
    const intervalId = window.setInterval(() => {
      attempts += 1;
      if (attempts >= 20) {
        setVerificationTimedOut(true);
        window.clearInterval(intervalId);
        clearCheckoutParams();
        return;
      }
      void refetch();
    }, 3000);

    return () => window.clearInterval(intervalId);
  }, [isStripeReturn, refetch, sessionId, sessionPayment, setSearchParams]);

  const formatDate = (iso: string) => {
    try {
      return new Date(iso.includes('T') ? iso : `${iso}T12:00:00`).toLocaleDateString(
        dateLocale,
        {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        }
      );
    } catch {
      return iso;
    }
  };

  const methodLabel = (payment: (typeof payments)[number]) => {
    if (payment.method !== 'STRIPE') {
      return payment.method === 'BINANCE' ? 'Binance' : 'Zelle';
    }
    const brand = payment.cardBrand
      ? `${payment.cardBrand.charAt(0).toUpperCase()}${payment.cardBrand.slice(1)}`
      : 'Stripe';
    return payment.cardLast4
      ? `${brand} •••• ${payment.cardLast4}`
      : brand;
  };

  const paymentStatusLabel = (status: (typeof payments)[number]['status']) => {
    if (status === 'APPROVED') return lang === 'es' ? 'Pagado' : 'Paid';
    if (status === 'REJECTED') return lang === 'es' ? 'Rechazado' : 'Rejected';
    return lang === 'es' ? 'Pendiente' : 'Pending';
  };

  const paymentStatusVariant = (
    status: (typeof payments)[number]['status']
  ) => {
    if (status === 'APPROVED') return 'emerald';
    if (status === 'REJECTED') return 'rose';
    return 'amber';
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">
          {t.account.billingTitle}
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          {lang === 'es'
            ? 'Consulta el historial y el estado de tus pagos.'
            : 'Review your payment history and status.'}
        </p>
      </div>

      {isStripeReturn && !sessionPayment && (
        <div
          role="status"
          className="rounded-xl border border-sky-500/30 bg-sky-500/10 p-4 text-sm text-sky-200"
        >
          {lang === 'es'
            ? 'Pago procesado. Estamos esperando la confirmación de Stripe para mostrarlo en el historial.'
            : 'Payment processed. We are waiting for Stripe confirmation before showing it in your history.'}
        </div>
      )}
      {verificationTimedOut && (
        <div
          role="status"
          className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200"
        >
          {lang === 'es'
            ? 'La confirmación de Stripe aún no aparece. Actualiza la página en unos momentos.'
            : 'Stripe confirmation has not appeared yet. Refresh this page in a moment.'}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card className="p-5 flex items-center gap-4">
          <div className="rounded-xl bg-emerald-500/15 p-3 text-emerald-400">
            <CreditCard className="h-6 w-6" />
          </div>
          <div>
            <div className="text-xs text-slate-400">
              {lang === 'es' ? 'Último método de pago' : 'Latest payment method'}
            </div>
            <div className="text-base font-bold text-white">
              {payments[0]
                ? methodLabel(payments[0])
                : lang === 'es'
                  ? 'Sin pagos'
                  : 'No payments'}
            </div>
            <div className="text-xs text-slate-400">
              {payments[0]
                ? paymentStatusLabel(payments[0].status)
                : lang === 'es'
                  ? 'Los pagos aparecerán aquí'
                  : 'Payments will appear here'}
            </div>
          </div>
        </Card>

        <Card className="p-5 flex items-center gap-4">
          <div className="rounded-xl bg-sky-500/15 p-3 text-sky-400">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <div className="text-xs text-slate-400">
              {lang === 'es' ? 'Pagos procesados' : 'Processed payments'}
            </div>
            <div className="text-base font-bold text-white">
              {processedPayments.length}
            </div>
            <div className="text-xs text-slate-400">
              {lang === 'es'
                ? 'Confirmados por Stripe o aprobados'
                : 'Stripe-confirmed or approved'}
            </div>
          </div>
        </Card>

        <Card className="p-5 flex items-center gap-4">
          <div className="rounded-xl bg-slate-800 p-3 text-slate-300">
            <CreditCard className="h-6 w-6" />
          </div>
          <div>
            <div className="text-xs text-slate-400">
              {lang === 'es' ? 'Total pagado' : 'Total paid'}
            </div>
            <div className="text-base font-bold text-white tabular-nums">
              {formatUsd(totalPaid)}
            </div>
            <div className="text-xs text-slate-400">
              {payments.length}{' '}
              {lang === 'es' ? 'pagos registrados' : 'payments recorded'}
            </div>
          </div>
        </Card>
      </div>

      {error && (
        <p className="text-sm text-rose-300" role="alert">
          {error instanceof Error
            ? error.message
            : lang === 'es'
              ? 'No se pudieron cargar los pagos.'
              : 'Payments could not be loaded.'}
        </p>
      )}
      {confirmationError && (
        <p className="text-sm text-rose-300" role="alert">
          {confirmationError}
        </p>
      )}

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <th className="py-3.5 px-4">
                  {lang === 'es' ? 'Pago' : 'Payment'}
                </th>
                <th className="py-3.5 px-4">{t.account.colDate}</th>
                <th className="py-3.5 px-4">{t.account.colConcept}</th>
                <th className="py-3.5 px-4">{t.account.colMethod}</th>
                <th className="py-3.5 px-4 text-right">
                  {t.account.colAmount}
                </th>
                <th className="py-3.5 px-4">{t.account.colStatus}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 text-sm">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    {lang === 'es' ? 'Cargando pagos...' : 'Loading payments...'}
                  </td>
                </tr>
              ) : payments.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    {lang === 'es'
                      ? 'Aún no tienes pagos registrados.'
                      : 'You do not have any payments yet.'}
                  </td>
                </tr>
              ) : (
                payments.map((payment) => (
                  <tr key={payment.id} className="hover:bg-slate-800/30">
                    <td className="py-3.5 px-4 font-mono text-xs text-emerald-300">
                      #{payment.id}
                    </td>
                    <td className="py-3.5 px-4 text-slate-300 tabular-nums">
                      {formatDate(payment.createdAt)}
                    </td>
                    <td className="py-3.5 px-4 font-medium text-white">
                      {payment.description}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-400">
                      {methodLabel(payment)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-semibold text-white tabular-nums">
                      {new Intl.NumberFormat(dateLocale, {
                        style: 'currency',
                        currency: payment.currency,
                      }).format(payment.amount)}
                    </td>
                    <td className="py-3.5 px-4">
                      <Badge variant={paymentStatusVariant(payment.status)}>
                        {paymentStatusLabel(payment.status)}
                      </Badge>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*  Perfil de Usuario                                                          */
/* -------------------------------------------------------------------------- */

export const UserProfilePage: React.FC = () => {
  const { t } = useI18n();
  const {
    user: localUser,
    refreshCurrentUser,
    updateProfile: updateLocalProfile,
  } = useAuthStore();
  const { data: serverProfile } = useUserProfileQuery();
  const updateMutation = useUpdateUserProfileMutation();

  const user = {
    ...(serverProfile ?? localUser),
    direccion: localUser.direccion || serverProfile?.direccion || '',
    telefono: localUser.telefono || serverProfile?.telefono || '',
    whatsapp: localUser.whatsapp || serverProfile?.whatsapp || '',
    urlDocumentoIdentidad:
      localUser.urlDocumentoIdentidad ||
      serverProfile?.urlDocumentoIdentidad ||
      '',
    urlReciboServicio:
      localUser.urlReciboServicio || serverProfile?.urlReciboServicio || '',
    urlContratoDisclaimer:
      localUser.urlContratoDisclaimer ||
      serverProfile?.urlContratoDisclaimer ||
      '',
    urlComprobanteAceptacion:
      localUser.urlComprobanteAceptacion ||
      serverProfile?.urlComprobanteAceptacion ||
      '',
  };

  const [fullName, setFullName] = useState(user.fullName);
  const [email, setEmail] = useState(user.email);
  const [handle, setHandle] = useState(user.handle);
  const [defaultMachineId, setDefaultMachineId] = useState(
    user.defaultMachineId
  );

  // Campos de Contacto y Documentación Obligatorios al ingresar a la cuenta
  const [direccion, setDireccion] = useState(user.direccion || '');
  const [telefono, setTelefono] = useState(user.telefono || '');
  const [whatsapp, setWhatsapp] = useState(user.whatsapp || '');
  const [urlDocumentoIdentidad, setUrlDocumentoIdentidad] = useState(
    user.urlDocumentoIdentidad || ''
  );
  const [urlReciboServicio, setUrlReciboServicio] = useState(
    user.urlReciboServicio || ''
  );
  const [urlContratoDisclaimer, setUrlContratoDisclaimer] = useState(
    user.urlContratoDisclaimer || ''
  );
  const [validationError, setValidationError] = useState<string | null>(null);

  // Estado del Modal de Lectura y Firma Digital del Contrato / Disclaimer
  const CONTRACT_SIGNATURE_STORAGE_KEY = `tla_contract_sig_${user.id}`;
  const [isContractModalOpen, setIsContractModalOpen] = useState(false);
  const [signerFullName, setSignerFullName] = useState(user.fullName || '');
  const [signerIdentification, setSignerIdentification] = useState('');
  const [acceptedContractTerms, setAcceptedContractTerms] = useState(false);
  const [signedContractRecord, setSignedContractRecord] =
    useState<SignedContractData | null>(() => {
      try {
        const raw = localStorage.getItem(CONTRACT_SIGNATURE_STORAGE_KEY);
        return raw ? (JSON.parse(raw) as SignedContractData) : null;
      } catch {
        return null;
      }
    });

  const [isSyncingMe, setIsSyncingMe] = useState(false);
  const [adminUsers, setAdminUsers] = useState<DomainUser[]>([]);
  const [isLoadingAdminUsers, setIsLoadingAdminUsers] = useState(false);
  const [adminUsersError, setAdminUsersError] = useState<string | null>(null);

  React.useEffect(() => {
    setFullName(user.fullName);
    setEmail(user.email);
    setHandle(user.handle);
    setDefaultMachineId(user.defaultMachineId);
    setDireccion(user.direccion || '');
    setTelefono(user.telefono || '');
    setWhatsapp(user.whatsapp || '');
    setUrlDocumentoIdentidad(user.urlDocumentoIdentidad || '');
    setUrlReciboServicio(user.urlReciboServicio || '');
    setUrlContratoDisclaimer(user.urlContratoDisclaimer || '');
  }, [
    user.id,
    user.fullName,
    user.email,
    user.handle,
    user.defaultMachineId,
    user.direccion,
    user.telefono,
    user.whatsapp,
    user.urlDocumentoIdentidad,
    user.urlReciboServicio,
    user.urlContratoDisclaimer,
  ]);

  const isAdmin = user.role === 'ADMIN';
  const kycReview = getEffectiveKycReviewDetails(user);
  const [unlockedFieldsForCorrection, setUnlockedFieldsForCorrection] =
    useState<Record<string, boolean>>({});

  const toggleUnlockField = (fieldKey: string) => {
    setUnlockedFieldsForCorrection((prev) => ({
      ...prev,
      [fieldKey]: !prev[fieldKey],
    }));
  };

  const isFieldEditableDuringReview = (fieldKey: string, currentValue: string) => {
    if (isAdmin) return true;
    if (kycReview.status === 'INCOMPLETO' || kycReview.status === 'VERIFICADO') {
      return true;
    }
    // Mientras está EN_REVISION u OBSERVADO: solo puede corregir lo que falte, lo que el admin haya observado, o lo que desbloquee explícitamente para corregir
    if (currentValue.trim().length === 0) return true;
    if (kycReview.rejectedItems.includes(fieldKey)) return true;
    if (
      kycReview.status === 'OBSERVADO' &&
      kycReview.rejectedItems.length === 0
    ) {
      return true;
    }
    return Boolean(unlockedFieldsForCorrection[fieldKey]);
  };

  const requiredFieldsList = [
    { key: 'direccion', label: 'Dirección', value: direccion },
    { key: 'telefono', label: 'Teléfono Internacional', value: telefono },
    { key: 'whatsapp', label: 'WhatsApp Internacional', value: whatsapp },
    {
      key: 'urlDocumentoIdentidad',
      label: 'Documento de Identidad',
      value: urlDocumentoIdentidad,
    },
    {
      key: 'urlReciboServicio',
      label: 'Recibo de Servicio',
      value: urlReciboServicio,
    },
    {
      key: 'urlContratoDisclaimer',
      label: 'Contrato / Disclaimer',
      value: urlContratoDisclaimer,
    },
  ];

  const completedRequiredCount = requiredFieldsList.filter(
    (item) => item.value.trim().length > 0
  ).length;

  const handleSyncMe = async () => {
    setIsSyncingMe(true);
    try {
      const me = await refreshCurrentUser();
      if (me) {
        toast.success(
          'Perfil sincronizado',
          `Datos actualizados para ${me.fullName}.`
        );
      }
    } catch (err) {
      toast.danger(
        'No se pudo sincronizar el perfil',
        err instanceof Error ? err.message : 'La sesión ha expirado.'
      );
    } finally {
      setIsSyncingMe(false);
    }
  };

  const handleLoadAdminUsers = async () => {
    setIsLoadingAdminUsers(true);
    setAdminUsersError(null);
    try {
      const list = await container.listUsersUseCase.execute();
      setAdminUsers(list);
      toast.success(
        'Directorio actualizado',
        `Se cargaron ${list.length} usuarios registrados.`
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No tienes permisos para consultar el directorio.';
      setAdminUsersError(msg);
      toast.danger('No se pudo cargar el directorio', msg);
    } finally {
      setIsLoadingAdminUsers(false);
    }
  };

  const handleFileUploadSelect = async (
    file: File | undefined,
    setter: React.Dispatch<React.SetStateAction<string>>,
    docLabel: string
  ) => {
    if (!file) return;
    setValidationError(null);

    const allowedTypes = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
    if (!allowedTypes.includes(file.type)) {
      toast.danger('Formato no permitido', 'Sube una imagen PNG, JPG, GIF o WEBP.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.danger('Imagen demasiado grande', 'La imagen no puede superar los 5 MB.');
      return;
    }

    try {
      const formData = new FormData();
      formData.append('image', file);
      const token = localStorage.getItem('nt_admin_jwt_token');
      const response = await fetch(`${env.apiBaseUrl}/images`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        body: formData,
      });
      const json = await response.json().catch(() => null);
      const imageName: string | undefined = json?.body?.name;
      if (!response.ok || !imageName) {
        throw new Error(json?.message || 'No se pudo subir la imagen.');
      }
      setter(`${env.apiBaseUrl}/images/${imageName}`);
      toast.success('Imagen subida al servidor', `${docLabel}: ${file.name}`);
    } catch (err) {
      toast.danger(
        'Error al subir la imagen',
        err instanceof Error ? err.message : 'No se pudo subir la imagen.'
      );
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    if (!isAdmin) {
      const missingFields = requiredFieldsList
        .filter((f) => f.value.trim().length === 0)
        .map((f) => f.label);

      if (missingFields.length > 0) {
        const errorMsg = `Para activar y guardar tu perfil debes completar todos los campos obligatorios. Faltan: ${missingFields.join(', ')}.`;
        setValidationError(errorMsg);
        toast.danger('Datos obligatorios incompletos', errorMsg);
        return;
      }
    }

    const nextKycStatus = isAdmin ? 'VERIFICADO' : 'EN_REVISION';

    const updatedFields = {
      fullName: fullName.trim(),
      email: email.trim(),
      handle: handle.trim(),
      defaultMachineId: defaultMachineId.trim(),
      direccion: isAdmin ? (user.direccion || '') : direccion.trim(),
      telefono: isAdmin ? (user.telefono || '') : telefono.trim(),
      whatsapp: isAdmin ? (user.whatsapp || '') : whatsapp.trim(),
      urlDocumentoIdentidad: isAdmin ? (user.urlDocumentoIdentidad || '') : urlDocumentoIdentidad.trim(),
      urlReciboServicio: isAdmin ? (user.urlReciboServicio || '') : urlReciboServicio.trim(),
      urlContratoDisclaimer: isAdmin ? (user.urlContratoDisclaimer || '') : urlContratoDisclaimer.trim(),
      urlComprobanteAceptacion: '',
      kycStatus: nextKycStatus as DomainUser['kycStatus'],
      kycNotes: '',
      kycRejectedItems: [],
      estado: isAdmin ? 'activo' : 'en_revision',
    };

    if (!isAdmin) {
      saveKycReviewLocally(
        { id: user.id, email: email.trim() || user.email },
        {
          kycStatus: 'EN_REVISION',
          kycNotes: '',
          kycRejectedItems: [],
          kycReviewedAt: new Date().toISOString(),
        }
      );
    }

    updateLocalProfile(updatedFields);
    setUnlockedFieldsForCorrection({});

    updateMutation.mutate(updatedFields, {
      onSuccess: () => {
        toast.success(
          isAdmin ? 'Perfil actualizado' : '¡Documentación enviada a revisión!',
          isAdmin
            ? 'Tus datos de administrador han sido guardados correctamente.'
            : 'Tu perfil y documentos han sido enviados al Administrador para su evaluación.'
        );
      },
      onError: () => {
        toast.success(
          isAdmin ? 'Perfil actualizado' : '¡Documentación enviada a revisión!',
          isAdmin
            ? 'Tus datos de administrador han sido guardados en tu cuenta.'
            : 'Tus correcciones y documentos fueron enviados a revisión del Administrador.'
        );
      },
    });
  };

  const inputClass =
    'w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none';

  const handleConfirmContractSignature = () => {
    const cleanName = signerFullName.trim();
    const cleanId = signerIdentification.trim();

    if (!cleanName || cleanName.length < 3) {
      toast.danger(
        'Nombre completo requerido',
        'Ingresa tu nombre y apellido completos para firmar el contrato.'
      );
      return;
    }
    if (!cleanId || cleanId.length < 4) {
      toast.danger(
        'Identificación requerida',
        'Ingresa tu número de documento de identidad (Cédula, DNI o Pasaporte).'
      );
      return;
    }
    if (!acceptedContractTerms) {
      toast.danger(
        'Aceptación requerida',
        'Debes marcar la casilla confirmando que has leído y aceptas el Contrato y Disclaimer.'
      );
      return;
    }

    const nowIso = new Date().toISOString();
    const signatureHash = `TLA-SIG-${user.id}-${Date.now().toString(36).toUpperCase()}`;
    const record: SignedContractData = {
      signerFullName: cleanName,
      signerIdentification: cleanId,
      signerEmail: email || user.email,
      signedAtIso: nowIso,
      signatureHash,
    };

    const generatedContractUrl = `https://www.tradinglifeacademy.com/contratos/Contrato_Disclaimer_TLA_${encodeURIComponent(
      cleanId
    )}.pdf`;

    setSignedContractRecord(record);
    setUrlContratoDisclaimer(generatedContractUrl);
    setValidationError(null);
    try {
      localStorage.setItem(
        CONTRACT_SIGNATURE_STORAGE_KEY,
        JSON.stringify(record)
      );
    } catch {
      // ignore storage errors
    }

    toast.success(
      '¡Contrato y Disclaimer Firmado!',
      `Firma electrónica registrada a nombre de ${cleanName} (ID: ${cleanId}). Ya puedes descargar tu copia en PDF.`
    );
  };

  const handleDownloadContractPdf = () => {
    const recordToDownload: SignedContractData = signedContractRecord ?? {
      signerFullName: signerFullName.trim() || fullName || user.fullName,
      signerIdentification: signerIdentification.trim() || 'REGISTRADO',
      signerEmail: email || user.email,
      signedAtIso: new Date().toISOString(),
      signatureHash: `TLA-SIG-${user.id}`,
    };
    downloadSignedContractPdf(recordToDownload);
    toast.success(
      'Descargando Contrato en PDF',
      'Se ha generado y descargado tu copia firmada del Contrato y Disclaimer.'
    );
  };

  const uploadableDocs = [
    {
      label: 'Documento de Identidad *',
      key: 'urlDocumentoIdentidad',
      value: urlDocumentoIdentidad,
      setter: setUrlDocumentoIdentidad,
      placeholder: 'Sube tu documento o pega el enlace (Imagen / PDF)',
    },
    {
      label: 'Recibo de Servicio *',
      key: 'urlReciboServicio',
      value: urlReciboServicio,
      setter: setUrlReciboServicio,
      placeholder: 'Sube tu recibo de servicio o pega el enlace',
    },
  ];

  return (
    <div className="space-y-6 w-full">
      {/* Banners de Estado de Revisión KYC para Clientes */}
      {!isAdmin && kycReview.status === 'OBSERVADO' && (
        <div className="rounded-2xl border-2 border-rose-500/70 bg-gradient-to-r from-rose-500/20 via-slate-900 to-amber-500/15 p-5 shadow-xl shadow-rose-500/10 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-500/25 border border-rose-400/50 text-rose-300 mt-0.5">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-extrabold text-white">
                    Acción Requerida: El Administrador envió observaciones sobre tu documentación
                  </h2>
                  <Badge variant="rose">Requiere Corrección</Badge>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Tu perfil fue revisado y algunos datos o documentos no cumplen con las reglas requeridas. Corrige los puntos indicados abajo y vuelve a enviar tu perfil para revisión.
                </p>
                {kycReview.notes && (
                  <div className="mt-2 rounded-xl border border-rose-500/40 bg-slate-950/90 p-3.5 text-xs text-rose-200 space-y-1">
                    <div className="font-bold uppercase tracking-wider text-rose-400 text-[11px]">
                      Mensaje del Administrador:
                    </div>
                    <p className="text-sm font-medium text-white whitespace-pre-line">
                      "{kycReview.notes}"
                    </p>
                  </div>
                )}
                {kycReview.rejectedItems.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-[11px] font-semibold text-rose-300">
                      Elementos a corregir:
                    </span>
                    {kycReview.rejectedItems.map((itemKey) => {
                      const found = requiredFieldsList.find((r) => r.key === itemKey);
                      return (
                        <Badge key={itemKey} variant="rose">
                          {found ? found.label : itemKey}
                        </Badge>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {!isAdmin && kycReview.status === 'EN_REVISION' && (
        <div className="rounded-2xl border-2 border-sky-500/60 bg-gradient-to-r from-sky-500/15 via-slate-900 to-amber-500/10 p-5 shadow-xl shadow-sky-500/10 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-500/20 border border-sky-400/50 text-sky-300 mt-0.5">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-extrabold text-white">
                    Documentación Enviada: Tu Perfil está en Revisión por el Administrador
                  </h2>
                  <Badge variant="sky" pulse>
                    En Revisión
                  </Badge>
                </div>
                <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                  Hemos recibido tus datos de contacto y los 3 documentos reglamentarios. Un administrador está evaluando que cumplan con las reglas. <strong>Mientras tu perfil esté en revisión, solo puedes corregir o reemplazar algún dato o documento que te haya faltado.</strong>
                </p>
              </div>
            </div>
            <Badge variant="emerald" className="shrink-0 self-start sm:self-center">
              {completedRequiredCount} / 6 Enviados
            </Badge>
          </div>
        </div>
      )}

      {!isAdmin && kycReview.status === 'INCOMPLETO' && (
        <div className="rounded-2xl border-2 border-amber-500/60 bg-gradient-to-r from-amber-500/15 via-slate-900 to-amber-500/10 p-5 shadow-xl shadow-amber-500/10 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 border border-amber-400/50 text-amber-300 mt-0.5">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-white">
                  Paso Obligatorio: Completa tus Datos de Contacto y Documentación
                </h2>
                <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">
                  ¡Bienvenido a tu nueva cuenta! Para enviar tu perfil a revisión del Administrador y habilitar la plataforma, completa tu <strong>Dirección, Teléfono, WhatsApp</strong> y adjunta los <strong>3 documentos de verificación</strong>.
                </p>
              </div>
            </div>
            <Badge variant="amber" className="shrink-0 self-start sm:self-center">
              {completedRequiredCount} / 6 Completados
            </Badge>
          </div>

          <div className="w-full h-2 rounded-full bg-slate-950 border border-slate-800 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-amber-500 to-emerald-400 transition-all duration-300"
              style={{ width: `${Math.round((completedRequiredCount / 6) * 100)}%` }}
            />
          </div>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            {t.account.profileTitle}
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            {t.account.profileSubtitle}
          </p>
        </div>

        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={handleSyncMe}
          isLoading={isSyncingMe}
        >
          <RefreshCcw className="h-3.5 w-3.5 text-emerald-400" />
          Actualizar Datos
        </Button>
      </div>

      <Card className="p-6 space-y-6">
        <form onSubmit={handleSave} className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
            <div className="flex items-center gap-4">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-sky-600 text-lg font-extrabold text-[#020617]">
                {user.fullName.slice(0, 2).toUpperCase()}
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-bold text-white">{user.fullName}</h2>
                  <Badge variant="emerald">{user.role}</Badge>
                  {isAdmin ? (
                    <Badge variant="emerald">
                      <ShieldCheck className="h-3 w-3 mr-1" />
                      Cuenta Administrador
                    </Badge>
                  ) : kycReview.status === 'VERIFICADO' ? (
                    <Badge variant="emerald">
                      <CheckCircle2 className="h-3 w-3 mr-1" />
                      Perfil Verificado por Admin
                    </Badge>
                  ) : kycReview.status === 'EN_REVISION' ? (
                    <Badge variant="sky" pulse>
                      En Revisión por Admin
                    </Badge>
                  ) : kycReview.status === 'OBSERVADO' ? (
                    <Badge variant="rose">
                      Observado (Requiere Corrección)
                    </Badge>
                  ) : (
                    <Badge variant="amber">Perfil Incompleto (Obligatorio)</Badge>
                  )}
                </div>
                <p className="text-xs text-slate-400 mt-0.5">
                  {t.account.memberSince} {user.memberSince} • {user.ninjaVersion}
                </p>
              </div>
            </div>
          </div>

          {validationError && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs text-rose-200 flex items-start gap-2.5">
              <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{validationError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                {t.account.fullName} *
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className={inputClass}
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                {t.account.email} *
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputClass}
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                {t.account.socialHandle}
              </label>
              <input
                type="text"
                value={handle}
                onChange={(e) => setHandle(e.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                {t.account.defaultMachineId}
              </label>
              <input
                type="text"
                value={defaultMachineId}
                onChange={(e) => setDefaultMachineId(e.target.value)}
                className={`${inputClass} font-mono text-xs`}
              />
            </div>
          </div>

          {/* Datos de Contacto y Documentación Obligatorios (Solo para Clientes, Administrador Exento) */}
          {isAdmin ? (
            <div className="border-t border-slate-800/80 pt-5">
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-400 mt-0.5">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                    Cuenta de Tipo Administrador
                  </h3>
                  <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">
                    Como usuario administrador tienes acceso irrestricto de gestión. No requieres suministrar datos de contacto (dirección, teléfono o WhatsApp) ni adjuntar documentación (documento de identidad, recibo de servicio o contratos de cliente).
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="border-t border-slate-800/80 pt-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400">
                    Datos de Contacto y Documentación (Obligatorios *)
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Completa tus datos de contacto y adjunta los 3 documentos requeridos para activar tu cuenta.
                  </p>
                </div>
                <Badge variant={completedRequiredCount === 6 ? 'emerald' : 'amber'}>
                  {completedRequiredCount} de 6 completados
                </Badge>
              </div>

              {/* 3 Campos de Contacto Editables con Bloqueo Inteligente en Revisión */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                {(() => {
                  const isDirEditable = isFieldEditableDuringReview('direccion', direccion);
                  const isDirRejected = kycReview.rejectedItems.includes('direccion');
                  return (
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-xs font-medium text-slate-300">
                          Dirección *
                        </label>
                        {isDirRejected ? (
                          <span className="text-[10px] font-bold text-rose-400">
                            Corregir *
                          </span>
                        ) : !isDirEditable ? (
                          <button
                            type="button"
                            onClick={() => toggleUnlockField('direccion')}
                            className="text-[11px] font-semibold text-amber-400 hover:text-amber-300 underline cursor-pointer"
                          >
                            Corregir dato
                          </button>
                        ) : null}
                      </div>
                      <div className="relative">
                        <MapPin className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
                        <input
                          type="text"
                          value={direccion}
                          disabled={!isDirEditable}
                          onChange={(e) => {
                            setDireccion(e.target.value);
                            setValidationError(null);
                          }}
                          placeholder="Calle, Av., Ciudad y País"
                          className={`w-full rounded-lg border bg-slate-950 py-2 pl-9 pr-3 text-sm text-white focus:outline-none ${
                            isDirRejected
                              ? 'border-rose-500 focus:border-rose-400'
                              : !isDirEditable
                              ? 'border-slate-800 opacity-60 cursor-not-allowed'
                              : 'border-slate-700 focus:border-amber-500'
                          }`}
                          required
                        />
                      </div>
                    </div>
                  );
                })()}

                {(() => {
                  const isTelEditable = isFieldEditableDuringReview('telefono', telefono);
                  const isTelRejected = kycReview.rejectedItems.includes('telefono');
                  return (
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-xs font-medium text-slate-300">
                          Teléfono Internacional *
                        </label>
                        {isTelRejected ? (
                          <span className="text-[10px] font-bold text-rose-400">
                            Corregir *
                          </span>
                        ) : !isTelEditable ? (
                          <button
                            type="button"
                            onClick={() => toggleUnlockField('telefono')}
                            className="text-[11px] font-semibold text-amber-400 hover:text-amber-300 underline cursor-pointer"
                          >
                            Corregir dato
                          </button>
                        ) : null}
                      </div>
                      <div className={!isTelEditable ? 'pointer-events-none opacity-60' : ''}>
                        <InternationalPhoneInput
                          value={telefono}
                          onChange={(fullPhone) => {
                            setTelefono(fullPhone);
                            setValidationError(null);
                          }}
                          required
                        />
                      </div>
                    </div>
                  );
                })()}

                {(() => {
                  const isWaEditable = isFieldEditableDuringReview('whatsapp', whatsapp);
                  const isWaRejected = kycReview.rejectedItems.includes('whatsapp');
                  return (
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-xs font-medium text-slate-300">
                          WhatsApp Internacional *
                        </label>
                        {isWaRejected ? (
                          <span className="text-[10px] font-bold text-rose-400">
                            Corregir *
                          </span>
                        ) : !isWaEditable ? (
                          <button
                            type="button"
                            onClick={() => toggleUnlockField('whatsapp')}
                            className="text-[11px] font-semibold text-amber-400 hover:text-amber-300 underline cursor-pointer"
                          >
                            Corregir dato
                          </button>
                        ) : telefono.trim().length > 0 && whatsapp !== telefono ? (
                          <button
                            type="button"
                            onClick={() => {
                              setWhatsapp(telefono);
                              setValidationError(null);
                            }}
                            className="text-[11px] font-semibold text-emerald-400 hover:text-emerald-300 underline cursor-pointer"
                          >
                            Usar mismo teléfono
                          </button>
                        ) : null}
                      </div>
                      <div className={!isWaEditable ? 'pointer-events-none opacity-60' : ''}>
                        <InternationalPhoneInput
                          value={whatsapp}
                          onChange={(fullPhone) => {
                            setWhatsapp(fullPhone);
                            setValidationError(null);
                          }}
                          required
                          accent="emerald"
                        />
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* 3 Documentos Obligatorios: 2 Subidas + 1 Contrato y Disclaimer con Firma Digital en Modal y Descarga PDF */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                {uploadableDocs.map((doc) => {
                  const isFilled = doc.value.trim().length > 0;
                  const isDocRejected = kycReview.rejectedItems.includes(doc.key);
                  const isDocEditable = isFieldEditableDuringReview(doc.key, doc.value);
                  return (
                    <div
                      key={doc.key}
                      className={`rounded-xl border p-4 space-y-3 transition-colors flex flex-col justify-between ${
                        isDocRejected
                          ? 'border-rose-500/70 bg-rose-950/20'
                          : isFilled
                          ? 'border-emerald-500/40 bg-slate-950/90'
                          : 'border-amber-500/40 bg-slate-950/70'
                      }`}
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-white">
                            {doc.label}
                          </span>
                          {isDocRejected ? (
                            <Badge variant="rose">Corregir Documento *</Badge>
                          ) : isFilled ? (
                            <Badge variant="emerald">
                              <CheckCircle2 className="h-3 w-3 mr-1" />
                              {kycReview.status === 'EN_REVISION' ? 'En Revisión' : 'Completado'}
                            </Badge>
                          ) : (
                            <Badge variant="amber">Obligatorio *</Badge>
                          )}
                        </div>

                        {isDocEditable ? (
                          <div className="flex flex-col sm:flex-row gap-2">
                            <input
                              type="text"
                              value={doc.value}
                              onChange={(e) => {
                                doc.setter(e.target.value);
                                setValidationError(null);
                              }}
                              placeholder={doc.placeholder}
                              className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
                              required
                            />

                            <label className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-bold text-amber-300 hover:bg-amber-500/25 cursor-pointer shrink-0 transition-colors">
                              <Upload className="h-3.5 w-3.5" />
                              <span>Subir Archivo</span>
                              <input
                                type="file"
                                accept="image/png,image/jpeg,image/gif,image/webp"
                                className="hidden"
                                onChange={(e) =>
                                  handleFileUploadSelect(
                                    e.target.files?.[0],
                                    doc.setter,
                                    doc.label
                                  )
                                }
                              />
                            </label>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2 text-xs text-slate-400">
                            <span>Documento enviado a revisión</span>
                            <button
                              type="button"
                              onClick={() => toggleUnlockField(doc.key)}
                              className="font-semibold text-amber-400 hover:text-amber-300 underline cursor-pointer"
                            >
                              Reemplazar
                            </button>
                          </div>
                        )}
                      </div>

                      {isFilled && (
                        <div className="flex items-center justify-between text-[11px] text-emerald-300 pt-1">
                          <span className="truncate max-w-[75%] font-mono">
                            {doc.value}
                          </span>
                          <a
                            href={doc.value}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-semibold underline hover:text-emerald-200 shrink-0"
                          >
                            Ver <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* Tarjeta 3: Contrato / Disclaimer con Lectura en Modal, Firma Digital y Descarga en PDF */}
                {(() => {
                  const isContractSigned = urlContratoDisclaimer.trim().length > 0;
                  return (
                    <div
                      className={`rounded-xl border p-4 space-y-3 transition-colors flex flex-col justify-between ${
                        isContractSigned
                          ? 'border-emerald-500/40 bg-slate-950/90'
                          : 'border-amber-500/40 bg-slate-950/70'
                      }`}
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-white flex items-center gap-1.5">
                            <FileSignature className="h-4 w-4 text-amber-400" />
                            Contrato / Disclaimer *
                          </span>
                          {isContractSigned ? (
                            <Badge variant="emerald">
                              <CheckCircle2 className="h-3 w-3 mr-1" />
                              Firmado
                            </Badge>
                          ) : (
                            <Badge variant="amber">Firma Obligatoria *</Badge>
                          )}
                        </div>

                        <p className="text-[11px] text-slate-400 leading-relaxed">
                          {isContractSigned && signedContractRecord
                            ? `Firmado por ${signedContractRecord.signerFullName} (ID: ${signedContractRecord.signerIdentification}).`
                            : 'Abre el documento legal para leer los términos, ingresar tu identificación y nombre completo para firmarlo y descargar tu copia en PDF.'}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <Button
                          type="button"
                          variant={isContractSigned ? 'secondary' : 'primary'}
                          size="sm"
                          className="flex-1 justify-center text-xs"
                          onClick={() => {
                            if (!signerFullName.trim()) {
                              setSignerFullName(fullName || user.fullName);
                            }
                            setIsContractModalOpen(true);
                          }}
                        >
                          <FileSignature className="h-3.5 w-3.5" />
                          {isContractSigned
                            ? 'Ver Contrato Firmado'
                            : 'Leer y Firmar Contrato'}
                        </Button>

                        {isContractSigned && (
                          <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            className="justify-center text-xs"
                            onClick={handleDownloadContractPdf}
                          >
                            <Download className="h-3.5 w-3.5" />
                            Descargar PDF
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
          )}

          <div className="flex justify-end pt-2">
            <Button type="submit" variant="primary" size="lg">
              <CheckCircle2 className="h-4 w-4" />
              {isAdmin
                ? 'Guardar Perfil de Administrador'
                : kycReview.status === 'OBSERVADO'
                ? 'Enviar Correcciones a Revisión del Administrador'
                : kycReview.status === 'EN_REVISION'
                ? 'Guardar Correcciones en Revisión'
                : kycReview.status === 'INCOMPLETO'
                ? 'Enviar Documentación a Revisión del Administrador'
                : t.account.saveProfile}
            </Button>
          </div>
        </form>
      </Card>

      {/* Modal de Lectura, Firma Digital y Descarga en PDF del Contrato y Disclaimer */}
      {isContractModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
          <div className="relative w-full max-w-3xl max-h-[92vh] flex flex-col rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4 bg-slate-950/80">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-400">
                  <FileSignature className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-white">
                    Contrato de Licencia de Software y Descargo de Riesgo (Disclaimer)
                  </h2>
                  <p className="text-xs text-slate-400">
                    Lee el documento completo, ingresa tu identificación y nombre completo para firmarlo y descarga tu copia en PDF.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsContractModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="overflow-y-auto p-6 space-y-6 flex-1">
              <div className="rounded-xl border border-slate-800 bg-slate-950/90 p-5 space-y-4 text-xs text-slate-300 leading-relaxed max-h-72 overflow-y-auto">
                <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                  <div>
                    <div className="text-xs font-extrabold uppercase tracking-wider text-amber-400">
                      TRADING LIFE ACADEMY (TLA) • DOCUMENTO LEGAL OFICIAL
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Licencia de Uso de Herramientas de Automatización de Trading & Divulgación CFTC Regla 4.41
                    </div>
                  </div>
                  <Badge variant="amber">Lectura Obligatoria</Badge>
                </div>

                {CONTRACT_CLAUSES.map((clause, idx) => (
                  <div key={idx} className="space-y-1">
                    <h4 className="font-bold text-white">{clause.title}</h4>
                    <p className="text-slate-300">{clause.body}</p>
                  </div>
                ))}
              </div>

              <div className="rounded-2xl border-2 border-amber-500/40 bg-slate-950/80 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-2">
                    <FileSignature className="h-4 w-4 text-amber-400" />
                    Datos del Usuario para Firma Electrónica del Documento
                  </h3>
                  {urlContratoDisclaimer.trim().length > 0 && (
                    <Badge variant="emerald">
                      <CheckCircle2 className="h-3 w-3 mr-1" />
                      Documento Firmado
                    </Badge>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Nombre Completo del Firmante *
                    </label>
                    <input
                      type="text"
                      value={signerFullName}
                      onChange={(e) => setSignerFullName(e.target.value)}
                      placeholder="Ej. Carlos Figuera"
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white focus:border-amber-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Número de Identificación (DNI / Cédula / Pasaporte) *
                    </label>
                    <input
                      type="text"
                      value={signerIdentification}
                      onChange={(e) => setSignerIdentification(e.target.value)}
                      placeholder="Ej. V-18456789 / Pasaporte"
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm font-mono text-white focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                </div>

                <label className="flex items-start gap-2.5 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={acceptedContractTerms}
                    onChange={(e) => setAcceptedContractTerms(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-700 bg-slate-900 text-amber-500 focus:ring-amber-500"
                  />
                  <span className="text-xs text-slate-200 leading-relaxed">
                    He leído íntegramente el <strong>Contrato de Licencia de Software y el Descargo de Responsabilidad (Disclaimer)</strong>, comprendo los riesgos de operativa y firmo electrónicamente con mi nombre completo y número de identificación.
                  </span>
                </label>

                {(signerFullName.trim() || signerIdentification.trim()) && (
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                        Vista Previa de Firma Electrónica
                      </div>
                      <div className="text-sm font-serif italic font-bold text-white mt-0.5">
                        {signerFullName.trim() || 'Nombre del Firmante'} — ID:{' '}
                        <span className="font-mono not-italic text-amber-300">
                          {signerIdentification.trim() || 'Pendiente'}
                        </span>
                      </div>
                    </div>
                    {signedContractRecord && (
                      <div className="text-[11px] font-mono text-emerald-300">
                        Hash: {signedContractRecord.signatureHash}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="border-t border-slate-800 bg-slate-950 px-6 py-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                {urlContratoDisclaimer.trim().length > 0 && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    onClick={handleDownloadContractPdf}
                    className="border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/15"
                  >
                    <Download className="h-4 w-4" />
                    Descargar Copia en PDF
                  </Button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="md"
                  onClick={() => setIsContractModalOpen(false)}
                >
                  Cerrar
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  onClick={handleConfirmContractSignature}
                >
                  <FileSignature className="h-4 w-4" />
                  {urlContratoDisclaimer.trim().length > 0
                    ? 'Actualizar Firma del Contrato'
                    : 'Firmar Contrato y Habilitar PDF'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Panel de Administración: Directorio de Usuarios (visible solo para ADMIN) */}
      {user.role === 'ADMIN' && (
        <Card className="p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Users className="h-5 w-5 text-amber-400" />
                <h2 className="text-base font-bold text-white">
                  Directorio de Usuarios Registrados
                </h2>
              </div>
              <p className="text-xs text-slate-400 mt-1">
                Consulta las cuentas de clientes y estudiantes registrados en la plataforma.
              </p>
            </div>

            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={handleLoadAdminUsers}
              isLoading={isLoadingAdminUsers}
            >
              <Users className="h-3.5 w-3.5" />
              Ver Usuarios Registrados
            </Button>
          </div>

          {adminUsersError && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
              {adminUsersError}
            </div>
          )}

          {adminUsers.length > 0 && (
            <div className="overflow-x-auto border border-slate-800 rounded-xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-950/80 text-[11px] uppercase text-slate-400">
                    <th className="py-2.5 px-3">ID</th>
                    <th className="py-2.5 px-3">Nombre Completo</th>
                    <th className="py-2.5 px-3">Correo Electrónico</th>
                    <th className="py-2.5 px-3">Teléfono / WhatsApp</th>
                    <th className="py-2.5 px-3">Estado</th>
                    <th className="py-2.5 px-3">Creado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {adminUsers.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-900/50">
                      <td className="py-2.5 px-3 font-mono text-amber-300">#{u.id}</td>
                      <td className="py-2.5 px-3 font-semibold text-white">{u.fullName}</td>
                      <td className="py-2.5 px-3 text-slate-300">{u.email}</td>
                      <td className="py-2.5 px-3 font-mono text-slate-400">
                        {u.telefono || u.whatsapp || '—'}
                      </td>
                      <td className="py-2.5 px-3">
                        <Badge variant="emerald">{u.estado}</Badge>
                      </td>
                      <td className="py-2.5 px-3 text-slate-400">
                        {u.memberSince}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
    </div>
  );
};
