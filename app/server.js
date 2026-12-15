// server.js - CloudPulse Real-Time Observability Web App & Prometheus Exporter
// Zero external npm dependencies: runs cleanly on Node 20 Alpine.
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const PORT = parseInt(process.env.PORT || '8080', 10);
const POD_NAME = process.env.POD_NAME || os.hostname();
const POD_IP = process.env.POD_IP || '127.0.0.1';
const NODE_NAME = process.env.NODE_NAME || 'local-node';
const POD_NAMESPACE = process.env.POD_NAMESPACE || 'cloudpulse';
const APP_ENV = process.env.APP_ENV || 'Production';
const APP_VERSION = process.env.APP_VERSION || 'v1.0.0';
const DEPLOYED_BY = process.env.DEPLOYED_BY || 'Kubernetes + Terraform + Ansible';

const startTime = Date.now();
let isHealthy = true;
let isReady = true;
let activeConnections = 0;

// Traffic & Latency Simulation Modifiers
let simulatedExtraLatencyMs = 0;
let simulatedCpuLoadPercent = 12;
let ordersProcessedTotal = 120;
let revenueUsdTotal = 5420.50;

// Prometheus Metric Stores
const httpRequestsMap = new Map(); // key: "method|route|status" -> count
const httpErrorsMap = new Map();   // key: "route" -> count
const histogramBuckets = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5];
const bucketCounts = new Array(histogramBuckets.length).fill(0);
let durationSumSeconds = 0;
let durationCount = 0;

// Rolling 1-second RPS & Latency tracking for real-time SSE dashboard
let requestsInCurrentSecond = 0;
let errorsInCurrentSecond = 0;
let currentRps = 0;
let currentErrorRate = 0;
let recentLatenciesMs = [];
let lastCpuUsage = process.cpuUsage();
let lastCpuTime = Date.now();

// Active SSE Clients
const sseClients = new Set();

function recordRequestMetric(method, route, status, durationSec) {
  const key = `${method}|${route}|${status}`;
  httpRequestsMap.set(key, (httpRequestsMap.get(key) || 0) + 1);

  if (status >= 500) {
    httpErrorsMap.set(route, (httpErrorsMap.get(route) || 0) + 1);
    errorsInCurrentSecond++;
  }

  // Record histogram buckets
  for (let i = 0; i < histogramBuckets.length; i++) {
    if (durationSec <= histogramBuckets[i]) {
      bucketCounts[i]++;
    }
  }
  durationSumSeconds += durationSec;
  durationCount++;

  requestsInCurrentSecond++;
  recentLatenciesMs.push(durationSec * 1000);
  if (recentLatenciesMs.length > 200) recentLatenciesMs.shift();
}

function getCpuPercent() {
  const now = Date.now();
  const elapsedMs = Math.max(now - lastCpuTime, 1);
  const usage = process.cpuUsage(lastCpuUsage);
  lastCpuUsage = process.cpuUsage();
  lastCpuTime = now;

  const totalCpuMs = (usage.user + usage.system) / 1000;
  const realPct = (totalCpuMs / (elapsedMs * os.cpus().length)) * 100;
  // Blend real process CPU with simulated stress baseline for smooth visualization
  const blended = Math.min(99.5, Math.max(realPct, simulatedCpuLoadPercent + (Math.random() * 4 - 2)));
  return Math.round(blended * 10) / 10;
}

function calculateP95LatencyMs() {
  if (recentLatenciesMs.length === 0) return Math.round(4 + simulatedExtraLatencyMs);
  const sorted = [...recentLatenciesMs].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));
  return Math.round(sorted[idx] * 10) / 10;
}

function buildTelemetrySnapshot() {
  const mem = process.memoryUsage();
  const uptimeSec = Math.floor((Date.now() - startTime) / 1000);
  const cpuPct = getCpuPercent();

  return {
    podName: POD_NAME,
    podIp: POD_IP,
    nodeName: NODE_NAME,
    namespace: POD_NAMESPACE,
    appEnv: APP_ENV,
    appVersion: APP_VERSION,
    deployedBy: DEPLOYED_BY,
    uptimeSeconds: uptimeSec,
    isHealthy,
    isReady,
    activeConnections,
    rps: currentRps,
    errorRatePercent: currentErrorRate,
    p95LatencyMs: calculateP95LatencyMs(),
    avgLatencyMs: recentLatenciesMs.length
      ? Math.round((recentLatenciesMs.reduce((a, b) => a + b, 0) / recentLatenciesMs.length) * 10) / 10
      : Math.round(3 + simulatedExtraLatencyMs),
    cpuPercent: cpuPct,
    memoryRssMB: Math.round((mem.rss / (1024 * 1024)) * 10) / 10,
    memoryHeapMB: Math.round((mem.heapUsed / (1024 * 1024)) * 10) / 10,
    totalRequests: durationCount,
    totalErrors: Array.from(httpErrorsMap.values()).reduce((a, b) => a + b, 0),
    ordersProcessedTotal,
    revenueUsdTotal: Math.round(revenueUsdTotal * 100) / 100,
    simulatedExtraLatencyMs,
    timestamp: new Date().toISOString()
  };
}

// 1-second ticker: updates RPS, simulates background business metrics, pushes SSE events
setInterval(() => {
  currentRps = requestsInCurrentSecond;
  currentErrorRate = requestsInCurrentSecond > 0
    ? Math.round((errorsInCurrentSecond / requestsInCurrentSecond) * 1000) / 10
    : 0;
  requestsInCurrentSecond = 0;
  errorsInCurrentSecond = 0;

  // Gradual CPU decay back toward baseline 12%
  if (simulatedCpuLoadPercent > 12) {
    simulatedCpuLoadPercent = Math.max(12, simulatedCpuLoadPercent - 6);
  }

  // Organic background order simulation so Grafana business panels move continuously
  const newOrders = Math.floor(Math.random() * 3);
  if (newOrders > 0) {
    ordersProcessedTotal += newOrders;
    revenueUsdTotal += newOrders * (25 + Math.random() * 45);
  }

  if (sseClients.size > 0) {
    const payload = `data: ${JSON.stringify(buildTelemetrySnapshot())}\n\n`;
    for (const res of sseClients) {
      try {
        res.write(payload);
      } catch (_) {
        sseClients.delete(res);
      }
    }
  }
}, 1000);

// Render Prometheus Exposition Format (/metrics)
function renderPrometheusMetrics() {
  const mem = process.memoryUsage();
  const uptimeSec = Math.floor((Date.now() - startTime) / 1000);
  const cpuPct = getCpuPercent();

  const lines = [];

  lines.push('# HELP cloudpulse_http_requests_total Total HTTP requests handled by CloudPulse.');
  lines.push('# TYPE cloudpulse_http_requests_total counter');
  for (const [key, count] of httpRequestsMap.entries()) {
    const [method, route, status] = key.split('|');
    lines.push(`cloudpulse_http_requests_total{method="${method}",route="${route}",status="${status}",pod="${POD_NAME}"} ${count}`);
  }

  lines.push('# HELP cloudpulse_http_errors_total Total HTTP 5xx error responses.');
  lines.push('# TYPE cloudpulse_http_errors_total counter');
  if (httpErrorsMap.size === 0) {
    lines.push(`cloudpulse_http_errors_total{route="/api/orders",pod="${POD_NAME}"} 0`);
  } else {
    for (const [route, count] of httpErrorsMap.entries()) {
      lines.push(`cloudpulse_http_errors_total{route="${route}",pod="${POD_NAME}"} ${count}`);
    }
  }

  lines.push('# HELP cloudpulse_http_request_duration_seconds HTTP request latency histogram.');
  lines.push('# TYPE cloudpulse_http_request_duration_seconds histogram');
  for (let i = 0; i < histogramBuckets.length; i++) {
    lines.push(`cloudpulse_http_request_duration_seconds_bucket{pod="${POD_NAME}",le="${histogramBuckets[i]}"} ${bucketCounts[i]}`);
  }
  lines.push(`cloudpulse_http_request_duration_seconds_bucket{pod="${POD_NAME}",le="+Inf"} ${durationCount}`);
  lines.push(`cloudpulse_http_request_duration_seconds_sum{pod="${POD_NAME}"} ${durationSumSeconds.toFixed(6)}`);
  lines.push(`cloudpulse_http_request_duration_seconds_count{pod="${POD_NAME}"} ${durationCount}`);

  lines.push('# HELP cloudpulse_active_connections Current active HTTP/SSE connections.');
  lines.push('# TYPE cloudpulse_active_connections gauge');
  lines.push(`cloudpulse_active_connections{pod="${POD_NAME}"} ${activeConnections}`);

  lines.push('# HELP cloudpulse_cpu_usage_percent Estimated CPU utilization percentage.');
  lines.push('# TYPE cloudpulse_cpu_usage_percent gauge');
  lines.push(`cloudpulse_cpu_usage_percent{pod="${POD_NAME}"} ${cpuPct}`);

  lines.push('# HELP cloudpulse_memory_rss_bytes Resident Set Size memory in bytes.');
  lines.push('# TYPE cloudpulse_memory_rss_bytes gauge');
  lines.push(`cloudpulse_memory_rss_bytes{pod="${POD_NAME}"} ${mem.rss}`);

  lines.push('# HELP cloudpulse_memory_heap_used_bytes V8 heap used memory in bytes.');
  lines.push('# TYPE cloudpulse_memory_heap_used_bytes gauge');
  lines.push(`cloudpulse_memory_heap_used_bytes{pod="${POD_NAME}"} ${mem.heapUsed}`);

  lines.push('# HELP cloudpulse_uptime_seconds Container uptime in seconds.');
  lines.push('# TYPE cloudpulse_uptime_seconds gauge');
  lines.push(`cloudpulse_uptime_seconds{pod="${POD_NAME}"} ${uptimeSec}`);

  lines.push('# HELP cloudpulse_health_status Container health status (1=healthy, 0=unhealthy).');
  lines.push('# TYPE cloudpulse_health_status gauge');
  lines.push(`cloudpulse_health_status{pod="${POD_NAME}"} ${isHealthy ? 1 : 0}`);

  lines.push('# HELP cloudpulse_orders_processed_total Simulated e-commerce/API orders processed.');
  lines.push('# TYPE cloudpulse_orders_processed_total counter');
  lines.push(`cloudpulse_orders_processed_total{pod="${POD_NAME}"} ${ordersProcessedTotal}`);

  lines.push('# HELP cloudpulse_orders_revenue_usd_total Simulated cumulative order revenue in USD.');
  lines.push('# TYPE cloudpulse_orders_revenue_usd_total counter');
  lines.push(`cloudpulse_orders_revenue_usd_total{pod="${POD_NAME}"} ${revenueUsdTotal.toFixed(2)}`);

  lines.push('# HELP cloudpulse_simulated_latency_ms Injected chaos latency delay in milliseconds.');
  lines.push('# TYPE cloudpulse_simulated_latency_ms gauge');
  lines.push(`cloudpulse_simulated_latency_ms{pod="${POD_NAME}"} ${simulatedExtraLatencyMs}`);

  return lines.join('\n') + '\n';
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

const server = http.createServer((req, res) => {
  activeConnections++;
  const reqStart = process.hrtime.bigint();

  res.on('finish', () => {
    activeConnections = Math.max(0, activeConnections - 1);
  });

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;

  // Prometheus Scrape Endpoint
  if (pathname === '/metrics') {
    res.writeHead(200, { 'Content-Type': 'text/plain; version=0.0.4; charset=utf-8' });
    res.end(renderPrometheusMetrics());
    return;
  }

  // Real-time Server-Sent Events (SSE) Stream
  if (pathname === '/api/stream') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no'
    });
    res.write(`data: ${JSON.stringify(buildTelemetrySnapshot())}\n\n`);
    sseClients.add(res);
    req.on('close', () => {
      sseClients.delete(res);
    });
    return;
  }

  // Helper to send JSON and record Prometheus metric (honoring injected latency)
  const sendJson = (statusCode, routeLabel, bodyObj, applyExtraDelay = false) => {
    const delay = applyExtraDelay ? simulatedExtraLatencyMs : 0;
    setTimeout(() => {
      const elapsedSec = Number(process.hrtime.bigint() - reqStart) / 1e9;
      recordRequestMetric(req.method, routeLabel, statusCode, elapsedSec);
      res.writeHead(statusCode, { 'Content-Type': 'application/json', 'X-Served-By-Pod': POD_NAME });
      res.end(JSON.stringify(bodyObj));
    }, delay);
  };

  // Kubernetes Probes
  if (pathname === '/healthz') {
    return sendJson(isHealthy ? 200 : 500, '/healthz', {
      status: isHealthy ? 'HEALTHY' : 'UNHEALTHY',
      pod: POD_NAME,
      timestamp: new Date().toISOString()
    });
  }

  if (pathname === '/ready') {
    return sendJson(isReady ? 200 : 503, '/ready', {
      status: isReady ? 'READY' : 'NOT_READY',
      pod: POD_NAME
    });
  }

  // JSON Telemetry Snapshot
  if (pathname === '/api/telemetry') {
    return sendJson(200, '/api/telemetry', buildTelemetrySnapshot());
  }

  // Business Endpoint (Used by traffic generator & load balancer tests)
  if (pathname === '/api/orders') {
    const orderAmount = Math.round((15 + Math.random() * 85) * 100) / 100;
    ordersProcessedTotal++;
    revenueUsdTotal += orderAmount;
    return sendJson(200, '/api/orders', {
      orderId: `ORD-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 999)}`,
      amountUsd: orderAmount,
      servedByPod: POD_NAME,
      latencyInjectedMs: simulatedExtraLatencyMs
    }, true);
  }

  // Chaos & Simulation Controls
  if (pathname === '/api/simulate/error' && req.method === 'POST') {
    return sendJson(500, '/api/orders', {
      error: 'Simulated HTTP 500 Internal Server Error for Prometheus alerting demo',
      pod: POD_NAME
    });
  }

  if (pathname === '/api/simulate/latency' && req.method === 'POST') {
    const ms = Math.min(2000, Math.max(0, parseInt(url.searchParams.get('ms') || '350', 10)));
    simulatedExtraLatencyMs = ms;
    return sendJson(200, '/api/simulate/latency', {
      message: `Injected ${ms}ms artificial latency on ${POD_NAME}`,
      simulatedExtraLatencyMs
    });
  }

  if (pathname === '/api/simulate/cpu' && req.method === 'POST') {
    simulatedCpuLoadPercent = 88;
    const end = Date.now() + 1800;
    let acc = 0;
    while (Date.now() < end) {
      acc += Math.sqrt(Math.random() * 100000);
    }
    return sendJson(200, '/api/simulate/cpu', {
      message: `CPU stress spike triggered on ${POD_NAME}`,
      cpuPercent: getCpuPercent(),
      checksum: Math.round(acc)
    });
  }

  if (pathname === '/api/simulate/reset' && req.method === 'POST') {
    simulatedExtraLatencyMs = 0;
    simulatedCpuLoadPercent = 12;
    isHealthy = true;
    isReady = true;
    return sendJson(200, '/api/simulate/reset', {
      message: `All chaos simulations reset on ${POD_NAME}`
    });
  }

  if (pathname === '/api/probes/fail' && req.method === 'POST') {
    isHealthy = false;
    return sendJson(200, '/api/probes/fail', {
      message: `Liveness probe (/healthz) on ${POD_NAME} set to 500 UNHEALTHY. Kubernetes will restart this pod!`
    });
  }

  if (pathname === '/api/probes/recover' && req.method === 'POST') {
    isHealthy = true;
    isReady = true;
    return sendJson(200, '/api/probes/recover', {
      message: `Health probes restored to 200 HEALTHY on ${POD_NAME}`
    });
  }

  // Static Frontend Serving
  let safePath = pathname === '/' ? '/index.html' : pathname;
  safePath = path.normalize(safePath).replace(/^(\.\.[\/\\])+/, '');
  const filePath = path.join(__dirname, 'public', safePath);

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      const elapsedSec = Number(process.hrtime.bigint() - reqStart) / 1e9;
      recordRequestMetric(req.method, '/404', 404, elapsedSec);
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 Not Found - CloudPulse Observability Platform');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';

    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': 'no-cache',
      'X-Served-By-Pod': POD_NAME
    });

    const stream = fs.createReadStream(filePath);
    stream.on('end', () => {
      const elapsedSec = Number(process.hrtime.bigint() - reqStart) / 1e9;
      recordRequestMetric(req.method, pathname === '/' ? '/' : '/static', 200, elapsedSec);
    });
    stream.pipe(res);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`==========================================================`);
  console.log(` CloudPulse DevOps Observability Server Ready`);
  console.log(` URL        : http://0.0.0.0:${PORT}`);
  console.log(` Metrics    : http://0.0.0.0:${PORT}/metrics`);
  console.log(` SSE Stream : http://0.0.0.0:${PORT}/api/stream`);
  console.log(` Pod        : ${POD_NAME} (${POD_IP}) on ${NODE_NAME}`);
  console.log(` Stack      : ${DEPLOYED_BY}`);
  console.log(`==========================================================`);
});
