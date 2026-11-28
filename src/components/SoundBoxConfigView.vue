<script setup>
import SoundBoxControls from './SoundBoxControls.vue';

defineProps({
  client: { type: Object, required: true },
  status: { type: String, required: true }
});

const emit = defineEmits(['back']);
</script>

<template>
  <section class="config-view">
    <button class="back-button" type="button" @click="emit('back')">
      <span aria-hidden="true">←</span> Tornar a l’inici
    </button>

    <header class="view-heading">
      <div>
        <p class="eyebrow">Configuració</p>
        <h2>Configuració SoundBox</h2>
        <p class="view-description">
          Gestiona la targeta SD, el SoundFont, els patches i la reproducció de prova.
        </p>
      </div>
      <span class="status-badge" :class="{ connected: status === 'connected' }">
        {{ status === 'connected' ? 'SoundBox connectat' : 'SoundBox desconnectat' }}
      </span>
    </header>

    <SoundBoxControls :client="client" :status="status" />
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

.view-description {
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

.back-button:focus-visible {
  outline: 3px solid #9c73d6;
  outline-offset: 3px;
}

@media (max-width: 640px) {
  .view-heading {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
