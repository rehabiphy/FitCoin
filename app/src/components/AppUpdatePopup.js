import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { backdropIn, popupIn } from './motion';
import GradientView from './GradientFill';
import GradientButton from './GradientButton';
import Icon from './Icon';
import { useAppVersion } from '../context/AppVersionContext';
import { colors, gradients, radius, type } from '../theme';

/**
 * Shown on app open when the admin-configured Android version is higher than the
 * installed build. Mandatory updates cannot be dismissed; optional ones offer
 * "Remind me later" right below "Update now".
 */
export default function AppUpdatePopup() {
  const { visible, mandatory, updateInfo, currentVersion, dismiss, openPlayStore } = useAppVersion();

  if (!visible || !updateInfo?.latest) {
    return null;
  }

  const latest = updateInfo.latest;
  const heroColors = mandatory ? [colors.orange, colors.pink] : gradients.primary;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={mandatory ? () => {} : dismiss}>
      <Animated.View entering={backdropIn} style={styles.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={mandatory ? undefined : dismiss}
          accessibilityLabel={mandatory ? undefined : 'Close'}
        />
        <Animated.View entering={popupIn} style={styles.card}>
          <GradientView colors={heroColors} style={styles.hero}>
            <View style={styles.glow} />
            {!mandatory ? (
              <Pressable onPress={dismiss} hitSlop={12} style={styles.close} accessibilityLabel="Close">
                <Icon name="X" size={18} color="#fff" />
              </Pressable>
            ) : null}
            <View style={styles.iconWrap}>
              <Icon name={mandatory ? 'ShieldAlert' : 'Sparkles'} size={34} color="#fff" />
            </View>
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{mandatory ? 'UPDATE REQUIRED' : 'NEW UPDATE'}</Text>
            </View>
            <Text style={styles.title}>{mandatory ? 'Time to Update axyio' : 'A New Version is Ready'}</Text>
          </GradientView>

          <View style={styles.body}>
            <Text style={[type.body, styles.center]}>
              {mandatory
                ? `Please update axyio to v${latest.versionName} on Google Play to continue using the app.`
                : `axyio v${latest.versionName} is now available on Google Play with the latest updates and improvements.`}
            </Text>

            <View style={styles.versionPill}>
              {currentVersion?.versionName ? (
                <Text style={styles.versionText}>
                  Current: v{currentVersion.versionName} ({currentVersion.versionCode}) → Latest: v{latest.versionName} ({latest.versionCode})
                </Text>
              ) : (
                <Text style={styles.versionText}>
                  Latest: v{latest.versionName} (build {latest.versionCode})
                </Text>
              )}
            </View>

            <GradientButton
              title="Update now"
              icon="ArrowUpCircle"
              colors={mandatory ? [colors.orange, colors.pink] : gradients.primary}
              onPress={openPlayStore}
              style={styles.btn}
            />
            {!mandatory ? (
              <GradientButton title="Remind me later" variant="ghost" size="md" onPress={dismiss} style={styles.later} />
            ) : null}
          </View>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  center: { textAlign: 'center' },
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    backgroundColor: colors.bgElevated,
    borderRadius: radius.xl,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
  },
  hero: { alignItems: 'center', paddingTop: 28, paddingBottom: 22, paddingHorizontal: 20 },
  glow: {
    position: 'absolute',
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: 'rgba(255,255,255,0.15)',
    top: -100,
    right: -50,
  },
  close: {
    position: 'absolute',
    top: 14,
    right: 14,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(0,0,0,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrap: {
    width: 68,
    height: 68,
    borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    marginTop: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(0,0,0,0.22)',
  },
  badgeText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
  },
  title: {
    color: '#fff',
    fontSize: 21,
    fontWeight: '800',
    marginTop: 10,
    textAlign: 'center',
    letterSpacing: -0.3,
  },
  body: { padding: 22, paddingTop: 18 },
  versionPill: {
    marginTop: 14,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  versionText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
  btn: { marginTop: 18 },
  later: { marginTop: 8 },
});
