import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Image, Linking, Pressable, StyleSheet, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { API_BASE_URL } from '../config';
import { colors } from '../theme';

/**
 * Home-screen banners, managed in the admin panel ("App banners"). The server
 * (GET /banners) returns two carousels, `top` and `bottom`, each with the
 * banners live right now in order. Images come as paths under the API.
 */

const RATIO = 2; // 2 wide × 1 tall — the admin panel asks for 1600 × 800 images
const INTERVAL_MS = 5000;

// Keep in step with LINK_SCREENS in backend/src/services/banner.service.js
const SCREENS = {
  premium: ['Premium'],
  referral: ['Referral'],
  challenges: ['Challenges'],
  leaderboard: ['Leaderboard'],
  wallet: ['Wallet'],
  activity: ['Activity'],
  steps: ['ActivityDetail', { id: 'walk' }],
  badges: ['Badges'],
  notifications: ['Notifications'],
  token_rules: ['TokenRules'],
};

const imageUri = path => (/^https?:\/\//.test(path || '') ? path : `${API_BASE_URL}${path}`);

// The server only sends live banners; the dates are re-checked here in case the screen stayed open past an end
const isLive = b => {
  const now = Date.now();
  if (b.startsAt && new Date(b.startsAt).getTime() > now) {
    return false;
  }
  return !(b.endsAt && new Date(b.endsAt).getTime() <= now);
};

function open(navigation, link) {
  if (!link) {
    return;
  }
  if (link.type === 'screen' && SCREENS[link.target]) {
    navigation.navigate(...SCREENS[link.target]);
  } else if (link.type === 'url' && /^https:\/\//.test(link.target)) {
    Linking.openURL(link.target).catch(() => {});
  }
}

function Carousel({ banners, navigation }) {
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);
  const listRef = useRef(null);
  const indexRef = useRef(0);
  const touching = useRef(false);
  const focused = useIsFocused();
  const n = banners.length;

  // Slide every 5 s while Home is on screen and the member isn't touching it
  useEffect(() => {
    if (n < 2 || !width || !focused) {
      return undefined;
    }
    const t = setInterval(() => {
      if (touching.current) {
        return;
      }
      const next = (indexRef.current + 1) % n;
      indexRef.current = next;
      setIndex(next);
      listRef.current?.scrollToOffset({ offset: next * width, animated: true });
    }, INTERVAL_MS);
    return () => clearInterval(t);
  }, [n, width, focused]);

  const onScrollEnd = useCallback(
    e => {
      touching.current = false;
      if (width) {
        indexRef.current = Math.max(0, Math.min(n - 1, Math.round(e.nativeEvent.contentOffset.x / width)));
        setIndex(indexRef.current);
      }
    },
    [width, n],
  );

  const height = width / RATIO;

  return (
    <View onLayout={e => setWidth(Math.round(e.nativeEvent.layout.width))}>
      {width ? (
        <FlatList
          ref={listRef}
          data={banners}
          keyExtractor={b => b.id}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
          onScrollBeginDrag={() => {
            touching.current = true;
          }}
          onMomentumScrollEnd={onScrollEnd}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => open(navigation, item.link)}
              disabled={!item.link}
              accessibilityRole={item.link ? 'button' : 'image'}
              accessibilityLabel={item.title}
              style={{ width, height }}>
              <Image source={{ uri: imageUri(item.image) }} style={styles.image} resizeMode="cover" />
            </Pressable>
          )}
          style={[styles.frame, { height }]}
        />
      ) : (
        <View style={[styles.frame, { aspectRatio: RATIO }]} />
      )}
      {n > 1 ? (
        <View style={styles.dots}>
          {banners.map((b, i) => (
            <View key={b.id} style={[styles.dot, i === index && styles.dotOn]} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

/**
 * One carousel (`top` or `bottom`); nothing at all when it has no live banner.
 * `data` is the GET /banners answer; `style` is applied around it only when shown.
 */
export default function HomeBanners({ data, placement, navigation, style }) {
  const banners = (data?.[placement] || []).filter(b => b?.id && b.image && isLive(b));
  if (!banners.length) {
    return null;
  }
  return (
    <View style={style}>
      {/* Rebuilt from scratch when the set of banners changes */}
      <Carousel key={banners.map(b => `${b.id}|${b.image}`).join(',')} banners={banners} navigation={navigation} />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { borderRadius: 20, overflow: 'hidden', backgroundColor: colors.surface },
  image: { width: '100%', height: '100%' },
  dots: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, marginTop: 10 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.22)' },
  dotOn: { width: 20, backgroundColor: colors.primary },
});
