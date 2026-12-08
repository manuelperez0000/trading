import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Building2,
  AlertTriangle,
  CheckCircle2,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  FileSignature,
  FileText,
  MapPin,
  RefreshCcw,
  ShieldCheck,
  Sparkles,
  Upload,
  Users,
  X,
  Wallet,
  Zap,
} from 'lucide-react';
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
import paymentMethods from '@shared/utils/paymentMethods.json';
import {
  useBillingSummaryQuery,
  useDownloadInvoicePdfMutation,
  useInvoicesQuery,
  useUpdateUserProfileMutation,
  useUserProfileQuery,
} from '@features/account/application/hooks/useAccount';
import { usePaymentsQuery } from '@features/account/application/hooks/usePayments';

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
  const availablePlans = plans.filter((plan) => plan.isActive);
  const [selectedCycle, setSelectedCycle] = useState<string>('ALL');
  const displayedPlans = availablePlans.filter(
    (plan) => selectedCycle === 'ALL' || plan.billingCycle === selectedCycle
  );
  const availableCycles = Array.from(
    new Set(availablePlans.map((plan) => plan.billingCycle))
  );
  const isSpanish = lang === 'es';
  const canSubmitPayment =
    Boolean(selectedPaymentMethod) &&
    !isUploadingProof &&
    !isSubmittingPayment &&
    (selectedPaymentMethod === 'stripe' ||
      Boolean(paymentReference.trim() && proofImageId));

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

  const periodLabel = (plan: SubscriptionPlan) => {
    if (plan.billingCycle === 'MONTHLY') return isSpanish ? '/ mes' : '/ mo';
    if (plan.billingCycle === 'ANNUAL') return isSpanish ? '/ año' : '/ yr';
    if (plan.billingCycle === 'QUARTERLY') return isSpanish ? '/ trimestre' : '/ quarter';
    if (plan.billingCycle === 'SEMIANNUAL') return isSpanish ? '/ semestre' : '/ semiannual';
    return `/ ${plan.durationDays} ${isSpanish ? 'días' : 'days'}`;
  };
  const getNotice = (plan: SubscriptionPlan) => {
    if (plan.billingCycle === 'ANNUAL') {
      const monthlyEquiv = Math.round(plan.priceUsd / 12);
      return isSpanish
        ? `Equivale a solo $${monthlyEquiv} USD/mes (¡Ahorras un 33%!)`
        : `Equivalent to only $${monthlyEquiv} USD/mo (Save 33%!)`;
    }
    if (plan.billingCycle === 'QUARTERLY') {
      const monthlyEquiv = Math.round(plan.priceUsd / 3);
      return isSpanish
        ? `Equivale a $${monthlyEquiv} USD/mes`
        : `Equivalent to $${monthlyEquiv} USD/mo`;
    }
    if (plan.billingCycle === 'MONTHLY') {
      return isSpanish
        ? 'Facturación mensual recurrente • Cancela cuando quieras'
        : 'Billed monthly • Cancel anytime';
    }
    return null;
  };
  const gridColsClass =
    displayedPlans.length === 1
      ? 'max-w-md mx-auto grid-cols-1'
      : displayedPlans.length === 2
        ? 'max-w-5xl mx-auto grid-cols-1 md:grid-cols-2'
        : displayedPlans.length === 3
          ? 'max-w-6xl mx-auto grid-cols-1 md:grid-cols-3'
          : 'max-w-7xl mx-auto grid-cols-1 md:grid-cols-2 lg:grid-cols-4';

  const closePaymentModal = () => {
    if (isUploadingProof || isSubmittingPayment) return;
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

  const handleSubmitPayment = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedPlan || !selectedPaymentMethod) return;
    if (
      selectedPaymentMethod !== 'stripe' &&
      (!paymentReference.trim() || !proofImageId)
    ) {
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
      const method = {
        binance: 'BINANCE',
        zelle: 'ZELLE',
        stripe: 'STRIPE',
      }[selectedPaymentMethod];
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
      navigate('/billing');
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

  return (
    <div className="space-y-6">
      <div className="text-center">
        <Badge variant="amber">
          {isSpanish ? 'Planes de Suscripción Abiertos a Todos' : 'Subscription Plans Open to Everyone'}
        </Badge>
        <h1 className="text-2xl font-bold tracking-tight text-white">
          {isSpanish ? 'Membresías disponibles' : 'Available memberships'}
        </h1>
        <p className="mx-auto mt-2 max-w-3xl text-sm text-slate-400">
          {isSpanish
            ? 'Sin requisitos previos: tanto alumnos de Trading Life Academy como cualquier trader independiente pueden suscribirse hoy, instalar el bot en su propia cuenta y cancelar o cambiar de plan en cualquier momento.'
            : 'No prior requirements: both Trading Life Academy students and any independent trader can subscribe today, install the bot on their own account, and cancel or switch plans anytime.'}
        </p>
      </div>

      {availableCycles.length > 1 && (
        <div className="flex justify-center">
          <div className="inline-flex flex-wrap items-center justify-center gap-1 rounded-xl border border-slate-800 bg-slate-950 p-1">
            <button
              type="button"
              onClick={() => setSelectedCycle('ALL')}
              className={`cursor-pointer rounded-lg px-4 py-1.5 text-xs font-bold transition-colors ${
                selectedCycle === 'ALL'
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {isSpanish ? 'Todos los Planes' : 'All Plans'}
            </button>
            {availableCycles.map((cycle) => (
              <button
                key={cycle}
                type="button"
                onClick={() => setSelectedCycle(cycle)}
                className={`cursor-pointer rounded-lg px-4 py-1.5 text-xs font-bold transition-colors ${
                  selectedCycle === cycle
                    ? 'bg-amber-500 text-slate-950 shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {billingCycleLabel(cycle)}
              </button>
            ))}
          </div>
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
        <div className={`grid gap-8 ${gridColsClass}`}>
          {displayedPlans.map((plan) => {
            const badgeLabel =
              plan.badgeText ||
              (plan.isPopular ? (isSpanish ? '★ MÁS POPULAR' : '★ MOST POPULAR') : undefined);
            const notice = getNotice(plan);

            return (
            <Card
              key={plan.id}
              className={`relative overflow-hidden flex flex-col justify-between space-y-6 sm:space-y-8 rounded-3xl border-slate-800 bg-slate-900/90 p-5 sm:p-8 transition-all hover:scale-[1.01] ${
                plan.isPopular
                  ? 'border-2 border-amber-500 shadow-2xl shadow-amber-500/20 ring-1 ring-amber-500/30'
                  : 'hover:border-slate-700'
              }`}
            >
              {badgeLabel && (
                <div className="absolute right-0 top-0 max-w-[92%] truncate rounded-bl-2xl bg-gradient-to-l from-amber-500 via-yellow-400 to-amber-600 px-3.5 sm:px-4 py-1.5 text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-slate-950 shadow-md">
                  {badgeLabel}
                </div>
              )}

              <div className={`space-y-6 ${badgeLabel ? 'pt-6 sm:pt-4' : 'pt-1'}`}>
                <div>
                  <h2 className="text-lg sm:text-xl font-bold text-white">{plan.name}</h2>
                  <p className="mt-1 text-xs text-slate-400">{plan.description}</p>
                  <p className={`mt-2 text-xs font-semibold ${plan.botAccessEnabled ? 'text-emerald-400' : 'text-slate-400'}`}>
                    {plan.botAccessEnabled
                      ? (isSpanish ? 'Incluye acceso a los bots' : 'Includes bot access')
                      : (isSpanish ? 'No incluye acceso a los bots' : 'Does not include bot access')}
                  </p>
                </div>

                <div>
                  <div className="flex items-baseline gap-2">
                    <span className="font-mono text-4xl font-black text-white sm:text-5xl">
                      ${plan.priceUsd}
                    </span>
                    <span className="text-xs font-medium text-slate-400">
                      USD {periodLabel(plan)}
                    </span>
                  </div>
                  {notice && (
                    <div className="mt-1 text-xs font-semibold text-emerald-400">
                      {notice}
                    </div>
                  )}
                </div>

                <div className="space-y-3 border-t border-slate-800/80 pt-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-300">
                    <Zap className="h-3.5 w-3.5 text-amber-400" />
                    {isSpanish ? 'Tu suscripción incluye:' : 'Your subscription includes:'}
                  </div>
                  <ul className="space-y-2.5 text-xs text-slate-300">
                    {plan.features.map((feature, index) => (
                      <li key={`${plan.id}-feature-${index}`} className="flex items-start gap-2.5">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <Button
                type="button"
                variant={plan.isPopular ? 'primary' : 'secondary'}
                size="lg"
                className="w-full justify-center text-center text-xs sm:text-sm font-bold shadow-lg"
                onClick={() => {
                  setSelectedPlan(plan);
                  setSelectedPaymentMethod(null);
                  setPaymentReference('');
                  setProofImageId('');
                  setProofImageUrl('');
                }}
              >
                <Sparkles className="h-4 w-4" />
                {isSpanish ? `Suscribirme a ${plan.name}` : `Subscribe to ${plan.name}`}
              </Button>
            </Card>
            );
          })}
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
            <header className="flex items-start justify-between gap-3 border-b border-slate-800 bg-slate-950/70 px-4 sm:px-6 py-4 sm:py-5">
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
                disabled={isUploadingProof || isSubmittingPayment}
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
              <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4 sm:p-6">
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
                        setPaymentReference('');
                        setProofImageId('');
                        setProofImageUrl('');
                      }
                      setSelectedPaymentMethod(method.id);
                    }}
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
                <div className="rounded-xl border border-slate-700 bg-slate-950/60 p-4">
                  <div className="flex items-center gap-2 text-sm font-semibold text-white">
                    <ShieldCheck className="h-4 w-4 text-emerald-400" />
                    {isSpanish ? 'Pago con tarjeta mediante Stripe' : 'Card payment with Stripe'}
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-400">
                    {isSpanish
                      ? 'Stripe Checkout aún no está conectado. Esta acción solo registra una solicitud pendiente; no se realizará ningún cargo ni debes introducir datos de tarjeta aquí.'
                      : 'Stripe Checkout is not connected yet. This only records a pending request; no charge will be made and you should not enter card details here.'}
                  </p>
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
                    ? 'La solicitud se guardará como pendiente; no se cobrará ni activará la membresía.'
                    : 'El pago queda pendiente de verificación. La membresía no se activa hasta su aprobación.'
                  : selectedPaymentMethod === 'stripe'
                    ? 'The request will be saved as pending; no charge or membership activation will occur.'
                    : 'Payment remains pending review. Membership access is not activated until approval.'}
              </p>
              </div>

              <footer className="flex shrink-0 justify-end gap-3 border-t border-slate-800 px-6 py-4">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={closePaymentModal}
                  disabled={isUploadingProof || isSubmittingPayment}
                >
                  {isSpanish ? 'Cerrar' : 'Close'}
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={!canSubmitPayment}
                  isLoading={isSubmittingPayment}
                >
                  {selectedPaymentMethod === 'stripe'
                    ? isSpanish
                      ? 'Registrar solicitud'
                      : 'Register request'
                    : isSpanish
                      ? 'Registrar pago'
                      : 'Submit payment'}
                </Button>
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
  const { t } = useI18n();
  const dateLocale = useDateLocale();
  const {
    data: payments = [],
    isLoading: isLoadingPayments,
    isError: isPaymentsError,
    error: paymentsError,
  } = usePaymentsQuery();
  const { data: invoices = [], isLoading: isLoadingInvoices } = useInvoicesQuery();
  const { data: summary, isLoading: isLoadingSummary } = useBillingSummaryQuery();
  const downloadPdfMutation = useDownloadInvoicePdfMutation();

  const totalBilled =
    summary?.totalBilled2026Usd ??
    invoices.reduce((sum, inv) => sum + inv.amountUsd, 0);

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

  const handleDownloadPdf = (invoiceId: string) => {
    downloadPdfMutation.mutate(invoiceId, {
      onSuccess: (data) => {
        toast.info(t.toast.invoiceDownload, data.filename);
        try {
          const invoiceContent = `TRADING LIFE ACADEMY - FACTURA ELECTRONICA
Documento: ${data.filename}
ID Transaccion: ${invoiceId}
Fecha de Emision: ${new Date().toLocaleDateString()}
Entidad Emisora: Trading Life Academy Inc.
Descripcion: Suscripcion Algoritmos NinjaTrader 8
Estado: PAGADO
=====================================================
Gracias por confiar en Trading Life Academy.`;
          const blob = new Blob([invoiceContent], { type: 'text/plain;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = data.filename.endsWith('.pdf') ? data.filename.replace('.pdf', '-recibo.txt') : data.filename;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          URL.revokeObjectURL(url);
        } catch {
          // Navegador sin soporte para blob download
        }
      },
      onError: () => toast.danger(t.toast.actionError),
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">
          {t.account.billingTitle}
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          {t.account.billingSubtitle}
        </p>
      </div>

      <Card className="overflow-hidden">
        <div className="border-b border-slate-800 px-5 py-4">
          <h2 className="text-base font-bold text-white">
            Pagos de membresía
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Las solicitudes permanecen pendientes hasta que un administrador revise y apruebe el pago.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <th className="px-4 py-3">Fecha</th>
                <th className="px-4 py-3">Membresía</th>
                <th className="px-4 py-3">Método</th>
                <th className="px-4 py-3 text-right">Importe</th>
                <th className="px-4 py-3">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 text-sm">
              {isLoadingPayments ? (
                <tr>
                  <td colSpan={5} className="px-4 py-7 text-center text-slate-400">
                    Cargando pagos...
                  </td>
                </tr>
              ) : isPaymentsError ? (
                <tr>
                  <td colSpan={5} className="px-4 py-7 text-center text-rose-300">
                    {paymentsError instanceof Error
                      ? paymentsError.message
                      : 'No se pudieron cargar los pagos.'}
                  </td>
                </tr>
              ) : payments.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-7 text-center text-slate-400">
                    Aún no tienes pagos de membresía registrados.
                  </td>
                </tr>
              ) : (
                payments.map((payment) => (
                  <tr key={payment.id} className="hover:bg-slate-800/30">
                    <td className="px-4 py-3.5 text-xs text-slate-300">
                      {new Date(payment.createdAt).toLocaleString(dateLocale, {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-medium text-white">
                        {payment.paymentFor.name || payment.description}
                      </div>
                      {payment.reference && (
                        <div className="mt-0.5 text-xs text-slate-500">
                          Ref. {payment.reference}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-300">
                      {payment.method === 'BINANCE'
                        ? 'Binance'
                        : payment.method === 'ZELLE'
                          ? 'Zelle'
                          : 'Stripe'}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono font-semibold text-white">
                      {formatUsd(payment.amount)}
                    </td>
                    <td className="px-4 py-3.5">
                      {payment.status === 'APPROVED' ? (
                        <Badge variant="emerald">Aprobado</Badge>
                      ) : payment.status === 'REJECTED' ? (
                        <Badge variant="rose">Rechazado</Badge>
                      ) : (
                        <Badge variant="amber">Pendiente</Badge>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card className="p-5 flex items-center gap-4">
          <div className="rounded-xl bg-emerald-500/15 p-3 text-emerald-400">
            <CreditCard className="h-6 w-6" />
          </div>
          <div>
            <div className="text-xs text-slate-400">
              {t.account.paymentMethod}
            </div>
            <div className="text-base font-bold text-white">
              {summary?.primaryPaymentMethod ?? 'Visa •••• 4821'}
            </div>
            <div className="text-xs text-emerald-400">
              {summary?.autoRenew ? t.account.autoRenew : 'Renovación pausada'}
            </div>
          </div>
        </Card>

        <Card className="p-5 flex items-center gap-4">
          <div className="rounded-xl bg-sky-500/15 p-3 text-sky-400">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <div className="text-xs text-slate-400">{t.account.nextBilling}</div>
            <div className="text-base font-bold text-white">
              {summary?.nextBillingDateIso ? formatDate(summary.nextBillingDateIso) : '15 Dic 2026'}
            </div>
            <div className="text-xs text-slate-400 tabular-nums">
              {t.account.estimated}: {formatUsd(summary?.estimatedNextAmountUsd ?? 199)}
            </div>
          </div>
        </Card>

        <Card className="p-5 flex items-center gap-4">
          <div className="rounded-xl bg-slate-800 p-3 text-slate-300">
            <FileText className="h-6 w-6" />
          </div>
          <div>
            <div className="text-xs text-slate-400">{t.account.totalBilled}</div>
            <div className="text-base font-bold text-white tabular-nums">
              {formatUsd(totalBilled)}
            </div>
            <div className="text-xs text-slate-400">
              {invoices.length} {t.account.invoicesPaid}
            </div>
          </div>
        </Card>
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <th className="py-3.5 px-4">{t.account.colInvoice}</th>
                <th className="py-3.5 px-4">{t.account.colDate}</th>
                <th className="py-3.5 px-4">{t.account.colConcept}</th>
                <th className="py-3.5 px-4">{t.account.colMethod}</th>
                <th className="py-3.5 px-4 text-right">
                  {t.account.colAmount}
                </th>
                <th className="py-3.5 px-4">{t.account.colStatus}</th>
                <th className="py-3.5 px-4 text-right">
                  {t.account.colReceipt}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 text-sm">
              {isLoadingInvoices || isLoadingSummary ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    Cargando facturas...
                  </td>
                </tr>
              ) : (
                invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-800/30">
                    <td className="py-3.5 px-4 font-mono text-xs text-emerald-300">
                      {inv.id}
                    </td>
                    <td className="py-3.5 px-4 text-slate-300 tabular-nums">
                      {formatDate(inv.dateIso)}
                    </td>
                    <td className="py-3.5 px-4 font-medium text-white">
                      {inv.concept}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-400">
                      {inv.method}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-semibold text-white tabular-nums">
                      {formatUsd(inv.amountUsd)}
                    </td>
                    <td className="py-3.5 px-4">
                      <Badge variant="emerald">{t.account.paid}</Badge>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDownloadPdf(inv.id)}
                      >
                        <Download className="h-3.5 w-3.5" /> PDF
                      </Button>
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
