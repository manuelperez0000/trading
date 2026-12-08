import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUpRight,
  Bot,
  CheckCircle2,
  Cpu,
  Download,
  ImagePlus,
  Lock,
  LogIn,
  PlusCircle,
  RefreshCcw,
  ShieldCheck,
  ShoppingCart,
  Sliders,
  Sparkles,
  Trash2,
  TrendingUp,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import { Badge } from '@shared/ui/Badge';
import { Button } from '@shared/ui/Button';
import { Card } from '@shared/ui/Card';
import { env } from '@core/config/env';
import { httpClient } from '@core/http/httpClient';
import { StatCard } from '@shared/ui/StatCard';
import { useI18n } from '@core/i18n/useLanguageStore';
import { formatUsd } from '@shared/utils/formatters';
import botConfigDefaults from '@shared/utils/botConfig.json';
import {
  useBotDetailQuery,
  useBotsQuery,
  useCreateBotMutation,
  useDeleteBotMutation,
  useRestoreBotMutation,
  useUploadBotCodeMutation,
  useUpdateBotMutation,
} from '@features/bots-catalog/application/hooks/useBots';
import type {
  BotConfig,
  TradingBot,
} from '@features/bots-catalog/domain/entities/TradingBot';
import { useAuthStore } from '@features/auth/application/useAuthStore';
import {
  useCreateSubscriptionMutation,
  useSubscriptionsPolling,
} from '@features/subscriptions/application/hooks/useSubscriptionsPolling';
import {
  getSubscriptionPlanLabel,
  isSubscriptionAllowedToOperate,
  isSubscriptionExpired,
} from '@features/subscriptions/domain/entities/Subscription';
import { useSubscriptionPlansQuery } from '@features/subscriptions/application/hooks/useSubscriptionPlans';
import { toast } from '@shared/ui/toast/toastStore';

export interface PurchasedBotItem {
  id: string;
  botId: string;
  botName: string;
  codeName: string;
  instrument: string;
  billingCycle: 'MONTHLY' | 'ANNUAL';
  riskProfile: 'LUCID' | 'MFFU' | 'TRADEIFY' | 'LIVE';
  licenseKey: string;
  machineId: string;
  status: 'ACTIVE' | 'PENDING_BIND' | 'EXPIRED';
  purchasedAt: string;
}

const STORAGE_KEY_PURCHASED_BOTS = 'tla_purchased_bots_v1';

function saveStoredPurchasedBots(items: PurchasedBotItem[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_PURCHASED_BOTS, JSON.stringify(items));
  } catch {
    // ignore
  }
}

const ALLOWED_BOT_IMAGE_TYPES = [
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
];
const MAX_BOT_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;

async function uploadBotImageFile(file: File): Promise<string> {
  if (!ALLOWED_BOT_IMAGE_TYPES.includes(file.type)) {
    throw new Error('Formato no permitido. Sube una imagen PNG, JPG, GIF o WEBP.');
  }
  if (file.size > MAX_BOT_IMAGE_SIZE_BYTES) {
    throw new Error('La imagen es demasiado grande. El máximo permitido es 5 MB.');
  }

  const formData = new FormData();
  formData.append('image', file);
  const res = await httpClient.postFormData<any>('/images', formData, {
    timeoutMs: 30_000,
  });
  const imageName: string | undefined = res?.body?.name ?? res?.name;
  if (!imageName) {
    throw new Error(
      res?.message || 'No se pudo obtener la URL de la imagen subida.'
    );
  }
  return `${env.apiBaseUrl.replace(/\/$/, '')}/images/${imageName}`;
}

const BotAvatar: React.FC<{
  imageUrl?: string | null;
  name: string;
  sizeClass?: string;
  iconClass?: string;
}> = ({
  imageUrl,
  name,
  sizeClass = 'h-12 w-12',
  iconClass = 'h-6 w-6',
}) => {
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [imageUrl]);

  if (imageUrl && !hasError) {
    return (
      <div
        className={`${sizeClass} shrink-0 overflow-hidden rounded-xl border border-emerald-500/30 bg-slate-950 shadow-sm`}
      >
        <img
          src={imageUrl}
          alt={`Imagen de ${name}`}
          loading="lazy"
          onError={() => setHasError(true)}
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={`flex ${sizeClass} shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400`}
    >
      <Bot className={iconClass} />
    </div>
  );
};

interface PurchaseGateModalProps {
  bot: TradingBot | null;
  onClose: () => void;
  onSuccessActivated?: () => void;
}

const PurchaseGateModal: React.FC<PurchaseGateModalProps> = ({
  bot,
  onClose,
  onSuccessActivated,
}) => {
  const navigate = useNavigate();
  const { isAuthenticated, user } = useAuthStore();
  const { data: dynamicPlans = [] } = useSubscriptionPlansQuery();
  const { data: allCatalogBots = [] } = useBotsQuery();
  const createSubscriptionMutation = useCreateSubscriptionMutation();

  const activePlans = dynamicPlans.filter((p) => p.isActive && p.botAccessEnabled);
  const [selectedPlanId, setSelectedPlanId] = useState<string>('');
  const [riskProfile, setRiskProfile] = useState<'LUCID' | 'MFFU' | 'TRADEIFY' | 'LIVE'>('LUCID');

  useEffect(() => {
    if (activePlans.length > 0 && !selectedPlanId) {
      const popular = activePlans.find((p) => p.isPopular) ?? activePlans[0];
      setSelectedPlanId(popular.id);
    }
  }, [activePlans, selectedPlanId]);

  if (!bot) return null;

  const selectedPlan =
    activePlans.find((p) => p.id === selectedPlanId) ?? activePlans[0] ?? null;
  const billingCycle: 'MONTHLY' | 'ANNUAL' =
    selectedPlan?.billingCycle === 'ANNUAL' ? 'ANNUAL' : 'MONTHLY';
  const computedPriceUsd = selectedPlan
    ? selectedPlan.priceUsd
    : billingCycle === 'MONTHLY'
    ? 149
    : 1190;

  const redirectUrl = `/catalog/${bot.id}?intent=buy`;
  const loginHref = `/auth/login?redirect=${encodeURIComponent(redirectUrl)}`;
  const registerHref = `/auth/register?redirect=${encodeURIComponent(redirectUrl)}`;

  const handleConfirmPurchase = () => {
    const generatedLicense = `NT8-TLA-${Math.random()
      .toString(36)
      .substring(2, 6)
      .toUpperCase()}-ALL`;
    const durationDays = selectedPlan
      ? selectedPlan.durationDays
      : billingCycle === 'ANNUAL'
      ? 365
      : 30;
    const expiresAt = new Date(
      Date.now() + durationDays * 86400000
    ).toISOString();

    createSubscriptionMutation.mutate(
      {
        traderName: user.fullName,
        email: user.email,
        ninjaAccountName: 'Sim101',
        licenseKey: generatedLicense,
        planTier:
          billingCycle === 'ANNUAL' ? 'MEMBERSHIP_ANNUAL' : 'MEMBERSHIP_MONTHLY',
        subscriptionCycle: billingCycle,
        remoteEnabled: true,
        boundMachineId: user.defaultMachineId || 'WIN11-TRD-9F82A1C0',
        activeStrategyName: 'ALL_CATALOG_BOTS',
        instrument: 'ALL MARKETS',
        expiresAt,
      },
      {
        onSuccess: (createdSub) => {
          const nowIso = new Date().toISOString();
          const catalogSource = allCatalogBots.map((b) => ({
            botId: b.id,
            botName: b.name,
            codeName: b.codeName,
            instrument: b.primaryInstrument,
          }));

          const activatedBots: PurchasedBotItem[] = catalogSource.map((b) => ({
            id: `pb-${b.botId}-${Date.now()}`,
            botId: b.botId,
            botName: b.botName,
            codeName: b.codeName,
            instrument: b.instrument,
            billingCycle,
            riskProfile,
            licenseKey: createdSub.licenseKey,
            machineId: createdSub.boundMachineId ?? 'WIN11-TRD-9F82A1C0',
            status: 'ACTIVE',
            purchasedAt: nowIso,
          }));
          saveStoredPurchasedBots(activatedBots);
          toast.success(
            '¡Membresía All-Access Activada!',
            `Tu licencia única (${createdSub.licenseKey}) ha desbloqueado todo el catálogo de bots.`
          );
          onSuccessActivated?.();
          onClose();
          navigate('/my-bots');
        },
        onError: () => {
          toast.danger('Error al procesar la membresía');
        },
      }
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
      <div className="relative flex max-h-[92dvh] w-full max-w-xl flex-col rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl shadow-black/70 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 px-4 sm:px-6 py-4 bg-slate-950/70">
          <div className="flex min-w-0 items-center gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                isAuthenticated
                  ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                  : 'bg-amber-500/15 border-amber-500/30 text-amber-400'
              }`}
            >
              {isAuthenticated ? (
                <ShoppingCart className="h-5 w-5" />
              ) : (
                <Lock className="h-5 w-5" />
              )}
            </div>
            <div>
              <h2 className="text-base font-bold text-white">
                {isAuthenticated
                  ? 'Confirmar Suscripción y Activar Licencia NT8'
                  : 'Inicia Sesión para Proceder con la Compra'}
              </h2>
              <p className="text-xs text-slate-400">
                {isAuthenticated
                  ? `Cuenta activa: ${user.fullName} (${user.email})`
                  : 'La exploración es pública, pero la compra requiere una cuenta registrada'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          {/* Resumen de Membresía All-Access (1 Licencia = Todos los Bots) */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/90 p-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 shrink-0">
                <Sparkles className="h-6 w-6" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-white">
                    Membresía All-Access • Catálogo Completo
                  </span>
                  <Badge variant="emerald">Licencia Única</Badge>
                </div>
                <div className="text-xs text-slate-400 mt-0.5">
                  Incluye <strong>{bot.name}</strong> y todos los bots del catálogo sin pagar licencias individuales.
                </div>
              </div>
            </div>
          </div>

          {!isAuthenticated ? (
            <>
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 space-y-2.5">
                <div className="text-xs font-bold text-amber-300 flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-amber-400 shrink-0" />
                  ¿Por qué necesitas iniciar sesión antes de comprar?
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Al adquirir la suscripción de <strong>{bot.name}</strong>, el sistema genera automáticamente tu <strong>LicenseKey remota única</strong> vinculada a tu usuario y habilita la descarga del paquete <code className="text-amber-300">.zip</code> para NinjaTrader 8 con los perfiles de riesgo para <strong>Lucid Trading, My Funded Futures (MFFU), Tradeify y Cuenta Real</strong>.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <Button
                  variant="primary"
                  size="lg"
                  className="w-full"
                  onClick={() => navigate(loginHref)}
                >
                  <LogIn className="h-4 w-4" />
                  Iniciar Sesión y Comprar
                </Button>
                <Button
                  variant="secondary"
                  size="lg"
                  className="w-full border-amber-500/40 text-amber-300 hover:bg-amber-500/15"
                  onClick={() => navigate(registerHref)}
                >
                  <UserPlus className="h-4 w-4" />
                  Crear Cuenta Nueva
                </Button>
              </div>
            </>
          ) : (
            <>
              {/* Selector de Plan de Membresía Dinámico */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-300">
                    1. Selecciona tu Plan de Membresía (Desbloquea Todo el Catálogo)
                  </label>
                  <span className="text-[11px] font-semibold text-emerald-400">
                    ★ 1 Licencia para todos los bots
                  </span>
                </div>
                {activePlans.length === 0 ? (
                  <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-200 space-y-1">
                    <div className="font-bold text-amber-300">
                      No hay planes de membresía publicados en este momento
                    </div>
                    <p className="text-slate-300">
                      El Administrador aún no ha publicado planes de suscripción activos en el sistema. Por favor intenta más tarde o contacta a soporte para que te asignen tu membresía.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {activePlans.map((plan) => {
                      const isSelected = selectedPlan?.id === plan.id;
                      return (
                        <button
                          key={plan.id}
                          type="button"
                          onClick={() => setSelectedPlanId(plan.id)}
                          className={`rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
                            isSelected
                              ? 'border-emerald-500 bg-emerald-500/15 text-white shadow-lg shadow-emerald-500/10'
                              : 'border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-700'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                              {plan.badgeText || `${plan.durationDays} Días`}
                            </span>
                            {isSelected && (
                              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                            )}
                          </div>
                          <div className="text-sm font-bold text-white mt-1">
                            {plan.name}
                          </div>
                          <div className="text-base font-mono font-extrabold text-emerald-400 mt-0.5">
                            {formatUsd(plan.priceUsd)} USD
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5 line-clamp-1">
                            {plan.description}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Selector de Perfil Preconfigurado */}
              <div className="space-y-2">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-300">
                  2. Perfil de Riesgo Preconfigurado Inicial
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(
                    [
                      { id: 'LUCID', label: 'Lucid Trading', sub: 'Trailing Intradía' },
                      { id: 'MFFU', label: 'MFFU', sub: 'My Funded Futures' },
                      { id: 'TRADEIFY', label: 'Tradeify', sub: 'Stop Diario Estricto' },
                      { id: 'LIVE', label: 'Cuenta Real', sub: 'Capital Propio Live' },
                    ] as const
                  ).map((prof) => (
                    <button
                      key={prof.id}
                      type="button"
                      onClick={() => setRiskProfile(prof.id)}
                      className={`rounded-xl border p-2.5 text-left transition-all cursor-pointer ${
                        riskProfile === prof.id
                          ? 'border-amber-500 bg-amber-500/15 text-white'
                          : 'border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      <div className="text-xs font-bold text-white">{prof.label}</div>
                      <div className="text-[10px] text-slate-400">{prof.sub}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Resumen de Activación */}
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 flex items-center justify-between text-xs">
                <div className="space-y-0.5">
                  <div className="text-slate-300">
                    LicenseKey a Generar:{' '}
                    <span className="font-mono font-bold text-emerald-300">
                      NT8-TLA-XXXX-ALL (Única por Cliente)
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Desbloquea todos los bots del catálogo en 1 computadora autorizada
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[11px] text-slate-400">Total a Pagar</div>
                  <div className="text-lg font-extrabold text-white">
                    {selectedPlan ? formatUsd(computedPriceUsd) : '—'}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-1">
                <Button variant="ghost" size="md" onClick={onClose}>
                  Cancelar
                </Button>
                <Button
                  variant="primary"
                  size="lg"
                  disabled={!selectedPlan}
                  isLoading={createSubscriptionMutation.isPending}
                  onClick={handleConfirmPurchase}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Confirmar Membresía y Desbloquear Todos los Bots
                </Button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

interface CreateBotModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const CreateBotModal: React.FC<CreateBotModalProps> = ({ isOpen, onClose }) => {
  const { t } = useI18n();
  const createMutation = useCreateBotMutation();

  const [name, setName] = useState('');
  const [codeName, setCodeName] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [imagePreviewUrl, setImagePreviewUrl] = useState('');
  const [imageFileName, setImageFileName] = useState('');
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const [version, setVersion] = useState('v1.0.0 (NT8 64-bit)');
  const category: TradingBot['category'] = 'XXX';
  const [primaryInstrument, setPrimaryInstrument] = useState('NQ 12-26');
  const [supportedInstruments, setSupportedInstruments] = useState('NQ, MNQ, ES');
  const monthlyPriceUsd = 0;
  const [profit1Year, setProfit1Year] = useState(0);
  const [winRatePercent, setWinRatePercent] = useState(72.5);
  const [profitFactor, setProfitFactor] = useState(2.45);
  const [maxDrawdownUsd, setMaxDrawdownUsd] = useState(950);
  const [avgDailyTrades, setAvgDailyTrades] = useState('3 - 6 trades / sesión NY');
  const [recommendedAccountSizeUsd, setRecommendedAccountSizeUsd] = useState(50000);
  const [propFirmReady, setPropFirmReady] = useState(true);
  const [shortDescription, setShortDescription] = useState('');
  const [fullDescription, setFullDescription] = useState('');

  const [botConfig, setBotConfig] = useState<BotConfig>({ ...botConfigDefaults });

  const updateBotConfig = <K extends keyof BotConfig>(key: K, value: BotConfig[K]) => {
    setBotConfig((current) => ({ ...current, [key]: value }));
  };

  useEffect(() => {
    if (isOpen) {
      setName('');
      setCodeName('');
      setImageUrl('');
      setImagePreviewUrl('');
      setImageFileName('');
      setIsUploadingImage(false);
      setShortDescription('');
      setFullDescription('');
      setProfit1Year(0);
      setBotConfig({ ...botConfigDefaults });
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const localPreview = URL.createObjectURL(file);
    setImagePreviewUrl(localPreview);
    setImageFileName(file.name);
    setIsUploadingImage(true);

    try {
      const uploadedUrl = await uploadBotImageFile(file);
      setImageUrl(uploadedUrl);
      toast.success('Imagen cargada', `Se subió "${file.name}" correctamente.`);
    } catch (err) {
      setImageUrl('');
      setImagePreviewUrl('');
      setImageFileName('');
      toast.danger(
        'Error al subir la imagen',
        err instanceof Error ? err.message : 'No se pudo cargar la imagen del bot.'
      );
    } finally {
      setIsUploadingImage(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.danger('Campo requerido', 'El nombre comercial del bot es obligatorio.');
      return;
    }
    if (!codeName.trim()) {
      toast.danger('Campo requerido', 'El nombre de código en C# (NinjaScript) es obligatorio.');
      return;
    }
    if (isUploadingImage) {
      toast.info('Subiendo imagen', 'Espera un momento a que termine de cargarse la imagen.');
      return;
    }
    if (!imageUrl.trim()) {
      toast.danger(
        'Imagen obligatoria',
        'Debes cargar una imagen representativa para poder crear el bot.'
      );
      return;
    }

    try {
      const created = await createMutation.mutateAsync({
        name: name.trim(),
        codeName: codeName.trim(),
        imageUrl: imageUrl.trim(),
        version: version.trim() || 'v1.0.0 (NT8 64-bit)',
        category,
        primaryInstrument: primaryInstrument.trim() || 'NQ 12-26',
        supportedInstruments: supportedInstruments
          .split(',')
          .map((s) => s.trim().toUpperCase())
          .filter(Boolean),
        monthlyPriceUsd: Number(monthlyPriceUsd) || 0,
        profit1Year: Number(profit1Year),
        winRatePercent: Number(winRatePercent) || 70,
        profitFactor: Number(profitFactor) || 2.0,
        maxDrawdownUsd: Number(maxDrawdownUsd) || 1000,
        avgDailyTrades: avgDailyTrades.trim() || '3 - 5 trades / sesión',
        propFirmReady,
        shortDescription: shortDescription.trim(),
        fullDescription: fullDescription.trim(),
        recommendedAccountSizeUsd: Number(recommendedAccountSizeUsd) || 50000,
        botConfig,
      });

      toast.success(
        t.catalog.botCreatedSuccess,
        `"${created.name}" ya se encuentra activo en el catálogo y listo para ser activado.`
      );
      onClose();
    } catch (err) {
      toast.danger(
        'Error al crear el bot',
        err instanceof Error ? err.message : 'No se pudo guardar la estrategia.'
      );
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
      <div className="relative w-full max-w-3xl max-h-[92dvh] flex flex-col rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl shadow-black/60 overflow-hidden">
        {/* Cabecera del Modal */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-800/80 px-4 sm:px-6 py-4 bg-slate-950/50">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400">
              <Bot className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                {t.catalog.createModalTitle}
              </h2>
              <p className="text-xs text-slate-400">
                {t.catalog.createModalSubtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Formulario con Scroll */}
        <form onSubmit={handleSubmit} className="overflow-y-auto p-4 sm:p-6 space-y-6 flex-1">
          {/* Sección 1: Identificación y NinjaScript */}
          <div className="space-y-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5" />
              1. Identificación Comercial & Clase C# NinjaScript
            </h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Nombre Comercial del Bot *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="ej: Mi Bot de Trading"
                  className="h-9 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 text-xs text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Nombre de Clase C# / NinjaScript *
                </label>
                <input
                  type="text"
                  required
                  value={codeName}
                  onChange={(e) => setCodeName(e.target.value)}
                  placeholder="ej: AlphaVolumeProfileScalper"
                  className="h-9 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 text-xs font-mono text-emerald-300 placeholder-slate-500 focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Versión del Algoritmo
                </label>
                <input
                  type="text"
                  value={version}
                  onChange={(e) => setVersion(e.target.value)}
                  placeholder="v1.0.0 (NT8 64-bit)"
                  className="h-9 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 text-xs text-slate-200 focus:border-amber-500 focus:outline-none"
                />
              </div>

              {/* Carga Obligatoria de Imagen del Bot (Simétrica a la derecha de Versión del Algoritmo) */}
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Imagen del Bot *
                </label>
                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/gif,image/webp"
                  onChange={handleImageSelect}
                  className="hidden"
                />
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    if (!isUploadingImage) imageInputRef.current?.click();
                  }}
                  onKeyDown={(e) => {
                    if (
                      (e.key === 'Enter' || e.key === ' ') &&
                      !isUploadingImage
                    ) {
                      e.preventDefault();
                      imageInputRef.current?.click();
                    }
                  }}
                  className={`flex h-9 w-full items-center justify-between gap-2 rounded-lg border bg-slate-950 px-2.5 text-xs transition-colors cursor-pointer focus:border-amber-500 focus:outline-none ${
                    imageUrl
                      ? 'border-emerald-500/50 hover:border-emerald-400'
                      : 'border-slate-700 hover:border-amber-500/60'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    {isUploadingImage ? (
                      <>
                        <span className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-amber-400 border-t-transparent" />
                        <span className="truncate text-amber-300">
                          Subiendo imagen...
                        </span>
                      </>
                    ) : imagePreviewUrl || imageUrl ? (
                      <>
                        <img
                          src={imagePreviewUrl || imageUrl}
                          alt="Vista previa"
                          className="h-6 w-6 shrink-0 rounded object-cover border border-emerald-500/40"
                        />
                        <span className="truncate font-medium text-emerald-300">
                          {imageFileName || 'Imagen cargada'}
                        </span>
                      </>
                    ) : (
                      <>
                        <ImagePlus className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        <span className="truncate text-slate-500">
                          PNG, JPG, WEBP (máx. 5 MB)
                        </span>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <span
                      className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                        imageUrl
                          ? 'border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                          : 'border border-amber-500/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                      }`}
                    >
                      <Upload className="h-3 w-3" />
                      {imageUrl ? 'Cambiar' : 'Cargar'}
                    </span>
                    {imageUrl && !isUploadingImage && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setImageUrl('');
                          setImagePreviewUrl('');
                          setImageFileName('');
                        }}
                        title="Quitar imagen"
                        className="rounded p-0.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Sección 2: Mercados, Precios y Cuentas de Fondeo */}
          <div className="space-y-4 border-t border-slate-800 pt-5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-sky-400 flex items-center gap-2">
              <Cpu className="h-3.5 w-3.5" />
              2. Mercados, Suscripción & Prop Firms
            </h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Instrumento Principal *
                </label>
                <input
                  type="text"
                  required
                  value={primaryInstrument}
                  onChange={(e) => setPrimaryInstrument(e.target.value)}
                  placeholder="NQ 12-26"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Mercados Soportados (Comas)
                </label>
                <input
                  type="text"
                  value={supportedInstruments}
                  onChange={(e) => setSupportedInstruments(e.target.value)}
                  placeholder="NQ, MNQ, ES"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 pt-1">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Capital Recomendado (USD)
                </label>
                <input
                  type="number"
                  min="0"
                  step="5000"
                  value={recommendedAccountSizeUsd}
                  onChange={(e) =>
                    setRecommendedAccountSizeUsd(Number(e.target.value))
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-3 pt-5">
                <input
                  type="checkbox"
                  id="propFirmCheckbox"
                  checked={propFirmReady}
                  onChange={(e) => setPropFirmReady(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-700 bg-slate-950 text-amber-500 focus:ring-amber-500 cursor-pointer"
                />
                <label
                  htmlFor="propFirmCheckbox"
                  className="text-xs text-slate-200 font-medium cursor-pointer"
                >
                  Compatible con Evaluaciones de Fondeo y Cuentas Reales
                </label>
              </div>
            </div>
          </div>

          {/* Sección 3: Métricas de Rendimiento Auditadas */}
          <div className="space-y-4 border-t border-slate-800 pt-5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-2">
              <TrendingUp className="h-3.5 w-3.5" />
              3. Métricas de Performance Auditadas
            </h3>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Profit 1 año (USD)
                </label>
                <input
                  type="number"
                  step="any"
                  required
                  value={profit1Year}
                  onChange={(e) => setProfit1Year(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-mono font-bold text-emerald-400 focus:border-amber-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Win Rate %
                </label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.1"
                  value={winRatePercent}
                  onChange={(e) => setWinRatePercent(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-mono font-bold text-emerald-400 focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Profit Factor
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.05"
                  value={profitFactor}
                  onChange={(e) => setProfitFactor(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-mono font-bold text-sky-400 focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Max Drawdown (USD)
                </label>
                <input
                  type="number"
                  min="0"
                  step="50"
                  value={maxDrawdownUsd}
                  onChange={(e) => setMaxDrawdownUsd(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-mono font-bold text-rose-400 focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Frecuencia de Trades
                </label>
                <input
                  type="text"
                  value={avgDailyTrades}
                  onChange={(e) => setAvgDailyTrades(e.target.value)}
                  placeholder="ej: 3 - 5 trades / sesión"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Sección 4: Descripciones */}
          <div className="space-y-4 border-t border-slate-800 pt-5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
              <Sliders className="h-3.5 w-3.5" />
              4. Pitch y Descripción Estratégica
            </h3>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Descripción Corta (Tarjeta del Catálogo) *
              </label>
              <textarea
                rows={2}
                required
                value={shortDescription}
                onChange={(e) => setShortDescription(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2.5 text-xs text-slate-200 focus:border-amber-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Descripción Técnica Completa (Página de Detalle) *
              </label>
              <textarea
                rows={3}
                required
                value={fullDescription}
                onChange={(e) => setFullDescription(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2.5 text-xs text-slate-200 focus:border-amber-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Sección 5: Parámetros del bot */}
          <div className="space-y-4 border-t border-slate-800 pt-5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-2">
                <Sliders className="h-3.5 w-3.5" />
                5. Parámetros de configuración
              </h3>
              <Badge variant="slate">{Object.keys(botConfigDefaults).length} parámetros</Badge>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {(Object.keys(botConfigDefaults) as Array<keyof BotConfig>).map((key) => {
                const value = botConfig[key];
                const label = key.replace(/([a-z])([A-Z])/g, '$1 $2');
                return (
                  <label
                    key={key}
                    className="rounded-lg border border-slate-800 bg-slate-950/80 p-3 text-xs text-slate-300"
                  >
                    <span className="mb-2 block font-mono font-semibold text-emerald-300">
                      {label}
                    </span>
                    {typeof value === 'boolean' ? (
                      <input
                        type="checkbox"
                        checked={value}
                        onChange={(event) => updateBotConfig(key, event.target.checked)}
                        className="h-4 w-4 rounded border-slate-700 bg-slate-900 text-amber-500 focus:ring-amber-500"
                      />
                    ) : (
                      <input
                        type="number"
                        step="any"
                        value={value}
                        onChange={(event) => updateBotConfig(key, Number(event.target.value))}
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-2 font-mono text-white focus:border-amber-500 focus:outline-none"
                      />
                    )}
                  </label>
                );
              })}
            </div>
          </div>
        </form>

        {/* Footer con Botones */}
        <div className="sticky bottom-0 border-t border-slate-800 bg-slate-950 px-4 sm:px-6 py-3.5 sm:py-4 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 sm:gap-3">
          <Button variant="secondary" size="md" className="w-full sm:w-auto justify-center" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            size="md"
            className="w-full sm:w-auto justify-center"
            disabled={isUploadingImage || !imageUrl.trim()}
            isLoading={createMutation.isPending || isUploadingImage}
            onClick={handleSubmit}
            tooltip={
              !imageUrl.trim()
                ? 'Carga primero la imagen obligatoria del bot para habilitar su publicación'
                : undefined
            }
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            Publicar Bot en el Catálogo
          </Button>
        </div>
      </div>
    </div>
  );
};

interface EditBotModalProps {
  bot: TradingBot | null;
  isOpen: boolean;
  onClose: () => void;
}

const EditBotModal: React.FC<EditBotModalProps> = ({ bot, isOpen, onClose }) => {
  const updateMutation = useUpdateBotMutation();

  const [name, setName] = useState('');
  const [codeName, setCodeName] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [imagePreviewUrl, setImagePreviewUrl] = useState('');
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const editImageInputRef = useRef<HTMLInputElement | null>(null);
  const [version, setVersion] = useState('');
  const [category, setCategory] = useState<
    'ORDER_FLOW_SCALPING' | 'MOMENTUM_BREAKOUT' | 'MEAN_REVERSION' | 'XXX'
  >('ORDER_FLOW_SCALPING');
  const [primaryInstrument, setPrimaryInstrument] = useState('');
  const [supportedInstruments, setSupportedInstruments] = useState('');
  const [profit1Year, setProfit1Year] = useState(0);
  const [winRatePercent, setWinRatePercent] = useState(70);
  const [profitFactor, setProfitFactor] = useState(2.0);
  const [maxDrawdownUsd, setMaxDrawdownUsd] = useState(1000);
  const [avgDailyTrades, setAvgDailyTrades] = useState('');
  const [recommendedAccountSizeUsd, setRecommendedAccountSizeUsd] = useState(50000);
  const [propFirmReady, setPropFirmReady] = useState(true);
  const [shortDescription, setShortDescription] = useState('');
  const [fullDescription, setFullDescription] = useState('');
  const [botConfig, setBotConfig] = useState<BotConfig>({ ...botConfigDefaults });

  useEffect(() => {
    if (bot) {
      setName(bot.name);
      setCodeName(bot.codeName);
      setImageUrl(bot.imageUrl || '');
      setImagePreviewUrl(bot.imageUrl || '');
      setIsUploadingImage(false);
      setVersion(bot.version);
      setCategory(bot.category);
      setPrimaryInstrument(bot.primaryInstrument);
      setSupportedInstruments(bot.supportedInstruments.join(', '));
      setProfit1Year(bot.profit1Year);
      setWinRatePercent(bot.winRatePercent);
      setProfitFactor(bot.profitFactor);
      setMaxDrawdownUsd(bot.maxDrawdownUsd);
      setAvgDailyTrades(bot.avgDailyTrades);
      setRecommendedAccountSizeUsd(bot.recommendedAccountSizeUsd);
      setPropFirmReady(bot.propFirmReady);
      setShortDescription(bot.shortDescription);
      setFullDescription(bot.fullDescription);
      setBotConfig(bot.botConfig);
    }
  }, [bot]);

  if (!isOpen || !bot) return null;

  const updateBotConfig = <K extends keyof BotConfig>(key: K, value: BotConfig[K]) => {
    setBotConfig((current) => ({ ...current, [key]: value }));
  };

  const handleEditImageSelect = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const prevImage = imageUrl;
    const localPreview = URL.createObjectURL(file);
    setImagePreviewUrl(localPreview);
    setIsUploadingImage(true);

    try {
      const uploadedUrl = await uploadBotImageFile(file);
      setImageUrl(uploadedUrl);
      toast.success('Imagen actualizada', `Se subió "${file.name}" correctamente.`);
    } catch (err) {
      setImageUrl(prevImage);
      setImagePreviewUrl(prevImage);
      toast.danger(
        'Error al subir la imagen',
        err instanceof Error ? err.message : 'No se pudo cargar la nueva imagen.'
      );
    } finally {
      setIsUploadingImage(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.danger('Campo requerido', 'El nombre comercial del bot es obligatorio.');
      return;
    }
    if (isUploadingImage) {
      toast.info('Subiendo imagen', 'Espera a que termine de subirse la imagen.');
      return;
    }
    if (!imageUrl.trim()) {
      toast.danger(
        'Imagen requerida',
        'Este bot no tiene una imagen asignada. Por favor sube una imagen antes de guardar.'
      );
      return;
    }

    try {
      await updateMutation.mutateAsync({
        id: bot.id,
        input: {
          name: name.trim(),
          codeName: codeName.trim(),
          imageUrl: imageUrl.trim(),
          version: version.trim() || bot.version,
          category,
          primaryInstrument: primaryInstrument.trim() || bot.primaryInstrument,
          supportedInstruments: supportedInstruments
            .split(',')
            .map((s) => s.trim().toUpperCase())
            .filter(Boolean),
          profit1Year: Number(profit1Year),
          winRatePercent: Number(winRatePercent) || bot.winRatePercent,
          profitFactor: Number(profitFactor) || bot.profitFactor,
          maxDrawdownUsd: Number(maxDrawdownUsd) || bot.maxDrawdownUsd,
          avgDailyTrades: avgDailyTrades.trim() || bot.avgDailyTrades,
          propFirmReady,
          shortDescription: shortDescription.trim() || bot.shortDescription,
          fullDescription: fullDescription.trim() || bot.fullDescription,
          recommendedAccountSizeUsd:
            Number(recommendedAccountSizeUsd) || bot.recommendedAccountSizeUsd,
          botConfig,
        },
      });

      toast.success(
        'Estrategia Actualizada',
        `Los cambios en "${name}" han sido guardados exitosamente.`
      );
      onClose();
    } catch (err) {
      toast.danger(
        'Error al actualizar el bot',
        err instanceof Error ? err.message : 'No se pudo guardar la estrategia.'
      );
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
      <div className="relative w-full max-w-3xl max-h-[92dvh] flex flex-col rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl shadow-black/60 overflow-hidden">
        {/* Cabecera del Modal */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-800/80 px-4 sm:px-6 py-4 bg-slate-950/50">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400">
              <Sliders className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-sm sm:text-base font-bold text-white flex items-center gap-2">
                Editar Estrategia: {bot.name}
              </h2>
              <p className="text-xs text-slate-400">
                Ajuste administrativo de especificaciones técnicas y parámetros NinjaScript.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Formulario */}
        <form onSubmit={handleSubmit} className="overflow-y-auto p-4 sm:p-6 space-y-6 flex-1">
          <div className="space-y-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5" />
              1. Identificación Comercial & Clase NinjaScript
            </h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Nombre Comercial del Bot *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Nombre de Clase C# / NinjaScript *
                </label>
                <input
                  type="text"
                  required
                  value={codeName}
                  onChange={(e) => setCodeName(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-mono text-emerald-300 focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Versión del Algoritmo
                </label>
                <input
                  type="text"
                  value={version}
                  onChange={(e) => setVersion(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200 focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Categoría de Trading
                </label>
                <select
                  value={category}
                  onChange={(e) =>
                    setCategory(
                      e.target.value as
                        | 'ORDER_FLOW_SCALPING'
                        | 'MOMENTUM_BREAKOUT'
                        | 'MEAN_REVERSION'
                        | 'XXX'
                    )
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200 focus:border-amber-500 focus:outline-none cursor-pointer"
                >
                  <option value="ORDER_FLOW_SCALPING">Order Flow & Scalping</option>
                  <option value="MOMENTUM_BREAKOUT">Momentum & Rupturas</option>
                  <option value="MEAN_REVERSION">Reversión a la Media</option>
                  <option value="XXX">XXX</option>
                </select>
              </div>

              {/* Imagen del Bot en Edición (compacta y en armonía con los demás inputs) */}
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Imagen del Bot *
                </label>
                <input
                  ref={editImageInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/gif,image/webp"
                  onChange={handleEditImageSelect}
                  className="hidden"
                />
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    if (!isUploadingImage) editImageInputRef.current?.click();
                  }}
                  onKeyDown={(e) => {
                    if (
                      (e.key === 'Enter' || e.key === ' ') &&
                      !isUploadingImage
                    ) {
                      e.preventDefault();
                      editImageInputRef.current?.click();
                    }
                  }}
                  className={`flex h-9 w-full items-center justify-between gap-2 rounded-lg border bg-slate-950 px-2.5 text-xs transition-colors cursor-pointer ${
                    imageUrl
                      ? 'border-emerald-500/50 hover:border-emerald-400'
                      : 'border-slate-700 hover:border-amber-500/60'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    {isUploadingImage ? (
                      <>
                        <span className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-amber-400 border-t-transparent" />
                        <span className="truncate text-amber-300">
                          Subiendo nueva imagen...
                        </span>
                      </>
                    ) : imagePreviewUrl || imageUrl ? (
                      <>
                        <img
                          src={imagePreviewUrl || imageUrl}
                          alt={name || bot.name}
                          className="h-6 w-6 shrink-0 rounded object-cover border border-emerald-500/40"
                        />
                        <span className="truncate font-medium text-emerald-300">
                          Imagen actual cargada
                        </span>
                      </>
                    ) : (
                      <>
                        <ImagePlus className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        <span className="truncate text-slate-500">
                          Sin imagen cargada — PNG, JPG, WEBP (máx. 5 MB)
                        </span>
                      </>
                    )}
                  </div>

                  <span className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-slate-200 hover:bg-slate-700 shrink-0">
                    <Upload className="h-3 w-3" />
                    {imageUrl ? 'Reemplazar' : 'Cargar'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-4 border-t border-slate-800 pt-5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-sky-400 flex items-center gap-2">
              <Cpu className="h-3.5 w-3.5" />
              2. Mercados & Operativa
            </h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Instrumento Principal *
                </label>
                <input
                  type="text"
                  required
                  value={primaryInstrument}
                  onChange={(e) => setPrimaryInstrument(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Mercados Soportados (Comas)
                </label>
                <input
                  type="text"
                  value={supportedInstruments}
                  onChange={(e) => setSupportedInstruments(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="space-y-4 border-t border-slate-800 pt-5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-2">
              <TrendingUp className="h-3.5 w-3.5" />
              3. Métricas de Rendimiento Auditadas
            </h3>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Profit 1 año (USD)
                </label>
                <input
                  type="number"
                  step="any"
                  required
                  value={profit1Year}
                  onChange={(e) => setProfit1Year(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-mono font-bold text-emerald-400 focus:border-amber-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Win Rate %
                </label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.1"
                  value={winRatePercent}
                  onChange={(e) => setWinRatePercent(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-mono font-bold text-emerald-400 focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Profit Factor
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.05"
                  value={profitFactor}
                  onChange={(e) => setProfitFactor(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-mono font-bold text-sky-400 focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Max Drawdown (USD)
                </label>
                <input
                  type="number"
                  min="0"
                  step="50"
                  value={maxDrawdownUsd}
                  onChange={(e) => setMaxDrawdownUsd(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-mono font-bold text-rose-400 focus:border-amber-500 focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="space-y-4 border-t border-slate-800 pt-5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
              <Sliders className="h-3.5 w-3.5" />
              4. Pitch y Descripción
            </h3>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Descripción Corta (Tarjeta) *
              </label>
              <textarea
                rows={2}
                required
                value={shortDescription}
                onChange={(e) => setShortDescription(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2.5 text-xs text-slate-200 focus:border-amber-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Descripción Técnica Completa *
              </label>
              <textarea
                rows={3}
                required
                value={fullDescription}
                onChange={(e) => setFullDescription(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2.5 text-xs text-slate-200 focus:border-amber-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-4 border-t border-slate-800 pt-5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-2">
                <Sliders className="h-3.5 w-3.5" />
                5. Parámetros de configuración
              </h3>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {(Object.keys(botConfigDefaults) as Array<keyof BotConfig>).map((key) => {
                const value = botConfig[key];
                const label = key.replace(/([a-z])([A-Z])/g, '$1 $2');
                return (
                  <label
                    key={key}
                    className="rounded-lg border border-slate-800 bg-slate-950/80 p-3 text-xs text-slate-300"
                  >
                    <span className="mb-2 block font-mono font-semibold text-emerald-300">
                      {label}
                    </span>
                    {typeof value === 'boolean' ? (
                      <input
                        type="checkbox"
                        checked={value}
                        onChange={(event) => updateBotConfig(key, event.target.checked)}
                        className="h-4 w-4 rounded border-slate-700 bg-slate-900 text-amber-500 focus:ring-amber-500"
                      />
                    ) : (
                      <input
                        type="number"
                        step="any"
                        value={value}
                        onChange={(event) => updateBotConfig(key, Number(event.target.value))}
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-2 font-mono text-white focus:border-amber-500 focus:outline-none"
                      />
                    )}
                  </label>
                );
              })}
            </div>
          </div>
        </form>

        {/* Footer */}
        <div className="sticky bottom-0 border-t border-slate-800 bg-slate-950 px-4 sm:px-6 py-3.5 sm:py-4 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 sm:gap-3">
          <Button variant="secondary" size="md" className="w-full sm:w-auto justify-center" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            size="md"
            className="w-full sm:w-auto justify-center"
            isLoading={updateMutation.isPending}
            onClick={handleSubmit}
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            Guardar Cambios
          </Button>
        </div>
      </div>
    </div>
  );
};

interface DeleteBotModalProps {
  bot: TradingBot | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccessDeleted?: () => void;
}

const DeleteBotModal: React.FC<DeleteBotModalProps> = ({
  bot,
  isOpen,
  onClose,
  onSuccessDeleted,
}) => {
  const deleteMutation = useDeleteBotMutation();

  if (!isOpen || !bot) return null;

  const handleConfirmDelete = async () => {
    try {
      await deleteMutation.mutateAsync(bot.id);
      toast.success(
        'Bot movido a eliminados',
        `"${bot.name}" (${bot.codeName}) ya no está disponible en el catálogo.`
      );
      onSuccessDeleted?.();
      onClose();
    } catch (err) {
      toast.danger(
        'Error al eliminar',
        err instanceof Error ? err.message : 'No se pudo eliminar la estrategia.'
      );
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
      <div className="relative w-full max-w-md rounded-2xl border border-rose-500/30 bg-slate-900 p-6 shadow-2xl shadow-rose-950/40 space-y-5">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 shrink-0">
            <Trash2 className="h-6 w-6" />
          </div>
          <div>
            <h3 className="text-base font-bold text-white">
                Mover Estrategia a Eliminados
            </h3>
            <p className="text-xs text-slate-400">
              Acción exclusiva de Administrador
            </p>
          </div>
        </div>

        <p className="text-xs text-slate-300 leading-relaxed">
          ¿Estás seguro de que deseas mover{' '}
          <strong className="text-white">"{bot.name}"</strong> (
          <code className="text-amber-300 font-mono">{bot.codeName}</code>) a eliminados? Podrás
          restaurarla después.
        </p>

        <div className="flex items-center justify-end gap-3 pt-2">
          <Button variant="ghost" size="md" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            variant="danger"
            size="md"
            isLoading={deleteMutation.isPending}
            onClick={handleConfirmDelete}
            className="gap-2"
          >
            <Trash2 className="h-4 w-4" />
            Mover a Eliminados
          </Button>
        </div>
      </div>
    </div>
  );
};

const BotCodeUploadButton: React.FC<{ bot: TradingBot }> = ({ bot }) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadMutation = useUploadBotCodeMutation();

  const handleFileSelection = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;

    if (!file.name.toLowerCase().endsWith('.cs')) {
      toast.danger('Formato no válido', 'Selecciona un archivo de código .cs.');
      input.value = '';
      return;
    }
    if (file.size === 0 || file.size > 5 * 1024 * 1024) {
      toast.danger('Tamaño no válido', 'El archivo debe pesar menos de 5 MB.');
      input.value = '';
      return;
    }

    try {
      await uploadMutation.mutateAsync({ id: bot.id, file });
      toast.success('Código del bot guardado', `El archivo de ${bot.name} ya está disponible para descarga.`);
    } catch (error) {
      toast.danger(
        'No se pudo subir el código',
        error instanceof Error ? error.message : 'Inténtalo de nuevo.'
      );
    } finally {
      input.value = '';
    }
  };

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept=".cs,text/plain"
        className="hidden"
        onChange={handleFileSelection}
      />
      <Button
        type="button"
        variant="secondary"
        size="xs"
        isLoading={uploadMutation.isPending}
        disabled={uploadMutation.isPending}
        onClick={() => fileInputRef.current?.click()}
        tooltip="Subir o reemplazar el archivo NinjaScript (.cs) de este bot"
      >
        <Upload className="h-3.5 w-3.5" />
        {bot.downloadUrl ? 'Reemplazar Código' : 'Subir Código'}
      </Button>
    </>
  );
};

export const BotsCatalogPage: React.FC = () => {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { isAuthenticated, user } = useAuthStore();
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [botForEdit, setBotForEdit] = useState<TradingBot | null>(null);
  const [botForDelete, setBotForDelete] = useState<TradingBot | null>(null);
  const [botForPurchase, setBotForPurchase] = useState<TradingBot | null>(null);
  const isAdmin = isAuthenticated && user.role === 'ADMIN';
  const [botStatusFilter, setBotStatusFilter] = useState<'available' | 'deleted'>(
    'available'
  );
  const { data: bots = [], isLoading, isError, error } = useBotsQuery(isAdmin);
  const { data: subscriptions = [] } = useSubscriptionsPolling();
  const restoreBotMutation = useRestoreBotMutation();
  const visibleBots = bots.filter((bot) =>
    isAdmin
      ? Boolean(bot.deleted) === (botStatusFilter === 'deleted')
      : !bot.deleted
  );

  const mySubscription =
    isAuthenticated && !isAdmin
      ? subscriptions.find(
          (s) => s.email.toLowerCase() === user.email.toLowerCase()
        ) ?? null
      : null;
  const hasActiveMembership = isSubscriptionAllowedToOperate(mySubscription);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-white">
              {t.catalog.title}
            </h1>
            {!isAuthenticated && (
              <Badge variant="amber">Exploración Pública • Sin Login</Badge>
            )}
            {isAdmin && (
              <Badge variant="emerald">Modo Administrador • Gestión de Catálogo</Badge>
            )}
          </div>
          <p className="mt-1 text-sm text-slate-400">
            {t.catalog.subtitle}
          </p>
        </div>

        {isAdmin && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant={botStatusFilter === 'available' ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setBotStatusFilter('available')}
            >
              Bots disponibles ({bots.filter((bot) => !bot.deleted).length})
            </Button>
            <Button
              variant={botStatusFilter === 'deleted' ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setBotStatusFilter('deleted')}
            >
              Bots eliminados ({bots.filter((bot) => bot.deleted).length})
            </Button>
            <Button
              variant="primary"
              size="md"
              onClick={() => setIsCreateModalOpen(true)}
              className="cursor-pointer shadow-md shadow-amber-500/20"
            >
              <PlusCircle className="h-4 w-4" />
              {t.catalog.addBotButton}
            </Button>
          </div>
        )}
      </div>

      {isLoading ? (
        <Card className="p-8 text-center text-slate-400">
          Cargando catálogo de bots...
        </Card>
      ) : isError ? (
        <Card className="p-8 text-center text-rose-300">
          No se pudo cargar el catálogo: {error instanceof Error ? error.message : 'Error desconocido.'}
        </Card>
      ) : visibleBots.length === 0 ? (
        <Card className="p-8 text-center text-slate-400">
          {isAdmin && botStatusFilter === 'deleted'
            ? 'No hay bots eliminados.'
            : 'No hay bots disponibles en el catálogo.'}
          {isAdmin &&
            botStatusFilter === 'available' &&
            ' Usa “Agregar Bot” para crear el primero.'}
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 2xl:grid-cols-3">
          {visibleBots.map((bot) => (
            <Card
              key={bot.id}
              className="p-4 sm:p-6 flex flex-col justify-between space-y-5 hover:border-emerald-500/40 transition-colors"
            >
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex min-w-0 items-center gap-3">
                    <BotAvatar
                      imageUrl={bot.imageUrl}
                      name={bot.name}
                      sizeClass="h-12 w-12"
                      iconClass="h-6 w-6"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-base sm:text-lg font-bold text-white leading-snug">{bot.name}</h2>
                        {bot.deleted && <Badge variant="rose">Eliminado</Badge>}
                      </div>
                      <div className="truncate text-xs font-mono text-slate-400">
                        {bot.codeName} • {bot.version}
                      </div>
                      <div className="break-all font-mono text-[10px] text-slate-500">
                        ID: {bot.id}
                      </div>
                    </div>
                  </div>
                  <Badge variant="emerald" className="shrink-0">{bot.primaryInstrument}</Badge>
                </div>

                <p className="text-sm text-slate-300 leading-relaxed">
                  {bot.shortDescription}
                </p>

                {/* Etiquetas de Perfiles Soportados */}
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mr-1">
                    Perfiles:
                  </span>
                  <Badge variant="amber">Lucid Trading</Badge>
                  <Badge variant="sky">MFFU</Badge>
                  <Badge variant="emerald">Tradeify</Badge>
                  <Badge variant="slate">Cuenta Real Live</Badge>
                </div>

                {/* Métricas Clave */}
                <div className="grid grid-cols-2 gap-y-2.5 rounded-xl border border-slate-800 bg-slate-950/80 p-3.5 text-center sm:grid-cols-4 sm:gap-y-0">
                  <div className="px-1">
                    <div className="text-[11px] uppercase text-slate-400">
                      Win Rate
                    </div>
                    <div className="mt-0.5 text-sm sm:text-base font-bold font-mono text-emerald-400">
                      {bot.winRatePercent}%
                    </div>
                  </div>
                  <div className="border-l border-slate-800 px-1 sm:border-x">
                    <div className="text-[11px] uppercase text-slate-400">
                      Profit Factor
                    </div>
                    <div className="mt-0.5 text-sm sm:text-base font-bold font-mono text-sky-400">
                      {bot.profitFactor}
                    </div>
                  </div>
                  <div className="border-t border-slate-800 px-1 pt-2.5 sm:border-t-0 sm:pt-0">
                    <div className="text-[11px] uppercase text-slate-400">
                      Profit 1 año
                    </div>
                    <div className="mt-0.5 text-sm sm:text-base font-bold font-mono text-emerald-400 tabular-nums">
                      {formatUsd(bot.profit1Year)}
                    </div>
                  </div>
                  <div className="border-t border-l border-slate-800 px-1 pt-2.5 sm:border-t-0 sm:pt-0">
                    <div className="text-[11px] uppercase text-slate-400">
                      Max Drawdown
                    </div>
                    <div className="mt-0.5 text-sm sm:text-base font-bold font-mono text-rose-400 tabular-nums">
                      {formatUsd(bot.maxDrawdownUsd)}
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-4">
                <div>
                  {hasActiveMembership && mySubscription ? (
                    <>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                        ✓ Incluido en tu {getSubscriptionPlanLabel(mySubscription).label}
                      </div>
                      <div className="text-xs font-mono text-slate-300 mt-0.5">
                        Licencia: <strong className="text-amber-300">{mySubscription.licenseKey}</strong>
                      </div>
                      <div className="text-[10px] text-slate-400">
                        Sin costo ni licencia adicional por bot
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                        Incluido en Membresía All-Access
                      </div>
                      <div className="text-xs font-bold text-white mt-0.5">
                        Plan Mensual o Anual
                      </div>
                      <div className="text-[10px] text-emerald-400 font-medium">
                        ✓ 1 sola membresía desbloquea todos los bots
                      </div>
                    </>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {!bot.deleted && (
                    <Link to={`/catalog/${bot.id}`}>
                      <Button
                        variant="secondary"
                        size="xs"
                        tooltip="Ver ficha técnica, métricas y parámetros NinjaScript del bot"
                      >
                        {t.catalog.viewDetails}
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </Button>
                    </Link>
                  )}

                  {isAdmin ? (
                    bot.deleted ? (
                      <Button
                        variant="primary"
                        size="xs"
                        disabled={restoreBotMutation.isPending}
                        isLoading={
                          restoreBotMutation.isPending &&
                          restoreBotMutation.variables === bot.id
                        }
                        onClick={() =>
                          restoreBotMutation.mutate(bot.id, {
                            onSuccess: () =>
                              toast.success(
                                'Bot restaurado',
                                `"${bot.name}" volvió a estar disponible en el catálogo.`
                              ),
                            onError: (restoreError) =>
                              toast.danger(
                                'No se pudo restaurar el bot',
                                restoreError instanceof Error
                                  ? restoreError.message
                                  : 'Inténtalo de nuevo.'
                              ),
                          })
                        }
                      >
                        <RefreshCcw className="h-3.5 w-3.5" />
                        Restablecer
                      </Button>
                    ) : (
                      <>
                        <BotCodeUploadButton bot={bot} />
                        <Button
                          variant="secondary"
                          size="xs"
                          onClick={() => setBotForEdit(bot)}
                          className="text-amber-300 hover:text-amber-200 border-amber-500/30 hover:bg-amber-500/10"
                          tooltip="Editar especificaciones, métricas y parámetros de esta estrategia"
                        >
                          <Sliders className="h-3.5 w-3.5" />
                          Editar
                        </Button>
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() => setBotForDelete(bot)}
                          className="text-rose-400 hover:text-rose-300 hover:bg-rose-500/10"
                          tooltip="Mover este bot a la lista de eliminados"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Eliminar
                        </Button>
                      </>
                    )
                  ) : hasActiveMembership ? (
                    <Button
                      variant="primary"
                      size="xs"
                      onClick={() => navigate('/my-bots')}
                      tooltip="Ir a Mis Bots para descargar el archivo NinjaScript (.cs)"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Descargar
                    </Button>
                  ) : (
                    <Button
                      variant="primary"
                      size="xs"
                      onClick={() => setBotForPurchase(bot)}
                      tooltip="Elegir un plan de membresía para desbloquear todos los bots"
                    >
                      <ShoppingCart className="h-3.5 w-3.5" />
                      Activar Membresía
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Modal Interactivo para Crear / Publicar Nuevo Bot (Solo Admin) */}
      <CreateBotModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
      />

      {/* Modal Interactivo para Editar Bot (Solo Admin) */}
      <EditBotModal
        bot={botForEdit}
        isOpen={Boolean(botForEdit)}
        onClose={() => setBotForEdit(null)}
      />

      {/* Modal de Confirmación para Eliminar Bot (Solo Admin) */}
      <DeleteBotModal
        bot={botForDelete}
        isOpen={Boolean(botForDelete)}
        onClose={() => setBotForDelete(null)}
      />

      {/* Modal de Compra / Gate de Autenticación */}
      <PurchaseGateModal
        bot={botForPurchase}
        onClose={() => setBotForPurchase(null)}
      />
    </div>
  );
};

export const BotDetailPage: React.FC = () => {
  const { botId } = useParams<{ botId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { isAuthenticated, user } = useAuthStore();
  const [activatedBanner, setActivatedBanner] = useState(false);
  const [isPurchaseModalOpen, setIsPurchaseModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);

  const { data: bot, isLoading } = useBotDetailQuery(botId);
  const { data: subscriptions = [] } = useSubscriptionsPolling();
  const isAdmin = isAuthenticated && user.role === 'ADMIN';
  const mySubscription =
    isAuthenticated && !isAdmin
      ? subscriptions.find(
          (s) => s.email.toLowerCase() === user.email.toLowerCase()
        ) ?? null
      : null;
  const hasActiveMembership = isSubscriptionAllowedToOperate(mySubscription);

  // Si el usuario vuelve del Login con ?intent=buy, abrimos el modal de compra automáticamente
  useEffect(() => {
    if (bot && searchParams.get('intent') === 'buy') {
      setIsPurchaseModalOpen(true);
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('intent');
      setSearchParams(nextParams, { replace: true });
    }
  }, [bot, searchParams, setSearchParams]);

  if (isLoading) {
    return (
      <Card className="p-8 text-center text-slate-400">
        Cargando detalles de la estrategia...
      </Card>
    );
  }

  if (!bot) {
    return (
      <Card className="p-12 text-center text-slate-400 space-y-4 max-w-lg mx-auto my-12">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-800/80 mx-auto text-slate-500">
          <Bot className="h-7 w-7" />
        </div>
        <h2 className="text-lg font-bold text-white">Bot no encontrado</h2>
        <p className="text-xs text-slate-400">
          El identificador de estrategia solicitado no existe en el catálogo o no está disponible actualmente.
        </p>
        <div className="pt-2">
          <Link to="/catalog">
            <Button variant="primary" size="md">
              <ArrowLeft className="h-4 w-4" />
              Volver al Catálogo de Bots
            </Button>
          </Link>
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to={isAuthenticated && !isAdmin ? '/my-bots' : '/catalog'}
          className="inline-flex items-center gap-2 text-xs font-semibold text-slate-400 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          {isAuthenticated && !isAdmin
            ? 'Volver a Mis Bots'
            : 'Volver al Catálogo de Bots'}
        </Link>
        <div className="flex items-center gap-2">
          {!isAuthenticated ? (
            <Badge variant="amber">
              Vista Pública • Requiere Iniciar Sesión para Comprar
            </Badge>
          ) : (
            <Badge variant="emerald">
              Sesión Activa: {user.fullName}
            </Badge>
          )}
          <Badge variant="emerald">Licencia Remota Integrada</Badge>
        </div>
      </div>

      {/* Cabecera Técnica del Bot */}
      <Card className="p-6 border-emerald-500/30">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-3 max-w-2xl">
            <div className="flex items-center gap-4">
              <BotAvatar
                imageUrl={bot.imageUrl}
                name={bot.name}
                sizeClass="h-16 w-16"
                iconClass="h-8 w-8"
              />
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="sky">{bot.version}</Badge>
                  <Badge variant="emerald">
                    Mercados: {bot.supportedInstruments.join(', ')}
                  </Badge>
                  <Badge variant="slate">{bot.avgDailyTrades}</Badge>
                </div>
                <h1 className="text-2xl font-bold text-white">{bot.name}</h1>
              </div>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed">
              {bot.fullDescription}
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-xs font-semibold text-slate-400">
                Plantillas de Riesgo Incluidas:
              </span>
              <Badge variant="amber">Lucid Trading</Badge>
              <Badge variant="sky">My Funded Futures (MFFU)</Badge>
              <Badge variant="emerald">Tradeify</Badge>
              <Badge variant="slate">Cuenta Real Personal (Live)</Badge>
            </div>
          </div>

          <div className="flex flex-col items-start lg:items-end gap-2.5 shrink-0 rounded-xl border border-slate-800 bg-slate-950 p-5">
            {hasActiveMembership && mySubscription ? (
              <>
                <Badge variant="emerald">
                  <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                  Incluido en tu {getSubscriptionPlanLabel(mySubscription).label}
                </Badge>
                <div className="text-xs text-slate-300 text-left lg:text-right max-w-[250px]">
                  Este bot está desbloqueado con tu licencia única de membresía{' '}
                  <code className="font-mono font-bold text-amber-300">
                    {mySubscription.licenseKey}
                  </code>
                  . No requiere licencia individual.
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button
                    variant="primary"
                    size="md"
                    onClick={() => navigate('/my-bots')}
                  >
                    <Download className="h-4 w-4" />
                    Ir a Mis Bots y Descargar (.cs)
                  </Button>
                </div>
              </>
            ) : (
              <>
                <div className="text-xs font-bold uppercase tracking-wider text-amber-400">
                  Membresía All-Access (Mensual o Anual)
                </div>
                <div className="text-[11px] text-emerald-400 font-medium text-left lg:text-right max-w-[250px]">
                  ✓ Pagando tu membresía mensual o anual tienes acceso a todo el catálogo de bots con una sola licencia.
                </div>
                {isAdmin ? (
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button
                      variant="primary"
                      size="md"
                      onClick={() => setIsEditModalOpen(true)}
                      className="gap-2 cursor-pointer shadow-md shadow-amber-500/20"
                    >
                      <Sliders className="h-4 w-4" />
                      Editar Bot (Admin)
                    </Button>
                    <Button
                      variant="secondary"
                      size="md"
                      onClick={() => setIsDeleteModalOpen(true)}
                      className="text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 border-rose-500/30 gap-2 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                      Eliminar Bot
                    </Button>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button
                      variant="primary"
                      size="md"
                      onClick={() => setIsPurchaseModalOpen(true)}
                    >
                      <ShoppingCart className="h-4 w-4" />
                      {isAuthenticated
                        ? 'Activar Membresía All-Access'
                        : 'Suscribirme (Requiere Login)'}
                    </Button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {activatedBanner && (
          <div className="mt-4 flex items-center justify-between rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3.5 text-xs text-emerald-200">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              <span>
                ¡Estrategia <strong>{bot.codeName}</strong> habilitada en tu licencia activa! Ya puedes cargarla desde NinjaTrader 8.
              </span>
            </div>
            <Link
              to="/memberships"
              className="font-semibold underline text-emerald-300"
            >
              Ver mi LicenseKey →
            </Link>
          </div>
        )}
      </Card>

      {/* KPIs de Rendimiento del Bot */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard
          title="Win Rate Certificado"
          value={`${bot.winRatePercent}%`}
          subtitle="Estadística en sesiones NY"
          icon={<TrendingUp className="h-5 w-5 text-emerald-400" />}
          accent="emerald"
        />
        <StatCard
          title="Profit Factor"
          value={bot.profitFactor}
          subtitle="Relación Ganancia Bruta / Pérdida"
          icon={<Sparkles className="h-5 w-5 text-sky-400" />}
          accent="sky"
        />
        <StatCard
          title="Profit 1 año"
          value={formatUsd(bot.profit1Year)}
          subtitle="Ganancia acumulada anual"
          icon={<TrendingUp className="h-5 w-5 text-emerald-400" />}
          accent="emerald"
        />
        <StatCard
          title="Max Drawdown Histórico"
          value={formatUsd(bot.maxDrawdownUsd)}
          subtitle="Apto para cuentas de $50k+"
          icon={<Sliders className="h-5 w-5 text-rose-400" />}
          accent="rose"
        />
        <StatCard
          title="Capital Recomendado"
          value={formatUsd(bot.recommendedAccountSizeUsd)}
          subtitle="Cuentas de Fondeo o Live"
          icon={<Cpu className="h-5 w-5 text-emerald-400" />}
          accent="emerald"
        />
      </div>

      {/* Parámetros de Configuración en NinjaTrader 8 */}
      {/* <Card className="p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Sliders className="h-4 w-4 text-emerald-400" />
          <h2 className="text-sm font-semibold uppercase tracking-wider text-white">
            Parámetros NinjaScript Incluidos en {bot.codeName}
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {bot.ninjaParameters.map((param) => (
            <div
              key={param.name}
              className="rounded-xl border border-slate-800 bg-slate-950/80 p-4 flex items-start justify-between gap-4"
            >
              <div>
                <div className="font-mono text-xs font-bold text-emerald-300">
                  {param.name}
                </div>
                <p className="mt-1 text-xs text-slate-400">
                  {param.description}
                </p>
              </div>
              <Badge variant="slate">{param.defaultValue}</Badge>
            </div>
          ))}
        </div>
      </Card> */}

      {/* Modal de Compra / Gate de Autenticación en Detalle del Bot */}
      <PurchaseGateModal
        bot={isPurchaseModalOpen ? bot : null}
        onClose={() => setIsPurchaseModalOpen(false)}
        onSuccessActivated={() => setActivatedBanner(true)}
      />

      {/* Modal Interactivo para Editar Bot (Solo Admin) */}
      <EditBotModal
        bot={bot}
        isOpen={isEditModalOpen}
        onClose={() => setIsEditModalOpen(false)}
      />

      {/* Modal de Confirmación para Eliminar Bot (Solo Admin) */}
      <DeleteBotModal
        bot={bot}
        isOpen={isDeleteModalOpen}
        onClose={() => setIsDeleteModalOpen(false)}
        onSuccessDeleted={() => navigate('/catalog')}
      />
    </div>
  );
};

export const MyBotsPage: React.FC = () => {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const { data: catalogBots = [] } = useBotsQuery();
  const { data: subscriptions = [] } = useSubscriptionsPolling();

  const mySubscription =
    subscriptions.find(
      (s) => s.email.toLowerCase() === user.email.toLowerCase()
    ) ?? null;

  const isExpired = isSubscriptionExpired(mySubscription);
  const hasActiveMembership = isSubscriptionAllowedToOperate(mySubscription);
  const activeLicenseKey = mySubscription?.licenseKey ?? 'SIN-MEMBRESIA';
  const activeMachineId =
    mySubscription?.boundMachineId || user.defaultMachineId || 'WIN11-TRD-9F82A1C0';
  const planLabel = mySubscription
    ? getSubscriptionPlanLabel(mySubscription).label
    : 'Sin Membresía Activa';

  const handleDownloadStrategy = async (botItem: TradingBot) => {
    if (!hasActiveMembership) {
      toast.danger(
        'Descarga bloqueada',
        isExpired
          ? 'Tu suscripción está vencida y todos tus bots han sido desactivados.'
          : 'Debes tener una membresía activa para descargar y ejecutar bots.'
      );
      return;
    }

    const unavailableMessage =
      'El archivo de este bot no está disponible. Por favor, contacta con el administrador.';
    if (!botItem.downloadUrl) {
      toast.warning('Archivo no disponible', unavailableMessage);
      return;
    }

    try {
      const blob = await httpClient.getBlob(botItem.downloadUrl, {
        timeoutMs: 30_000,
      });
      if (blob.size === 0) {
        toast.warning('Archivo no disponible', unavailableMessage);
        return;
      }

      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${botItem.codeName}.cs`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast.success(
        'Descarga iniciada',
        `Descargando el código de ${botItem.name}.`
      );
    } catch (error) {
      toast.danger(
        'No se pudo descargar el archivo',
        error instanceof Error ? error.message : 'Inténtalo de nuevo.'
      );
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Compacto */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-800/80 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
              <Bot className="h-6 w-6 text-emerald-400" />
              Mis Bots (Descargas & Especificaciones NT8)
            </h1>
            <Badge
              variant={
                isExpired ? 'rose' : hasActiveMembership ? 'emerald' : 'amber'
              }
            >
              {isExpired ? `${planLabel} • VENCIDA` : planLabel}
            </Badge>
            <Badge variant="sky">
              <Cpu className="h-3 w-3 mr-1" />
              1 PC Autorizada: {activeMachineId}
            </Badge>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Explora los detalles técnicos de cada bot, métricas certificadas, perfiles de fondeo y descarga tus archivos NinjaScript (.cs) vinculados a tu única computadora ({activeMachineId}).
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => navigate('/memberships')}
            className="text-xs"
          >
            Gestionar PC / Licencia ({activeLicenseKey})
          </Button>
        </div>
      </div>

      {/* Banner de Alerta cuando la Membresía está Vencida o Suspendida */}
      {!hasActiveMembership && (
        <Card
          className={`p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
            isExpired
              ? 'border-rose-500/40 bg-rose-500/10'
              : 'border-amber-500/30 bg-amber-500/5'
          }`}
        >
          <div className="flex items-start gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                isExpired
                  ? 'bg-rose-500/15 border-rose-500/30 text-rose-400'
                  : 'bg-amber-500/15 border-amber-500/30 text-amber-400'
              }`}
            >
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">
                {isExpired
                  ? 'Membresía Vencida — Todos tus bots han sido desactivados'
                  : mySubscription && !mySubscription.remoteEnabled
                  ? 'Membresía Desactivada — Todos tus bots están detenidos'
                  : 'No tienes una membresía activa'}
              </h3>
              <p className="mt-0.5 text-xs text-slate-300">
                {isExpired
                  ? `Tu suscripción venció el ${new Date(
                      mySubscription!.expiresAt
                    ).toLocaleDateString()}. Todos los bots vinculados a tu licencia única (${activeLicenseKey}) en la computadora ${activeMachineId} están desactivados.`
                  : mySubscription && !mySubscription.remoteEnabled
                  ? `Tu licencia única (${activeLicenseKey}) fue desactivada remotamente. Puedes ver los detalles de cada bot abajo, pero la descarga y operativa en NT8 están pausadas.`
                  : 'Consulta las membresías disponibles para comprar o renovar y revisar las condiciones de acceso a los bots.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="primary"
              size="sm"
              onClick={() => navigate('/memberships')}
            >
              {isExpired ? 'Renovar Membresía' : 'Ver Membresías'}
            </Button>
          </div>
        </Card>
      )}

      {/* Grid Completo de Bots con Detalles Específicos, Perfiles, Métricas y Descarga */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 2xl:grid-cols-3">
        {catalogBots.map((botItem) => (
          <Card
            key={botItem.id}
            className="p-6 flex flex-col justify-between space-y-5 hover:border-emerald-500/40 transition-colors"
          >
            <div className="space-y-4">
              {/* Cabecera del Bot */}
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <BotAvatar
                    imageUrl={botItem.imageUrl}
                    name={botItem.name}
                    sizeClass="h-12 w-12"
                    iconClass="h-6 w-6"
                  />
                  <div>
                    <h2 className="text-lg font-bold text-white">
                      {botItem.name}
                    </h2>
                    <div className="text-xs font-mono text-slate-400">
                      {botItem.codeName} • {botItem.version}
                    </div>
                  </div>
                </div>
                <Badge variant="emerald">{botItem.primaryInstrument}</Badge>
              </div>

              {/* Descripción Técnica */}
              <p className="text-sm text-slate-300 leading-relaxed">
                {botItem.shortDescription}
              </p>

              {/* Etiquetas de Perfiles Soportados */}
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mr-1">
                  Perfiles:
                </span>
                <Badge variant="amber">Lucid Trading</Badge>
                <Badge variant="sky">MFFU</Badge>
                <Badge variant="emerald">Tradeify</Badge>
                <Badge variant="slate">Cuenta Real Live</Badge>
              </div>

              {/* Métricas Clave (Win Rate, Profit Factor, Max Drawdown) */}
              <div className="grid grid-cols-3 gap-3 rounded-xl border border-slate-800 bg-slate-950/80 p-3.5 text-center">
                <div>
                  <div className="text-[11px] uppercase text-slate-400">
                    Win Rate
                  </div>
                  <div className="mt-0.5 text-base font-bold font-mono text-emerald-400">
                    {botItem.winRatePercent}%
                  </div>
                </div>
                <div className="border-x border-slate-800">
                  <div className="text-[11px] uppercase text-slate-400">
                    Profit Factor
                  </div>
                  <div className="mt-0.5 text-base font-bold font-mono text-sky-400">
                    {botItem.profitFactor}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] uppercase text-slate-400">
                    Max Drawdown
                  </div>
                  <div className="mt-0.5 text-base font-bold font-mono text-rose-400 tabular-nums">
                    {formatUsd(botItem.maxDrawdownUsd)}
                  </div>
                </div>
              </div>
            </div>

            {/* Pie de Tarjeta: Estado de Licencia / 1-PC + Botones Ver Detalles y Descargar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-4">
              <div>
                {hasActiveMembership && mySubscription ? (
                  <>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                      ✓ Incluido en tu {planLabel}
                    </div>
                    <div className="text-xs font-mono text-slate-300 mt-0.5">
                      Licencia:{' '}
                      <strong className="text-amber-300">
                        {activeLicenseKey}
                      </strong>
                    </div>
                    <div className="text-[10px] text-sky-300 font-mono">
                      1 PC Autorizada: {activeMachineId}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-rose-400">
                      {isExpired
                        ? 'Membresía Vencida (Bot Desactivado)'
                        : 'Membresía Pausada / Sin Activar'}
                    </div>
                    <div className="text-xs font-bold text-white mt-0.5">
                      Plan Mensual o Anual All-Access
                    </div>
                    <div className="text-[10px] text-slate-400">
                      1 sola licencia activa todos los bots
                    </div>
                  </>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <Link to={`/catalog/${botItem.id}`}>
                  <Button
                    variant="secondary"
                    size="xs"
                    tooltip="Ver ficha técnica, métricas y parámetros NinjaScript del bot"
                  >
                    {t.catalog.viewDetails}
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </Button>
                </Link>

                {hasActiveMembership ? (
                  <Button
                    variant="primary"
                    size="xs"
                    onClick={() => handleDownloadStrategy(botItem)}
                    tooltip={`Descargar estrategia ${botItem.codeName}.cs vinculada a tu PC (${activeMachineId})`}
                  >
                    <Download className="h-3.5 w-3.5" />
                    Descargar (.cs)
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    size="xs"
                    onClick={() => navigate('/memberships')}
                    tooltip={
                      isExpired
                        ? 'Renovar membresía desde la página Membresías'
                        : 'Consultar las membresías disponibles'
                    }
                  >
                    <ShoppingCart className="h-3.5 w-3.5" />
                    {isExpired ? 'Renovar' : 'Ver membresías'}
                  </Button>
                )}
              </div>
            </div>
          </Card>
        ))}
      </div>

    </div>
  );
};

