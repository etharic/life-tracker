import { requireNativeView, requireOptionalNativeModule } from 'expo';
import type { ColorValue, ViewProps } from 'react-native';

/** modules/life-tracker-places. `access`: what iOS allows; "open" is only while the app is used. */
interface PlacesModule {
  access(): 'undetermined' | 'denied' | 'open' | 'always';
  recording(): boolean;
  record(on: boolean): void;
}
export const nativePlaces = requireOptionalNativeModule<PlacesModule>('LifeTrackerPlaces');

export interface PlacesMapProps extends ViewProps {
  pins: { id: string; lat: number; lon: number; days: number }[];
  picked: string | null;
  covered: number;
  tint: ColorValue;
  onPick: (e: { nativeEvent: { id: string } }) => void;
}
export const PlacesMap = requireNativeView<PlacesMapProps>('LifeTrackerPlaces');
