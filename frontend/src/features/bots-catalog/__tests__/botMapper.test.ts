import { describe, expect, it } from 'vitest';
import { BotMapper } from '@features/bots-catalog/infrastructure/mappers/BotMapper';
import { AuthMapper } from '@features/auth/infrastructure/mappers/AuthMapper';
import botConfig from '@shared/utils/botConfig.json';

describe('BotMapper & AuthMapper - Backend Compatibility', () => {
  it('should map Manuel PostgreSQL Bot model (Spanish fields) to Domain TradingBot correctly', () => {
    const backendBotRaw = {
      id: '42',
      nombre: 'Quantum OrderFlow Scalper V4',
      profit_factor: 2.64,
      win_rate: 74.8,
      profit_1_year: 4200,
      drawdown: 1150,
      bot_config: botConfig,
      imagen: 'https://example.com/bot.jpg',
      descripcion: 'Estrategia algorítmica para NinjaTrader 8 con absorciones de Footprint.',
      deleted: true,
      created_at: '2026-11-20T20:00:00.000Z',
      updated_at: '2026-11-20T20:00:00.000Z',
    };

    const domainBot = BotMapper.toDomain(backendBotRaw);

    expect(domainBot).toBeDefined();
    expect(domainBot.id).toBe('42');
    expect(domainBot.deleted).toBe(true);
    expect(domainBot.name).toBe('Quantum OrderFlow Scalper V4');
    expect(domainBot.imageUrl).toBe('https://example.com/bot.jpg');
    expect(domainBot.monthlyPriceUsd).toBe(149);
    expect(domainBot.winRatePercent).toBe(74.8);
    expect(domainBot.profit1Year).toBe(4200);
    expect(domainBot.profitFactor).toBe(2.64);
    expect(domainBot.maxDrawdownUsd).toBe(1150);
    expect(domainBot.shortDescription).toContain('absorciones de Footprint');
    expect(domainBot.ninjaParameters).toHaveLength(Object.keys(botConfig).length);
    expect(domainBot.botConfig).toEqual(botConfig);
  });

  it('should generate create payload matching backend validateBotData schema with uploaded image', () => {
    const payload = BotMapper.toCreateBackendPayload({
      name: 'Delta Momentum Breakout',
      codeName: 'DeltaMomentumBreakout',
      imageUrl: 'https://www.tradinglifeacademy.com/api/v1/images/0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef.png',
      category: 'XXX',
      primaryInstrument: 'ES 12-26',
      supportedInstruments: ['ES', 'MES'],
      monthlyPriceUsd: 179,
      profit1Year: 5600,
      winRatePercent: 71.2,
      profitFactor: 2.35,
      maxDrawdownUsd: 1200,
      avgDailyTrades: '3 trades',
      shortDescription: 'Rupturas con confirmación de volumen Delta.',
      fullDescription: 'Descripción extendida del bot Delta.',
      recommendedAccountSizeUsd: 50000,
      botConfig,
    });

    expect(payload.nombre).toBe('Delta Momentum Breakout');
    expect(payload.category).toBe('XXX');
    expect(payload.win_rate).toBe(71.2);
    expect(payload.profit_1_year).toBe(5600);
    expect(payload.profit_factor).toBe(2.35);
    expect(payload.drawdown).toBe(1200);
    expect(payload.imagen).toBe(
      'https://www.tradinglifeacademy.com/api/v1/images/0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef.png'
    );
    expect(payload.bot_config).toEqual(botConfig);
  });

  it('should include the annual profit when updating a bot', () => {
    const payload = BotMapper.toUpdateBackendPayload({ profit1Year: 6300 });

    expect(payload.profit_1_year).toBe(6300);
  });

  it('should map Manuel flat User model with responser envelope to Domain User', () => {
    const backendResponserLogin = {
      body: {
        token: 'jwt-header.payload.signature',
        user: {
          id: '12',
          nombreCompleto: 'Ana Pérez',
          direccion: 'Calle 123',
          telefono: '+1 213-373-4253',
          whatsapp: '+44 20 8366 1177',
          correoElectronico: 'ana@example.com',
          urlDocumentoIdentidad: 'https://example.com/id.pdf',
          fechaCreacion: '2026-11-18T20:00:00.000Z',
          estado: 'activo',
        },
      },
      message: 'Inicio de sesión exitoso.',
      status: 200,
    };

    const session = AuthMapper.sessionToDomain(backendResponserLogin);

    expect(session).toBeDefined();
    expect(session.tokens.accessToken).toBe('jwt-header.payload.signature');
    expect(session.user.id).toBe('12');
    expect(session.user.fullName).toBe('Ana Pérez');
    expect(session.user.email).toBe('ana@example.com');
    expect(session.user.handle).toBe('@ana');
    expect(session.user.role).toBe('TRADER');
    expect(session.user.direccion).toBe('Calle 123');
    expect(session.user.telefono).toBe('+1 213-373-4253');
    expect(session.user.whatsapp).toBe('+44 20 8366 1177');
    expect(session.user.urlDocumentoIdentidad).toBe('https://example.com/id.pdf');
    expect(session.user.estado).toBe('activo');
  });

  it('should map GET /api/v1/users list response to Domain User[]', () => {
    const backendUsersResponse = {
      body: {
        users: [
          {
            id: '1',
            nombreCompleto: 'Carlos Figuera',
            correoElectronico: 'admin@tradinglifeacademy.com',
            direccion: 'Av. Principal',
            telefono: '+1 213-373-4253',
            whatsapp: '+1 213-373-4253',
            estado: 'activo',
            role: 'admin',
          },
          {
            id: '2',
            nombreCompleto: 'Ana Pérez',
            correoElectronico: 'ana@example.com',
            estado: 'activo',
            role: 'client',
          },
        ],
      },
      message: 'Usuarios listados correctamente.',
      status: 200,
    };

    const users = AuthMapper.usersListToDomain(backendUsersResponse);
    expect(users).toHaveLength(2);
    expect(users[0].id).toBe('1');
    expect(users[0].role).toBe('ADMIN');
    expect(users[1].fullName).toBe('Ana Pérez');
  });
});
