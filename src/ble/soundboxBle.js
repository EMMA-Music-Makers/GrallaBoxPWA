export const SOUNDBOX_BLE_CONFIG = {
  deviceName: 'SoundBox_BLE',
  serviceUuid: '0000ffe0-0000-1000-8000-00805f9b34fb',
  txCharUuid: '0000ffe1-0000-1000-8000-00805f9b34fb',
  rxCharUuid: '0000ffe2-0000-1000-8000-00805f9b34fb'
};

export class SoundBoxBleClient {
  constructor(config = SOUNDBOX_BLE_CONFIG) {
    this.config = config;
    this.device = null;
    this.txChar = null;
    this.rxChar = null;
    this.status = 'disconnected';
    this.lastError = null;
    this.listeners = new Set();
  }

  subscribe(cb) {
    this.listeners.add(cb);
    cb({ type: 'status', status: this.status, error: this.lastError });
    return () => this.listeners.delete(cb);
  }

  emit(event) {
    for (const cb of this.listeners) cb(event);
  }

  setStatus(status, error = null) {
    this.status = status;
    this.lastError = error;
    this.emit({ type: 'status', status, error });
  }

  async connect() {
    this.setStatus('connecting');
    try {
      this.device = await navigator.bluetooth.requestDevice({
        filters: [{ name: this.config.deviceName }],
        optionalServices: [this.config.serviceUuid]
      });
      this.device.addEventListener('gattserverdisconnected', () => this.setStatus('disconnected'));

      const server = await this.device.gatt.connect();
      const service = await server.getPrimaryService(this.config.serviceUuid);

      if (this.config.rxCharUuid) {
        try {
          this.rxChar = await service.getCharacteristic(this.config.rxCharUuid);
          await this.rxChar.startNotifications();
          this.rxChar.addEventListener('characteristicvaluechanged', (ev) => {
            const message = new TextDecoder('utf-8').decode(ev.target.value);
            this.emit({ type: 'message', message });
          });
        } catch {
          this.rxChar = null;
        }
      }

      if (this.config.txCharUuid) {
        try {
          this.txChar = await service.getCharacteristic(this.config.txCharUuid);
        } catch {
          this.txChar = null;
        }
      }

      this.setStatus('connected');
    } catch (err) {
      this.setStatus('error', err?.message || String(err));
      throw err;
    }
  }

  async disconnect() {
    if (this.device?.gatt?.connected) {
      this.device.gatt.disconnect();
    }
    this.setStatus('disconnected');
  }

  async sendMessage(payload) {
    if (!this.txChar || !this.device?.gatt?.connected) {
      throw new Error('SoundBox BLE no connectat o sense característica d’escriptura.');
    }
    const text = typeof payload === 'string' ? payload : JSON.stringify(payload);
    const data = new TextEncoder().encode(text);

    try {
      if (this.txChar.properties.write && this.txChar.writeValueWithResponse) {
        await this.txChar.writeValueWithResponse(data);
      } else if (
        this.txChar.properties.writeWithoutResponse
        && this.txChar.writeValueWithoutResponse
      ) {
        await this.txChar.writeValueWithoutResponse(data);
      } else if (this.txChar.writeValue) {
        await this.txChar.writeValue(data);
      } else {
        throw new Error('La característica BLE no admet escriptura.');
      }
    } catch (err) {
      console.error('[SoundBox BLE] Error enviant l’ordre:', err);
      throw err;
    }
  }
}