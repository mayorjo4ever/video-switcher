/**
 * Wire format shared with the mobile app's signaling.ts - keep both in
 * sync since this is what actually crosses the WebSocket as JSON.
 */
export interface SignalMessage {
  type: 'join' | 'joined' | 'offer' | 'answer' | 'candidate' | 'peer-left' | 'error';
  code?: string;
  sdp?: string;
  candidate?: RTCIceCandidateInit;
  message?: string;
}
