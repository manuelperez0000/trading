import botConfig from '@shared/utils/botConfig.json';

export type BotConfig = typeof botConfig;
export type TradingBotCategory =
  | 'ORDER_FLOW_SCALPING'
  | 'MOMENTUM_BREAKOUT'
  | 'MEAN_REVERSION'
  | 'XXX';

export interface TradingBot {
  id: string;
  deleted: boolean;
  downloadUrl: string | null;
  imageUrl: string;
  name: string;
  codeName: string;
  version: string;
  category: TradingBotCategory;
  primaryInstrument: string;
  supportedInstruments: string[];
  monthlyPriceUsd: number;
  profit1Year: number;
  winRatePercent: number;
  profitFactor: number;
  maxDrawdownUsd: number;
  avgDailyTrades: string;
  propFirmReady: boolean;
  shortDescription: string;
  fullDescription: string;
  recommendedAccountSizeUsd: number;
  botConfig: BotConfig;
  ninjaParameters: Array<{
    name: string;
    defaultValue: string;
    description: string;
  }>;
}

export type CreateTradingBotInput = Omit<
  TradingBot,
  'id' | 'deleted' | 'downloadUrl' | 'version' | 'propFirmReady' | 'ninjaParameters'
> & {
  version?: string;
  propFirmReady?: boolean;
  ninjaParameters?: Array<{
    name: string;
    defaultValue: string;
    description: string;
  }>;
};

export const TRADING_BOTS_CATALOG: TradingBot[] = [];
