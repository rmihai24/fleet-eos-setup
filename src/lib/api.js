function normalizeBaseUrl(input) {
  const trimmed = String(input ?? '').trim();
  if (!trimmed) return '';
  return trimmed.replace(/\/+$/, '');
}

let currentAccessToken = null;

export function setAccessToken(token) {
  currentAccessToken = token ? String(token) : null;
}

async function refreshAccessToken(baseUrl) {
  const response = await fetch(`${normalizeBaseUrl(baseUrl)}/auth/refresh`, {
    method: 'POST',
    credentials: 'include',
  });

  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    const error = new Error(payload?.error ?? payload?.message ?? response.statusText);
    error.status = response.status;
    error.payload = payload;
    throw error;
  }

  const payload = await response.json().catch(() => null);
  const accessToken = payload?.accessToken ?? payload?.token ?? null;
  setAccessToken(accessToken);
  return accessToken;
}

function mapConnectError(error) {
  const message = String(error?.message ?? '');
  if (/404/.test(message)) {
    return 'Direccion incorrecta o Fleet-EOS no esta instalado en esta ruta.';
  }
  if (/certificate|ssl|cert/i.test(message)) {
    return 'Certificado SSL no valido. Contacta con tu administrador.';
  }
  if (/timeout|network|failed to fetch|fetch/i.test(message)) {
    return 'El servidor no responde. Comprueba que esta encendido y que el puerto 443/80 esta abierto.';
  }
  return message || 'No se pudo conectar con el servidor.';
}

async function requestJson(baseUrl, path, options = {}) {
  const {
    authToken,
    retryOnUnauthorized = true,
    headers,
    credentials = 'include',
    ...fetchOptions
  } = options;

  const resolvedToken = currentAccessToken ?? authToken ?? null;
  const requestHeaders = { ...(headers ?? {}) };

  if (resolvedToken && !requestHeaders.Authorization) {
    requestHeaders.Authorization = `Bearer ${resolvedToken}`;
  }

  const response = await fetch(`${normalizeBaseUrl(baseUrl)}${path}`, {
    ...fetchOptions,
    headers: requestHeaders,
    credentials,
  });
  const payload = await response.json().catch(() => null);

  if (response.status === 401 && retryOnUnauthorized) {
    try {
      const refreshedToken = await refreshAccessToken(baseUrl);
      if (refreshedToken) {
        return requestJson(baseUrl, path, {
          ...fetchOptions,
          headers,
          credentials,
          authToken: refreshedToken,
          retryOnUnauthorized: false,
        });
      }
    } catch {
      setAccessToken(null);
    }
  }

  if (!response.ok) {
    const error = new Error(payload?.error ?? payload?.message ?? response.statusText);
    error.status = response.status;
    error.payload = payload;
    throw error;
  }

  return payload;
}

export async function probeServer(serverUrl) {
  const normalizedUrl = normalizeBaseUrl(serverUrl);
  const started = performance.now();

  try {
    const health = await requestJson(normalizedUrl, '/health');
    return {
      ok: true,
      url: normalizedUrl,
      latencyMs: Math.round(performance.now() - started),
      health,
    };
  } catch (error) {
    return {
      ok: false,
      url: normalizedUrl,
      latencyMs: Math.round(performance.now() - started),
      message: mapConnectError(error),
      error,
    };
  }
}

export async function login(baseUrl, email, password) {
  const payload = await requestJson(baseUrl, '/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    retryOnUnauthorized: false,
    body: JSON.stringify({ username: email, password }),
  });

  setAccessToken(payload?.accessToken ?? payload?.token ?? null);
  return payload;
}

function authHeaders(token, tenantId) {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
    ...(tenantId ? { 'X-Tenant-ID': tenantId } : {}),
  };
}

export async function getTenantContext(baseUrl, token, tenantId) {
  return requestJson(baseUrl, '/api/tenants/me', {
    headers: authHeaders(token, tenantId),
    authToken: token,
  });
}

export async function listTenants(baseUrl, token) {
  return requestJson(baseUrl, '/api/tenants', {
    headers: authHeaders(token),
    authToken: token,
  });
}

export async function updateTenant(baseUrl, token, tenantId, payload) {
  return requestJson(baseUrl, `/api/tenants/${tenantId}`, {
    method: 'PUT',
    headers: authHeaders(token),
    authToken: token,
    body: JSON.stringify(payload),
  });
}

export async function bulkCreateChargers(baseUrl, token, items, tenantId) {
  return requestJson(baseUrl, '/chargers/bulk', {
    method: 'POST',
    headers: authHeaders(token, tenantId),
    authToken: token,
    body: JSON.stringify(items),
  });
}

export async function bulkCreateVehicles(baseUrl, token, items, tenantId) {
  return requestJson(baseUrl, '/api/fleet/vehicles/bulk', {
    method: 'POST',
    headers: authHeaders(token, tenantId),
    authToken: token,
    body: JSON.stringify(items),
  });
}

export async function fetchChargers(baseUrl, token, tenantId) {
  return requestJson(baseUrl, '/chargers', {
    headers: authHeaders(token, tenantId),
    authToken: token,
  });
}

export async function fetchVehicles(baseUrl, token, tenantId) {
  return requestJson(baseUrl, '/api/fleet/vehicles', {
    headers: authHeaders(token, tenantId),
    authToken: token,
  });
}

export async function fetchOnlineChargers(baseUrl, token, tenantId) {
  const payload = await requestJson(baseUrl, '/chargers/online', {
    headers: authHeaders(token, tenantId),
    authToken: token,
  });
  return Array.isArray(payload) ? payload : payload?.online ?? [];
}

export async function validateOcppEndpoint(serverUrl) {
  const wsUrl = normalizeBaseUrl(serverUrl)
    .replace(/^http:/, 'ws:')
    .replace(/^https:/, 'wss:');

  return new Promise((resolve) => {
    const socket = new WebSocket(`${wsUrl}/ocpp/setup-validator`, 'ocpp1.6');
    const timeout = window.setTimeout(() => {
      socket.close();
      resolve({ ok: false, message: 'Timeout conectando al WebSocket OCPP.' });
    }, 6000);

    socket.onopen = () => {
      window.clearTimeout(timeout);
      socket.close();
      resolve({ ok: true });
    };

    socket.onerror = () => {
      window.clearTimeout(timeout);
      resolve({ ok: false, message: 'No se pudo establecer conexion con el WebSocket OCPP.' });
    };
  });
}

export function connectPlatformSocket(serverUrl, token, handlers) {
  const wsUrl = normalizeBaseUrl(serverUrl)
    .replace(/^http:/, 'ws:')
    .replace(/^https:/, 'wss:');

  const socket = new WebSocket(`${wsUrl}/platform?token=${encodeURIComponent(token)}`);

  socket.onmessage = (event) => {
    try {
      const payload = JSON.parse(event.data);
      handlers?.onMessage?.(payload);
    } catch {
      handlers?.onError?.(new Error('Mensaje WebSocket no valido'));
    }
  };

  socket.onopen = () => handlers?.onOpen?.();
  socket.onerror = () => handlers?.onError?.(new Error('Se ha perdido la conexion WebSocket'));
  socket.onclose = () => handlers?.onClose?.();

  return socket;
}

export function openDashboard(serverUrl) {
  const normalizedUrl = normalizeBaseUrl(serverUrl);

  try {
    const parsed = new URL(normalizedUrl);
    const isLocalHost = ['localhost', '127.0.0.1'].includes(parsed.hostname);

    if (isLocalHost && (parsed.port === '3000' || parsed.port === '')) {
      parsed.port = '5173';
      parsed.pathname = '/';
      parsed.search = '';
      parsed.hash = '';
      return parsed.toString();
    }

    parsed.pathname = '/';
    parsed.search = '';
    parsed.hash = '';
    return parsed.toString();
  } catch {
    return normalizedUrl;
  }
}

export { normalizeBaseUrl };