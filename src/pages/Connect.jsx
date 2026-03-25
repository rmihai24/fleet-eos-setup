import { useEffect, useState } from 'react';

import StatusPill from '../components/setup/StatusPill.jsx';
import { getTenantContext, listTenants, login, probeServer } from '../lib/api.js';

export default function Connect({ storedUrl, onConnected, onUrlPersisted }) {
  const [serverUrl, setServerUrl] = useState(storedUrl ?? '');
  const [probeResult, setProbeResult] = useState(null);
  const [connecting, setConnecting] = useState(false);
  const [credentials, setCredentials] = useState({ email: '', password: '' });
  const [loginState, setLoginState] = useState({ loading: false, error: '' });
  const [superAdminSession, setSuperAdminSession] = useState(null);
  const [availableTenants, setAvailableTenants] = useState([]);
  const [selectedTenantId, setSelectedTenantId] = useState('');

  useEffect(() => {
    setServerUrl(storedUrl ?? '');
  }, [storedUrl]);

  async function handleProbe() {
    setConnecting(true);
    setProbeResult(null);
    const result = await probeServer(serverUrl);
    setProbeResult(result);
    setConnecting(false);

    if (result.ok) {
      await onUrlPersisted?.(result.url);
    }
  }

  async function handleLogin(event) {
    event.preventDefault();
    if (!probeResult?.ok) return;

    setLoginState({ loading: true, error: '' });

    try {
      const session = await login(probeResult.url, credentials.email, credentials.password);
      const tenantContext = await getTenantContext(probeResult.url, session.accessToken);

      if (!tenantContext?.tenant?.id && tenantContext?.isSuperAdmin) {
        const tenants = await listTenants(probeResult.url, session.accessToken);
        if (!Array.isArray(tenants) || !tenants.length) {
          throw new Error('La cuenta es superadmin, pero no existe ningun tenant disponible para continuar el setup.');
        }

        setSuperAdminSession({ token: session.accessToken, serverUrl: probeResult.url });
        setAvailableTenants(tenants);
        setSelectedTenantId(tenants[0].id);
        setLoginState({ loading: false, error: '' });
        return;
      }

      if (!tenantContext?.tenant?.id) {
        throw new Error('La cuenta no tiene ningun tenant activo. Usa una cuenta del cliente o asigna un tenant antes de continuar.');
      }

      onConnected({
        serverUrl: probeResult.url,
        token: session.accessToken,
        tenant: tenantContext.tenant,
        tenantStats: tenantContext.stats,
        version: probeResult.health?.version ?? '1.0.0',
        latencyMs: probeResult.latencyMs,
      });
    } catch (error) {
      setLoginState({ loading: false, error: error.message ?? 'No se pudo iniciar sesion.' });
      return;
    }

    setLoginState({ loading: false, error: '' });
  }

  async function handleSuperAdminContinue() {
    if (!superAdminSession?.token || !selectedTenantId) return;

    setLoginState({ loading: true, error: '' });

    try {
      const tenantContext = await getTenantContext(superAdminSession.serverUrl, superAdminSession.token, selectedTenantId);
      if (!tenantContext?.tenant?.id) {
        throw new Error('No se pudo activar el tenant seleccionado.');
      }

      onConnected({
        serverUrl: superAdminSession.serverUrl,
        token: superAdminSession.token,
        tenant: tenantContext.tenant,
        tenantStats: tenantContext.stats,
        version: probeResult?.health?.version ?? '1.0.0',
        latencyMs: probeResult?.latencyMs,
      });
    } catch (error) {
      setLoginState({ loading: false, error: error.message ?? 'No se pudo entrar con el tenant seleccionado.' });
      return;
    }

    setLoginState({ loading: false, error: '' });
  }

  return (
    <div>
      <p className="big">Introduce la direccion de tu servidor Fleet-EOS</p>
      <div className="hero-input">
        <input
          value={serverUrl}
          onChange={(event) => setServerUrl(event.target.value)}
          placeholder="https://tu-servidor"
          spellCheck="false"
        />
        <button className="btn btn-primary" onClick={handleProbe} disabled={connecting || !serverUrl.trim()}>
          {connecting ? 'Comprobando...' : 'Conectar'}
        </button>
      </div>

      {probeResult?.ok ? (
        <div className="notice success" style={{ marginTop: 18 }}>
          <StatusPill tone="ok">Servidor encontrado</StatusPill>
          <p style={{ marginTop: 10 }}>
            Fleet-EOS v{probeResult.health?.version ?? 'desconocida'} · latencia {probeResult.latencyMs} ms
          </p>
        </div>
      ) : null}

      {probeResult && !probeResult.ok ? (
        <div className="notice error" style={{ marginTop: 18 }}>
          <StatusPill tone="danger">No se pudo conectar</StatusPill>
          <p style={{ marginTop: 10 }}>{probeResult.message}</p>
        </div>
      ) : null}

      {probeResult?.ok ? (
        <form onSubmit={handleLogin} className="form-grid" style={{ marginTop: 26 }}>
          <div className="field">
            <label>Email o usuario</label>
            <input
              value={credentials.email}
              onChange={(event) => setCredentials((prev) => ({ ...prev, email: event.target.value }))}
              placeholder="admin@cliente.com"
            />
          </div>

          <div className="field">
            <label>Password</label>
            <input
              type="password"
              value={credentials.password}
              onChange={(event) => setCredentials((prev) => ({ ...prev, password: event.target.value }))}
              placeholder="••••••••"
            />
          </div>

          <div className="actions" style={{ gridColumn: '1 / -1' }}>
            <button className="btn btn-primary" type="submit" disabled={loginState.loading}>
              {loginState.loading ? 'Iniciando sesion...' : 'Iniciar sesion →'}
            </button>
          </div>

          {loginState.error ? (
            <div className="notice error" style={{ gridColumn: '1 / -1' }}>{loginState.error}</div>
          ) : null}
        </form>
      ) : null}

      {superAdminSession && availableTenants.length ? (
        <div className="notice warning" style={{ marginTop: 18 }}>
          <StatusPill tone="warn">Seleccion de tenant requerida</StatusPill>
          <p style={{ marginTop: 10 }}>La cuenta con la que has entrado es superadmin. Elige el tenant sobre el que quieres ejecutar este setup.</p>
          <div className="field" style={{ marginTop: 14 }}>
            <label>Tenant activo</label>
            <select value={selectedTenantId} onChange={(event) => setSelectedTenantId(event.target.value)}>
              {availableTenants.map((tenant) => <option key={tenant.id} value={tenant.id}>{tenant.name}</option>)}
            </select>
          </div>
          <div className="actions" style={{ marginTop: 16 }}>
            <button className="btn btn-primary" type="button" onClick={handleSuperAdminContinue} disabled={loginState.loading || !selectedTenantId}>
              {loginState.loading ? 'Entrando...' : 'Entrar con este tenant →'}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}