import { useCallback, useEffect, useState } from 'react';
import {
  Linking,
  Platform,
  StyleSheet,
  useColorScheme,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { extractHostLabel } from './src/api';
import { BrandMark } from './src/components/BrandMark';
import { parsePairingPayload } from './src/pairing';
import { FeedScreen } from './src/screens/FeedScreen';
import { OnboardingScreen } from './src/screens/OnboardingScreen';
import {
  createServerId,
  DEFAULT_CONFIG,
  loadConfig,
  saveConfig,
} from './src/storage';
import { resolvePalette } from './src/theme';
import type { AppConfig, ServerProfile, ThemeMode } from './src/types';

function MainApp() {
  const systemScheme = useColorScheme();
  const [config, setConfig] = useState<AppConfig>(DEFAULT_CONFIG);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const styleId = 'xboard-mobile-font-smoothing';
    if (document.getElementById(styleId)) return;
    const style = document.createElement('style');
    style.id = styleId;
    style.textContent =
      'html, body, input, textarea, button { font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Inter", sans-serif; -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale; text-rendering: optimizeLegibility; font-feature-settings: "cv02", "cv03", "cv04", "cv11"; }';
    document.head.appendChild(style);
  }, []);

  useEffect(() => {
    void loadConfig().then((loaded) => {
      setConfig(loaded);
      setHydrated(true);
    });
  }, []);

  const persist = useCallback((updater: (prev: AppConfig) => AppConfig) => {
    setConfig((prev) => {
      const next = updater(prev);
      void saveConfig(next);
      return next;
    });
  }, []);

  const applyPairingUrl = useCallback(
    (rawUrl: string | null | undefined) => {
      if (!rawUrl) return;
      const parsed = parsePairingPayload(rawUrl);
      if (!parsed) return;
      persist((prev) => {
        const existing = prev.servers.find(
          (s) =>
            s.baseUrl === parsed.baseUrl ||
            (parsed.remoteUrl && s.remoteUrl === parsed.remoteUrl),
        );
        if (existing) {
          return {
            ...prev,
            servers: prev.servers.map((s) =>
              s.id === existing.id
                ? {
                    ...s,
                    name: parsed.name || s.name,
                    baseUrl: parsed.baseUrl,
                    remoteUrl: parsed.remoteUrl ?? s.remoteUrl,
                    apiToken: parsed.apiToken ?? s.apiToken,
                  }
                : s,
            ),
            activeServerId: existing.id,
          };
        }
        const created: ServerProfile = {
          id: createServerId(),
          name: parsed.name || extractHostLabel(parsed.baseUrl),
          baseUrl: parsed.baseUrl,
          remoteUrl: parsed.remoteUrl,
          apiToken: parsed.apiToken,
        };
        return {
          ...prev,
          servers: [...prev.servers, created],
          activeServerId: created.id,
        };
      });
    },
    [persist],
  );

  // Handle xboard://connect?... deep links (e.g. scanned directly by iOS/Android system camera)
  useEffect(() => {
    if (!hydrated || Platform.OS === 'web') return;
    void Linking.getInitialURL()
      .then((u) => applyPairingUrl(u))
      .catch(() => {});
    const sub = Linking.addEventListener('url', (event) => {
      applyPairingUrl(event.url);
    });
    return () => sub.remove();
  }, [hydrated, applyPairingUrl]);

  const palette = resolvePalette(config.themeMode, systemScheme);

  const handleAddServer = useCallback(
    (data: {
      name: string;
      baseUrl: string;
      remoteUrl?: string;
      apiToken?: string;
    }) => {
      const server: ServerProfile = {
        id: createServerId(),
        name: data.name,
        baseUrl: data.baseUrl,
        remoteUrl: data.remoteUrl,
        apiToken: data.apiToken,
      };
      persist((prev) => ({
        ...prev,
        servers: [...prev.servers, server],
        activeServerId: server.id,
      }));
    },
    [persist],
  );

  const handleUpdateServer = useCallback(
    (
      id: string,
      data: {
        name: string;
        baseUrl: string;
        remoteUrl?: string;
        apiToken?: string;
      },
    ) => {
      persist((prev) => ({
        ...prev,
        servers: prev.servers.map((s) => (s.id === id ? { ...s, ...data } : s)),
      }));
    },
    [persist],
  );

  const handleDeleteServer = useCallback(
    (id: string) => {
      persist((prev) => {
        const remaining = prev.servers.filter((s) => s.id !== id);
        const activeServerId =
          prev.activeServerId === id
            ? (remaining[0]?.id ?? null)
            : prev.activeServerId;
        return { ...prev, servers: remaining, activeServerId };
      });
    },
    [persist],
  );

  const handleSelectServer = useCallback(
    (id: string) => {
      persist((prev) => ({ ...prev, activeServerId: id }));
    },
    [persist],
  );

  const handleChangeTheme = useCallback(
    (themeMode: ThemeMode) => {
      persist((prev) => ({ ...prev, themeMode }));
    },
    [persist],
  );

  const handleChangeVideoMutedDefault = useCallback(
    (videoMutedDefault: boolean) => {
      persist((prev) => ({ ...prev, videoMutedDefault }));
    },
    [persist],
  );

  if (!hydrated) {
    return (
      <View style={[styles.boot, { backgroundColor: palette.bg }]}>
        <BrandMark size={48} palette={palette} variant="subtle" />
      </View>
    );
  }

  const activeServer =
    config.servers.find((s) => s.id === config.activeServerId) ??
    config.servers[0] ??
    null;

  return (
    <View style={[styles.root, { backgroundColor: palette.bg }]}>
      <StatusBar style={palette.isDark ? 'light' : 'dark'} />
      {activeServer ? (
        <FeedScreen
          server={activeServer}
          config={config}
          palette={palette}
          onSelectServer={handleSelectServer}
          onAddServer={handleAddServer}
          onUpdateServer={handleUpdateServer}
          onDeleteServer={handleDeleteServer}
          onChangeTheme={handleChangeTheme}
          onChangeVideoMutedDefault={handleChangeVideoMutedDefault}
        />
      ) : (
        <OnboardingScreen
          palette={palette}
          themeMode={config.themeMode}
          onChangeTheme={handleChangeTheme}
          onConnect={handleAddServer}
        />
      )}
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <MainApp />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  boot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
