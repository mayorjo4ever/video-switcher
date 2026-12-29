/**
 * Wire format shared with the mobile app's signaling.ts - keep both in
 * sync since this is what actually crosses the WebSocket as JSON.
 */
export interface SignalMessage {
  // 'leave' is sent by the phone when the person disconnects on purpose. A
  // socket that closes without it is a dropped connection, and the phone is
  // expected back with the same code. 'peer-left' goes the other way too:
  // the desktop sends it when the phone has been removed.
  type: 'join' | 'joined' | 'offer' | 'answer' | 'candidate' | 'leave' | 'peer-left' | 'error';
  code?: string;
  sdp?: string;
  candidate?: RTCIceCandidateInit;
  message?: string;
}
