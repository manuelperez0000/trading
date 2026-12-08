import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  Bot,
  Flame,
  Play,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Users,
  Zap,
} from 'lucide-react';
import { Badge } from '@shared/ui/Badge';
import { Button } from '@shared/ui/Button';
import { Card } from '@shared/ui/Card';
import { useI18n } from '@core/i18n/useLanguageStore';
import { useAuthStore } from '@features/auth/application/useAuthStore';
import { useBotsQuery } from '@features/bots-catalog/application/hooks/useBots';
import { formatUsd } from '@shared/utils/formatters';

export const LandingHero: React.FC = () => {
  const { lang } = useI18n();
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const { data: bots = [], isLoading: isLoadingBots } = useBotsQuery();
  const [imageError, setImageError] = useState(false);

  const topBot = useMemo(() => {
    const activeBots = bots.filter((bot) => !bot.deleted);
    if (activeBots.length === 0) return null;
    return [...activeBots].sort((a, b) => {
      if (b.winRatePercent !== a.winRatePercent) {
        return b.winRatePercent - a.winRatePercent;
      }
      if (b.profitFactor !== a.profitFactor) {
        return b.profitFactor - a.profitFactor;
      }
      return b.profit1Year - a.profit1Year;
    })[0];
  }, [bots]);

  const topBotImageSrc = useMemo(() => {
    if (!topBot) return '';
    if (topBot.imageUrl && topBot.imageUrl.trim().length > 0) {
      return topBot.imageUrl.trim();
    }
    const identity = `${topBot.name} ${topBot.codeName}`.toLowerCase();
    if (identity.includes('pulsar')) return '/pulsar.jpg';
    if (identity.includes('nova')) return '/nova.jpg';
    if (identity.includes('proton')) return '/proton.jpg';
    return '';
  }, [topBot]);

  useEffect(() => {
    setImageError(false);
  }, [topBot?.id, topBotImageSrc]);

  return (
    <section className="relative overflow-hidden py-8 sm:py-10 lg:py-12">
      {/* Resplandor Ambiental de Oro Imperial */}
      <div className="pointer-events-none absolute -top-40 left-1/2 -translate-x-1/2 h-[480px] w-[820px] rounded-full bg-amber-500/15 blur-[130px]" />
      <div className="pointer-events-none absolute top-20 right-10 h-72 w-72 rounded-full bg-emerald-500/10 blur-[110px]" />

      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 relative z-10">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
          {/* Columna Izquierda: Propuesta Comercial Clara + Blindaje Legal */}
          <div className="lg:col-span-7 space-y-4 text-center lg:text-left">
            <div className="inline-flex max-w-full items-center justify-center gap-2 rounded-2xl sm:rounded-full border border-amber-500/40 bg-amber-500/10 px-3.5 py-1.5 text-[11px] sm:text-xs font-semibold leading-snug text-amber-300 shadow-sm shadow-amber-500/20">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-400 animate-pulse" />
              <span>
                {lang === 'es'
                  ? 'Bots de Trading por Suscripción • Para Estudiantes y Traders Independientes'
                  : 'Subscription Trading Bots • For Academy Students & Independent Traders'}
              </span>
            </div>

            <h1 className="text-2xl sm:text-3xl lg:text-4xl/tight font-extrabold tracking-tight text-white">
              {lang === 'es' ? (
                <>
                  Bots Automatizados para Superar{' '}
                  <span className="text-brand">
                    Cuentas de Fondeo y Operar Cuentas Reales.
                  </span>
                </>
              ) : (
                <>
                  Automated Trading Bots for{' '}
                  <span className="text-brand">
                    Funded Evaluations & Live Accounts.
                  </span>
                </>
              )}
            </h1>

            <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-2xl mx-auto lg:mx-0">
              {lang === 'es'
                ? 'Suscríbete a nuestros algoritmos de Order Flow y ejecuta tu operativa en piloto automático. Cuentan con perfiles de riesgo calibrados para las reglas de evaluación de Lucid Trading, My Funded Futures (MFFU) y Tradeify, así como para operar en Cuentas Reales sin errores emocionales. Abierto a estudiantes de la academia y a cualquier trader.'
                : 'Subscribe to our Order Flow algorithms and run your trading on autopilot. Features risk profiles calibrated for Lucid Trading, My Funded Futures (MFFU), and Tradeify evaluation rules, as well as personal Live Accounts without emotional mistakes. Open to academy students and any independent trader.'}
            </p>

            {/* Bloque unificado 2x2: 2 ventajas + 2 CTAs perfectamente alineados */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl mx-auto lg:mx-0 text-left">
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-slate-200 flex items-start gap-2.5">
                <ShieldCheck className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <strong className="text-amber-300 block">
                    {lang === 'es'
                      ? 'Perfiles para Lucid Trading, MFFU, Tradeify y Live'
                      : 'Profiles for Lucid Trading, MFFU, Tradeify & Live'}
                  </strong>
                  <span className="text-slate-300 text-[11px]">
                    {lang === 'es'
                      ? 'Parámetros preconfigurados para respetar límites de pérdida diaria, horarios y consistencia.'
                      : 'Pre-configured parameters to respect daily loss limits, schedules, and consistency.'}
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-slate-200 flex items-start gap-2.5">
                <Users className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <strong className="text-emerald-300 block">
                    {lang === 'es' ? '100% En Tu Propia Cuenta' : '100% On Your Own Account'}
                  </strong>
                  <span className="text-slate-300 text-[11px]">
                    {lang === 'es'
                      ? 'Tú instalas el bot en tu equipo. No necesitas experiencia previa ni entregar tu capital a terceros.'
                      : 'You install the bot on your machine. No coding needed and you never hand capital to third parties.'}
                  </span>
                </div>
              </div>

              {isAuthenticated && (
                <Link to="/memberships" className="w-full">
                  <Button
                    variant="primary"
                    size="lg"
                    className="w-full justify-center text-sm font-bold shadow-xl shadow-amber-500/25 hover:shadow-amber-500/40 transform hover:-translate-y-0.5 transition-all"
                  >
                    <Zap className="h-4 w-4 shrink-0" />
                    {lang === 'es' ? 'Ver Planes de Suscripción' : 'View Subscription Plans'}
                    <ArrowRight className="h-4 w-4 shrink-0 ml-1" />
                  </Button>
                </Link>
              )}

              <Link
                to="/catalog"
                className={isAuthenticated ? 'w-full' : 'w-full sm:col-span-2'}
              >
                <Button
                  variant="secondary"
                  size="lg"
                  className="w-full justify-center text-sm"
                >
                  <Play className="h-4 w-4 shrink-0 text-amber-400" />
                  {lang === 'es' ? 'Explorar Catálogo de Bots' : 'Explore Bots Catalog'}
                </Button>
              </Link>
            </div>
          </div>

          {/* Columna Derecha: Bot con Mayor Eficiencia del Catálogo */}
          <div className="lg:col-span-5 relative">
            <div className="absolute -inset-1 rounded-3xl bg-gradient-to-r from-amber-500/30 via-yellow-500/20 to-sky-500/20 blur-xl opacity-75" />

            <Card className="relative p-4 sm:p-5 border-2 border-amber-500/40 bg-slate-900/95 shadow-2xl space-y-4">
              {isLoadingBots ? (
                <div className="py-12 text-center space-y-2">
                  <div className="mx-auto h-10 w-10 animate-pulse rounded-xl bg-amber-500/20 border border-amber-500/30" />
                  <p className="text-xs text-slate-400">
                    {lang === 'es'
                      ? 'Cargando bot con mayor eficiencia...'
                      : 'Loading top efficiency bot...'}
                  </p>
                </div>
              ) : topBot ? (
                <>
                  {/* Cabecera del Bot Estrella */}
                  <div className="flex flex-wrap items-start justify-between gap-2.5 border-b border-slate-800 pb-3.5">
                    <div className="flex min-w-0 items-center gap-3">
                      {topBotImageSrc && !imageError ? (
                        <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-amber-500/40 bg-slate-950 shadow-sm">
                          <img
                            src={topBotImageSrc}
                            alt={`Imagen de ${topBot.name}`}
                            onError={() => setImageError(true)}
                            className="h-full w-full object-cover"
                          />
                        </div>
                      ) : (
                        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-400">
                          <Bot className="h-6 w-6" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-extrabold text-white">
                            {topBot.name}
                          </span>
                          <Badge variant="amber" className="shrink-0 text-[10px]">
                            <Flame className="h-3 w-3" />
                            {lang === 'es' ? 'MAYOR EFICIENCIA' : 'TOP EFFICIENCY'}
                          </Badge>
                        </div>
                        <div className="mt-0.5 truncate text-[11px] font-mono text-slate-400">
                          {topBot.codeName} • {topBot.version}
                        </div>
                      </div>
                    </div>

                    <Badge variant="emerald" pulse className="shrink-0 font-mono">
                      {topBot.primaryInstrument}
                    </Badge>
                  </div>

                  {topBot.shortDescription && (
                    <p className="line-clamp-2 text-xs text-slate-300 leading-relaxed">
                      {topBot.shortDescription}
                    </p>
                  )}

                  {/* Panel de Rendimiento Real Aproximado */}
                  <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                        {lang === 'es'
                          ? 'Profit Aproximado 1 Año (Backtest)'
                          : 'Estimated 1-Year Profit (Backtest)'}
                      </div>
                      {topBot.avgDailyTrades && (
                        <Badge variant="emerald" className="shrink-0 text-[10px]">
                          {topBot.avgDailyTrades}
                        </Badge>
                      )}
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-baseline gap-2">
                      <span className="text-2xl sm:text-3xl font-black font-mono text-emerald-400 tabular-nums">
                        ~{formatUsd(topBot.profit1Year)}
                      </span>
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-emerald-300/90">
                        {lang === 'es' ? 'aprox.' : 'approx.'}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-slate-300 flex items-center gap-1.5">
                      <TrendingUp className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                      <span>
                        {lang === 'es'
                          ? 'Perfiles listos para Lucid Trading, MFFU, Tradeify y Live'
                          : 'Presets ready for Lucid Trading, MFFU, Tradeify & Live'}
                      </span>
                    </div>
                  </div>

                  {/* Métricas Clave Reales del Bot */}
                  <div className="grid grid-cols-3 gap-2 text-center text-xs">
                    <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-2.5">
                      <div className="text-[10px] text-slate-400 uppercase">Win Rate</div>
                      <div className="mt-0.5 text-sm font-bold font-mono text-emerald-300">
                        {topBot.winRatePercent}%
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-2.5">
                      <div className="text-[10px] text-slate-400 uppercase">Profit Factor</div>
                      <div className="mt-0.5 text-sm font-bold font-mono text-sky-400">
                        {topBot.profitFactor}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-2.5">
                      <div className="text-[10px] text-slate-400 uppercase">Max DD</div>
                      <div className="mt-0.5 text-sm font-bold font-mono text-rose-400 tabular-nums">
                        {formatUsd(topBot.maxDrawdownUsd)}
                      </div>
                    </div>
                  </div>

                  {/* CTA Directo a la Ficha del Bot */}
                  <div className="pt-0.5">
                    <Link to={`/catalog/${topBot.id}`} className="block w-full">
                      <Button
                        variant="secondary"
                        size="sm"
                        className="w-full justify-center text-xs font-semibold"
                      >
                        {lang === 'es'
                          ? `Ver Ficha Técnica de ${topBot.name}`
                          : `View ${topBot.name} Details`}
                        <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
                      </Button>
                    </Link>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] font-mono text-slate-500 pt-0.5">
                    <span>Licencia SaaS Non-Custodial</span>
                    <span className="text-amber-400/90">
                      {lang === 'es'
                        ? '*Valor aproximado según backtesting histórico'
                        : '*Approximate value based on historical backtest'}
                    </span>
                  </div>
                </>
              ) : (
                <div className="py-10 text-center space-y-3">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-400">
                    <Bot className="h-6 w-6" />
                  </div>
                  <p className="text-xs text-slate-300">
                    {lang === 'es'
                      ? 'Explora nuestro catálogo oficial de bots automatizados.'
                      : 'Explore our official automated trading bots catalog.'}
                  </p>
                  <Link to="/catalog" className="inline-block">
                    <Button variant="secondary" size="sm" className="text-xs">
                      {lang === 'es' ? 'Ir al Catálogo' : 'Go to Catalog'}
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </Button>
                  </Link>
                </div>
              )}
            </Card>
          </div>
        </div>
      </div>
    </section>
  );
};
