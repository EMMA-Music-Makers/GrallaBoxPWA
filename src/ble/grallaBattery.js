export const USB_CONNECT_THRESHOLD_V = 2.10;
export const USB_DISCONNECT_THRESHOLD_V = 2.00;
export const USB_CONFIRMATION_SAMPLES = 3;

const MIN_BATTERY_V = 3.00;
const MAX_BATTERY_V = 4.25;
const FULL_BATTERY_V = 4.20;

export class GrallaUsbDetector {
  constructor({
    connectThreshold = USB_CONNECT_THRESHOLD_V,
    disconnectThreshold = USB_DISCONNECT_THRESHOLD_V,
    confirmationSamples = USB_CONFIRMATION_SAMPLES
  } = {}) {
    this.connectThreshold = connectThreshold;
    this.disconnectThreshold = disconnectThreshold;
    this.confirmationSamples = confirmationSamples;
    this.connected = false;
    this.pendingState = null;
    this.pendingSamples = 0;
  }

  update(vSense) {
    const reading = Number(vSense);
    if (!Number.isFinite(reading)) {
      this.resetPending();
      return { connected: this.connected, changed: false };
    }

    let targetState = null;
    if (!this.connected && reading >= this.connectThreshold) targetState = true;
    else if (this.connected && reading <= this.disconnectThreshold) targetState = false;

    if (targetState === null) {
      this.resetPending();
      return { connected: this.connected, changed: false };
    }

    if (targetState !== this.pendingState) {
      this.pendingState = targetState;
      this.pendingSamples = 1;
    } else {
      this.pendingSamples += 1;
    }

    if (this.pendingSamples < this.confirmationSamples) {
      return { connected: this.connected, changed: false };
    }

    this.connected = targetState;
    this.resetPending();
    return { connected: this.connected, changed: true };
  }

  resetPending() {
    this.pendingState = null;
    this.pendingSamples = 0;
  }
}

export function calculateGrallaBattery(vSense, usbConnected) {
  const reading = Number(vSense);
  if (!Number.isFinite(reading)) return null;

  const calculatedVoltage = usbConnected
    ? (reading - 0.926) / 0.4074
    : reading / 0.4074;
  const voltage = Math.min(MAX_BATTERY_V, Math.max(MIN_BATTERY_V, calculatedVoltage));
  const percentage = Math.round(
    Math.min(100, Math.max(0, ((voltage - MIN_BATTERY_V) / (FULL_BATTERY_V - MIN_BATTERY_V)) * 100))
  );
  const level = percentage < 20 ? 'low' : percentage < 60 ? 'medium' : 'good';

  return { vSense: reading, voltage, percentage, usbConnected, level };
}
