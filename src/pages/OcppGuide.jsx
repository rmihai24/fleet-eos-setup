import { useState } from 'react';

import { buildOcppUrls, makePdfHtml } from '../lib/data.js';

export default function OcppGuide({ serverUrl, chargers, onNext }) {
  const [feedback, setFeedback] = useState('');
  const rows = buildOcppUrls(serverUrl, chargers);

  async function copyText(text, message) {
    try {
      await window.electronAPI?.writeClipboardText?.(text);
      setFeedback(message);
    } catch {
      setFeedback('No se pudo copiar al portapapeles.');
    }
  }

  async function copyAll() {
    const text = rows.map((row) => `${row.chargePointId} | ${row.url} | ocpp1.6`).join('\n');
    await copyText(text, 'Todas las URLs se han copiado al portapapeles.');
  }

  async function exportPdf() {
    const html = makePdfHtml(
      'URLs OCPP Fleet-EOS',
      `
      <h1>URLs OCPP para tus cargadores</h1>
      <div class="box">
        <p><strong>URL base:</strong> <span class="mono">${rows[0]?.url?.replace(/\/[^/]+$/, '/[chargePointId]') ?? ''}</span></p>
        <p><strong>Subprotocolo:</strong> <span class="mono">ocpp1.6</span></p>
      </div>
      <h2>Listado por cargador</h2>
      <table>
        <thead><tr><th>chargePointId</th><th>URL completa</th></tr></thead>
        <tbody>
          ${rows.map((row) => `<tr><td>${row.chargePointId}</td><td>${row.url}</td></tr>`).join('')}
        </tbody>
      </table>
      <h2>Guia rapida</h2>
      <ol>
        <li>Entra en el panel web de tu cargador.</li>
        <li>Busca “OCPP Server URL” o “Central System URL”.</li>
        <li>Pega la URL indicada en esta tabla y guarda los cambios.</li>
      </ol>`,
    );

    const result = await window.electronAPI?.exportPDF?.({ title: 'fleet-eos-ocpp-guide', html });
    if (!result?.canceled) {
      setFeedback(`PDF exportado en ${result.filePath}`);
    }
  }

  return (
    <div>
      <div className="guide-card" style={{ background: '#091322' }}>
        <h3 style={{ marginTop: 0 }}>URL OCPP para tus cargadores</h3>
        <div className="mono" style={{ fontSize: '1.15rem', padding: 18, borderRadius: 16, background: 'rgba(255,255,255,0.04)' }}>
          {rows[0]?.url?.replace(/\/[^/]+$/, '/[chargePointId]') ?? `${serverUrl.replace(/^http:/, 'ws:').replace(/^https:/, 'wss:')}/ocpp/[chargePointId]`}
          <br />
          Subprotocolo: ocpp1.6
        </div>
      </div>

      <div className="actions">
        <button className="btn btn-secondary" onClick={copyAll}>Copiar todas las URLs</button>
        <button className="btn btn-secondary" onClick={exportPdf}>Exportar como PDF</button>
      </div>

      <div className="table-wrap" style={{ marginTop: 20 }}>
        <table>
          <thead>
            <tr><th>chargePointId</th><th>URL completa</th><th /></tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.chargePointId}>
                <td>{row.chargePointId}</td>
                <td className="mono">{row.url}</td>
                <td>
                  <button className="btn btn-ghost" onClick={() => copyText(row.url, `URL de ${row.chargePointId} copiada.`)}>Copiar</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="row" style={{ marginTop: 20 }}>
        <div className="guide-card"><h3>1. Entra en el panel web del cargador</h3><p>Usa el acceso local del fabricante o el portal de configuracion del equipo.</p></div>
        <div className="guide-card"><h3>2. Busca la URL del servidor OCPP</h3><p>Suele llamarse OCPP Server URL, Central System URL o Backend URL.</p></div>
        <div className="guide-card"><h3>3. Pega la URL y guarda</h3><p>Si ya detectaste los cargadores automaticamente en el paso anterior, este paso ya esta completado.</p></div>
      </div>

      {feedback ? <div className="notice success" style={{ marginTop: 18 }}>{feedback}</div> : null}

      <div className="actions">
        <button className="btn btn-primary" onClick={onNext}>Continuar →</button>
      </div>
    </div>
  );
}