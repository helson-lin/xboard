import { useEffect, useState } from 'react';
import { Alert, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';

import { testDualConnection } from '../api';
import {
  CONTROL_HEIGHT,
  MONO_FONT,
  RADIUS,
  SPACE,
  TYPE,
} from '../design/tokens';
import type { Palette } from '../theme';
import type {
  ActiveRouteKind,
  AppConfig,
  ConnectionTestResult,
  ServerProfile,
  ThemeMode,
} from '../types';
import { BrandMark } from './BrandMark';
import { ServerForm } from './ServerForm';
import {
  BottomGlassScrim,
  Button,
  Divider,
  Icon,
  IconButton,
  ScalePressable,
  SectionHeader,
  SegmentedControl,
  ToggleSwitch,
} from './ui';

const THEME_OPTIONS: { value: ThemeMode; label: string }[] = [
  { value: 'system', label: '跟随系统' },
  { value: 'light', label: '浅色' },
  { value: 'dark', label: '深色' },
];

export function ProfileTab({
  palette,
  topInset,
  config,
  activeServer,
  activeRoute = 'lan',
  initialEditServerId,
  onClearInitialEdit,
  onSelectServer,
  onAddServer,
  onUpdateServer,
  onDeleteServer,
  onChangeTheme,
  onChangeVideoMutedDefault,
  bottomClearance = 84,
}: {
  palette: Palette;
  topInset: number;
  config: AppConfig;
  activeServer: ServerProfile;
  activeRoute?: ActiveRouteKind;
  initialEditServerId?: string | null;
  onClearInitialEdit?: () => void;
  onSelectServer: (id: string) => void;
  onAddServer: (data: {
    name: string;
    baseUrl: string;
    remoteUrl?: string;
    apiToken?: string;
  }) => void;
  onUpdateServer: (
    id: string,
    data: {
      name: string;
      baseUrl: string;
      remoteUrl?: string;
      apiToken?: string;
    },
  ) => void;
  onDeleteServer: (id: string) => void;
  onChangeTheme: (mode: ThemeMode) => void;
  onChangeVideoMutedDefault: (muted: boolean) => void;
  bottomClearance?: number;
}) {
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null);

  useEffect(() => {
    if (initialEditServerId) {
      setAdding(false);
      setEditingId(initialEditServerId);
      onClearInitialEdit?.();
    }
  }, [initialEditServerId, onClearInitialEdit]);

  useEffect(() => {
    setTestResult(null);
  }, [
    activeServer.id,
    activeServer.baseUrl,
    activeServer.remoteUrl,
    activeServer.apiToken,
  ]);

  const editingServer: ServerProfile | undefined = editingId
    ? config.servers.find((s) => s.id === editingId)
    : undefined;

  const handleQuickTest = async () => {
    setTesting(true);
    try {
      const res = await testDualConnection(
        activeServer.baseUrl,
        activeServer.remoteUrl,
        activeServer.apiToken,
      );
      setTestResult(res);
    } finally {
      setTesting(false);
    }
  };

  const confirmDeleteServer = (srv: ServerProfile) => {
    if (Platform.OS === 'web') {
      if (
        typeof window === 'undefined' ||
        window.confirm(`确定删除服务器「${srv.name}」吗？本地保存的地址与 Token 将被移除。`)
      ) {
        onDeleteServer(srv.id);
      }
      return;
    }
    Alert.alert(
      '删除服务器',
      `将移除本地保存的「${srv.name}」地址与 API Token，确认删除？`,
      [
        { text: '取消', style: 'cancel' },
        {
          text: '删除',
          style: 'destructive',
          onPress: () => onDeleteServer(srv.id),
        },
      ],
    );
  };

  return (
    <View style={[styles.root, { backgroundColor: palette.bg }]}>
      {/* Profile Top Utility Bar */}
      <View
        style={[
          styles.topBar,
          { paddingTop: topInset, backgroundColor: palette.glassBg },
        ]}
      >
        <View style={styles.topBarInner}>
          {adding || editingServer ? (
            <ScalePressable
              pressScale={0.95}
              haptic="selection"
              onPress={() => {
                setAdding(false);
                setEditingId(null);
              }}
              contentStyle={styles.backBtn}
            >
              <Icon name="chevron-left" size={20} color={palette.text} />
              <Text style={[TYPE.headline, { color: palette.text }]}>
                {adding ? '添加服务器' : '编辑服务器'}
              </Text>
            </ScalePressable>
          ) : (
            <Text style={[TYPE.caption, { color: palette.subtle }]}>
              <Text style={MONO_FONT}>{config.servers.length}</Text> 台服务器
            </Text>
          )}

          {!adding && !editingServer && config.servers.length > 1 ? (
            <View style={styles.utilityIcons}>
              <IconButton
                icon="plus-circle"
                iconSize={22}
                palette={palette}
                accessibilityLabel="添加服务器"
                onPress={() => setAdding(true)}
              />
            </View>
          ) : null}
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.body,
          { paddingBottom: Math.max(SPACE.xxxl, bottomClearance + SPACE.lg) },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        {adding ? (
          <View style={styles.formWrap}>
            <ServerForm
              palette={palette}
              submitLabel="添加并切换"
              onSubmit={(data) => {
                onAddServer(data);
                setAdding(false);
              }}
              onCancel={() => setAdding(false)}
            />
          </View>
        ) : editingServer ? (
          <View style={styles.formWrap}>
            <ServerForm
              palette={palette}
              initial={editingServer}
              submitLabel="保存修改"
              onSubmit={(data) => {
                onUpdateServer(editingServer.id, data);
                setEditingId(null);
              }}
              onCancel={() => setEditingId(null)}
            />
          </View>
        ) : (
          <>
            {/* Asymmetric Profile Block */}
            <View style={styles.profileBlock}>
              <View style={styles.profileTop}>
                <View style={styles.profileIdentity}>
                  <Text
                    numberOfLines={1}
                    style={[TYPE.title, { color: palette.text }]}
                  >
                    {activeServer.name}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[TYPE.caption, MONO_FONT, styles.serverUrlText, { color: palette.muted }]}
                  >
                    {activeServer.baseUrl}
                  </Text>
                  {activeServer.remoteUrl ? (
                    <Text
                      numberOfLines={1}
                      style={[TYPE.micro, MONO_FONT, { color: palette.subtle }]}
                    >
                      穿透 · {activeServer.remoteUrl}
                    </Text>
                  ) : null}
                  <View style={styles.statusRow}>
                    <View
                      style={[
                        styles.statusPill,
                        {
                          backgroundColor: activeServer.apiToken
                            ? palette.successSoft
                            : palette.surface,
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.statusDot,
                          {
                            backgroundColor: activeServer.apiToken
                              ? palette.success
                              : palette.subtle,
                          },
                        ]}
                      />
                      <Text
                        style={[
                          TYPE.caption,
                          styles.statusPillText,
                          {
                            color: activeServer.apiToken
                              ? palette.success
                              : palette.muted,
                          },
                        ]}
                      >
                        {activeServer.apiToken ? 'Token 已连接' : '只读模式'}
                      </Text>
                    </View>
                    {activeServer.remoteUrl ? (
                      <View
                        style={[
                          styles.statusPill,
                          { backgroundColor: palette.surface },
                        ]}
                      >
                        <Text
                          style={[
                            TYPE.caption,
                            styles.statusPillText,
                            {
                              color:
                                activeRoute === 'remote'
                                  ? palette.info
                                  : palette.muted,
                            },
                          ]}
                        >
                          {activeRoute === 'remote' ? '当前走穿透' : '当前走局域网'}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </View>

                <BrandMark size={56} palette={palette} circle variant="subtle" />
              </View>

              {testResult ? (
                <View
                  style={[
                    styles.testBox,
                    {
                      backgroundColor:
                        !testResult.ok || testResult.tokenStatus === 'invalid'
                          ? palette.dangerSoft
                          : palette.successSoft,
                    },
                  ]}
                >
                  <Icon
                    name={
                      !testResult.ok || testResult.tokenStatus === 'invalid'
                        ? 'alert-circle'
                        : 'check-circle'
                    }
                    size={15}
                    color={
                      !testResult.ok || testResult.tokenStatus === 'invalid'
                        ? palette.danger
                        : palette.success
                    }
                  />
                  <Text
                    style={[
                      TYPE.caption,
                      styles.testText,
                      {
                        color:
                          !testResult.ok || testResult.tokenStatus === 'invalid'
                            ? palette.danger
                            : palette.success,
                      },
                    ]}
                  >
                    {testResult.message}
                  </Text>
                </View>
              ) : null}

              {/* Twin Equal-Width Secondary Pill Buttons */}
              <View style={styles.twinButtons}>
                <Button
                  label="测试连接"
                  accessibilityLabel="测试连接"
                  palette={palette}
                  variant="secondary"
                  size="md"
                  flex
                  loading={testing}
                  onPress={() => void handleQuickTest()}
                />
                <Button
                  label="编辑服务器"
                  accessibilityLabel="编辑服务器"
                  palette={palette}
                  variant="secondary"
                  size="md"
                  flex
                  onPress={() => setEditingId(activeServer.id)}
                />
              </View>
            </View>

            {/* Grouped Sections (Apple Inset Grouped) */}
            <View style={styles.groupsStack}>
              {/* Group 1: Saved Servers (omit redundant heading when only 1 server exists — P2-4) */}
              <View style={styles.groupSection}>
                {config.servers.length > 1 ? (
                  <SectionHeader title="已保存服务器" palette={palette} />
                ) : null}
                <View
                  style={[
                    styles.groupCard,
                    { backgroundColor: palette.groupSurface },
                  ]}
                >
                  {config.servers.length > 1
                    ? config.servers.map((srv) => {
                        const active = srv.id === config.activeServerId;
                        return (
                          <View key={srv.id}>
                            <ScalePressable
                              pressScale={0.985}
                              haptic="selection"
                              onPress={() => onSelectServer(srv.id)}
                              contentStyle={styles.serverRow}
                            >
                              <Icon
                                name={
                                  active ? 'check-circle' : 'circle-outline'
                                }
                                size={19}
                                color={
                                  active ? palette.text : palette.tabInactive
                                }
                              />
                              <View style={styles.serverInfo}>
                                <Text
                                  numberOfLines={1}
                                  style={[TYPE.callout, { color: palette.text }]}
                                >
                                  {srv.name}
                                </Text>
                                <Text
                                  numberOfLines={1}
                                  style={[
                                    TYPE.caption,
                                    MONO_FONT,
                                    { color: palette.subtle },
                                  ]}
                                >
                                  {srv.baseUrl}
                                </Text>
                              </View>
                              <View style={styles.serverActions}>
                                <IconButton
                                  icon="edit"
                                  iconSize={17}
                                  size={32}
                                  color={palette.muted}
                                  palette={palette}
                                  accessibilityLabel={`编辑 ${srv.name}`}
                                  onPress={() => setEditingId(srv.id)}
                                />
                                <IconButton
                                  icon="trash"
                                  iconSize={17}
                                  size={32}
                                  color={palette.muted}
                                  palette={palette}
                                  accessibilityLabel={`删除 ${srv.name}`}
                                  onPress={() => confirmDeleteServer(srv)}
                                />
                              </View>
                            </ScalePressable>
                            <Divider
                              palette={palette}
                              variant="subtle"
                              inset="leadingIcon"
                            />
                          </View>
                        );
                      })
                    : null}
                  <ScalePressable
                    pressScale={0.985}
                    haptic="selection"
                    onPress={() => setAdding(true)}
                    accessibilityRole="button"
                    accessibilityLabel="添加另一台服务器"
                    contentStyle={styles.addServerRow}
                  >
                    <Icon
                      name="plus-circle"
                      size={19}
                      color={palette.muted}
                    />
                    <Text
                      style={[
                        TYPE.callout,
                        styles.addServerText,
                        { color: palette.text },
                      ]}
                    >
                      添加另一台服务器
                    </Text>
                    <Icon
                      name="chevron-right"
                      size={16}
                      color={palette.subtle}
                    />
                  </ScalePressable>
                </View>
              </View>

              {/* Group 2: Appearance */}
              <View style={styles.groupSection}>
                <SectionHeader title="外观主题" palette={palette} />
                <SegmentedControl
                  options={THEME_OPTIONS}
                  value={config.themeMode}
                  onChange={onChangeTheme}
                  palette={palette}
                  size="md"
                  accessibilityLabelPrefix="主题"
                />
              </View>

              {/* Group 3: Playback */}
              <View
                style={[
                  styles.groupCard,
                  styles.toggleRow,
                  { backgroundColor: palette.groupSurface },
                ]}
              >
                <View style={styles.toggleInfo}>
                  <Text style={[TYPE.callout, { color: palette.text }]}>
                    刷视频默认静音
                  </Text>
                  <Text style={[TYPE.caption, { color: palette.subtle }]}>
                    点击视频右下角可随时开启声音
                  </Text>
                </View>
                <ToggleSwitch
                  value={config.videoMutedDefault}
                  onValueChange={onChangeVideoMutedDefault}
                  palette={palette}
                  accessibilityLabel="刷视频默认静音"
                />
              </View>
            </View>

            <Text
              style={[
                TYPE.micro,
                MONO_FONT,
                styles.version,
                { color: palette.subtle },
              ]}
            >
              XBoard Mobile v1.0.0
            </Text>
          </>
        )}
      </ScrollView>

      <BottomGlassScrim palette={palette} height={bottomClearance + 14} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  topBar: {
    zIndex: 10,
  },
  topBarInner: {
    height: CONTROL_HEIGHT.header,
    paddingHorizontal: SPACE.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    marginLeft: -4,
  },
  utilityIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.xxs,
  },
  body: {
    flexGrow: 1,
  },
  formWrap: {
    padding: SPACE.lg,
  },
  profileBlock: {
    paddingHorizontal: SPACE.lg,
    paddingTop: 10,
    paddingBottom: 18,
    gap: 14,
  },
  profileTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 14,
  },
  profileIdentity: {
    flex: 1,
    gap: SPACE.xxs,
    minWidth: 0,
  },
  serverUrlText: {
    fontWeight: '400',
  },
  statusRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    marginTop: SPACE.xxs,
  },
  statusPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: RADIUS.full,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusPillText: {
    fontWeight: '600',
  },
  testBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: SPACE.md,
    paddingVertical: 9,
    borderRadius: RADIUS.md,
  },
  testText: {
    flex: 1,
  },
  twinButtons: {
    flexDirection: 'row',
    gap: 10,
  },
  groupsStack: {
    paddingHorizontal: SPACE.lg,
    paddingTop: SPACE.xs,
    gap: SPACE.xl,
  },
  groupSection: {
    gap: SPACE.sm,
  },
  groupCard: {
    borderRadius: RADIUS.xl,
    overflow: 'hidden',
  },
  serverRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: SPACE.lg,
    paddingVertical: SPACE.md,
  },
  serverInfo: {
    flex: 1,
    gap: 2,
    minWidth: 0,
  },
  serverActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  addServerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: SPACE.lg,
    paddingVertical: 14,
  },
  addServerText: {
    flex: 1,
    fontWeight: '500',
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.md,
    paddingHorizontal: SPACE.lg,
    paddingVertical: 14,
  },
  toggleInfo: {
    flex: 1,
    gap: 2,
  },
  version: {
    textAlign: 'center',
    marginTop: 'auto',
    paddingTop: 28,
    letterSpacing: 0.3,
  },
});
