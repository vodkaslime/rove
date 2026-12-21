import type { LivePeer, LivePresenceUpdate } from './live-presence.js'
/** CodeMirror ChangeSet JSON is carried unchanged by the original module RPC. */
export interface LiveTextUpdate { sequence: number; changes: unknown }
export interface LiveTextAccepted extends LiveTextUpdate { clientID: string }
export interface LiveTextIdentity { room: string; clientID: string; token: string }
export interface LiveTextJoined extends LiveTextIdentity {
  path: string; text: string; version: number; fileVersion: string; role: 'read' | 'write'; peers?: LivePeer[];
}
export interface LiveTextRequest extends LiveTextIdentity { version: number; updates: LiveTextUpdate[]; presence?: LivePresenceUpdate }
export interface LiveTextResponse {
  room: string; from: number; version: number; headVersion: number; fileVersion: string;
  updates: LiveTextAccepted[]; historyWarning?: string; peers?: LivePeer[];
}
export interface LiveTextAccess {
  join(path: string, fileVersion: string, role: 'read' | 'write'): Promise<LiveTextJoined>;
  exchange(request: LiveTextRequest): Promise<LiveTextResponse>;
  leave(identity: LiveTextIdentity): Promise<void>;
  dispose(): Promise<void>;
}
