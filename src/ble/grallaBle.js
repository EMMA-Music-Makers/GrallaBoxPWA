export const GRALLA_BLE_CONFIG = {
  deviceName: 'Gralla_BLE',
  serviceUuid: '4fafc201-1fb5-459e-8fcc-c5c9c331914b',
  sensorCharUuid: 'beb5483e-36e1-4688-b7f5-ea07361b26a8',
  configCharUuid: 'a3c87500-8ed3-4bdf-8a39-a01bebede295'
};

function splitCsvRow(csvString) {
  const fields = [];
  let field = '';
  let quoted = false;

  for (let index = 0; index < csvString.length; index += 1) {
    const character = csvString[index];
    if (character === '"') {
      if (quoted && csvString[index + 1] === '"') {
        field += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (character === ',' && !quoted) {
      fields.push(field);
      field = '';
    } else {
      field += character;
    }
  }

  if (quoted) return null;
  fields.push(field);
  return fields;
}

function parseNumericField(value) {
  const cleaned = String(value ?? '').replace(/[\s\u200B-\u200D\uFEFF]/gu, '');
  const normalized = /^[+-]?\d+,\d+$/.test(cleaned) ? cleaned.replace(',', '.') : cleaned;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : 0;
}

function parseIntegerField(value) {
  const parsed = parseNumericField(value);
  return Number.isInteger(parsed) ? parsed : 0;
}

export function parseGrallaCsv(csvString) {
  let tokens = splitCsvRow(csvString);
  if (!tokens) return null;

  // Repair a bare decimal comma in vSense only when the trailing actuator columns match.
  if (
    tokens.length === 25 &&
    /^\d+$/.test(tokens[19].trim()) &&
    /^\d+$/.test(tokens[20].trim()) &&
    /^\d+$/.test(tokens[21].trim()) &&
    tokens.slice(22, 25).every((value) => /^[01]$/.test(value.trim()))
  ) {
    tokens = [...tokens.slice(0, 19), `${tokens[19].trim()}.${tokens[20].trim()}`, ...tokens.slice(21)];
  }

  if (tokens.length < 13) return null;

  const touch = Array.from({ length: 12 }, (_, i) => parseIntegerField(tokens[i]));
  const rawPressure = parseIntegerField(tokens[12]);

  return {
    touch,
    rawPressure,
    pressure: Math.round(rawPressure / 100),
    accel: {
      x: parseNumericField(tokens[13]),
      y: parseNumericField(tokens[14]),
      z: parseNumericField(tokens[15])
    },
    gyro: {
      x: parseNumericField(tokens[16]),
      y: parseNumericField(tokens[17]),
      z: parseNumericField(tokens[18])
    },
    vSense: parseNumericField(tokens[19]),
    softPot: parseIntegerField(tokens[20]),
    actuators: {
      buzzer: parseIntegerField(tokens[21]) === 1,
      leds: parseIntegerField(tokens[22]) === 1,
      motor: parseIntegerField(tokens[23]) === 1
    }
  };
}

export class GrallaBleClient {
  constructor(config = GRALLA_BLE_CONFIG) {
    this.config = config;
    this.device = null;
    this.sensorChar = null;
    this.configChar = null;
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

      this.sensorChar = await service.getCharacteristic(this.config.sensorCharUuid);
      await this.sensorChar.startNotifications();
      this.sensorChar.addEventListener('characteristicvaluechanged', (ev) => {
        const text = new TextDecoder('utf-8').decode(ev.target.value);
        const parsed = parseGrallaCsv(text);
        if (parsed) this.emit({ type: 'data', data: parsed, raw: text });
      });

      try {
        this.configChar = await service.getCharacteristic(this.config.configCharUuid);
      } catch {
        this.configChar = null;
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

  async sendCommand(cmd) {
    try {
      if (!this.configChar || !this.device?.gatt?.connected) {
        throw new Error('Gralla BLE no connectada o sense característica de configuració.');
      }

      const encoded = new TextEncoder().encode(cmd);
      if (this.configChar.properties.write && this.configChar.writeValueWithResponse) {
        await this.configChar.writeValueWithResponse(encoded);
        return;
      }
      if (this.configChar.properties.writeWithoutResponse && this.configChar.writeValueWithoutResponse) {
        await this.configChar.writeValueWithoutResponse(encoded);
        return;
      }
      throw new Error('La característica de configuració no admet cap tipus d’escriptura BLE.');
    } catch (error) {
      console.error('[Gralla BLE] Error en escriure la característica de configuració:', error);
      throw error;
    }
  }
}