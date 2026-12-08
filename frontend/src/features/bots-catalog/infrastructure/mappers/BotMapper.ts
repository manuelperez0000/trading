import { env } from '@core/config/env';
import type {
  CreateTradingBotInput,
  TradingBot,
} from '@features/bots-catalog/domain/entities/TradingBot';
import {
  BackendBotDtoSchema,
  CreateBackendBotDtoSchema,
  CreateTradingBotDtoSchema,
  TradingBotDtoSchema,
  type CreateBackendBotDto,
  type CreateTradingBotDto,
  type TradingBotDto,
} from '@features/bots-catalog/infrastructure/dto/BotDto';

const LEGACY_PLACEHOLDER_BOT_IMAGE =
  'https://tradinglifeacademy.com/assets/bot-default.jpg';

export function resolveBotImageUrl(rawUrl?: string | null): string {
  const clean = (rawUrl ?? '').trim();
  if (!clean || clean === LEGACY_PLACEHOLDER_BOT_IMAGE) {
    return '';
  }
  const base = env.apiBaseUrl.replace(/\/$/, '');
  if (clean.startsWith('/api/v1/images/')) {
    return `${base}/images/${clean.slice('/api/v1/images/'.length)}`;
  }
  if (clean.startsWith('/images/')) {
    return `${base}${clean}`;
  }
  if (/^[a-f0-9]{64}\.(png|jpg|jpeg|gif|webp)$/i.test(clean)) {
    return `${base}/images/${clean}`;
  }
  return clean;
}

export class BotMapper {
  public static toDomain(raw: unknown): TradingBot {
    if (!raw || typeof raw !== 'object') {
      throw new Error('Formato inválido de bot');
    }
    const r = raw as Record<string, any>;

    // Soporte para el modelo implementado por Manuel en PostgreSQL (campos en español)
    if ('nombre' in r) {
      const dto = BackendBotDtoSchema.parse(r);
      return {
        id: dto.id,
        deleted: dto.deleted,
        downloadUrl: dto.download_url,
        imageUrl: resolveBotImageUrl(dto.imagen),
        name: dto.nombre,
        codeName: dto.nombre.replace(/[^a-zA-Z0-9]/g, '') || 'TradingBot',
        version: r.version || 'v1.0.0 (NT8 64-bit)',
        category:
          r.category &&
          ['ORDER_FLOW_SCALPING', 'MOMENTUM_BREAKOUT', 'MEAN_REVERSION', 'XXX'].includes(r.category)
            ? r.category
            : 'ORDER_FLOW_SCALPING',
        primaryInstrument: r.primary_instrument || 'NQ 12-26',
        supportedInstruments: Array.isArray(r.supported_instruments)
          ? r.supported_instruments
          : ['NQ', 'MNQ', 'ES'],
        monthlyPriceUsd: dto.precio_mensual,
        profit1Year: dto.profit_1_year,
        winRatePercent: dto.win_rate,
        profitFactor: dto.profit_factor,
        maxDrawdownUsd: dto.drawdown,
        avgDailyTrades: r.avg_daily_trades || '4 - 7 trades / sesión NY',
        propFirmReady: r.prop_firm_ready ?? true,
        shortDescription: dto.descripcion,
        fullDescription: r.full_description || dto.descripcion,
        recommendedAccountSizeUsd:
          r.recommended_account_size_usd ?? (dto.drawdown * 25 > 25000 ? 50000 : 25000),
        botConfig: dto.bot_config,
        ninjaParameters: Array.isArray(r.ninja_parameters)
          ? r.ninja_parameters
          : Object.entries(dto.bot_config).map(([name, value]) => ({
              name,
              defaultValue: String(value),
              description: '',
            })),
      };
    }

    // Formato estándar DTO (mock / arquitectura previa)
    const dto = TradingBotDtoSchema.parse(raw);
    return {
      id: dto.id,
      deleted: dto.deleted,
      downloadUrl: dto.download_url,
      imageUrl: resolveBotImageUrl(dto.image_url),
      name: dto.name,
      codeName: dto.code_name,
      version: dto.version,
      category: dto.category,
      primaryInstrument: dto.primary_instrument,
      supportedInstruments: dto.supported_instruments,
      monthlyPriceUsd: dto.monthly_price_usd,
      profit1Year: dto.profit_1_year,
      winRatePercent: dto.win_rate_percent,
      profitFactor: dto.profit_factor,
      maxDrawdownUsd: dto.max_drawdown_usd,
      avgDailyTrades: dto.avg_daily_trades,
      propFirmReady: dto.prop_firm_ready,
      shortDescription: dto.short_description,
      fullDescription: dto.full_description,
      recommendedAccountSizeUsd: dto.recommended_account_size_usd,
      botConfig: dto.bot_config,
      ninjaParameters: dto.ninja_parameters.map((p) => ({
        name: p.name,
        defaultValue: p.default_value,
        description: p.description,
      })),
    };
  }

  public static toDto(entity: TradingBot): TradingBotDto {
    return {
      id: entity.id,
      deleted: entity.deleted,
      download_url: entity.downloadUrl,
      image_url: entity.imageUrl,
      name: entity.name,
      code_name: entity.codeName,
      version: entity.version,
      category: entity.category,
      primary_instrument: entity.primaryInstrument,
      supported_instruments: entity.supportedInstruments,
      monthly_price_usd: entity.monthlyPriceUsd,
      profit_1_year: entity.profit1Year,
      win_rate_percent: entity.winRatePercent,
      profit_factor: entity.profitFactor,
      max_drawdown_usd: entity.maxDrawdownUsd,
      avg_daily_trades: entity.avgDailyTrades,
      prop_firm_ready: entity.propFirmReady,
      short_description: entity.shortDescription,
      full_description: entity.fullDescription,
      recommended_account_size_usd: entity.recommendedAccountSizeUsd,
      bot_config: entity.botConfig,
      ninja_parameters: entity.ninjaParameters.map((p) => ({
        name: p.name,
        default_value: p.defaultValue,
        description: p.description,
      })),
    };
  }

  public static toCreateDto(input: CreateTradingBotInput): CreateTradingBotDto {
    const raw: CreateTradingBotDto = {
      name: input.name,
      code_name: input.codeName,
      image_url: input.imageUrl.trim(),
      version: input.version || 'v1.0.0 (NT8 64-bit)',
      category: input.category,
      primary_instrument: input.primaryInstrument,
      supported_instruments: input.supportedInstruments,
      monthly_price_usd: input.monthlyPriceUsd,
      profit_1_year: input.profit1Year,
      win_rate_percent: input.winRatePercent,
      profit_factor: input.profitFactor,
      max_drawdown_usd: input.maxDrawdownUsd,
      avg_daily_trades: input.avgDailyTrades,
      prop_firm_ready: input.propFirmReady ?? true,
      short_description: input.shortDescription,
      full_description: input.fullDescription,
      recommended_account_size_usd: input.recommendedAccountSizeUsd,
      bot_config: input.botConfig,
      ninja_parameters: (input.ninjaParameters || []).map((p) => ({
        name: p.name,
        default_value: p.defaultValue,
        description: p.description,
      })),
    };
    return CreateTradingBotDtoSchema.parse(raw);
  }

  public static toCreateBackendPayload(input: CreateTradingBotInput): CreateBackendBotDto {
    const cleanImage = (input.imageUrl ?? '').trim();
    if (!cleanImage) {
      throw new Error('Debes cargar una imagen para crear el bot.');
    }
    const raw: CreateBackendBotDto = {
      nombre: input.name,
      category: input.category,
      profit_factor: Number(input.profitFactor ?? 2.0),
      win_rate: Number(input.winRatePercent ?? 72.5),
      profit_1_year: Number(input.profit1Year),
      drawdown: Number(input.maxDrawdownUsd ?? 1000),
      imagen: cleanImage,
      descripcion:
        input.shortDescription ||
        input.fullDescription ||
        'Estrategia algorítmica oficial para NinjaTrader 8.',
      bot_config: input.botConfig,
    };
    return CreateBackendBotDtoSchema.parse(raw);
  }

  public static toUpdateBackendPayload(input: Partial<CreateTradingBotInput>): Partial<CreateBackendBotDto> {
    const payload: Partial<CreateBackendBotDto> = {};
    if (input.name !== undefined) payload.nombre = input.name;
    if (input.profitFactor !== undefined) payload.profit_factor = Number(input.profitFactor);
    if (input.winRatePercent !== undefined) payload.win_rate = Number(input.winRatePercent);
    if (input.profit1Year !== undefined) payload.profit_1_year = Number(input.profit1Year);
    if (input.maxDrawdownUsd !== undefined) payload.drawdown = Number(input.maxDrawdownUsd);
    if (input.shortDescription !== undefined || input.fullDescription !== undefined) {
      payload.descripcion = input.shortDescription || input.fullDescription || 'Estrategia algorítmica para NinjaTrader 8.';
    }
    if (input.botConfig !== undefined) payload.bot_config = input.botConfig;
    if (input.imageUrl !== undefined && input.imageUrl.trim().length > 0) {
      payload.imagen = input.imageUrl.trim();
    }
    return payload;
  }
}
