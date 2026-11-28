<script setup>
import { computed, reactive, ref, watch } from 'vue';
import {
  createDefaultGrallaConfig,
  loadGrallaConfig,
  saveGrallaConfig,
  validateGrallaConfig
} from '../config/grallaConfig.js';
import GrallaTelemetryDashboard from './GrallaTelemetryDashboard.vue';

const props = defineProps({
  client: { type: Object, required: true },
  status: { type: String, required: true },
  lastData: { type: Object, default: null }
});

const emit = defineEmits(['back']);
const settings = reactive(createDefaultGrallaConfig());
const feedback = ref('');
const feedbackType = ref('info');
const sending = ref(false);
const baselines = reactive(Array(12).fill(null));
const touchStates = reactive(Array(12).fill(false));
const hasCurrentData = computed(() =>
  Array.isArray(props.lastData?.touch) && props.lastData.touch.length === 12
);

try {
  Object.assign(settings, loadGrallaConfig());
} catch (error) {
  feedback.value = error?.message || String(error);
  feedbackType.value = 'error';
}

function resetTouchStates() {
  for (let index = 0; index < 12; index += 1) {
    baselines[index] = settings.touchRest?.[index] ?? null;
    touchStates[index] = false;
  }
}

function updateTouchStates(readings) {
  if (!Array.isArray(readings) || readings.length !== 12) return;

  const pressValue = Number(settings.pressDelta);
  const releaseValue = Number(settings.releaseDelta);
  const pressDelta = Number.isFinite(pressValue) && pressValue > 0 ? pressValue : 30;
  const releaseDelta = Number.isFinite(releaseValue) && releaseValue > 0 ? releaseValue : 15;

  readings.forEach((value, index) => {
    const reading = Number(value);
    if (!Number.isFinite(reading)) return;
    if (baselines[index] === null) {
      baselines[index] = reading;
      touchStates[index] = false;
      return;
    }

    const decrease = baselines[index] - reading;
    touchStates[index] = touchStates[index]
      ? decrease >= releaseDelta
      : decrease >= pressDelta;
  });
}

resetTouchStates();
watch(() => props.lastData?.touch, updateTouchStates, { deep: true, immediate: true });
watch(
  () => settings.touchRest,
  () => {
    resetTouchStates();
    updateTouchStates(props.lastData?.touch);
  },
  { deep: true }
);
watch(
  () => [settings.pressDelta, settings.releaseDelta],
  () => updateTouchStates(props.lastData?.touch)
);

function showFeedback(message, type = 'info') {
  feedback.value = message;
  feedbackType.value = type;
}

function persistSettings() {
  try {
    Object.assign(settings, saveGrallaConfig(settings));
    showFeedback('Configuració desada en aquest dispositiu.', 'success');
    return true;
  } catch (error) {
    showFeedback(error?.message || String(error), 'error');
    return false;
  }
}

async function sendCurrentSettings() {
  if (sending.value) return;
  if (props.status !== 'connected') {
    showFeedback('Connecta la Gralla abans d’enviar la configuració.', 'error');
    return;
  }

  if (!persistSettings()) return;
  showFeedback(
    'Configuració desada localment. El firmware actual no interpreta aquest JSON per BLE.',
    'error'
  );
}

async function calibrateRest() {
  if (!hasCurrentData.value || sending.value) return;

  try {
    validateGrallaConfig(settings);
    settings.touchRest = [...props.lastData.touch];
    Object.assign(settings, saveGrallaConfig(settings));
  } catch (error) {
    showFeedback(error?.message || String(error), 'error');
    return;
  }

  showFeedback(
    props.status === 'connected'
      ? 'Repòs desat localment. El firmware actual no interpreta calibratges JSON per BLE.'
      : 'Repòs desat localment. Connecta la Gralla per actualitzar les lectures.',
    'success'
  );
}
</script>

<template>
  <section class="config-view">
    <button class="back-button" type="button" @click="emit('back')">
      <span aria-hidden="true">←</span> Tornar a l’inici
    </button>

    <header class="view-heading">
      <div>
        <p class="eyebrow">Configuració</p>
        <h2>Configuració gralla</h2>
        <p class="view-description">
          Ajusta els valors locals i envia’ls a la Gralla quan estigui connectada.
        </p>
      </div>
      <span class="status-badge" :class="{ connected: status === 'connected' }">
        {{ status === 'connected' ? 'Gralla connectada' : 'Gralla desconnectada' }}
      </span>
    </header>

    <form class="settings-card" @submit.prevent="persistSettings">
      <div class="section-heading">
        <div>
          <h3>Llindars i escales</h3>
          <p>Els canvis es desen al navegador. El firmware actual encara no aplica paràmetres JSON per BLE.</p>
        </div>
      </div>

      <div class="settings-grid">
        <label class="field">
          <span>Llindar de baixada / toc</span>
          <span class="field-control">
            <input v-model.number="settings.pressDelta" type="number" min="1" step="1" required />
            <small>pressDelta</small>
          </span>
        </label>
        <label class="field">
          <span>Llindar de pujada / deixada</span>
          <span class="field-control">
            <input v-model.number="settings.releaseDelta" type="number" min="1" step="1" required />
            <small>releaseDelta</small>
          </span>
        </label>
        <label class="field">
          <span>Escala màxima de pressió</span>
          <span class="field-control">
            <input v-model.number="settings.maxPressureScale" type="number" min="1" step="1" required />
            <small>maxPressureScale</small>
          </span>
        </label>
        <label class="field">
          <span>Escala màxima del SoftPot</span>
          <span class="field-control">
            <input v-model.number="settings.softPotMax" type="number" min="1" step="1" required />
            <small>softPotMax</small>
          </span>
        </label>
      </div>

      <div class="form-actions">
        <button class="button button-secondary" type="submit" :disabled="sending">
          Desar canvis
        </button>
        <button
          class="button button-primary"
          type="button"
          :disabled="status !== 'connected' || sending"
          @click="sendCurrentSettings"
        >
          {{ sending ? 'Enviant…' : 'Envia configuració' }}
        </button>
      </div>
    </form>

    <section class="settings-card calibration-card">
      <div class="section-heading">
        <div>
          <h3>Autocalibrar repòs</h3>
          <p>Captura les lectures tàctils actuals com a repòs per als 12 canals.</p>
        </div>
        <button
          class="button button-primary"
          type="button"
          :disabled="!hasCurrentData || sending"
          @click="calibrateRest"
        >
          Autocalibrar repòs
        </button>
      </div>

      <p v-if="!hasCurrentData" class="muted-message">
        Esperant una lectura vàlida de la Gralla per mostrar els canals.
      </p>
      <div v-else class="channel-grid">
        <div
          v-for="(reading, index) in lastData.touch"
          :key="index"
          class="channel"
          :class="{ 'channel-active': touchStates[index] }"
          :aria-label="`Canal ${index + 1}: ${touchStates[index] ? 'tocat' : 'repòs'}`"
        >
          <span>Canal {{ index + 1 }}</span>
          <strong>{{ reading }}</strong>
          <small>
            Repòs: {{ baselines[index] ?? '—' }} · {{ touchStates[index] ? 'TOCAT' : 'REPÒS' }}
          </small>
        </div>
      </div>
    </section>

    <GrallaTelemetryDashboard
      :client="client"
      :status="status"
      :last-data="lastData"
      :settings="settings"
    />

    <p
      v-if="feedback"
      class="feedback"
      :class="`feedback-${feedbackType}`"
      :role="feedbackType === 'error' ? 'alert' : 'status'"
      aria-live="polite"
    >
      {{ feedback }}
    </p>
  </section>
</template>

<style scoped>
.config-view {
  padding-bottom: 24px;
}

.back-button {
  border: 0;
  padding: 8px 0;
  background: transparent;
  color: #674892;
  cursor: pointer;
  font: inherit;
  font-size: 14px;
  font-weight: 650;
}

.back-button span {
  margin-right: 5px;
  font-size: 18px;
}

.view-heading {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px;
  margin: 20px 0 24px;
}

.eyebrow {
  color: #77718a;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

.view-heading h2 {
  margin: 5px 0 8px;
  font-size: clamp(28px, 4vw, 36px);
  letter-spacing: -0.8px;
}

.view-description,
.section-heading p {
  color: #716b7d;
  font-size: 14px;
}

.status-badge {
  flex: 0 0 auto;
  border-radius: 999px;
  padding: 8px 12px;
  background: #f2f0f5;
  color: #696374;
  font-size: 13px;
  font-weight: 650;
}

.status-badge.connected {
  background: #effaf3;
  color: #267044;
}

.settings-card {
  margin-top: 18px;
  border: 1px solid #e6e2ec;
  border-radius: 16px;
  padding: 22px;
  background: #fff;
}

.section-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  margin-bottom: 20px;
}

.section-heading h3 {
  margin: 0 0 5px;
  color: #282333;
  font-size: 19px;
}

.settings-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18px;
}

.field {
  display: grid;
  gap: 8px;
  color: #383342;
  font-size: 14px;
  font-weight: 650;
}

.field-control {
  display: flex;
  align-items: center;
  gap: 10px;
  border: 1px solid #ded9e6;
  border-radius: 9px;
  padding: 0 11px;
}

.field-control:focus-within {
  border-color: #9770ca;
  box-shadow: 0 0 0 3px #9770ca24;
}

.field-control input {
  width: 100%;
  min-width: 0;
  border: 0;
  outline: 0;
  padding: 11px 0;
  color: #282333;
  background: transparent;
  font: inherit;
  font-size: 16px;
}

.field-control small {
  flex: 0 0 auto;
  color: #898392;
  font: 12px ui-monospace, Consolas, monospace;
}

.form-actions {
  display: flex;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 22px;
}

.button {
  border: 1px solid transparent;
  border-radius: 9px;
  padding: 10px 15px;
  font: inherit;
  font-size: 14px;
  font-weight: 650;
  cursor: pointer;
}

.button:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.button-primary {
  background: #62428f;
  color: #fff;
}

.button-secondary {
  border-color: #e4e0e9;
  background: #fff;
  color: #514a5e;
}

.button:focus-visible,
.back-button:focus-visible {
  outline: 3px solid #9c73d6;
  outline-offset: 3px;
}

.calibration-card .section-heading {
  align-items: flex-start;
}

.muted-message {
  color: #898392;
  font-size: 14px;
}

.channel-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}

.channel {
  display: grid;
  gap: 5px;
  border: 1px solid #ece8f0;
  border-radius: 10px;
  padding: 12px;
}

.channel span,
.channel small {
  color: #77718a;
  font-size: 12px;
}

.channel strong {
  color: #302b39;
  font-size: 19px;
}

.channel-active {
  border-color: #e11d48;
  background: #e11d48;
  box-shadow: 0 0 0 2px #e11d4833;
}

.channel-active span,
.channel-active strong,
.channel-active small {
  color: #fff;
}

.feedback {
  margin-top: 16px;
  border-radius: 10px;
  padding: 12px 14px;
  font-size: 14px;
}

.feedback-success {
  background: #effaf3;
  color: #267044;
}

.feedback-info {
  background: #f2f0f5;
  color: #514a5e;
}

.feedback-error {
  background: #fff3f3;
  color: #a13636;
}

@media (max-width: 640px) {
  .view-heading,
  .calibration-card .section-heading {
    align-items: flex-start;
    flex-direction: column;
  }

  .settings-card {
    padding: 17px;
  }

  .settings-grid {
    grid-template-columns: 1fr;
  }

  .channel-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
</style>
