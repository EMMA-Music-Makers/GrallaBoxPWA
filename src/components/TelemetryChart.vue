<script setup>
import { nextTick, onActivated, onBeforeUnmount, onMounted, ref, watch } from 'vue';

const props = defineProps({
  id: { type: String, default: undefined },
  label: { type: String, default: 'Gràfica temporal de lectures' },
  series: { type: Array, default: () => [] },
  references: { type: Array, default: () => [] },
  min: { type: Number, default: null },
  max: { type: Number, default: null },
  unit: { type: String, default: '' },
  emptyMessage: { type: String, default: 'Esperant lectures…' }
});

const canvas = ref(null);
let resizeObserver = null;

function axisLabel(value) {
  const rounded = Math.abs(value) >= 1000 ? Math.round(value) : Number(value.toFixed(1));
  return props.unit ? `${rounded} ${props.unit}` : String(rounded);
}

function drawChart() {
  const element = canvas.value;
  if (!element) return;

  const bounds = element.getBoundingClientRect();
  const width = Math.floor(bounds.width);
  const height = Math.floor(bounds.height);
  if (width <= 0 || height <= 0) return;

  const ratio = window.devicePixelRatio || 1;
  element.width = Math.round(width * ratio);
  element.height = Math.round(height * ratio);

  const context = element.getContext('2d');
  if (!context) return;
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, width, height);

  const margin = { top: 12, right: 12, bottom: 25, left: 62 };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  if (plotWidth <= 0 || plotHeight <= 0) return;

  const readings = props.series.flatMap((line) => line.data).filter(Number.isFinite);
  const referenceValues = props.references.map((line) => line.value).filter(Number.isFinite);
  const allValues = [...readings, ...referenceValues];
  let low = props.min ?? (allValues.length ? Math.min(...allValues) : 0);
  let high = props.max ?? (allValues.length ? Math.max(...allValues) : 1);
  if (props.min === null && props.max === null) {
    const padding = (high - low) * 0.08 || 1;
    low -= padding;
    high += padding;
  }
  if (low === high) {
    low -= 1;
    high += 1;
  }

  const x = (index) => margin.left + index * plotWidth;
  const y = (value) => margin.top + ((high - value) / (high - low)) * plotHeight;

  context.font = '11px system-ui, sans-serif';
  context.textAlign = 'right';
  context.textBaseline = 'middle';
  context.lineWidth = 1;
  for (let tick = 0; tick <= 4; tick += 1) {
    const value = high - ((high - low) * tick) / 4;
    const tickY = margin.top + (plotHeight * tick) / 4;
    context.strokeStyle = '#e9e5ee';
    context.beginPath();
    context.moveTo(margin.left, tickY);
    context.lineTo(width - margin.right, tickY);
    context.stroke();
    context.fillStyle = '#77718a';
    context.fillText(axisLabel(value), margin.left - 7, tickY);
  }

  for (const reference of props.references) {
    if (!Number.isFinite(reference.value)) continue;
    const referenceY = y(reference.value);
    if (referenceY < margin.top || referenceY > margin.top + plotHeight) continue;
    context.save();
    context.strokeStyle = reference.color;
    context.lineWidth = 1.5;
    context.setLineDash([5, 4]);
    context.beginPath();
    context.moveTo(margin.left, referenceY);
    context.lineTo(width - margin.right, referenceY);
    context.stroke();
    context.restore();
  }

  const sampleCount = Math.max(1, ...props.series.map((line) => line.data.length));
  for (const line of props.series) {
    const values = line.data;
    if (!values.length) continue;
    const firstX = sampleCount <= 1
      ? width - margin.right
      : margin.left + ((sampleCount - values.length) / (sampleCount - 1)) * plotWidth;
    const stepX = sampleCount <= 1 ? 0 : plotWidth / (sampleCount - 1);

    context.strokeStyle = line.color;
    context.lineWidth = 1.8;
    context.lineJoin = 'round';
    context.lineCap = 'round';
    context.beginPath();
    values.forEach((value, index) => {
      const pointX = firstX + index * stepX;
      const pointY = y(value);
      if (index === 0) context.moveTo(pointX, pointY);
      else context.lineTo(pointX, pointY);
    });
    context.stroke();
  }
}

watch(
  () => [props.series, props.references, props.min, props.max, props.unit],
  drawChart,
  { deep: true, flush: 'post' }
);

onMounted(async () => {
  await nextTick();
  drawChart();
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(drawChart);
    resizeObserver.observe(canvas.value.parentElement);
  }
  window.addEventListener('resize', drawChart);
});

onActivated(async () => {
  await nextTick();
  drawChart();
});

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
  window.removeEventListener('resize', drawChart);
});
</script>

<template>
  <div class="chart-container">
    <canvas :id="id" ref="canvas" class="chart-canvas" role="img" :aria-label="label">
      El navegador no permet mostrar gràfiques en canvas.
    </canvas>
    <p v-if="!series.some((line) => line.data.length)" class="chart-empty">
      {{ emptyMessage }}
    </p>
    <div v-if="series.length > 1 || references.length" class="chart-legend">
      <span v-for="line in series" :key="line.label" class="legend-item">
        <i :style="{ backgroundColor: line.color }"></i>{{ line.label }}
      </span>
      <span v-for="line in references" :key="line.label" class="legend-item">
        <i class="legend-reference" :style="{ borderColor: line.color }"></i>{{ line.label }}
      </span>
    </div>
  </div>
</template>

<style scoped>
.chart-container {
  position: relative;
  width: 100%;
  min-width: 0;
}

.chart-canvas {
  display: block;
  width: 100%;
  height: 210px;
}

.chart-empty {
  margin: 0;
  padding: 8px 0 0 62px;
  color: #898392;
  font-size: 12px;
}

.chart-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 7px 14px;
  padding: 5px 0 0 62px;
}

.legend-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: #6f697a;
  font-size: 11px;
}

.legend-item i {
  display: inline-block;
  width: 12px;
  height: 3px;
  border-radius: 2px;
}

.legend-item .legend-reference {
  height: 0;
  border-top: 2px dashed;
  background: transparent !important;
}
</style>
