import { useEffect, useState } from 'react';
import L from 'leaflet';
import { LayersControl, MapContainer, Marker, Popup, Polyline, TileLayer, useMap } from 'react-leaflet';

import KpiCard from '../components/setup/KpiCard.jsx';
import StatusPill from '../components/setup/StatusPill.jsx';
import { connectPlatformSocket, fetchChargers, fetchVehicles, openDashboard } from '../lib/api.js';

function MapCenter({ center }) {
  const map = useMap();

  useEffect(() => {
    map.setView(center, 13);
  }, [center, map]);

  return null;
}

function chargerIcon(status, online = true) {
  const color = !online ? '#6d7f98' : status === 'Charging' ? '#5ea4ff' : status === 'Faulted' ? '#ff6b6b' : '#2dd4bf';
  return L.divIcon({
    className: '',
    html: `<div style="width:18px;height:18px;border-radius:50%;background:${color};border:3px solid rgba(7,16,29,.82);"></div>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });
}

function busIcon(status, soc) {
  const color = status === 'Charging' ? '#5ea4ff' : status === 'Away' ? '#ffb84d' : soc < 20 ? '#ff6b6b' : '#2dd4bf';
  return L.divIcon({
    className: '',
    html: `<div style="width:14px;height:14px;border-radius:4px;background:${color};border:2px solid rgba(7,16,29,.82);"></div>`,
    iconSize: [14, 14],
    iconAnchor: [7, 7],
  });
}

function meterColor(soc) {
  if (soc < 20) return 'var(--red)';
  if (soc < 50) return 'var(--amber)';
  return 'var(--green)';
}

export default function LiveView({ serverUrl, token, tenant }) {
  const [chargers, setChargers] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [wsState, setWsState] = useState('connecting');
  const [center, setCenter] = useState([41.6488, -0.8891]);
  const [selectedCharger, setSelectedCharger] = useState(null);
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    let cancelled = false;

    async function geocodeCity() {
      const city = tenant?.metadata?.company?.city;
      if (!city) return;

      const response = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(city)}&format=json&limit=1`, {
        headers: { Accept: 'application/json' },
      }).catch(() => null);

      const payload = await response?.json?.().catch(() => []);
      if (!cancelled && payload?.[0]) {
        setCenter([Number(payload[0].lat), Number(payload[0].lon)]);
      }
    }

    geocodeCity();
    return () => { cancelled = true; };
  }, [tenant]);

  useEffect(() => {
    let pollingId;

    async function refreshLists() {
      const [chargerPayload, vehiclePayload] = await Promise.all([
        fetchChargers(serverUrl, token, tenant?.id).catch(() => ({ data: [] })),
        fetchVehicles(serverUrl, token, tenant?.id).catch(() => ({ vehicles: [] })),
      ]);

      setChargers(chargerPayload?.data ?? []);
      setVehicles((vehiclePayload?.vehicles ?? []).sort((left, right) => Number(left.current_soc ?? 0) - Number(right.current_soc ?? 0)));
    }

    const socket = connectPlatformSocket(serverUrl, token, {
      onOpen: () => setWsState('connected'),
      onClose: () => setWsState('fallback'),
      onError: () => setWsState('fallback'),
      onMessage: (payload) => {
        if (payload.topic === 'status') {
          setChargers((current) => current.map((existing) => {
            const fresh = payload.data.find((row) => row.id === existing.id || row.charge_point_id === existing.charge_point_id);
            return fresh ? { ...existing, ...fresh, online: true } : existing;
          }));
        }
      },
    });

    refreshLists();
    pollingId = window.setInterval(refreshLists, 5000);

    return () => {
      window.clearInterval(pollingId);
      socket.close();
    };
  }, [serverUrl, token, tenant]);

  const activeChargers = chargers.filter((charger) => charger.online).length;
  const busesReady = vehicles.filter((vehicle) => Number(vehicle.current_soc ?? 0) >= Number(vehicle.target_soc ?? 80)).length;
  const totalKwhToday = chargers.reduce((sum, charger) => sum + Number(charger.current_kw ?? 0), 0).toFixed(1);
  const activeIncidents = chargers.filter((charger) => charger.status === 'Faulted').length;

  async function handleOpenDashboard() {
    const targetUrl = openDashboard(serverUrl);

    try {
      await window.electronAPI?.openExternal?.(targetUrl);
      setFeedback(`Dashboard abierto en ${targetUrl}`);
    } catch {
      setFeedback(`No se pudo abrir el navegador. URL prevista: ${targetUrl}`);
    }
  }

  return (
    <div>
      <div className="topbar">
        <div className="kpi-grid" style={{ flex: 1 }}>
          <KpiCard label="Cargadores activos" value={`${activeChargers}/${chargers.length || 0}`} />
          <KpiCard label="Buses listos" value={`${busesReady}/${vehicles.length || 0}`} />
          <KpiCard label="kWh hoy" value={totalKwhToday} />
          <KpiCard label="Incidencias activas" value={activeIncidents} footnote={`WS ${wsState === 'connected' ? 'activo' : 'fallback a polling'}`} />
        </div>
        <button className="btn btn-secondary" onClick={handleOpenDashboard}>Abrir dashboard completo en navegador →</button>
      </div>

      <div className="live-grid">
        <aside className="live-panel">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <h3 style={{ margin: 0 }}>Cargadores</h3>
            <StatusPill tone={wsState === 'connected' ? 'ok' : 'warn'}>{wsState === 'connected' ? 'WS activo' : 'Polling 5s'}</StatusPill>
          </div>
          <div className="status-list">
            {chargers.map((charger) => {
              const tone = !charger.online ? 'gray' : charger.status === 'Faulted' ? 'red' : charger.status === 'Charging' ? 'blue' : 'green';
              return (
                <div key={charger.id ?? charger.charge_point_id} className="status-item">
                  <button onClick={() => setSelectedCharger(charger)}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}>
                      <strong>{charger.charge_point_id}</strong>
                      <span className={`dot ${tone}`}></span>
                    </div>
                    <div style={{ color: 'var(--muted)', marginTop: 6 }}>{charger.model ?? 'Modelo no indicado'} · {charger.max_kw ?? 22} kW</div>
                    <div style={{ marginTop: 8 }}>
                      <StatusPill tone={!charger.online ? 'muted' : charger.status === 'Faulted' ? 'danger' : charger.status === 'Charging' ? 'info' : 'ok'}>
                        {!charger.online ? 'Desconectado' : charger.status === 'Charging' ? 'Cargando' : charger.status === 'Faulted' ? 'Averiado' : 'Disponible'}
                      </StatusPill>
                    </div>
                  </button>
                </div>
              );
            })}
          </div>
        </aside>

        <section className="live-panel map-card">
          <h3 style={{ marginTop: 0 }}>Mapa operativo</h3>
          <div className="map-wrap">
            <MapContainer center={center} zoom={13} scrollWheelZoom>
              <MapCenter center={center} />
              <LayersControl position="topright">
                <LayersControl.BaseLayer checked name="OpenStreetMap">
                  <TileLayer attribution='&copy; OpenStreetMap contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                </LayersControl.BaseLayer>
              </LayersControl>

              {chargers.filter((charger) => charger.lat != null && charger.lng != null).map((charger) => (
                <Marker
                  key={`charger-${charger.id ?? charger.charge_point_id}`}
                  position={[Number(charger.lat), Number(charger.lng)]}
                  icon={chargerIcon(charger.status, charger.online)}
                >
                  <Popup>
                    <strong>{charger.charge_point_id}</strong><br />
                    Estado: {!charger.online ? 'Desconectado' : charger.status}<br />
                    Ultima sesion: {charger.session_id ? charger.session_id.slice(0, 8) : 'Sin sesion activa'}
                  </Popup>
                </Marker>
              ))}

              {vehicles.filter((vehicle) => vehicle.lat != null && vehicle.lng != null).map((vehicle) => (
                <Marker
                  key={`vehicle-${vehicle.id}`}
                  position={[Number(vehicle.lat), Number(vehicle.lng)]}
                  icon={busIcon(vehicle.status, Number(vehicle.current_soc ?? 0))}
                >
                  <Popup>
                    <strong>{vehicle.name}</strong><br />
                    Estado: {vehicle.status}<br />
                    SoC: {Number(vehicle.current_soc ?? 0).toFixed(0)}%
                  </Popup>
                </Marker>
              ))}

              {vehicles.filter((vehicle) => Array.isArray(vehicle.routePolyline) && vehicle.routePolyline.length > 1).map((vehicle) => (
                <Polyline key={`route-${vehicle.id}`} positions={vehicle.routePolyline} pathOptions={{ color: '#5ea4ff', weight: 3, opacity: 0.7 }} />
              ))}
            </MapContainer>
          </div>
        </section>

        <aside className="live-panel">
          <h3 style={{ marginTop: 0 }}>Buses</h3>
          <div className="bus-list">
            {vehicles.map((vehicle) => (
              <div key={vehicle.id} className="bus-item">
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}>
                  <strong>{vehicle.name}</strong>
                  <StatusPill tone={vehicle.status === 'Charging' ? 'info' : vehicle.status === 'Away' ? 'warn' : vehicle.status === 'Parked' ? 'ok' : 'danger'}>
                    {vehicle.status === 'Charging' ? 'cargando' : vehicle.status === 'Away' ? 'en ruta' : vehicle.status === 'Parked' ? 'en cochera' : 'averiado'}
                  </StatusPill>
                </div>
                <div style={{ color: 'var(--muted)', marginTop: 6 }}>{vehicle.plate || 'Sin matricula'} · {vehicle.battery_kwh ?? '-'} kWh</div>
                <div className="meter"><span style={{ width: `${vehicle.current_soc ?? 0}%`, background: meterColor(Number(vehicle.current_soc ?? 0)) }} /></div>
                <div style={{ color: 'var(--muted)', marginTop: 8 }}>SoC {Number(vehicle.current_soc ?? 0).toFixed(0)}% · Ultima carga: {vehicle.charger_cpid ? `${vehicle.charger_cpid}` : 'Sin datos'}</div>
              </div>
            ))}
          </div>
        </aside>
      </div>

      {selectedCharger ? (
        <div className="detail-card" style={{ marginTop: 20 }}>
          <h3 style={{ marginTop: 0 }}>{selectedCharger.charge_point_id}</h3>
          <p style={{ color: 'var(--muted)' }}>{selectedCharger.vendor ?? 'Fabricante no indicado'} · {selectedCharger.model ?? 'Modelo no indicado'}</p>
          <div className="row">
            <div><strong>Potencia</strong><div>{selectedCharger.max_kw ?? 22} kW</div></div>
            <div><strong>Estado</strong><div>{selectedCharger.online ? selectedCharger.status : 'Desconectado'}</div></div>
            <div><strong>Sesion actual</strong><div>{selectedCharger.session_id ? selectedCharger.session_id.slice(0, 8) : 'Sin sesion activa'}</div></div>
          </div>
        </div>
      ) : null}

      {feedback ? <div className="notice success" style={{ marginTop: 20 }}>{feedback}</div> : null}
    </div>
  );
}