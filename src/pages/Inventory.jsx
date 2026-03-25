import { useEffect, useRef, useState } from 'react';

import StatusPill from '../components/setup/StatusPill.jsx';
import { bulkCreateChargers, bulkCreateVehicles, fetchChargers, fetchOnlineChargers, fetchVehicles } from '../lib/api.js';
import { busTemplateCsv, chargerTemplateCsv, parseInventoryBrowserFile } from '../lib/data.js';

const EMPTY_CHARGER = { chargePointId: '', vendor: '', model: '', powerKw: 22, connectors: 1, latitude: '', longitude: '', ocppVersion: '1.6J', origin: 'manual' };
const EMPTY_BUS = { busId: '', matricula: '', modelo: '', capacidadBateriaKwh: 350, socInicial: 50, autonomiaKm: 220, turno: 'mañana', origin: 'manual' };

function sanitizeImportedRows(kind, rows) {
  const list = Array.isArray(rows) ? rows : [];

  if (kind === 'chargers') {
    return list.filter((row) => String(row?.chargePointId ?? '').trim());
  }

  return list.filter((row) => String(row?.busId ?? '').trim());
}

function formatInventoryConflict(error) {
  const payload = error?.payload ?? {};
  const duplicates = payload?.duplicates;

  if (!duplicates) {
    return payload?.message ?? payload?.error ?? error?.message ?? 'No se pudo guardar el inventario.';
  }

  const sections = [];

  if (Array.isArray(duplicates.inRequest) && duplicates.inRequest.length) {
    sections.push(`repetidos en este borrador: ${duplicates.inRequest.join(', ')}`);
  }

  if (Array.isArray(duplicates.existing) && duplicates.existing.length) {
    const formattedExisting = duplicates.existing.map((item) => {
      const identifier = item.chargePointId ?? item.busId ?? item.id ?? 'sin-id';
      const tenantName = item.tenantName ?? 'tenant desconocido';
      return item.inActiveTenant
        ? `${identifier} (ya existe en el tenant activo)`
        : `${identifier} (ya existe en ${tenantName})`;
    });

    sections.push(`ya existentes: ${formattedExisting.join(', ')}`);
  }

  if (!sections.length) {
    return payload?.message ?? error?.message ?? 'No se pudo guardar el inventario.';
  }

  return `No se pudo guardar porque hay identificadores duplicados: ${sections.join(' · ')}.`;
}

function EditableTable({ columns, rows, onChange }) {
  if (!rows.length) {
    return <div className="notice warning">Todavia no hay filas en este borrador.</div>;
  }

  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {columns.map((column) => <th key={column.key}>{column.label}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={`${row.origin}-${rowIndex}`}>
              {columns.map((column) => (
                <td key={column.key}>
                  {column.readOnly ? row[column.key] : (
                    <input
                      value={row[column.key] ?? ''}
                      onChange={(event) => onChange(rowIndex, column.key, event.target.value)}
                    />
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function Inventory({ serverUrl, token, tenant, draftInventory, onDraftChange, onSaved }) {
  const [activeTab, setActiveTab] = useState('chargers');
  const [chargerMode, setChargerMode] = useState('csv');
  const [busMode, setBusMode] = useState('csv');
  const [listening, setListening] = useState(false);
  const [detectedChargers, setDetectedChargers] = useState([]);
  const [chargerForm, setChargerForm] = useState(EMPTY_CHARGER);
  const [busForm, setBusForm] = useState(EMPTY_BUS);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const chargerFileInputRef = useRef(null);
  const busFileInputRef = useRef(null);

  useEffect(() => {
    if (!listening || !token) return undefined;

    let cancelled = false;

    async function pollDetected() {
      try {
        const [onlineIds, chargerPayload] = await Promise.all([
          fetchOnlineChargers(serverUrl, token, tenant?.id),
          fetchChargers(serverUrl, token, tenant?.id),
        ]);

        if (cancelled) return;

        const allChargers = chargerPayload?.data ?? [];
        const matches = allChargers
          .filter((charger) => onlineIds.includes(charger.charge_point_id))
          .map((charger) => ({
            chargePointId: charger.charge_point_id,
            vendor: charger.vendor ?? '',
            model: charger.model ?? '',
            powerKw: charger.max_kw ?? 22,
            connectors: charger.connector_count ?? 1,
            latitude: charger.lat ?? '',
            longitude: charger.lng ?? '',
            ocppVersion: charger.ocpp_version ?? '1.6J',
            status: charger.status,
            origin: 'auto',
          }));

        setDetectedChargers(matches);
      } catch {
        if (!cancelled) setDetectedChargers([]);
      }
    }

    pollDetected();
    const intervalId = window.setInterval(pollDetected, 3000);
    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [listening, serverUrl, token, tenant]);

  function setDraft(nextDraft) {
    onDraftChange(nextDraft);
  }

  function importRows(kind) {
    setFeedback('');
    if (kind === 'chargers') {
      chargerFileInputRef.current?.click();
    } else {
      busFileInputRef.current?.click();
    }
  }

  async function handleFileSelected(kind, event) {
    try {
      const file = event.target.files?.[0];
      if (!file) {
        setFeedback('Seleccion de archivo cancelada.');
        return;
      }

      const parsed = (await parseInventoryBrowserFile(file)).map((row) => ({
        ...row,
        origin: 'csv',
      }));

      const validRows = sanitizeImportedRows(kind, parsed);
      const skippedRows = parsed.length - validRows.length;

      if (!validRows.length) {
        setFeedback(`El archivo ${file.name} no contiene filas validas.`);
        return;
      }

      if (kind === 'chargers') {
        setDraft({ ...draftInventory, chargers: [...draftInventory.chargers, ...validRows] });
      } else {
        setDraft({ ...draftInventory, buses: [...draftInventory.buses, ...validRows] });
      }

      setFeedback(skippedRows > 0
        ? `${validRows.length} filas cargadas desde ${file.name}. Se omitieron ${skippedRows} filas sin identificador.`
        : `${validRows.length} filas cargadas desde ${file.name}.`);
    } catch (error) {
      setFeedback(error.message ?? 'No se pudo abrir o leer el archivo seleccionado.');
    } finally {
      event.target.value = '';
    }
  }

  async function saveTemplate(kind) {
    await window.electronAPI?.saveTextFile?.({
      title: 'Guardar plantilla CSV',
      defaultPath: kind === 'chargers' ? 'plantilla-cargadores.csv' : 'plantilla-buses.csv',
      content: kind === 'chargers' ? chargerTemplateCsv : busTemplateCsv,
      openAfterSave: true,
    });
  }

  function updateDraftRow(kind, rowIndex, key, value) {
    const nextRows = [...draftInventory[kind]];
    nextRows[rowIndex] = { ...nextRows[rowIndex], [key]: value };
    setDraft({ ...draftInventory, [kind]: nextRows });
  }

  function addDetectedChargers() {
    const existingIds = new Set(draftInventory.chargers.map((item) => item.chargePointId));
    const merged = [...draftInventory.chargers];

    for (const charger of detectedChargers) {
      if (!existingIds.has(charger.chargePointId)) {
        merged.push(charger);
      }
    }

    setDraft({ ...draftInventory, chargers: merged });
  }

  function addManualCharger() {
    setDraft({ ...draftInventory, chargers: [...draftInventory.chargers, { ...chargerForm, origin: 'manual' }] });
    setChargerForm(EMPTY_CHARGER);
  }

  function addManualBus() {
    setDraft({ ...draftInventory, buses: [...draftInventory.buses, { ...busForm, origin: 'manual' }] });
    setBusForm(EMPTY_BUS);
  }

  function clearDraft(kind) {
    if (kind === 'chargers') {
      setDraft({ ...draftInventory, chargers: [] });
      setFeedback('Borrador de cargadores vaciado.');
      return;
    }

    setDraft({ ...draftInventory, buses: [] });
    setFeedback('Borrador de buses vaciado.');
  }

  function clearAllDraft() {
    setDraft({ chargers: [], buses: [] });
    setFeedback('Borrador completo vaciado.');
  }

  async function saveInventory() {
    setSaving(true);
    setFeedback('');

    try {
      const validChargers = sanitizeImportedRows('chargers', draftInventory.chargers);
      const validBuses = sanitizeImportedRows('buses', draftInventory.buses);

      if (validChargers.length !== draftInventory.chargers.length || validBuses.length !== draftInventory.buses.length) {
        setDraft({ ...draftInventory, chargers: validChargers, buses: validBuses });
      }

      const [existingChargersPayload, existingVehiclesPayload] = await Promise.all([
        validChargers.length ? fetchChargers(serverUrl, token, tenant?.id) : Promise.resolve({ data: [] }),
        validBuses.length ? fetchVehicles(serverUrl, token, tenant?.id) : Promise.resolve({ vehicles: [] }),
      ]);

      const existingChargerIds = new Set((existingChargersPayload?.data ?? []).map((row) => String(row.charge_point_id ?? '').trim()));
      const existingBusIds = new Set((existingVehiclesPayload?.vehicles ?? []).map((row) => String(row.telematics_id ?? '').trim()));

      const chargersToCreate = validChargers.filter((row) => !existingChargerIds.has(String(row.chargePointId ?? '').trim()));
      const busesToCreate = validBuses.filter((row) => !existingBusIds.has(String(row.busId ?? '').trim()));

      const skippedChargers = validChargers.length - chargersToCreate.length;
      const skippedBuses = validBuses.length - busesToCreate.length;

      if (chargersToCreate.length) {
        await bulkCreateChargers(serverUrl, token, chargersToCreate, tenant?.id);
      }
      if (busesToCreate.length) {
        await bulkCreateVehicles(serverUrl, token, busesToCreate, tenant?.id);
      }

      if (!chargersToCreate.length && !busesToCreate.length) {
        setFeedback('Todo el inventario de este borrador ya existe en el tenant activo. Se continua sin volver a insertarlo.');
      } else if (skippedChargers > 0 || skippedBuses > 0) {
        setFeedback(`Se guardaron solo los elementos nuevos. Omitidos: ${skippedChargers} cargadores y ${skippedBuses} buses ya existentes.`);
      }

      onSaved();
    } catch (error) {
      setFeedback(formatInventoryConflict(error));
      setSaving(false);
      return;
    }

    setSaving(false);
  }

  const chargerColumns = [
    { key: 'chargePointId', label: 'chargePointId' },
    { key: 'vendor', label: 'Vendor' },
    { key: 'model', label: 'Modelo' },
    { key: 'powerKw', label: 'kW' },
    { key: 'connectors', label: 'Conectores' },
    { key: 'latitude', label: 'Lat' },
    { key: 'longitude', label: 'Lng' },
    { key: 'ocppVersion', label: 'OCPP' },
    { key: 'origin', label: 'Origen', readOnly: true },
  ];
  const busColumns = [
    { key: 'busId', label: 'busId' },
    { key: 'matricula', label: 'Matricula' },
    { key: 'modelo', label: 'Modelo' },
    { key: 'capacidadBateriaKwh', label: 'Bateria kWh' },
    { key: 'socInicial', label: 'SoC inicial' },
    { key: 'autonomiaKm', label: 'Autonomia' },
    { key: 'turno', label: 'Turno' },
    { key: 'origin', label: 'Origen', readOnly: true },
  ];

  return (
    <div className="inventory-layout">
      <section className="inventory-card">
        <input ref={chargerFileInputRef} type="file" accept=".csv,.xlsx" style={{ display: 'none' }} onChange={(event) => handleFileSelected('chargers', event)} />
        <input ref={busFileInputRef} type="file" accept=".csv,.xlsx" style={{ display: 'none' }} onChange={(event) => handleFileSelected('buses', event)} />
        <div className="tabs">
          <button className={`tab-btn${activeTab === 'chargers' ? ' active' : ''}`} onClick={() => setActiveTab('chargers')}>Cargadores</button>
          <button className={`tab-btn${activeTab === 'buses' ? ' active' : ''}`} onClick={() => setActiveTab('buses')}>Buses</button>
        </div>

        {activeTab === 'chargers' ? (
          <div>
            <div className="subtabs">
              <button className={`tab-btn${chargerMode === 'csv' ? ' active' : ''}`} onClick={() => setChargerMode('csv')}>Importar CSV / Excel</button>
              <button className={`tab-btn${chargerMode === 'auto' ? ' active' : ''}`} onClick={() => setChargerMode('auto')}>Deteccion automatica OCPP</button>
            </div>

            {chargerMode === 'csv' ? (
              <div className="actions" style={{ marginTop: 0 }}>
                <button type="button" className="btn btn-primary" onClick={() => importRows('chargers')}>Seleccionar archivo</button>
                <button type="button" className="btn btn-secondary" onClick={() => saveTemplate('chargers')}>Descargar plantilla CSV</button>
              </div>
            ) : (
              <div>
                <div className="actions" style={{ marginTop: 0 }}>
                  <button type="button" className="btn btn-primary" onClick={() => setListening((value) => !value)}>{listening ? 'Detener escucha' : 'Escuchar conexiones OCPP entrantes'}</button>
                  <button type="button" className="btn btn-secondary" onClick={addDetectedChargers} disabled={!detectedChargers.length}>Añadir todos los detectados</button>
                </div>

                <div className="status-list" style={{ marginTop: 16 }}>
                  {detectedChargers.length ? detectedChargers.map((charger) => (
                    <div key={charger.chargePointId} className="status-item">
                      <strong>{charger.chargePointId}</strong>
                      <div style={{ color: 'var(--muted)', marginTop: 8 }}>{charger.vendor || 'Fabricante pendiente'} · {charger.model || 'Modelo pendiente'}</div>
                      <div style={{ marginTop: 8 }}><StatusPill tone="info">{charger.status ?? 'Online'}</StatusPill></div>
                    </div>
                  )) : <div className="notice warning">Todavia no se ha detectado ningun cargador conectado.</div>}
                </div>

                <div className="form-grid" style={{ marginTop: 20 }}>
                  <div className="field"><label>chargePointId</label><input value={chargerForm.chargePointId} onChange={(event) => setChargerForm((prev) => ({ ...prev, chargePointId: event.target.value }))} /></div>
                  <div className="field"><label>Vendor</label><input value={chargerForm.vendor} onChange={(event) => setChargerForm((prev) => ({ ...prev, vendor: event.target.value }))} /></div>
                  <div className="field"><label>Modelo</label><input value={chargerForm.model} onChange={(event) => setChargerForm((prev) => ({ ...prev, model: event.target.value }))} /></div>
                  <div className="field"><label>Potencia kW</label><input value={chargerForm.powerKw} onChange={(event) => setChargerForm((prev) => ({ ...prev, powerKw: event.target.value }))} /></div>
                  <div className="field"><label>Conectores</label><input value={chargerForm.connectors} onChange={(event) => setChargerForm((prev) => ({ ...prev, connectors: event.target.value }))} /></div>
                  <div className="field"><label>Version OCPP</label><input value={chargerForm.ocppVersion} onChange={(event) => setChargerForm((prev) => ({ ...prev, ocppVersion: event.target.value }))} /></div>
                </div>

                <div className="actions">
                  <button type="button" className="btn btn-secondary" onClick={addManualCharger}>Añadir manualmente</button>
                </div>
              </div>
            )}

            <div style={{ marginTop: 24 }}>
              <EditableTable columns={chargerColumns} rows={draftInventory.chargers} onChange={(rowIndex, key, value) => updateDraftRow('chargers', rowIndex, key, value)} />
            </div>
          </div>
        ) : (
          <div>
            <div className="subtabs">
              <button className={`tab-btn${busMode === 'csv' ? ' active' : ''}`} onClick={() => setBusMode('csv')}>Importar CSV / Excel</button>
              <button className={`tab-btn${busMode === 'manual' ? ' active' : ''}`} onClick={() => setBusMode('manual')}>Entrada manual</button>
            </div>

            {busMode === 'csv' ? (
              <div className="actions" style={{ marginTop: 0 }}>
                <button type="button" className="btn btn-primary" onClick={() => importRows('buses')}>Seleccionar archivo</button>
                <button type="button" className="btn btn-secondary" onClick={() => saveTemplate('buses')}>Descargar plantilla CSV</button>
              </div>
            ) : (
              <div>
                <div className="form-grid">
                  <div className="field"><label>busId</label><input value={busForm.busId} onChange={(event) => setBusForm((prev) => ({ ...prev, busId: event.target.value }))} /></div>
                  <div className="field"><label>Matricula</label><input value={busForm.matricula} onChange={(event) => setBusForm((prev) => ({ ...prev, matricula: event.target.value }))} /></div>
                  <div className="field"><label>Modelo</label><input value={busForm.modelo} onChange={(event) => setBusForm((prev) => ({ ...prev, modelo: event.target.value }))} /></div>
                  <div className="field"><label>Bateria kWh</label><input value={busForm.capacidadBateriaKwh} onChange={(event) => setBusForm((prev) => ({ ...prev, capacidadBateriaKwh: event.target.value }))} /></div>
                  <div className="field"><label>SoC inicial</label><input value={busForm.socInicial} onChange={(event) => setBusForm((prev) => ({ ...prev, socInicial: event.target.value }))} /></div>
                  <div className="field"><label>Autonomia km</label><input value={busForm.autonomiaKm} onChange={(event) => setBusForm((prev) => ({ ...prev, autonomiaKm: event.target.value }))} /></div>
                  <div className="field"><label>Turno</label><select value={busForm.turno} onChange={(event) => setBusForm((prev) => ({ ...prev, turno: event.target.value }))}><option>mañana</option><option>tarde</option><option>noche</option><option>24h</option></select></div>
                </div>
                <div className="actions"><button type="button" className="btn btn-secondary" onClick={addManualBus}>Añadir bus</button></div>
              </div>
            )}

            <div style={{ marginTop: 24 }}>
              <EditableTable columns={busColumns} rows={draftInventory.buses} onChange={(rowIndex, key, value) => updateDraftRow('buses', rowIndex, key, value)} />
            </div>
          </div>
        )}
      </section>

      <aside className="summary-card">
        <h4>Inventario final</h4>
        <p style={{ color: 'var(--muted)' }}>Puedes mezclar cargadores cargados desde CSV, detectados automaticamente y dados de alta a mano.</p>

        <div className="row" style={{ marginTop: 18 }}>
          <div className="mini-card"><h4>Cargadores</h4><strong>{draftInventory.chargers.length}</strong></div>
          <div className="mini-card"><h4>Buses</h4><strong>{draftInventory.buses.length}</strong></div>
        </div>

        <div className="actions" style={{ marginTop: 18 }}>
          <button type="button" className="btn btn-secondary" onClick={() => clearDraft('chargers')} disabled={!draftInventory.chargers.length}>Vaciar cargadores</button>
          <button type="button" className="btn btn-secondary" onClick={() => clearDraft('buses')} disabled={!draftInventory.buses.length}>Vaciar buses</button>
          <button type="button" className="btn btn-secondary" onClick={clearAllDraft} disabled={!draftInventory.chargers.length && !draftInventory.buses.length}>Vaciar todo</button>
        </div>

        {feedback ? <div className={`notice ${/(filas cargadas|cancelada)/.test(feedback) ? 'success' : 'error'}`} style={{ marginTop: 18 }}>{feedback}</div> : null}

        <div className="actions">
          <button className="btn btn-primary" onClick={saveInventory} disabled={saving || (!draftInventory.chargers.length && !draftInventory.buses.length)}>
            {saving ? 'Guardando...' : 'Confirmar inventario →'}
          </button>
        </div>
      </aside>
    </div>
  );
}