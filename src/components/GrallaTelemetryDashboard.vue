<script setup>
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
import { calculateGrallaBattery, GrallaUsbDetector } from '../ble/grallaBattery.js';
import TelemetryChart from './TelemetryChart.vue';

const MAX_SAMPLES = 180;
const TOUCH_COLORS = [
  '#d44f4f', '#df8135', '#c19a22', '#54a34d',
  '#229d78', '#2999a5', '#397bd0', '#695bd3',
  '#9a56c0', '#ce579b', '#a16b4b', '#687484'
];
const AXIS_COLORS = { x: '#d44f4f', y: '#36a36e', z: '#397bd0' };

const props = defineProps({
  client: { type: Object, required: true },
  status: { type: String, required: true },
  lastData: { type: Object, default: null },
  settings: { type: Object, required: true }
});

const history = reactive({
  touch: Array.from({ length: 12 }, () => []),
  pressure: [],
  softPot: [],
  accel: { x: [], y: [], z: [] },
  gyro: { x: [], y: [], z: [] }
});
const firstTouchReadings = reactive(Array(12).fill(null));
const selectedTouchChannel = ref('all');
const buzzerVolume = ref('V1');
const actuatorSending = ref(false);
const actuatorFeedback = ref('');
const actuatorFeedbackType = ref('info');
const pendingActuators = reactive({ buzzer: null, leds: null, motor: null });
const actuatorTimers = new Map();
const usbDetector = new GrallaUsbDetector();
const usbConnected = ref(usbDetector.connected);

function appendSample(samples, value) {
  if (!Number.isFinite(value)) return;
  samples.push(value);
  if (samples.length > MAX_SAMPLES) samples.shift();
}

watch(
  () => props.lastData,
  (data) => {
    if (!data) return;

    const usbState = usbDetector.update(data.vSense);
    usbConnected.value = usbState.connected;
    if (usbState.changed && data.actuators?.motor === true) {
      console.info(
        `[Bateria] Carregador USB ${usbState.connected ? 'connectat' : 'desconnectat'} amb el motor actiu (vSense: ${Number(data.vSense).toFixed(2)} V).`
      );
    }

    if (Array.isArray(data.touch)) {
      data.touch.slice(0, 12).forEach((value, index) => {
        const reading = Number(value);
        appendSample(history.touch[index], reading);
        if (firstTouchReadings[index] === null && Number.isFinite(reading)) {
          firstTouchReadings[index] = reading;
        }
      });
    }

    if (data.pressure != null) appendSample(history.pressure, Number(data.pressure));
    if (data.softPot != null) appendSample(history.softPot, Number(data.softPot));
    for (const axis of ['x', 'y', 'z']) {
      if (data.accel?.[axis] != null) appendSample(history.accel[axis], Number(data.accel[axis]));
      if (data.gyro?.[axis] != null) appendSample(history.gyro[axis], Number(data.gyro[axis]));
    }
  },
  { immediate: true, flush: 'sync' }
);

const touchSeries = computed(() => {
  if (selectedTouchChannel.value === 'all') {
    return history.touch.map((data, index) => ({
      label: `Canal ${index + 1}`,
      color: TOUCH_COLORS[index],
      data
    }));
  }

  const index = Number(selectedTouchChannel.value);
  return [{
    label: `Canal ${index + 1}`,
    color: TOUCH_COLORS[index],
    data: history.touch[index]
  }];
});

const touchReferences = computed(() => {
  if (selectedTouchChannel.value === 'all') return [];
  const index = Number(selectedTouchChannel.value);
  const baseline = props.settings.touchRest?.[index] ?? firstTouchReadings[index];
  if (!Number.isFinite(baseline)) return [];

  const pressValue = Number(props.settings.pressDelta);
  const releaseValue = Number(props.settings.releaseDelta);
  const pressDelta = Number.isFinite(pressValue) && pressValue > 0 ? pressValue : 30;
  const releaseDelta = Number.isFinite(releaseValue) && releaseValue > 0 ? releaseValue : 15;
  return [
    { label: `Base ${baseline}`, value: baseline, color: '#596273' },
    {
      label: `Toc (${baseline} − ${pressDelta})`,
      value: baseline - pressDelta,
      color: '#dc4e4e'
    },
    {
      label: `Deixada (${baseline} − ${releaseDelta})`,
      value: baseline - releaseDelta,
      color: '#df9137'
    }
  ];
});

const pressureScale = computed(() => {
  const value = Number(props.settings.maxPressureScale);
  return Number.isFinite(value) && value > 0 ? value : 20000;
});
const softPotScale = computed(() => {
  const value = Number(props.settings.softPotMax);
  return Number.isFinite(value) && value > 0 ? value : 4096;
});
const pressureReading = computed(() => {
  const value = props.lastData?.pressure;
  return value == null || !Number.isFinite(Number(value)) ? null : Number(value);
});
const softPotReading = computed(() => {
  const value = props.lastData?.softPot;
  return value == null || !Number.isFinite(Number(value)) ? null : Number(value);
});
const softPotPercentage = computed(() => (
  softPotReading.value === null
    ? 0
    : Math.round(Math.min(100, Math.max(0, (softPotReading.value / softPotScale.value) * 100)))
));

const battery = computed(() =>
  props.lastData
    ? calculateGrallaBattery(props.lastData.vSense, usbConnected.value)
    : null
);

const actuatorStates = computed(() => {
  const telemetry = props.lastData?.actuators ?? {};
  return {
    buzzer: pendingActuators.buzzer ?? Boolean(telemetry.buzzer),
    leds: pendingActuators.leds ?? Boolean(telemetry.leds),
    motor: pendingActuators.motor ?? Boolean(telemetry.motor)
  };
});

watch(
  () => props.lastData?.actuators,
  (telemetry) => {
    if (!telemetry) return;
    for (const actuator of ['buzzer', 'leds', 'motor']) {
      if (pendingActuators[actuator] !== null && Boolean(telemetry[actuator]) === pendingActuators[actuator]) {
        clearTimeout(actuatorTimers.get(actuator));
        actuatorTimers.delete(actuator);
        pendingActuators[actuator] = null;
        showActuatorFeedback(`${actuator} confirmat per la telemetria.`, 'success');
      }
    }
  },
  { deep: true }
);

const accelSeries = computed(() => ['x', 'y', 'z'].map((axis) => ({
  label: axis.toUpperCase(),
  color: AXIS_COLORS[axis],
  data: history.accel[axis]
})));
const gyroSeries = computed(() => ['x', 'y', 'z'].map((axis) => ({
  label: axis.toUpperCase(),
  color: AXIS_COLORS[axis],
  data: history.gyro[axis]
})));

function formatNumber(value, decimals = 2) {
  if (value == null || !Number.isFinite(Number(value))) return '—';
  return Number(value).toFixed(decimals);
}

function showActuatorFeedback(message, type = 'info') {
  actuatorFeedback.value = message;
  actuatorFeedbackType.value = type;
}

function sendActuatorCommand(actuator, state, volume) {
  if (actuator === 'buzzer') {
    if (state === 'off') return 'BUZZER:OFF';
    if (['V1', 'V2', 'V3'].includes(volume)) return `BUZZER:${volume}`;
    throw new Error('Selecciona un volum vàlid per al buzzer.');
  }

  const commandName = actuator === 'leds' ? 'LEDS' : 'MOTOR';
  return `${commandName}:${state === 'on' ? 'ON' : 'OFF'}`;
}

function waitForActuatorTelemetry(actuator, expectedState) {
  clearTimeout(actuatorTimers.get(actuator));
  pendingActuators[actuator] = expectedState;
  actuatorTimers.set(actuator, setTimeout(() => {
    if (pendingActuators[actuator] !== expectedState) return;
    pendingActuators[actuator] = null;
    actuatorTimers.delete(actuator);
    showActuatorFeedback(`La telemetria no ha confirmat l’estat de ${actuator}.`, 'error');
  }, 2500));
}

async function sendActuator(actuator, state, volume = null) {
  if (actuatorSending.value) return;
  if (props.status !== 'connected') {
    showActuatorFeedback('Connecta la Gralla abans de controlar els actuadors.', 'error');
    return;
  }

  let command;
  try {
    command = sendActuatorCommand(actuator, state, volume);
  } catch (error) {
    showActuatorFeedback(error?.message || String(error), 'error');
    return;
  }

  actuatorSending.value = true;
  showActuatorFeedback(`Enviant ${command}…`);
  try {
    await props.client.sendCommand(command);
    const expectedState = state === 'on';
    if (Boolean(props.lastData?.actuators?.[actuator]) === expectedState) {
      showActuatorFeedback(`${command} enviat; la telemetria ja confirma l’estat.`, 'success');
    } else {
      waitForActuatorTelemetry(actuator, expectedState);
      showActuatorFeedback(`${command} enviat; esperant confirmació de la telemetria.`, 'success');
    }
  } catch (error) {
    showActuatorFeedback(error?.message || String(error), 'error');
  } finally {
    actuatorSending.value = false;
  }
}

onBeforeUnmount(() => {
  for (const timer of actuatorTimers.values()) clearTimeout(timer);
  actuatorTimers.clear();
});
</script>

<template>
  <section class="telemetry-dashboard">
    <header class="dashboard-heading">
      <div>
        <p class="eyebrow">Lectures en directe</p>
        <h3>Diagnòstic de la Gralla</h3>
      </div>
      <span class="sample-note">Finestra de {{ MAX_SAMPLES }} mostres recents</span>
    </header>

    <section class="telemetry-card touch-card">
      <div class="card-heading">
        <div>
          <h4>Canals capacitius · MPR121</h4>
          <p>Lectures temporals dels 12 canals.</p>
        </div>
        <label class="channel-picker">
          <span>Canals</span>
          <select v-model="selectedTouchChannel">
            <option value="all">Tots els canals</option>
            <option v-for="index in 12" :key="index" :value="String(index - 1)">
              Canal {{ index }}
            </option>
          </select>
        </label>
      </div>
      <TelemetryChart
        id="touchChart"
        label="Gràfica temporal dels canals capacitius"
        :series="touchSeries"
        :references="touchReferences"
        empty-message="Esperant dades dels canals capacitius."
      />
      <p v-if="selectedTouchChannel !== 'all' && !touchReferences.length" class="chart-hint">
        La línia base apareixerà després de la primera lectura o d’un autocalibratge.
      </p>
    </section>

    <div class="sensor-grid">
      <section class="telemetry-card">
        <div class="card-heading">
          <div>
            <h4>Pressió · HX710B</h4>
            <p>Valor de referència escalat (brut / 100).</p>
          </div>
        </div>
        <div class="reading-value">
          <strong>{{ pressureReading === null ? '—' : Math.round(pressureReading).toLocaleString('ca-ES') }}</strong>
          <span>/ {{ pressureScale.toLocaleString('ca-ES') }}</span>
        </div>
        <div
          v-if="pressureReading !== null"
          class="meter-track"
          role="progressbar"
          aria-label="Escala de pressió"
          :aria-valuenow="Math.round(Math.min(100, Math.max(0, pressureReading / pressureScale * 100)))"
          aria-valuemin="0"
          aria-valuemax="100"
        >
          <span :style="{ width: `${Math.min(100, Math.max(0, pressureReading / pressureScale * 100))}%` }"></span>
        </div>
        <TelemetryChart
          id="pressureChart"
          label="Gràfica temporal de pressió"
          :series="[{ label: 'Pressió', color: '#d65b50', data: history.pressure }]"
          :min="0"
          :max="pressureScale"
          empty-message="Esperant lectures de pressió."
        />
      </section>

      <section class="telemetry-card">
        <div class="card-heading">
          <div>
            <h4>SoftPot · GPIO3</h4>
            <p>Lectura i posició dins de l’escala configurada.</p>
          </div>
        </div>
        <div class="reading-value">
          <strong>{{ softPotReading === null ? '—' : Math.round(softPotReading).toLocaleString('ca-ES') }}</strong>
          <span>/ {{ softPotScale.toLocaleString('ca-ES') }} · {{ softPotPercentage }}%</span>
        </div>
        <div
          v-if="softPotReading !== null"
          class="meter-track"
          role="progressbar"
          aria-label="Posició del SoftPot"
          :aria-valuenow="softPotPercentage"
          aria-valuemin="0"
          aria-valuemax="100"
        >
          <span class="softpot-meter" :style="{ width: `${softPotPercentage}%` }"></span>
        </div>
        <TelemetryChart
          id="softPotChart"
          label="Gràfica temporal del SoftPot"
          :series="[{ label: 'SoftPot', color: '#368b70', data: history.softPot }]"
          :min="0"
          :max="softPotScale"
          empty-message="Esperant lectures del SoftPot."
        />
      </section>
    </div>

    <section class="telemetry-card imu-card">
      <div class="card-heading">
        <div>
          <h4>Diagnòstic IMU · BMI160</h4>
          <p>Acceleració en g i velocitat angular en °/s.</p>
        </div>
      </div>
      <div class="imu-readings">
        <div class="imu-group">
          <h5>Acceleració</h5>
          <div class="axis-values">
            <span v-for="axis in ['x', 'y', 'z']" :key="`accel-${axis}`" :style="{ '--axis-color': AXIS_COLORS[axis] }">
              <b>{{ axis.toUpperCase() }}</b> {{ formatNumber(lastData?.accel?.[axis]) }} g
            </span>
          </div>
          <TelemetryChart
            id="accelChart"
            label="Gràfica temporal de l’acceleròmetre"
            :series="accelSeries"
            :references="[{ label: '0 g', value: 0, color: '#81808a' }]"
            unit="g"
            empty-message="Esperant lectures de l’acceleròmetre."
          />
        </div>
        <div class="imu-group">
          <h5>Velocitat angular</h5>
          <div class="axis-values">
            <span v-for="axis in ['x', 'y', 'z']" :key="`gyro-${axis}`" :style="{ '--axis-color': AXIS_COLORS[axis] }">
              <b>{{ axis.toUpperCase() }}</b> {{ formatNumber(lastData?.gyro?.[axis]) }} °/s
            </span>
          </div>
          <TelemetryChart
            id="gyroChart"
            label="Gràfica temporal del giroscopi"
            :series="gyroSeries"
            :references="[{ label: '0 °/s', value: 0, color: '#81808a' }]"
            unit="°/s"
            empty-message="Esperant lectures del giroscopi."
          />
        </div>
      </div>
    </section>

    <div class="sensor-grid">
      <section class="telemetry-card battery-card">
        <div class="card-heading">
          <div>
            <h4>Bateria i carregador USB</h4>
            <p>Estimació a partir de vSense · GPIO4.</p>
          </div>
        </div>
        <template v-if="battery">
          <div class="battery-state" :class="battery.usbConnected ? 'charging' : battery.level">
            <span class="battery-icon" aria-hidden="true">{{ battery.usbConnected ? '⚡' : '▰' }}</span>
            <span>{{ battery.usbConnected ? 'Carregador USB connectat' : 'Carregador USB desconnectat · bateria' }}</span>
          </div>
          <div class="battery-reading">
            <strong>Vbat {{ battery.voltage.toFixed(2) }} V</strong>
            <span>{{ battery.percentage }}%</span>
          </div>
          <div
            class="battery-track"
            role="progressbar"
            aria-label="Nivell estimat de bateria"
            :aria-valuenow="battery.percentage"
            aria-valuemin="0"
            aria-valuemax="100"
          >
            <span :class="battery.usbConnected ? 'fill-charging' : `fill-${battery.level}`" :style="{ width: `${battery.percentage}%` }"></span>
          </div>
          <p class="battery-detail">vSense: {{ battery.vSense.toFixed(3) }} V</p>
        </template>
        <p v-else class="chart-hint">Esperant lectures de vSense.</p>
      </section>

      <section class="telemetry-card actuators-card">
        <div class="card-heading">
          <div>
            <h4>Control d’actuadors</h4>
            <p>L’estat indicat es sincronitza amb la telemetria.</p>
          </div>
          <span class="telemetry-source">camps 21–23</span>
        </div>

        <div class="actuator-row">
          <div class="actuator-info">
            <strong>Buzzer</strong>
            <span class="state-chip" :class="{ active: actuatorStates.buzzer }">
              {{ actuatorStates.buzzer ? 'ON' : 'OFF' }}
            </span>
          </div>
          <div class="actuator-actions">
            <label class="volume-picker">
              <span class="visually-hidden">Volum del buzzer</span>
              <select v-model="buzzerVolume" aria-label="Volum del buzzer" :disabled="status !== 'connected' || actuatorSending">
                <option>V1</option>
                <option>V2</option>
                <option>V3</option>
              </select>
            </label>
            <button type="button" class="small-button" :disabled="status !== 'connected' || actuatorSending" @click="sendActuator('buzzer', 'on', buzzerVolume)">
              Activa
            </button>
            <button type="button" class="small-button muted-button" :disabled="status !== 'connected' || actuatorSending" @click="sendActuator('buzzer', 'off')">
              Atura
            </button>
          </div>
        </div>

        <div class="actuator-row">
          <div class="actuator-info">
            <strong>Motor de vibració</strong>
            <span class="state-chip" :class="{ active: actuatorStates.motor }">
              {{ actuatorStates.motor ? 'ON' : 'OFF' }}
            </span>
          </div>
          <div class="actuator-actions">
            <button type="button" class="small-button" :disabled="status !== 'connected' || actuatorSending" @click="sendActuator('motor', 'on')">
              ON
            </button>
            <button type="button" class="small-button muted-button" :disabled="status !== 'connected' || actuatorSending" @click="sendActuator('motor', 'off')">
              OFF
            </button>
          </div>
        </div>

        <div class="actuator-row">
          <div class="actuator-info">
            <strong>LEDs WS2812B</strong>
            <span class="state-chip" :class="{ active: actuatorStates.leds }">
              {{ actuatorStates.leds ? 'ON' : 'OFF' }}
            </span>
          </div>
          <div class="actuator-actions">
            <button type="button" class="small-button" :disabled="status !== 'connected' || actuatorSending" @click="sendActuator('leds', 'on')">
              ON
            </button>
            <button type="button" class="small-button muted-button" :disabled="status !== 'connected' || actuatorSending" @click="sendActuator('leds', 'off')">
              OFF
            </button>
          </div>
        </div>

        <p v-if="actuatorFeedback" class="actuator-feedback" :class="`feedback-${actuatorFeedbackType}`" role="status" aria-live="polite">
          {{ actuatorFeedback }}
        </p>
      </section>
    </div>
  </section>
</template>

<style scoped>
.telemetry-dashboard {
  display: grid;
  gap: 18px;
  margin-top: 24px;
}

.dashboard-heading,
.card-heading,
.reading-value,
.battery-reading,
.actuator-info,
.actuator-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.dashboard-heading {
  align-items: flex-end;
  padding: 4px 0;
}

.eyebrow {
  color: #77718a;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

.dashboard-heading h3 {
  margin: 4px 0 0;
  color: #282333;
  font-size: 23px;
}

.sample-note,
.telemetry-source {
  color: #898392;
  font-size: 12px;
}

.telemetry-card {
  min-width: 0;
  border: 1px solid #e6e2ec;
  border-radius: 15px;
  padding: 19px;
  background: #fff;
}

.card-heading {
  align-items: flex-start;
  margin-bottom: 12px;
}

.card-heading h4 {
  margin: 0 0 4px;
  color: #302b39;
  font-size: 16px;
}

.card-heading p,
.chart-hint {
  margin: 0;
  color: #898392;
  font-size: 12px;
}

.channel-picker,
.volume-picker {
  display: flex;
  align-items: center;
  gap: 8px;
  color: #716b7d;
  font-size: 12px;
  white-space: nowrap;
}

.channel-picker select,
.volume-picker select {
  border: 1px solid #ded9e6;
  border-radius: 8px;
  padding: 8px 10px;
  background: #fff;
  color: #302b39;
  font: inherit;
}

.chart-hint {
  margin-top: 8px;
}

.sensor-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18px;
}

.reading-value {
  justify-content: flex-start;
  margin: 4px 0 10px;
}

.reading-value strong {
  color: #302b39;
  font-size: 25px;
  font-variant-numeric: tabular-nums;
}

.reading-value span {
  color: #898392;
  font-size: 13px;
}

.meter-track,
.battery-track {
  height: 7px;
  overflow: hidden;
  border-radius: 999px;
  margin-bottom: 8px;
  background: #efedf2;
}

.meter-track span,
.battery-track span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: #d65b50;
  transition: width 180ms ease;
}

.meter-track .softpot-meter {
  background: #368b70;
}

.imu-card {
  grid-column: 1 / -1;
}

.imu-readings {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}

.imu-group {
  min-width: 0;
  border: 1px solid #efedf2;
  border-radius: 11px;
  padding: 13px;
}

.imu-group h5 {
  margin: 0 0 10px;
  color: #4a4554;
  font-size: 13px;
}

.axis-values {
  display: flex;
  flex-wrap: wrap;
  gap: 7px 12px;
  margin-bottom: 5px;
  color: #615b6c;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.axis-values b {
  color: var(--axis-color);
}

.battery-state {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 10px 0 15px;
  color: #47774e;
  font-size: 13px;
  font-weight: 650;
}

.battery-state.charging {
  color: #a87417;
}

.battery-state.low {
  color: #b03e3e;
}

.battery-state.medium {
  color: #a87417;
}

.battery-state.good {
  color: #47774e;
}

.battery-icon {
  display: inline-grid;
  width: 26px;
  height: 26px;
  place-items: center;
  border-radius: 8px;
  background: #eff8ef;
}

.battery-state.charging .battery-icon {
  background: #fff6df;
}

.battery-reading {
  margin-bottom: 8px;
  color: #302b39;
}

.battery-reading strong {
  font-size: 25px;
  font-variant-numeric: tabular-nums;
}

.battery-reading span {
  color: #716b7d;
  font-size: 14px;
  font-weight: 700;
}

.battery-track {
  height: 11px;
}

.battery-track .fill-good {
  background: #42a46b;
}

.battery-track .fill-medium {
  background: #d49a32;
}

.battery-track .fill-low {
  background: #d64e4e;
}

.battery-track .fill-charging {
  background: #d49a32;
}

.battery-detail {
  margin: 0;
  color: #898392;
  font-size: 12px;
}

.actuators-card {
  min-width: 0;
}

.actuator-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  border-top: 1px solid #efedf2;
  padding: 12px 0;
}

.actuator-info {
  justify-content: flex-start;
  flex-wrap: wrap;
}

.actuator-info strong {
  color: #373241;
  font-size: 13px;
}

.state-chip {
  border-radius: 999px;
  padding: 3px 8px;
  background: #f0eef3;
  color: #77718a;
  font-size: 10px;
  font-weight: 750;
}

.state-chip.active {
  background: #e8f7ed;
  color: #267044;
}

.actuator-actions {
  justify-content: flex-end;
  flex-wrap: wrap;
}

.small-button {
  border: 1px solid #dcd3e8;
  border-radius: 7px;
  padding: 7px 9px;
  background: #f7f3fc;
  color: #5e4188;
  cursor: pointer;
  font: inherit;
  font-size: 12px;
  font-weight: 650;
}

.small-button:disabled,
.volume-picker select:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.muted-button {
  border-color: #e4e0e9;
  background: #fff;
  color: #686273;
}

.actuator-feedback {
  margin: 7px 0 0;
  border-radius: 8px;
  padding: 9px 11px;
  font-size: 12px;
}

.feedback-info {
  background: #f2f0f5;
  color: #514a5e;
}

.feedback-success {
  background: #effaf3;
  color: #267044;
}

.feedback-error {
  background: #fff3f3;
  color: #a13636;
}

.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  clip-path: inset(50%);
}

@media (max-width: 760px) {
  .sensor-grid,
  .imu-readings {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 560px) {
  .dashboard-heading,
  .card-heading {
    align-items: flex-start;
    flex-direction: column;
  }

  .telemetry-card {
    padding: 15px;
  }

  .actuator-row {
    align-items: flex-start;
    flex-direction: column;
  }

  .actuator-actions {
    justify-content: flex-start;
  }
}
</style>
