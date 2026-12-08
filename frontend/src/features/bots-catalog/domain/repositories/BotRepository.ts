import type {
  CreateTradingBotInput,
  TradingBot,
} from '@features/bots-catalog/domain/entities/TradingBot';

export interface IBotRepository {
  getAllBots(includeDeleted?: boolean): Promise<TradingBot[]>;
  getBotById(id: string): Promise<TradingBot | null>;
  createBot(input: CreateTradingBotInput): Promise<TradingBot>;
  uploadBotCode(id: string, file: File): Promise<TradingBot>;
  updateBot(id: string, input: Partial<CreateTradingBotInput>): Promise<TradingBot>;
  deleteBot(id: string): Promise<boolean>;
  restoreBot(id: string): Promise<boolean>;
  linkBotToLicense(params: {
    botId: string;
    licenseKey: string;
  }): Promise<{ success: boolean; message: string }>;
}
