import { useState } from 'react';

import KpiCard from '../components/setup/KpiCard.jsx';
import StatusPill from '../components/setup/StatusPill.jsx';
import { fetchChargers, fetchOnlineChargers, fetchVehicles, probeServer, updateTenant, validateOcppEndpoint } from '../lib/api.js';

const INITIAL_STEPS = [
  { key: 'health', label: 'API backend', status: 'idle', detail: '' },
  { key: 'inventory', label: 'Datos guardados', status: 'idle', detail: '' },
  { key: 'ws', label: 'WebSocket OCPP', status: 'idle', detail: '' },
  { key: 'online', label: 'Cargadores online', status: 'idle', detail: '' },
  { key: 'tenant', label: 'Activacion tenant', status: 'idle', detail: '' },
];

function toneFor(status) {
  if (status === 'success') return 'ok';
  if (status === 'warning') return 'warn';
  if (status === 'error') return 'danger';
  if (status === 'running') return 'info';
  return 'muted';
}

export default function Validate({ serverUrl, token, tenant, onValidated, onTenantUpdated }) {
  const [checks, setChecks] = useState(INITIAL_STEPS);
  const [running, setRunning] = useState(false);
  const [summary, setSummary] = useState(null);
  const [canContinueWithoutChargers, setCanContinueWithoutChargers] = useState(false);

  function updateCheck(key, patch) {
    setChecks((prev) => prev.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  }

  async function runValidation(forceContinue = false) {
    setRunning(true);
    setCanContinueWithoutChargers(false);

    updateCheck('health', { status: 'running', detail: 'Comprobando backend...' });
    const health = await probeServer(serverUrl);
    if (!health.ok) {
      updateCheck('health', { status: 'error', detail: health.message });
      setRunning(false);
      return;
    }
    updateCheck('health', { status: 'success', detail: `200 OK · ${health.latencyMs} ms · v${health.health.version}` });

    updateCheck('inventory', { status: 'running', detail: 'Leyendo cargadores y buses...' });
    let chargersPayload;
    let vehiclesPayload;
    try {
      [chargersPayload, vehiclesPayload] = await Promise.all([
        fetchChargers(serverUrl, token, tenant?.id),
        fetchVehicles(serverUrl, token, tenant?.id),
      ]);
    } catch (error) {
      updateCheck('inventory', { status: 'error', detail: error.message ?? 'No se han podido leer los datos guardados.' });
      setRunning(false);
      return;
    }
    const chargerCount = chargersPayload?.data?.length ?? 0;
    const vehicleCount = vehiclesPayload?.vehicles?.length ?? 0;
    updateCheck('inventory', { status: 'success', detail: `${chargerCount} cargadores · ${vehicleCount} buses` });

    updateCheck('ws', { status: 'running', detail: 'Probando conexion OCPP...' });
    const wsCheck = await validateOcppEndpoint(serverUrl);
    if (!wsCheck.ok) {
      updateCheck('ws', { status: 'error', detail: wsCheck.message });
      setRunning(false);
      return;
    }
    updateCheck('ws', { status: 'success', detail: 'Conexion aceptada' });

    updateCheck('online', { status: 'running', detail: 'Buscando cargadores conectados...' });
    const onlineIds = await fetchOnlineChargers(serverUrl, token, tenant?.id).catch(() => []);

    if (!onlineIds.length && !forceContinue) {
      updateCheck('online', {
        status: 'warning',
        detail: 'Ningun cargador conectado aun. Configura las URLs del paso anterior y espera unos minutos. Puedes continuar igualmente.',
      });
      setCanContinueWithoutChargers(true);
      setRunning(false);
      return;
    }

    updateCheck('online', {
      status: onlineIds.length ? 'success' : 'warning',
      detail: onlineIds.length ? `${onlineIds.length} de ${chargerCount} conectados` : 'Continuas sin cargadores conectados',
    });

    updateCheck('tenant', { status: 'running', detail: 'Marcando setup como completado...' });
    try {
      const updatedTenant = await updateTenant(serverUrl, token, tenant.id, {
        setup_completed: true,
        setup_completed_at: new Date().toISOString(),
      });
      onTenantUpdated(updatedTenant);
      updateCheck('tenant', { status: 'success', detail: 'Tenant activado correctamente' });
    } catch (error) {
      updateCheck('tenant', { status: 'error', detail: error.message ?? 'No se pudo activar el tenant.' });
      setRunning(false);
      return;
    }

    setSummary({ latencyMs: health.latencyMs, version: health.health.version, tenantId: tenant.id, chargerCount, onlineCount: onlineIds.length, vehicleCount });
    setRunning(false);
    onValidated();
  }

  return (
    <div>
      <div style={{ textAlign: 'center', padding: '30px 0 20px' }}>
        <button className="btn btn-primary" style={{ padding: '18px 28px', fontSize: '1rem' }} onClick={() => runValidation(false)} disabled={running}>
          ▶ Verificar y activar Fleet-EOS
        </button>
      </div>

      <div className="status-list">
        {checks.map((item) => (
          <div key={item.key} className="status-item">
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}>
              <strong>{item.label}</strong>
              <StatusPill tone={toneFor(item.status)}>
                {item.status === 'success' ? 'OK' : item.status === 'warning' ? 'Aviso' : item.status === 'error' ? 'Error' : item.status === 'running' ? 'Comprobando' : 'Pendiente'}
              </StatusPill>
            </div>
            <div style={{ color: 'var(--muted)', marginTop: 8 }}>{item.detail || 'Aun no ejecutado'}</div>
          </div>
        ))}
      </div>

      {canContinueWithoutChargers ? (
        <div className="actions">
          <button className="btn btn-secondary" onClick={() => runValidation(true)}>Continuar de todas formas</button>
        </div>
      ) : null}

      {summary ? (
        <div className="kpi-grid" style={{ marginTop: 22 }}>
          <KpiCard label="Latencia API" value={`${summary.latencyMs} ms`} />
          <KpiCard label="Version Fleet-EOS" value={summary.version} />
          <KpiCard label="Tenant activo" value={summary.tenantId.slice(0, 8)} />
          <KpiCard label="Cargadores online" value={`${summary.onlineCount}/${summary.chargerCount}`} footnote={`${summary.vehicleCount} buses registrados`} />
        </div>
      ) : null}
    </div>
  );
}