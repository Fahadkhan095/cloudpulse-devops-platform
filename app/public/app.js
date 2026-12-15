// app.js - CloudPulse Real-Time SSE & Canvas Telemetry Controller

const MAX_POINTS = 45;
const historyRps = new Array(MAX_POINTS).fill(0);
const historyConns = new Array(MAX_POINTS).fill(0);
const historyCpu = new Array(MAX_POINTS).fill(0);
const historyLatency = new Array(MAX_POINTS).fill(0);

let autoTrafficTimer = null;

document.addEventListener('DOMContentLoaded', () => {
  setupMobileMenu();
  connectSSE();
  fetchRawMetrics();
});

function setupMobileMenu() {
  const btn = document.getElementById('menuBtn');
  const links = document.getElementById('navLinks');
  if (btn && links) {
    btn.addEventListener('click', () => links.classList.toggle('open'));
    links.querySelectorAll('a').forEach(a => a.addEventListener('click', () => links.classList.remove('open')));
  }
}

// Connect to Server-Sent Events (/api/stream) for real-time 1s telemetry
function connectSSE() {
  const statusEl = document.getElementById('sseStatusText');
  const badgeEl = document.getElementById('sseBadge');
  const source = new EventSource('/api/stream');

  source.onopen = () => {
    if (statusEl) statusEl.textContent = 'LIVE • 1s SSE';
    if (badgeEl) badgeEl.style.borderColor = 'rgba(16, 185, 129, 0.45)';
    logEvent('[SSE] Connected to real-time telemetry stream.');
  };

  source.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data);
      updateDashboard(data);
    } catch (err) {
      console.error('SSE parse error:', err);
    }
  };

  source.onerror = () => {
    if (statusEl) statusEl.textContent = 'Reconnecting...';
    if (badgeEl) badgeEl.style.borderColor = 'rgba(239, 68, 68, 0.45)';
  };
}

function updateDashboard(d) {
  setText('metaPod', d.podName);
  setText('metaIp', d.podIp);
  setText('metaNode', d.nodeName);
  setText('metaEnv', `${d.appEnv} (${d.appVersion})`);
  setText('metaUptime', formatUptime(d.uptimeSeconds));
  setText('deployedByText', d.deployedBy);
  setText('lastTimestamp', new Date(d.timestamp).toLocaleTimeString());

  // Health panel
  const healthState = document.getElementById('healthState');
  const healthPanel = document.getElementById('healthPanel');
  if (healthState && healthPanel) {
    if (d.isHealthy) {
      healthState.textContent = 'HEALTHY';
      healthState.classList.remove('unhealthy');
      healthPanel.style.borderColor = 'rgba(16, 185, 129, 0.35)';
    } else {
      healthState.textContent = 'UNHEALTHY (500)';
      healthState.classList.add('unhealthy');
      healthPanel.style.borderColor = 'rgba(239, 68, 68, 0.6)';
    }
  }

  // KPIs
  setText('kpiRps', `${d.rps}/s`);
  setText('kpiTotalReq', d.totalRequests);
  setText('kpiLatency', `${d.p95LatencyMs} ms`);
  setText('kpiAvgLatency', `${d.avgLatencyMs} ms`);
  setText('kpiErrorRate', `${d.errorRatePercent}%`);
  setText('kpiTotalErrors', d.totalErrors);
  setText('kpiCpu', `${d.cpuPercent}%`);
  setText('kpiMem', `${d.memoryRssMB} MB`);
  setText('kpiHeap', `${d.memoryHeapMB} MB`);
  setText('kpiOrders', d.ordersProcessedTotal);
  setText('kpiRevenue', `$${d.revenueUsdTotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}`);

  const cpuBar = document.getElementById('cpuBar');
  if (cpuBar) cpuBar.style.width = `${Math.min(100, d.cpuPercent)}%`;

  // Push chart histories
  pushSeries(historyRps, d.rps);
  pushSeries(historyConns, d.activeConnections);
  pushSeries(historyCpu, d.cpuPercent);
  pushSeries(historyLatency, d.p95LatencyMs);

  drawDualChart('rpsChart', historyRps, '#38bdf8', historyConns, '#818cf8', 10);
  drawDualChart('perfChart', historyCpu, '#f59e0b', historyLatency, '#ef4444', 100);
}

function pushSeries(arr, val) {
  arr.push(val);
  if (arr.length > MAX_POINTS) arr.shift();
}

// Pure HTML5 Canvas Real-Time Dual Line Chart
function drawDualChart(canvasId, seriesA, colorA, seriesB, colorB, minMaxFloor) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  const pad = 18;

  ctx.clearRect(0, 0, w, h);

  // Subtle horizontal grid
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.1)';
  ctx.lineWidth = 1;
  for (let i = 1; i <= 4; i++) {
    const y = (h / 5) * i;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  const maxVal = Math.max(minMaxFloor, ...seriesA, ...seriesB) * 1.15;

  drawLine(ctx, seriesA, colorA, w, h, pad, maxVal, true);
  drawLine(ctx, seriesB, colorB, w, h, pad, maxVal, false);

  // Max scale label
  ctx.fillStyle = 'rgba(148, 163, 184, 0.7)';
  ctx.font = '11px JetBrains Mono, monospace';
  ctx.fillText(`Peak: ${Math.round(maxVal)}`, 8, 14);
}

function drawLine(ctx, data, color, w, h, pad, maxVal, fillArea) {
  const stepX = (w - pad * 2) / (data.length - 1);

  ctx.beginPath();
  data.forEach((val, idx) => {
    const x = pad + idx * stepX;
    const y = h - pad - ((val / maxVal) * (h - pad * 2));
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });

  ctx.strokeStyle = color;
  ctx.lineWidth = 2.4;
  ctx.stroke();

  if (fillArea) {
    ctx.lineTo(pad + (data.length - 1) * stepX, h - pad);
    ctx.lineTo(pad, h - pad);
    ctx.closePath();
    ctx.fillStyle = color + '22';
    ctx.fill();
  }
}

// Traffic & Chaos Engineering Controls
async function sendTrafficBurst(count) {
  logEvent(`[TRAFFIC] Sending ${count} order requests to /api/orders...`);
  const promises = [];
  for (let i = 0; i < count; i++) {
    promises.push(fetch('/api/orders').catch(() => null));
  }
  await Promise.all(promises);
  logEvent(`[TRAFFIC] Burst of ${count} requests completed. Check Grafana & RPS graph!`);
  fetchRawMetrics();
}

function toggleAutoTraffic() {
  const btn = document.getElementById('autoTrafficBtn');
  if (autoTrafficTimer) {
    clearInterval(autoTrafficTimer);
    autoTrafficTimer = null;
    if (btn) btn.textContent = '▶ Start Auto-Traffic';
    logEvent('[AUTO-TRAFFIC] Stopped continuous traffic generator.');
  } else {
    autoTrafficTimer = setInterval(() => {
      const burst = 3 + Math.floor(Math.random() * 5);
      for (let i = 0; i < burst; i++) fetch('/api/orders').catch(() => {});
    }, 1000);
    if (btn) btn.textContent = '⏹ Stop Auto-Traffic';
    logEvent('[AUTO-TRAFFIC] Running continuous background traffic (3-7 req/sec)...');
  }
}

async function injectLatency(ms) {
  const res = await fetch(`/api/simulate/latency?ms=${ms}`, { method: 'POST' });
  const data = await res.json();
  logEvent(`[CHAOS-LATENCY] ${data.message}`);
}

async function triggerErrorBurst(count) {
  logEvent(`[CHAOS-ERROR] Triggering ${count} simulated HTTP 500 errors...`);
  for (let i = 0; i < count; i++) {
    await fetch('/api/simulate/error', { method: 'POST' }).catch(() => {});
  }
  fetchRawMetrics();
}

async function triggerCpuSpike() {
  logEvent('[CHAOS-CPU] Executing CPU stress load...');
  const res = await fetch('/api/simulate/cpu', { method: 'POST' });
  const data = await res.json();
  logEvent(`[CHAOS-CPU] ${data.message} (CPU: ${data.cpuPercent}%)`);
}

async function failLivenessProbe() {
  const res = await fetch('/api/probes/fail', { method: 'POST' });
  const data = await res.json();
  logEvent(`[K8S-LIVENESS] ${data.message}`);
}

async function resetChaos() {
  const res = await fetch('/api/simulate/reset', { method: 'POST' });
  const data = await res.json();
  logEvent(`[RESET] ${data.message}`);
  fetchRawMetrics();
}

async function fetchRawMetrics() {
  try {
    const res = await fetch('/metrics');
    const txt = await res.text();
    const el = document.getElementById('rawMetricsOutput');
    if (el) el.textContent = txt;
  } catch (e) {}
}

function setText(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = val;
}

function formatUptime(sec) {
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  return m < 60 ? `${m}m ${sec % 60}s` : `${Math.floor(m / 60)}h ${m % 60}m`;
}

function logEvent(msg) {
  const el = document.getElementById('eventLog');
  if (!el) return;
  el.textContent += `\n[${new Date().toLocaleTimeString()}] ${msg}`;
  el.scrollTop = el.scrollHeight;
}

function clearLog() {
  const el = document.getElementById('eventLog');
  if (el) el.textContent = 'Log cleared.';
}
