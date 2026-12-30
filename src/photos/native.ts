import { requireOptionalNativeModule } from 'expo';

/** How to reach the Pixel: the relay, and the key only it and this phone have. */
export interface Pairing {
  relay: string;
  relayKey: string;
  secret: string;
}

export interface Sending {
  id: string;
  /** Parts the Pixel has not confirmed. */
  left: number;
  /** What it last said about the whole file. */
  state: string;
  /** What it refused: the code, then its words. */
  problem: string;
}

/** modules/life-tracker-media. */
export interface NativeMedia {
  thumbnail(source: string, target: string, edge: number, video: boolean): Promise<[number, number]>;
  recordingToVideo(source: string, target: string, title: string, detail: string, created: number): Promise<void>;
  ask(p: Pairing, method: string, path: string, body: string): Promise<{ code: number; body: string }>;
  start(p: Pairing): Promise<void>;
  send(
    source: string,
    item: { id: string; name: string; album: string; created: number; backlog: boolean },
  ): Promise<void>;
  sending(): Promise<Sending[]>;
  forget(id: string): Promise<void>;
  cancel(id: string): Promise<boolean>;
  stop(): Promise<void>;
  free(): number;
}

type Module = NativeMedia & { addListener(event: 'onChange', fn: () => void): { remove(): void } };

/** Null where the build has none (tests). */
export const nativeMedia = requireOptionalNativeModule<Module>('LifeTrackerMedia');
