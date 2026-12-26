import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Linking,
  Modal,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  type BarcodeScanningResult,
  CameraView,
  useCameraPermissions,
} from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RADIUS, SPACE, TYPE } from '../design/tokens';
import { type ParsedPairing, parsePairingPayload } from '../pairing';
import type { Palette } from '../theme';
import { Button, Icon, ScalePressable } from './ui';

const RETICLE_SIZE = 240;

/**
 * Fullscreen Apple-minimalist QR code scanner modal for pairing with XBoard Web
 * Settings (`xboard://connect?...`). Gracefully falls back to clipboard import on Web.
 */
export function QrScannerModal({
  visible,
  palette,
  onClose,
  onParsed,
  onPasteFallback,
}: {
  visible: boolean;
  palette: Palette;
  onClose: () => void;
  onParsed: (parsed: ParsedPairing) => void;
  onPasteFallback: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const [scanError, setScanError] = useState<string | null>(null);
  const lockedRef = useRef(false);
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!visible) {
      lockedRef.current = false;
      setScanError(null);
      if (resetTimerRef.current) {
        clearTimeout(resetTimerRef.current);
        resetTimerRef.current = null;
      }
      return;
    }
    if (Platform.OS !== 'web' && permission && !permission.granted && permission.canAskAgain) {
      void requestPermission();
    }
  }, [visible, permission, requestPermission]);

  useEffect(() => {
    return () => {
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
    };
  }, []);

  const handleBarcodeScanned = useCallback(
    (result: BarcodeScanningResult) => {
      if (lockedRef.current) return;
      const raw = result?.data?.trim();
      if (!raw) return;

      const parsed = parsePairingPayload(raw);
      if (parsed) {
        lockedRef.current = true;
        setScanError(null);
        if (Platform.OS !== 'web') {
          void Haptics.notificationAsync(
            Haptics.NotificationFeedbackType.Success,
          ).catch(() => {});
        }
        onParsed(parsed);
        onClose();
        return;
      }

      lockedRef.current = true;
      setScanError('非 XBoard 配对二维码，请扫描 Web 设置页的配对码');
      if (Platform.OS !== 'web') {
        void Haptics.notificationAsync(
          Haptics.NotificationFeedbackType.Warning,
        ).catch(() => {});
      }
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
      resetTimerRef.current = setTimeout(() => {
        lockedRef.current = false;
        setScanError(null);
      }, 1800);
    },
    [onClose, onParsed],
  );

  if (!visible) return null;

  const isWeb = Platform.OS === 'web';
  const granted = !isWeb && Boolean(permission?.granted);
  const canAsk = !isWeb && (permission ? permission.canAskAgain : true);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.root}>
        {/* Top floating header */}
        <View
          style={[
            styles.topBar,
            { paddingTop: Math.max(SPACE.lg, insets.top + SPACE.sm) },
          ]}
        >
          <View style={styles.topTitlePill}>
            <Icon name="scan-qr" size={15} color="#FFFFFF" />
            <Text style={[TYPE.callout, styles.whiteText]}>扫码配对</Text>
          </View>
          <ScalePressable
            pressScale={0.9}
            haptic="selection"
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="关闭扫码"
            contentStyle={styles.closeBtn}
          >
            <Icon name="close" size={18} color="#FFFFFF" />
          </ScalePressable>
        </View>

        {granted ? (
          <View style={styles.cameraWrap}>
            <CameraView
              style={styles.camera}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={handleBarcodeScanned}
            />

            {/* Optical framing overlay */}
            <View pointerEvents="none" style={styles.overlay}>
              <View style={styles.maskTop} />
              <View style={styles.maskMiddle}>
                <View style={styles.maskSide} />
                <View style={styles.reticle}>
                  <View style={[styles.corner, styles.cornerTL]} />
                  <View style={[styles.corner, styles.cornerTR]} />
                  <View style={[styles.corner, styles.cornerBL]} />
                  <View style={[styles.corner, styles.cornerBR]} />
                </View>
                <View style={styles.maskSide} />
              </View>
              <View style={styles.maskBottom}>
                <View
                  style={[
                    styles.hintPill,
                    scanError && styles.hintPillError,
                  ]}
                >
                  <Text style={[TYPE.caption, styles.hintText]}>
                    {scanError ?? '对准 Web 管理台「设置」中的移动端配对二维码'}
                  </Text>
                </View>
              </View>
            </View>
          </View>
        ) : (
          <View style={styles.fallbackWrap}>
            <View style={styles.fallbackIcon}>
              <Icon name="scan-qr" size={30} color="#FFFFFF" strokeWidth={1.6} />
            </View>
            <Text style={[TYPE.headline, styles.whiteText, styles.centerText]}>
              {isWeb ? '请在手机 App 中使用扫码' : '需要相机权限以扫描二维码'}
            </Text>
            <Text style={[TYPE.subhead, styles.mutedWhite, styles.centerText]}>
              {isWeb
                ? '浏览器预览暂不调用摄像头，你可以直接粘贴 Web 设置页复制的配对链接。'
                : canAsk
                  ? '仅用于识别 XBoard 配对二维码，不会保存任何图像。'
                  : '相机权限已被关闭，请在系统设置中开启权限，或改用粘贴配对链接。'}
            </Text>

            <View style={styles.fallbackActions}>
              {!isWeb && canAsk ? (
                <Button
                  label="允许使用相机"
                  palette={palette}
                  variant="primary"
                  size="lg"
                  fullWidth
                  onPress={() => void requestPermission()}
                />
              ) : !isWeb ? (
                <Button
                  label="前往系统设置"
                  palette={palette}
                  variant="primary"
                  size="lg"
                  fullWidth
                  onPress={() => void Linking.openSettings()}
                />
              ) : null}

              <ScalePressable
                pressScale={0.96}
                haptic="selection"
                onPress={onPasteFallback}
                contentStyle={styles.pasteFallbackBtn}
              >
                <Icon name="clipboard" size={16} color="#FFFFFF" />
                <Text style={[TYPE.callout, styles.whiteText]}>
                  改用粘贴配对链接
                </Text>
              </ScalePressable>
            </View>
          </View>
        )}
      </View>
    </Modal>
  );
}

const CORNER_LEN = 24;
const CORNER_W = 3;

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#08080A',
  },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 20,
    paddingHorizontal: SPACE.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  topTitlePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: SPACE.md,
    height: 36,
    borderRadius: RADIUS.full,
    backgroundColor: 'rgba(20, 20, 24, 0.72)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.22)',
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(20, 20, 24, 0.72)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraWrap: {
    flex: 1,
    position: 'relative',
  },
  camera: {
    flex: 1,
  },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  maskTop: {
    flex: 1,
    backgroundColor: 'rgba(8, 8, 10, 0.56)',
  },
  maskMiddle: {
    height: RETICLE_SIZE,
    flexDirection: 'row',
  },
  maskSide: {
    flex: 1,
    backgroundColor: 'rgba(8, 8, 10, 0.56)',
  },
  reticle: {
    width: RETICLE_SIZE,
    height: RETICLE_SIZE,
    position: 'relative',
  },
  corner: {
    position: 'absolute',
    width: CORNER_LEN,
    height: CORNER_LEN,
    borderColor: '#FFFFFF',
  },
  cornerTL: {
    top: 0,
    left: 0,
    borderTopWidth: CORNER_W,
    borderLeftWidth: CORNER_W,
    borderTopLeftRadius: 12,
  },
  cornerTR: {
    top: 0,
    right: 0,
    borderTopWidth: CORNER_W,
    borderRightWidth: CORNER_W,
    borderTopRightRadius: 12,
  },
  cornerBL: {
    bottom: 0,
    left: 0,
    borderBottomWidth: CORNER_W,
    borderLeftWidth: CORNER_W,
    borderBottomLeftRadius: 12,
  },
  cornerBR: {
    bottom: 0,
    right: 0,
    borderBottomWidth: CORNER_W,
    borderRightWidth: CORNER_W,
    borderBottomRightRadius: 12,
  },
  maskBottom: {
    flex: 1.25,
    backgroundColor: 'rgba(8, 8, 10, 0.56)',
    alignItems: 'center',
    paddingTop: SPACE.xxl,
    paddingHorizontal: SPACE.xl,
  },
  hintPill: {
    paddingHorizontal: SPACE.lg,
    paddingVertical: 10,
    borderRadius: RADIUS.full,
    backgroundColor: 'rgba(24, 24, 28, 0.78)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  hintPillError: {
    backgroundColor: 'rgba(220, 38, 38, 0.85)',
    borderColor: 'rgba(255, 255, 255, 0.25)',
  },
  hintText: {
    color: '#FFFFFF',
    textAlign: 'center',
  },
  fallbackWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACE.xxl,
    gap: SPACE.md,
  },
  fallbackIcon: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACE.xs,
  },
  whiteText: {
    color: '#FFFFFF',
  },
  mutedWhite: {
    color: 'rgba(255, 255, 255, 0.68)',
    lineHeight: 20,
  },
  centerText: {
    textAlign: 'center',
  },
  fallbackActions: {
    width: '100%',
    maxWidth: 300,
    gap: SPACE.sm,
    marginTop: SPACE.md,
  },
  pasteFallbackBtn: {
    height: 44,
    borderRadius: RADIUS.full,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACE.sm,
  },
});
