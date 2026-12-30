import Constants from 'expo-constants';

/** The build this is, for the error log. */
export function appBuild(): string {
  const c = Constants.expoConfig;
  return `${c?.version ?? '0'}+${c?.ios?.buildNumber ?? '0'}`;
}
