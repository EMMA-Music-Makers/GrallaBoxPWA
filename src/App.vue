<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { GrallaBleClient } from './ble/grallaBle.js';
import { SoundBoxBleClient } from './ble/soundboxBle.js';
import GrallaConfigView from './components/GrallaConfigView.vue';
import SoundBoxConfigView from './components/SoundBoxConfigView.vue';

const gralla = new GrallaBleClient();
const soundbox = new SoundBoxBleClient();

const activeView = ref('home');
const grallaStatus = ref(gralla.status);
const grallaError = ref(null);
const grallaLastData = ref(null);

const soundboxStatus = ref(soundbox.status);
const soundboxError = ref(null);

let unsubGralla = null;
let unsubSoundbox = null;

onMounted(() => {
  unsubGralla = gralla.subscribe((ev) => {
    if (ev.type === 'status') {
      grallaStatus.value = ev.status;
      grallaError.value = ev.error;
    } else if (ev.type === 'data') {
      grallaLastData.value = ev.data;
    }
  });

  unsubSoundbox = soundbox.subscribe((ev) => {
    if (ev.type === 'status') {
      soundboxStatus.value = ev.status;
      soundboxError.value = ev.error;
    }
  });
});

onBeforeUnmount(() => {
  unsubGralla?.();
  unsubSoundbox?.();
  gralla.disconnect();
  soundbox.disconnect();
});

async function handleConnectGralla() {
  try {
    await gralla.connect();
  } catch {
    // L'estat 'error' ja queda reflectit per la subscripció
  }
}

async function handleConnectSoundbox() {
  try {
    await soundbox.connect();
  } catch {
    // L'estat 'error' ja queda reflectit per la subscripció
  }
}
</script>

<template>
  <main class="app-shell">
    <header class="app-header">
      <div>
        <p class="eyebrow">GrallaBox</p>
        <h1>Control dels instruments</h1>
      </div>
      <span class="connection-badge" :class="`is-${grallaStatus}`">
        Gralla · {{ grallaStatus }}
      </span>
    </header>

    <section v-if="activeView === 'home'" class="home-view">
      <div class="device-grid">
        <section class="device-card">
          <div class="device-heading">
            <div>
              <p class="eyebrow">Instrument 01</p>
              <h2>Gralla</h2>
            </div>
            <span class="connection-badge" :class="`is-${grallaStatus}`">{{ grallaStatus }}</span>
          </div>
          <div class="device-actions">
            <button
              type="button"
              class="button button-primary"
              :disabled="grallaStatus === 'connecting' || grallaStatus === 'connected'"
              @click="handleConnectGralla"
            >
              {{ grallaStatus === 'connecting' ? 'Connectant…' : 'Connectar' }}
            </button>
            <button
              type="button"
              class="button button-secondary"
              :disabled="grallaStatus !== 'connected'"
              @click="gralla.disconnect()"
            >
              Desconnectar
            </button>
            <button
              type="button"
              class="button button-config"
              aria-label="Configuració gralla"
              title="Configuració gralla"
              @click="activeView = 'gralla-config'"
            >
              <span aria-hidden="true">⚙</span>
              <span>Configuració</span>
            </button>
          </div>
          <p v-if="grallaError" class="error-message" role="alert">Error: {{ grallaError }}</p>
          <p v-if="grallaLastData" class="reading-summary">
            Pressió {{ grallaLastData.pressure }} · SoftPot {{ grallaLastData.softPot }}
          </p>
          <p v-else class="muted-copy">Encara no s’han rebut lectures.</p>
        </section>

        <section class="device-card">
          <div class="device-heading">
            <div>
              <p class="eyebrow">Instrument 02</p>
              <h2>SoundBox</h2>
            </div>
            <span class="connection-badge" :class="`is-${soundboxStatus}`">{{ soundboxStatus }}</span>
          </div>
          <div class="device-actions">
            <button
              type="button"
              class="button button-primary"
              :disabled="soundboxStatus === 'connecting' || soundboxStatus === 'connected'"
              @click="handleConnectSoundbox"
            >
              {{ soundboxStatus === 'connecting' ? 'Connectant…' : 'Connectar' }}
            </button>
            <button
              type="button"
              class="button button-secondary"
              :disabled="soundboxStatus !== 'connected'"
              @click="soundbox.disconnect()"
            >
              Desconnectar
            </button>
            <button
              type="button"
              class="button button-config"
              aria-label="Configuració SoundBox"
              title="Configuració SoundBox"
              @click="activeView = 'soundbox-config'"
            >
              <span aria-hidden="true">⚙</span>
              <span>Configuració</span>
            </button>
          </div>
          <p v-if="soundboxError" class="error-message" role="alert">Error: {{ soundboxError }}</p>
        </section>
      </div>
    </section>

    <KeepAlive>
      <GrallaConfigView
        v-if="activeView === 'gralla-config'"
        :client="gralla"
        :status="grallaStatus"
        :last-data="grallaLastData"
        @back="activeView = 'home'"
      />
    </KeepAlive>

    <KeepAlive>
      <SoundBoxConfigView
        v-if="activeView === 'soundbox-config'"
        :client="soundbox"
        :status="soundboxStatus"
        @back="activeView = 'home'"
      />
    </KeepAlive>
  </main>
</template>

<style scoped>
.app-shell {
  width: min(100% - 40px, 960px);
  margin: 0 auto;
  padding: 36px 0 64px;
  text-align: left;
}

.app-header,
.device-heading,
.device-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.app-header {
  margin-bottom: 32px;
}

.app-header h1 {
  margin: 4px 0 0;
  font-size: clamp(30px, 5vw, 42px);
  letter-spacing: -1.2px;
}

.eyebrow {
  color: #77718a;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

.connection-badge {
  display: inline-flex;
  align-items: center;
  border: 1px solid #e6e2ec;
  border-radius: 999px;
  padding: 6px 11px;
  color: #625c70;
  font-size: 12px;
  font-weight: 700;
  text-transform: capitalize;
  white-space: nowrap;
}

.connection-badge.is-connected {
  border-color: #b7e3cb;
  background: #effaf3;
  color: #267044;
}

.connection-badge.is-error {
  border-color: #f0c2c2;
  background: #fff3f3;
  color: #a13636;
}

.button:focus-visible {
  outline: 3px solid #9c73d6;
  outline-offset: 3px;
}

.device-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18px;
  margin-top: 22px;
}

.device-card {
  min-width: 0;
  border: 1px solid #e6e2ec;
  border-radius: 16px;
  padding: 20px;
  background: #fff;
}

.device-heading {
  align-items: flex-start;
  margin-bottom: 20px;
}

.device-heading h2 {
  margin: 4px 0 0;
}

.device-actions {
  justify-content: flex-start;
  flex-wrap: wrap;
  gap: 10px;
}

.button {
  border: 1px solid transparent;
  border-radius: 9px;
  padding: 10px 14px;
  font: inherit;
  font-size: 14px;
  font-weight: 650;
  cursor: pointer;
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

.button-config {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  border-color: #d8c8f4;
  background: #f8f3ff;
  color: #62428f;
}

.button-config span:first-child {
  font-size: 18px;
}

.button:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.error-message {
  margin-top: 15px;
  color: #a13636;
  font-size: 14px;
}

.reading-summary,
.muted-copy {
  margin-top: 17px;
  color: #615b6c;
  font-size: 14px;
  overflow-wrap: anywhere;
}

.muted-copy {
  color: #8a8494;
}

@media (max-width: 640px) {
  .app-shell {
    width: min(100% - 28px, 960px);
    padding-top: 24px;
  }

  .app-header {
    align-items: flex-start;
  }

  .app-header > .connection-badge {
    display: none;
  }

  .device-grid {
    grid-template-columns: 1fr;
  }

}
</style>