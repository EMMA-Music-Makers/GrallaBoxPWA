<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';

const props = defineProps({
  client: { type: Object, required: true },
  status: { type: String, required: true }
});

const device = reactive({
  files: [],
  patches: [],
  fileIndex: 0,
  fileName: 'none',
  patchIndex: -1,
  patchName: 'none',
  patchCount: 0,
  voices: 0,
  playing: false,
  wifi: false,
  ip: ''
});

const selectedFile = ref('');
const selectedPatch = ref('');
const message = ref('');
const commandInFlight = ref(false);
const isConnected = computed(() => props.status === 'connected');

let unsubscribe = null;

function handleMessage(rawMessage) {
  let event;
  try {
    event = JSON.parse(rawMessage);
  } catch {
    message.value = rawMessage;
    return;
  }

  if (event.type === 'status') {
    device.fileIndex = event.fileIndex || 0;
    device.fileName = event.file || 'none';
    device.patchIndex = Number.isInteger(event.patchIndex) ? event.patchIndex : -1;
    device.patchName = event.patch || 'none';
    device.patchCount = event.patchCount || 0;
    device.voices = event.voices || 0;
    device.playing = Boolean(event.playing);
    device.wifi = Boolean(event.wifi);
    device.ip = event.ip || '';
  } else if (event.type === 'files_begin') {
    device.files = [];
  } else if (event.type === 'file') {
    device.files.push(event);
  } else if (event.type === 'files_end') {
    if (!selectedFile.value || !device.files.some((file) => String(file.index) === selectedFile.value)) {
      const activeFile = device.files.find((file) => file.active);
      selectedFile.value = activeFile ? String(activeFile.index) : '';
    }
    message.value = `${event.count} SoundFont(s) disponibles.`;
  } else if (event.type === 'patches_begin') {
    device.patches = [];
  } else if (event.type === 'patch') {
    device.patches.push(event);
  } else if (event.type === 'patches_end') {
    if (!selectedPatch.value || !device.patches.some((patch) => String(patch.index) === selectedPatch.value)) {
      const activePatch = device.patches.find((patch) => patch.active);
      selectedPatch.value = activePatch ? String(activePatch.index) : '';
    }
    device.patchCount = event.count;
    message.value = `${event.count} patch(es) disponibles.`;
  } else if (event.type === 'result') {
    message.value = event.message || (event.ok ? 'Ordre completat.' : 'L’ordre ha fallat.');
    if (!event.ok) message.value = `Error: ${message.value}`;
  }
}

async function sendCommand(command) {
  if (!isConnected.value || commandInFlight.value) return;
  commandInFlight.value = true;
  try {
    await props.client.sendMessage(command);
  } catch (error) {
    message.value = `Error BLE: ${error?.message || String(error)}`;
  } finally {
    commandInFlight.value = false;
  }
}

function requestFiles() {
  device.files = [];
  return sendCommand('FILES');
}

function requestPatches() {
  device.patches = [];
  return sendCommand('PATCHES');
}

function loadSelectedFile() {
  if (selectedFile.value) sendCommand(`FILE:${selectedFile.value}`);
}

function selectSelectedPatch() {
  if (selectedPatch.value !== '') sendCommand(`PATCH:${selectedPatch.value}`);
}

onMounted(() => {
  unsubscribe = props.client.subscribe((event) => {
    if (event.type === 'message') handleMessage(event.message);
  });
  if (isConnected.value) requestFiles();
});

watch(isConnected, (connected, wasConnected) => {
  if (connected && !wasConnected) requestFiles();
});

onBeforeUnmount(() => {
  unsubscribe?.();
});
</script>

<template>
  <section class="soundbox-controls" aria-label="Controls del SoundBox">
    <div class="status-grid">
      <div>
        <span class="label">SoundFont actiu</span>
        <strong>{{ device.fileName }}</strong>
      </div>
      <div>
        <span class="label">Patch actiu</span>
        <strong>#{{ device.patchIndex }} · {{ device.patchName }}</strong>
      </div>
      <div>
        <span class="label">Àudio</span>
        <strong>{{ device.playing ? 'Reproduint' : 'Aturat' }} · {{ device.voices }} veus</strong>
      </div>
      <div>
        <span class="label">Wi-Fi</span>
        <strong>{{ device.wifi ? `Actiu · ${device.ip}` : 'Aturat' }}</strong>
      </div>
    </div>

    <section class="control-section" aria-labelledby="soundbox-wifi-title">
      <h3 id="soundbox-wifi-title">Actualització de la targeta SD</h3>
      <div class="button-row">
        <button
          type="button"
          class="button button-primary"
          :disabled="!isConnected || commandInFlight || device.wifi"
          @click="sendCommand('WIFI:OPEN')"
        >
          Obrir Wi-Fi
        </button>
        <button
          type="button"
          class="button button-secondary"
          :disabled="!isConnected || commandInFlight || !device.wifi"
          @click="sendCommand('WIFI:CLOSE')"
        >
          Tancar Wi-Fi
        </button>
        <a
          v-if="device.wifi"
          class="button button-link"
          :href="`http://${device.ip || '192.168.4.1'}/`"
          target="_blank"
          rel="noreferrer"
        >
          Obrir pàgina SD
        </a>
      </div>
      <p v-if="device.wifi" class="help-copy">
        Connecta’t a la xarxa <strong>SoundBox-SD</strong> amb la clau
        <strong>soundboxsd</strong> i obre <strong>http://{{ device.ip || '192.168.4.1' }}/</strong>.
        Tanca el Wi-Fi en acabar; la seqüència de prova també l’apaga automàticament.
      </p>
      <p v-else class="help-copy">
        El punt d’accés només s’activa per actualitzar la SD. No es pot substituir el SoundFont actiu.
      </p>
    </section>

    <section class="control-section" aria-labelledby="soundbox-files-title">
      <div class="section-heading">
        <h3 id="soundbox-files-title">SoundFonts i patches</h3>
        <button
          type="button"
          class="button button-secondary button-small"
          :disabled="!isConnected || commandInFlight"
          @click="requestFiles"
        >
          Refrescar fitxers
        </button>
      </div>
      <div class="selection-row">
        <label>
          Fitxer
          <select v-model="selectedFile" :disabled="!isConnected || !device.files.length">
            <option value="" disabled>Tria un SoundFont</option>
            <option v-for="file in device.files" :key="file.index" :value="String(file.index)">
              {{ file.index }} · {{ file.name }}{{ file.active ? ' (actiu)' : '' }}
            </option>
          </select>
        </label>
        <button
          type="button"
          class="button button-secondary"
          :disabled="!isConnected || commandInFlight || !selectedFile"
          @click="loadSelectedFile"
        >
          Carregar fitxer
        </button>
      </div>
      <div class="selection-row">
        <label>
          Patch
          <select v-model="selectedPatch" :disabled="!isConnected || !device.patches.length">
            <option value="" disabled>Tria un patch</option>
            <option v-for="patch in device.patches" :key="patch.index" :value="String(patch.index)">
              #{{ patch.index }} · {{ patch.name }}{{ patch.active ? ' (actiu)' : '' }}
            </option>
          </select>
        </label>
        <button
          type="button"
          class="button button-secondary"
          :disabled="!isConnected || commandInFlight || !device.patches.length"
          @click="selectSelectedPatch"
        >
          Seleccionar patch
        </button>
        <button
          type="button"
          class="button button-secondary"
          :disabled="!isConnected || commandInFlight || !device.fileName || device.fileName === 'none'"
          @click="requestPatches"
        >
          Llistar patches
        </button>
      </div>
    </section>

    <section class="control-section" aria-labelledby="soundbox-test-title">
      <h3 id="soundbox-test-title">Seqüència de prova interna</h3>
      <p class="help-copy">Reprodueix una seqüència integrada al firmware amb el SoundFont i el patch seleccionats.</p>
      <div class="button-row">
        <button
          type="button"
          class="button button-primary"
          :disabled="!isConnected || commandInFlight || device.fileName === 'none'"
          @click="sendCommand('TEST:PLAY')"
        >
          Iniciar prova
        </button>
        <button
          type="button"
          class="button button-secondary"
          :disabled="!isConnected || commandInFlight"
          @click="sendCommand('TEST:STOP')"
        >
          Aturar prova
        </button>
      </div>
    </section>

    <p v-if="message" class="message" role="status" aria-live="polite">{{ message }}</p>
    <p v-else class="help-copy">Connecta el SoundBox per consultar l’estat i enviar ordres BLE.</p>
  </section>
</template>

<style scoped>
.soundbox-controls {
  margin-top: 18px;
}

.status-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin-bottom: 18px;
}

.status-grid > div {
  min-width: 0;
  border: 1px solid #ebe7f0;
  border-radius: 10px;
  padding: 10px 12px;
  background: #fbfaff;
}

.label {
  display: block;
  margin-bottom: 4px;
  color: #77718a;
  font-size: 12px;
  font-weight: 700;
}

.status-grid strong {
  display: block;
  overflow-wrap: anywhere;
  font-size: 14px;
}

.control-section {
  border-top: 1px solid #ebe7f0;
  padding: 16px 0;
}

.control-section h3 {
  margin: 0 0 12px;
  font-size: 16px;
}

.section-heading,
.button-row,
.selection-row {
  display: flex;
  align-items: flex-end;
  flex-wrap: wrap;
  gap: 10px;
}

.section-heading {
  align-items: center;
  justify-content: space-between;
}

.selection-row {
  margin-top: 10px;
}

.selection-row label {
  display: grid;
  flex: 1 1 220px;
  gap: 5px;
  color: #625c70;
  font-size: 13px;
  font-weight: 650;
}

.selection-row select {
  min-width: 0;
  border: 1px solid #ded9e6;
  border-radius: 8px;
  padding: 10px;
  background: #fff;
  color: #272330;
  font: inherit;
}

.button {
  border: 1px solid #e4e0e9;
  border-radius: 9px;
  padding: 10px 14px;
  background: #fff;
  color: #514a5e;
  font: inherit;
  font-size: 14px;
  font-weight: 650;
  text-decoration: none;
  cursor: pointer;
}

.button-primary {
  border-color: transparent;
  background: #62428f;
  color: #fff;
}

.button-link {
  background: #f8f3ff;
  border-color: #d8c8f4;
  color: #62428f;
}

.button-small {
  padding: 7px 10px;
  font-size: 12px;
}

.button:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.help-copy,
.message {
  margin: 10px 0 0;
  color: #77718a;
  font-size: 13px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.message {
  color: #514a5e;
  font-weight: 600;
}

@media (max-width: 520px) {
  .status-grid {
    grid-template-columns: 1fr;
  }
}
</style>
