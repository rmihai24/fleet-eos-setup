import Papa from 'papaparse';
import * as XLSX from 'xlsx';

export const chargerTemplateCsv = `chargePointId,vendor,model,powerKw,connectors,latitude,longitude,ocppVersion
TENANT-CP-001,ABB,AC22,22,2,41.6488,-0.8891,1.6J
TENANT-CP-002,Schneider,EVlink,22,2,41.6491,-0.8888,1.6J
TENANT-CP-003,Wallbox,Commander,22,1,41.6494,-0.8885,1.6J`;

export const busTemplateCsv = `busId,matricula,modelo,capacidadBateriaKwh,socInicial,autonomiaKm,turno
TENANT-BUS-001,1234ABC,Irizar ie,450,65,280,mañana
TENANT-BUS-002,1235ABC,Solaris Urbino,350,42,210,tarde
TENANT-BUS-003,1236ABC,Mercedes eCitaro,300,28,180,24h`;

function base64ToUint8Array(base64) {
  const binaryString = window.atob(base64);
  const bytes = new Uint8Array(binaryString.length);

  for (let index = 0; index < binaryString.length; index += 1) {
    bytes[index] = binaryString.charCodeAt(index);
  }

  return bytes;
}

export function parseInventoryFile(selection) {
  if (!selection?.path) return [];
  const lowerPath = selection.path.toLowerCase();

  if (lowerPath.endsWith('.csv')) {
    const parsed = Papa.parse(selection.text ?? '', {
      header: true,
      skipEmptyLines: true,
      transformHeader: (header) => header.trim(),
    });
    return parsed.data ?? [];
  }

  if (lowerPath.endsWith('.xlsx')) {
    const workbook = XLSX.read(base64ToUint8Array(selection.bufferBase64), { type: 'array' });
    const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
    return XLSX.utils.sheet_to_json(firstSheet, { defval: '' });
  }

  return [];
}

export async function parseInventoryBrowserFile(file) {
  if (!file?.name) return [];
  const lowerName = file.name.toLowerCase();

  if (lowerName.endsWith('.csv')) {
    const text = await file.text();
    const parsed = Papa.parse(text, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (header) => header.trim(),
    });
    return parsed.data ?? [];
  }

  if (lowerName.endsWith('.xlsx')) {
    const arrayBuffer = await file.arrayBuffer();
    const workbook = XLSX.read(new Uint8Array(arrayBuffer), { type: 'array' });
    const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
    return XLSX.utils.sheet_to_json(firstSheet, { defval: '' });
  }

  return [];
}

export async function readImageFileAsDataUrl(file) {
  if (!file) return null;

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('No se pudo leer la imagen seleccionada.'));
    reader.readAsDataURL(file);
  });
}

export function buildOcppUrls(serverUrl, chargers = []) {
  const base = String(serverUrl ?? '').replace(/^http:/, 'ws:').replace(/^https:/, 'wss:').replace(/\/+$/, '');
  return chargers.map((charger) => ({
    chargePointId: charger.chargePointId,
    url: `${base}/ocpp/${charger.chargePointId}`,
  }));
}

export function makePdfHtml(title, bodyHtml) {
  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>${title}</title>
  <style>
    body{font-family:Segoe UI,Arial,sans-serif;color:#16213e;padding:32px;line-height:1.6}
    h1{color:#0f3460;margin:0 0 16px}
    h2{margin:24px 0 12px;color:#0f3460}
    table{width:100%;border-collapse:collapse;margin-top:14px}
    th{background:#0f3460;color:#fff;text-align:left;padding:10px}
    td{padding:10px;border-bottom:1px solid #dbe6f4}
    .mono{font-family:Consolas,monospace;background:#eef3ff;padding:2px 6px;border-radius:6px}
    .box{padding:16px;border:1px solid #dbe6f4;border-radius:14px;background:#f7fbff}
  </style>
</head>
<body>
${bodyHtml}
</body>
</html>`;
}