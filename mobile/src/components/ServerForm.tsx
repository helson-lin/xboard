import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';

import {
  extractHostLabel,
  normalizeBaseUrl,
  testDualConnection,
} from '../api';
import { MONO_FONT, RADIUS, SPACE, TYPE } from '../design/tokens';
import { type ParsedPairing, parsePairingPayload } from '../pairing';
import type { Palette } from '../theme';
import type { ConnectionTestResult, ServerProfile } from '../types';
import { QrScannerModal } from './QrScannerModal';
import { Button, Chip, Icon, IconButton, TextField } from './ui';

const EXAMPLES = [
  'http://192.168.1.10:8765',
  'http://nas.local:8765',
];

export function ServerForm({
  palette,
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  palette: Palette;
  initial?: Partial<ServerProfile>;
  submitLabel: string;
  onSubmit: (data: {
    name: string;
    baseUrl: string;
    remoteUrl?: string;
    apiToken?: string;
  }) => void;
  onCancel?: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [baseUrl, setBaseUrl] = useState(initial?.baseUrl ?? '');
  const [remoteUrl, setRemoteUrl] = useState(initial?.remoteUrl ?? '');
  const [apiToken, setApiToken] = useState(initial?.apiToken ?? '');
  const [showToken, setShowToken] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null);
  const [pairNotice, setPairNotice] = useState<string | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const applyParsedPairing = (parsed: ParsedPairing, viaQr = false) => {
    setBaseUrl(parsed.baseUrl);
    setRemoteUrl(parsed.remoteUrl ?? '');
    if (parsed.name) setName(parsed.name);
    if (parsed.apiToken) setApiToken(parsed.apiToken);
    setError(null);
    setTestResult(null);
    const prefix = viaQr ? '扫码成功' : '已导入配对配置';
    setPairNotice(
      parsed.remoteUrl
        ? `${prefix}（含局域网 + 外网穿透双线路）`
        : prefix,
    );
  };

  const handleImportPairing = async () => {
    setError(null);
    setPairNotice(null);
    const clip = (await Clipboard.getStringAsync()).trim();
    if (!clip) {
      setError('剪贴板为空，请先在 Web 设置页复制配对链接');
      return;
    }
    const parsed = parsePairingPayload(clip);
    if (!parsed) {
      setError('剪贴板中未识别到 xboard://connect 配对链接');
      return;
    }
    applyParsedPairing(parsed, false);
  };

  const handleTest = async () => {
    setError(null);
    setTesting(true);
    try {
      const res = await testDualConnection(baseUrl, remoteUrl, apiToken);
      setTestResult(res);
    } finally {
      setTesting(false);
    }
  };

  const handleSave = () => {
    const normalized = normalizeBaseUrl(baseUrl);
    if (!normalized) {
      setError('请输入 XBoard 后端服务地址');
      return;
    }
    try {
      const parsed = new URL(normalized);
      if (!parsed.host) throw new Error('invalid');
    } catch {
      setError('地址格式不正确，例如 http://192.168.1.10:8765');
      return;
    }
    let normalizedRemote: string | undefined;
    if (remoteUrl.trim()) {
      const candidate = normalizeBaseUrl(remoteUrl);
      try {
        const parsedRemote = new URL(candidate);
        if (!parsedRemote.host) throw new Error('invalid');
        if (candidate !== normalized) normalizedRemote = candidate;
      } catch {
        setError('外网穿透地址格式不正确，例如 https://xxx.trycloudflare.com');
        return;
      }
    }
    setError(null);
    const trimmedName = name.trim() || extractHostLabel(normalized);
    const trimmedToken = apiToken.trim();
    onSubmit({
      name: trimmedName,
      baseUrl: normalized,
      remoteUrl: normalizedRemote,
      apiToken: trimmedToken || undefined,
    });
  };

  const statusTone = testResult
    ? !testResult.ok || testResult.tokenStatus === 'invalid'
      ? {
          bg: palette.dangerSoft,
          fg: palette.danger,
          icon: 'alert-circle' as const,
        }
      : {
          bg: palette.successSoft,
          fg: palette.success,
          icon: 'check-circle' as const,
        }
    : null;

  return (
    <View style={styles.root}>
      <View style={styles.pairRow}>
        <Button
          label="扫码配对"
          icon="scan-qr"
          accessibilityLabel="扫码配对"
          palette={palette}
          variant="secondary"
          size="md"
          flex
          onPress={() => setScannerOpen(true)}
        />
        <Button
          label="粘贴配对链接"
          icon="clipboard"
          accessibilityLabel="粘贴配对链接"
          palette={palette}
          variant="secondary"
          size="md"
          flex
          onPress={() => void handleImportPairing()}
        />
      </View>

      <QrScannerModal
        visible={scannerOpen}
        palette={palette}
        onClose={() => setScannerOpen(false)}
        onParsed={(parsed) => applyParsedPairing(parsed, true)}
        onPasteFallback={() => {
          setScannerOpen(false);
          void handleImportPairing();
        }}
      />

      {pairNotice ? (
        <View style={[styles.feedback, { backgroundColor: palette.successSoft }]}>
          <Icon name="check-circle" size={15} color={palette.success} />
          <Text
            style={[TYPE.caption, styles.feedbackText, { color: palette.success }]}
          >
            {pairNotice}
          </Text>
        </View>
      ) : null}

      <View style={styles.field}>
        <TextField
          palette={palette}
          label="服务器地址"
          hint="局域网优先"
          error={Boolean(error)}
          value={baseUrl}
          onChangeText={(v) => {
            setBaseUrl(v);
            setError(null);
            setTestResult(null);
          }}
          placeholder="http://192.168.1.10:8765"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          returnKeyType="done"
          style={MONO_FONT}
          accessibilityLabel="服务器地址"
        />
        <View style={styles.examples}>
          {EXAMPLES.map((ex) => (
            <Chip
              key={ex}
              label={ex}
              size="sm"
              tone="muted"
              mono
              palette={palette}
              onPress={() => {
                setBaseUrl(ex);
                setError(null);
                setTestResult(null);
              }}
            />
          ))}
        </View>
      </View>

      <TextField
        palette={palette}
        label="外网穿透地址（可选）"
        hint="局域网不通时自动切换"
        value={remoteUrl}
        onChangeText={(v) => {
          setRemoteUrl(v);
          setError(null);
          setTestResult(null);
        }}
        placeholder="https://xxx.trycloudflare.com"
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        returnKeyType="done"
        style={remoteUrl ? MONO_FONT : undefined}
        accessibilityLabel="外网穿透地址"
      />

      <TextField
        palette={palette}
        label="名称（可选）"
        value={name}
        onChangeText={setName}
        placeholder="例如：家里 NAS / Tailscale"
        autoCapitalize="none"
        accessibilityLabel="服务器名称"
      />

      <TextField
        palette={palette}
        label="API Token（可选）"
        hint="用于一键入库 X 链接"
        value={apiToken}
        onChangeText={(v) => {
          setApiToken(v);
          setTestResult(null);
        }}
        placeholder="留空则为只读浏览模式"
        autoCapitalize="none"
        autoCorrect={false}
        secureTextEntry={!showToken}
        style={apiToken ? MONO_FONT : undefined}
        accessibilityLabel="API Token"
        trailing={
          <IconButton
            icon={showToken ? 'eye-off' : 'eye'}
            iconSize={18}
            size={30}
            color={palette.muted}
            palette={palette}
            accessibilityLabel={showToken ? '隐藏 Token' : '显示 Token'}
            onPress={() => setShowToken((v) => !v)}
          />
        }
      />

      {error ? (
        <View style={[styles.feedback, { backgroundColor: palette.dangerSoft }]}>
          <Icon name="alert-circle" size={16} color={palette.danger} />
          <Text style={[TYPE.caption, styles.feedbackText, { color: palette.danger }]}>
            {error}
          </Text>
        </View>
      ) : null}

      {testResult && statusTone ? (
        <View style={[styles.feedback, { backgroundColor: statusTone.bg }]}>
          <Icon name={statusTone.icon} size={16} color={statusTone.fg} />
          <Text style={[TYPE.caption, styles.feedbackText, { color: statusTone.fg }]}>
            {testResult.message}
          </Text>
        </View>
      ) : null}

      <View style={styles.actions}>
        <Button
          label={testing ? '测试中…' : '测试连接'}
          icon="activity"
          accessibilityLabel="测试连接"
          palette={palette}
          variant="secondary"
          size="lg"
          loading={testing}
          onPress={() => void handleTest()}
          style={styles.testBtn}
        />
        <Button
          label={submitLabel}
          accessibilityLabel={submitLabel}
          palette={palette}
          variant="primary"
          size="lg"
          flex
          onPress={handleSave}
        />
      </View>

      {onCancel ? (
        <Button
          label="取消"
          palette={palette}
          variant="ghost"
          size="md"
          onPress={onCancel}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: 14,
  },
  pairRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  field: {
    gap: SPACE.xs,
  },
  examples: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACE.xs,
    marginTop: 2,
  },
  feedback: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.sm,
    paddingHorizontal: SPACE.md,
    paddingVertical: 10,
    borderRadius: RADIUS.lg,
  },
  feedbackText: {
    flex: 1,
    lineHeight: 18,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: SPACE.xxs,
  },
  testBtn: {
    minWidth: 122,
  },
});
