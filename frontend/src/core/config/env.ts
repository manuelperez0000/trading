export interface AppEnvironment {
  apiBaseUrl: string;
  adminUserIds: string[];
  panelPollIntervalMs: number;
  ninjaHeartbeatIntervalMs: number;
  hmacSharedSecretPreview: string;
}

const configuredApiBaseUrl =
  import.meta.env.VITE_API_BASE_URL?.trim() ||
  '';

function resolveApiBaseUrl(): string {
  if (typeof window !== 'undefined') {
    const hostname = window.location.hostname.toLowerCase();
    const isLocalBrowser =
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '[::1]';

    if (!isLocalBrowser) {
      if (
        configuredApiBaseUrl &&
        !configuredApiBaseUrl.includes('localhost')
      ) {
        return configuredApiBaseUrl.replace(/\/$/, '');
      }
      return 'https://www.tradinglifeacademy.com/api/v1';
    }
  }

  return (
    configuredApiBaseUrl ||
    'http://localhost:3000/api/v1'
  ).replace(/\/$/, '');
}

export const env: AppEnvironment = {
  apiBaseUrl: resolveApiBaseUrl(),
  adminUserIds: String(import.meta.env.VITE_ADMIN_USER_IDS || '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean),
  panelPollIntervalMs: Number(import.meta.env.VITE_PANEL_POLL_INTERVAL_MS || 2500),
  ninjaHeartbeatIntervalMs: Number(
    import.meta.env.VITE_NINJA_HEARTBEAT_INTERVAL_MS || 4000
  ),
  hmacSharedSecretPreview: 'NT8_HMAC_SECRET_2026_PROD_KEY_99A8F',
};
