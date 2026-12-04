import { beforeEach, describe, expect, it, vi } from 'vitest';
import { httpClient } from '@core/http/httpClient';
import { HttpSubscriptionRepository } from '@features/subscriptions/infrastructure/repositories/HttpSubscriptionRepository';

const STORAGE_KEY = 'tla_admin_subscriptions_v1';
const storedValues = new Map<string, string>();

describe('HttpSubscriptionRepository revocation sync', () => {
  beforeEach(() => {
    storedValues.clear();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (key: string) => storedValues.get(key) ?? null,
        setItem: (key: string, value: string) => storedValues.set(key, value),
        removeItem: (key: string) => storedValues.delete(key),
        clear: () => storedValues.clear(),
      },
    });
    vi.restoreAllMocks();
  });

  it('uses an empty server list instead of showing a revoked cached license', async () => {
    storedValues.set(STORAGE_KEY, JSON.stringify([{ id: 'revoked-license' }]));
    vi.spyOn(httpClient, 'get').mockResolvedValue({
      body: { subscriptions: [] },
    } as never);

    const subscriptions = await new HttpSubscriptionRepository().getAllSubscriptions();

    expect(subscriptions).toEqual([]);
    expect(JSON.parse(storedValues.get(STORAGE_KEY) ?? 'null')).toEqual([]);
  });

  it('does not report a license revoked when the server delete fails', async () => {
    const cachedSubscriptions = [{ id: 'license-1' }];
    storedValues.set(STORAGE_KEY, JSON.stringify(cachedSubscriptions));
    vi.spyOn(httpClient, 'delete').mockRejectedValue(new Error('Request failed'));

    await expect(
      new HttpSubscriptionRepository().deleteSubscription('license-1')
    ).rejects.toThrow('Request failed');
    expect(JSON.parse(storedValues.get(STORAGE_KEY) ?? 'null')).toEqual(cachedSubscriptions);
  });
});
