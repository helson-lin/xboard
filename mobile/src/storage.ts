import AsyncStorage from '@react-native-async-storage/async-storage';

import type { AppConfig } from './types';

const STORAGE_KEY = '@xboard_mobile/config_v1';

export const DEFAULT_CONFIG: AppConfig = {
  servers: [],
  activeServerId: null,
  themeMode: 'system',
  videoMutedDefault: true,
};

export function createServerId(): string {
  return `srv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export async function loadConfig(): Promise<AppConfig> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_CONFIG;
    const parsed = JSON.parse(raw) as Partial<AppConfig>;
    const servers = Array.isArray(parsed.servers) ? parsed.servers : [];
    const activeServerId =
      parsed.activeServerId &&
      servers.some((s) => s.id === parsed.activeServerId)
        ? parsed.activeServerId
        : (servers[0]?.id ?? null);
    const themeMode =
      parsed.themeMode === 'light' ||
      parsed.themeMode === 'dark' ||
      parsed.themeMode === 'system'
        ? parsed.themeMode
        : 'system';
    return {
      servers,
      activeServerId,
      themeMode,
      videoMutedDefault:
        typeof parsed.videoMutedDefault === 'boolean'
          ? parsed.videoMutedDefault
          : true,
    };
  } catch {
    return DEFAULT_CONFIG;
  }
}

export async function saveConfig(config: AppConfig): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch {
    /* ignore quota/storage errors */
  }
}
