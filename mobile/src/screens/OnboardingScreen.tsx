import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BrandMark } from '../components/BrandMark';
import { ServerForm } from '../components/ServerForm';
import { Button } from '../components/ui';
import { SPACE, TYPE } from '../design/tokens';
import type { Palette } from '../theme';
import type { ThemeMode } from '../types';

const THEME_CYCLE: Record<ThemeMode, ThemeMode> = {
  system: 'light',
  light: 'dark',
  dark: 'system',
};

const THEME_LABEL: Record<ThemeMode, string> = {
  system: '跟随系统',
  light: '浅色',
  dark: '深色',
};

export function OnboardingScreen({
  palette,
  themeMode,
  onChangeTheme,
  onConnect,
}: {
  palette: Palette;
  themeMode: ThemeMode;
  onChangeTheme: (next: ThemeMode) => void;
  onConnect: (data: {
    name: string;
    baseUrl: string;
    remoteUrl?: string;
    apiToken?: string;
  }) => void;
}) {
  const iconName =
    themeMode === 'dark'
      ? 'moon'
      : themeMode === 'light'
        ? 'sun'
        : 'contrast';

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.bg }]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <View style={styles.topRow}>
          <Button
            label={THEME_LABEL[themeMode]}
            icon={iconName}
            accessibilityLabel="切换外观主题"
            palette={palette}
            variant="secondary"
            size="sm"
            onPress={() => onChangeTheme(THEME_CYCLE[themeMode])}
          />
        </View>

        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.hero}>
            <BrandMark size={44} palette={palette} variant="solid" />
            <Text style={[TYPE.titleLg, { color: palette.text }]}>
              XBoard 移动端
            </Text>
            <Text style={[TYPE.body, { color: palette.muted }]}>
              连接自托管 XBoard 服务，像刷短视频一样浏览设计灵感。支持局域网、Tailscale 与 HTTPS。
            </Text>
          </View>

          <View style={styles.formWrap}>
            <ServerForm
              palette={palette}
              submitLabel="保存并进入"
              onSubmit={onConnect}
            />
          </View>

          <Text style={[TYPE.caption, styles.footnote, { color: palette.subtle }]}>
            {'配置仅保存在本机。留空 API Token 将以只读模式进入，\n可随时在「设置」管理多台服务器。'}
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  topRow: {
    height: 52,
    paddingHorizontal: SPACE.xl,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: SPACE.xl,
    paddingTop: SPACE.xxxl,
    paddingBottom: SPACE.xxxl,
    gap: SPACE.xl,
    maxWidth: 420,
    width: '100%',
    alignSelf: 'center',
  },
  hero: {
    gap: SPACE.md,
  },
  formWrap: {
    paddingTop: SPACE.xs,
  },
  footnote: {
    lineHeight: 18,
    textAlign: 'center',
    paddingHorizontal: SPACE.sm,
    marginTop: SPACE.sm,
  },
});
