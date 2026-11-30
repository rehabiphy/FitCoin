import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import Screen from '../../components/Screen';
import Header from '../../components/Header';
import Card from '../../components/Card';
import IconBubble from '../../components/IconBubble';
import GradientButton from '../../components/GradientButton';
import ProgressBar from '../../components/ProgressBar';
import Icon from '../../components/Icon';
import CoinIcon from '../../components/CoinIcon';
import BarChart from '../../components/BarChart';
import RideMap from '../../components/RideMap';
import RideTracker from '../../native/RideTracker';
import useApi from '../../hooks/useApi';
import useRide from '../../hooks/useRide';
import { useSteps } from '../../context/StepsContext';
import { activitiesApi } from '../../api/engagementApi';
import { ACTIVITY_VISUALS } from '../../constants/activities';
import { friendlyDate } from '../../utils/format';
import { colors, radius, type, TOKEN } from '../../theme';

const { gradient, color } = ACTIVITY_VISUALS.cycle;
const STOP_GRADIENT = ['#FF5A6E', '#B91C1C'];
// Shorter than this rounds to 0.0 km on the server
const MIN_RIDE_M = 50;

const pad = n => String(n).padStart(2, '0');

function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const mm = `${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
  return h ? `${h}:${mm}` : mm;
}

/** Re-renders every second while `active`, returning the time. */
function useNow(active) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!active) {
      return undefined;
    }
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

const ACCESS_HELP = {
  denied: {
    text: 'axyio uses your precise location to draw your route and measure distance, only while you record a ride.',
    button: 'Allow location',
  },
  blocked: { text: 'Precise location is turned off for axyio. Allow it in your phone’s settings to record rides.', button: 'Open settings' },
  off: { text: 'Location is switched off on your phone. Turn it on to record rides.', button: 'Turn on location' },
};

function Stat({ icon, label, value }) {
  return (
    <Card style={styles.stat}>
      <Icon name={icon} size={18} color={color} />
      <Text style={styles.statValue}>{value}</Text>
      <Text style={type.caption}>{label}</Text>
    </Card>
  );
}

function Rule({ icon, tint, children }) {
  return (
    <View style={styles.ruleRow}>
      {icon ? <Icon name={icon} size={18} color={tint} /> : <CoinIcon size={18} />}
      <Text style={[type.body, styles.flex]}>{children}</Text>
    </View>
  );
}

/** Cycling: live Google map, GPS distance and time, and past rides. */
export default function CyclingScreen({ navigation }) {
  const { reloadWallet } = useSteps();
  const { data, error, reload } = useApi(() => activitiesApi.detail('cycle').then(d => d.activity), []);
  const { access, position, ride, loaded, checkAccess, start, finish, discard } = useRide();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null); // { text, tone: 'ok' | 'error' }

  const tracking = !!ride?.tracking;
  const unsaved = !!ride && !tracking;
  const now = useNow(tracking);
  const seconds = ride ? ((tracking ? now : ride.endedAt) - ride.startedAt) / 1000 : 0;
  const km = (ride?.distanceM || 0) / 1000;
  const speed = seconds > 5 ? km / (seconds / 3600) : 0;
  const path = ride?.path || [];

  const run = async fn => {
    setBusy(true);
    setMessage(null);
    try {
      await fn();
    } catch (err) {
      setMessage({ text: err.message, tone: 'error' });
    } finally {
      setBusy(false);
      reload();
    }
  };

  const fixAccess = () => {
    if (access === 'blocked') {
      Linking.openSettings();
    } else if (access === 'off') {
      RideTracker.openLocationSettings();
    } else {
      checkAccess(true);
    }
  };

  const save = () =>
    run(async () => {
      const result = await finish();
      const ridden = result.session ? result.session.creditedValue : km.toFixed(2);
      setMessage({ text: `Ride saved · ${ridden} km${result.fitAdded > 0 ? ` · +${result.fitAdded} ${TOKEN}` : ''}`, tone: 'ok' });
      reloadWallet();
    });

  const discardAction = { text: 'Discard', style: 'destructive', onPress: () => run(discard) };
  const onDiscard = () =>
    Alert.alert('Discard ride?', 'This ride won’t count toward your goal.', [{ text: 'Keep it', style: 'cancel' }, discardAction]);

  const onStop = () => {
    if (ride.distanceM >= MIN_RIDE_M) {
      save();
      return;
    }
    Alert.alert('No distance yet', 'GPS hasn’t recorded enough movement to save this ride.', [
      { text: tracking ? 'Keep riding' : 'Keep it', style: 'cancel' },
      discardAction,
    ]);
  };

  // Free members can only log habits they picked
  const inactive = data?.active === false;
  const changeHabits = () => {
    const inHistory = navigation.getState().routes.some(r => r.name === 'Activity');
    if (inHistory) {
      navigation.popTo('Activity', { pickHabits: true });
    } else {
      navigation.navigate('Activity', { pickHabits: true });
    }
  };

  const help = ACCESS_HELP[access];
  const rides = data?.rides || [];
  const history = (data?.history || []).map(d => ({
    day: new Date(`${d.date}T00:00:00`).toLocaleDateString('en-US', { weekday: 'short' }),
    value: d.value,
  }));

  let map;
  if (help && !path.length) {
    map = (
      <View style={styles.mapMessage}>
        <Icon name="MapPinOff" size={36} color={colors.textMuted} />
        <Text style={[type.body, styles.center]}>{help.text}</Text>
        <GradientButton title={help.button} size="sm" colors={gradient} onPress={fixAccess} />
      </View>
    );
  } else if (loaded && (path.length || position)) {
    map = <RideMap position={position} path={path} follow={tracking} />;
  } else {
    map = (
      <View style={styles.mapMessage}>
        <ActivityIndicator color={color} />
        <Text style={type.caption}>Finding your location…</Text>
      </View>
    );
  }

  return (
    <Screen
      scroll
      onRefresh={() => Promise.all([reload(), reloadWallet()])}
      edges={['top', 'bottom']}
      header={<Header title="Cycling" />}
      tint={color}
      accent={gradient[1]}
      contentContainerStyle={styles.content}>
      <View style={styles.map}>{map}</View>

      {tracking && help ? (
        <Card onPress={fixAccess} style={styles.warning}>
          <Icon name="MapPinOff" size={18} color={colors.gold} />
          <Text style={[type.body, styles.flex]}>Your ride isn’t being measured. {help.text}</Text>
        </Card>
      ) : null}

      <View style={styles.stats}>
        <Stat icon="Bike" label="Distance (km)" value={km.toFixed(2)} />
        <Stat icon="Timer" label="Time" value={formatTime(seconds)} />
        <Stat icon="Gauge" label="Avg km/h" value={speed.toFixed(1)} />
      </View>

      <Card style={styles.section}>
        <View style={styles.row}>
          <Text style={type.bodyStrong}>Today’s total</Text>
          <Text style={styles.total}>{data ? `${data.current} / ${data.goal} km · ${data.earned}/${data.reward} ${TOKEN}` : '–'}</Text>
        </View>
        <ProgressBar progress={data?.progress || 0} gradient={gradient} height={7} style={styles.bar} />
      </Card>

      {inactive && !ride ? (
        <Card style={styles.section}>
          <Rule icon="Lock" tint={colors.gold}>
            Cycling isn’t one of your active habits. Free members earn {TOKEN} from the habits they pick.
          </Rule>
          <GradientButton title="Change my habits" icon="ListChecks" colors={gradient} onPress={changeHabits} style={styles.mt14} />
          <GradientButton
            title="Unlock all with Premium"
            icon="Crown"
            variant="ghost"
            size="md"
            onPress={() => navigation.navigate('Premium')}
            style={styles.mt14}
          />
        </Card>
      ) : (
        <View style={styles.actions}>
          {ride ? (
            <>
              <GradientButton
                title={unsaved ? 'Save ride' : 'Stop cycling'}
                icon={unsaved ? 'RefreshCw' : 'Square'}
                colors={unsaved ? gradient : STOP_GRADIENT}
                loading={busy}
                onPress={onStop}
              />
              {unsaved && !busy ? <Text style={[type.caption, styles.center]}>This ride hasn’t been saved yet</Text> : null}
              <GradientButton title="Discard" variant="ghost" size="md" onPress={onDiscard} disabled={busy} />
            </>
          ) : (
            <GradientButton
              title="Start cycling"
              icon="Play"
              colors={gradient}
              loading={busy}
              disabled={!loaded || !data}
              onPress={() => run(() => start(data.activeSession?.id))}
            />
          )}
        </View>
      )}

      {message || (error && !data) ? (
        <Animated.Text entering={FadeInDown} style={[styles.message, { color: message?.tone === 'ok' ? colors.mint : colors.danger }]}>
          {message ? message.text : error.message}
        </Animated.Text>
      ) : null}

      {rides.length ? (
        <Card style={styles.section}>
          <Text style={type.h3}>Session history</Text>
          {rides.map(r => (
            <View key={r.id} style={styles.ride}>
              <IconBubble icon="Bike" color={color} size={38} radius={12} />
              <View style={styles.flex}>
                <Text style={type.bodyStrong}>Cycling session</Text>
                <Text style={type.caption}>{friendlyDate(r.startedAt)}</Text>
              </View>
              <View style={styles.rideRight}>
                <Text style={styles.total}>{r.distanceKm.toFixed(1)} km</Text>
                <Text style={type.caption}>{formatTime(r.durationSeconds)}</Text>
              </View>
            </View>
          ))}
        </Card>
      ) : null}

      <Card style={styles.section}>
        <View style={[styles.row, styles.sectionHead]}>
          <Text style={type.h3}>Last 7 days</Text>
          <Text style={type.caption}>{data ? `${data.goalDays}/7 goals met` : ''}</Text>
        </View>
        {history.length ? <BarChart data={history} /> : null}
      </Card>

      {data ? (
        <Card style={styles.section}>
          <Text style={type.h3}>How you earn</Text>
          <Rule>
            {data.rate}, up to {data.reward} {TOKEN} per day
          </Rule>
          <Rule icon="ShieldCheck" tint={colors.mint}>
            Distance is measured by GPS and checked on our servers. Your route is used for that check and isn’t stored there.
          </Rule>
          <Rule icon="Smartphone" tint={color}>
            Keeps recording with your screen off, until you stop the ride.
          </Rule>
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20 },
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  mt14: { marginTop: 14 },
  map: {
    height: 300,
    marginTop: 8,
    borderRadius: radius.xl,
    overflow: 'hidden',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  mapMessage: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, padding: 24 },
  warning: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12, borderColor: 'rgba(255,201,77,0.45)' },
  stats: { flexDirection: 'row', gap: 10, marginTop: 16 },
  stat: { flex: 1, alignItems: 'center', gap: 4, paddingVertical: 14, paddingHorizontal: 6 },
  statValue: { color: colors.text, fontWeight: '800', fontSize: 18, fontVariant: ['tabular-nums'] },
  section: { marginTop: 16 },
  sectionHead: { marginBottom: 14 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  total: { color, fontWeight: '800', fontSize: 13 },
  bar: { marginTop: 12 },
  actions: { marginTop: 18, gap: 10 },
  message: { textAlign: 'center', fontWeight: '700', marginTop: 12 },
  ride: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 14 },
  rideRight: { alignItems: 'flex-end', gap: 2 },
  ruleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginTop: 14 },
});
