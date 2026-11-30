import React, { useEffect, useRef } from 'react';
import { StyleSheet } from 'react-native';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';
import { colors } from '../theme';

/** Google map that follows the rider and draws the route so far. */
export default function RideMap({ position, path, follow }) {
  const map = useRef(null);
  const target = path[path.length - 1] || position;

  useEffect(() => {
    if (follow && target) {
      map.current?.animateCamera({ center: target }, { duration: 600 });
    }
  }, [follow, target]);

  return (
    <MapView
      ref={map}
      provider={PROVIDER_GOOGLE}
      style={StyleSheet.absoluteFill}
      initialRegion={{ ...target, latitudeDelta: 0.006, longitudeDelta: 0.006 }}
      customMapStyle={DARK_MAP}
      showsUserLocation
      showsMyLocationButton
      toolbarEnabled={false}>
      {path.length > 1 ? <Polyline coordinates={path} strokeColor={colors.cyan} strokeWidth={5} /> : null}
      {path.length ? <Marker coordinate={path[0]} title="Start" pinColor="green" /> : null}
    </MapView>
  );
}

const DARK_MAP = [
  { elementType: 'geometry', stylers: [{ color: '#111828' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#A3ADC6' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#0B1120' }] },
  { featureType: 'poi.business', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#12291F' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#26314D' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#36446B' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0A1A33' }] },
];
