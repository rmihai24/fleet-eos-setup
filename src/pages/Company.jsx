import { useEffect, useRef, useState } from 'react';

import { updateTenant } from '../lib/api.js';
import { readImageFileAsDataUrl } from '../lib/data.js';

const COUNTRY_OPTIONS = ['España', 'Portugal', 'Francia', 'Italia', 'Alemania', 'Reino Unido'];
const TIMEZONE_OPTIONS = ['Europe/Madrid', 'Europe/Lisbon', 'Europe/Paris', 'Europe/Rome', 'Europe/Berlin', 'UTC'];

export default function Company({ serverUrl, token, tenant, onTenantUpdated, onNext }) {
  const [form, setForm] = useState({
    name: tenant?.name ?? '',
    city: tenant?.metadata?.company?.city ?? '',
    country: tenant?.metadata?.company?.country ?? 'España',
    timezone: tenant?.metadata?.company?.timezone ?? 'Europe/Madrid',
    technicalContactName: tenant?.metadata?.company?.technical_contact_name ?? '',
    technicalContactEmail: tenant?.metadata?.company?.technical_contact_email ?? '',
    logoUrl: tenant?.logo_url ?? '',
  });
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const logoInputRef = useRef(null);

  useEffect(() => {
    setForm({
      name: tenant?.name ?? '',
      city: tenant?.metadata?.company?.city ?? '',
      country: tenant?.metadata?.company?.country ?? 'España',
      timezone: tenant?.metadata?.company?.timezone ?? 'Europe/Madrid',
      technicalContactName: tenant?.metadata?.company?.technical_contact_name ?? '',
      technicalContactEmail: tenant?.metadata?.company?.technical_contact_email ?? '',
      logoUrl: tenant?.logo_url ?? '',
    });
  }, [tenant]);

  function pickLogo() {
    setFeedback('');
    logoInputRef.current?.click();
  }

  async function handleLogoSelected(event) {
    const file = event.target.files?.[0];
    if (!file) {
      setFeedback('Seleccion de logo cancelada.');
      return;
    }

    try {
      const dataUrl = await readImageFileAsDataUrl(file);
      setForm((prev) => ({ ...prev, logoUrl: dataUrl ?? prev.logoUrl }));
      setFeedback(`Logo cargado: ${file.name}`);
    } catch (error) {
      setFeedback(error.message ?? 'No se pudo abrir el selector de logo.');
    } finally {
      event.target.value = '';
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    setFeedback('');

    try {
      const updated = await updateTenant(serverUrl, token, tenant.id, {
        name: form.name,
        logo_url: form.logoUrl || null,
        city: form.city,
        country: form.country,
        timezone: form.timezone,
        technical_contact_name: form.technicalContactName,
        technical_contact_email: form.technicalContactEmail,
        setup_started_at: tenant?.setup_started_at ?? new Date().toISOString(),
      });

      onTenantUpdated(updated);
      onNext();
    } catch (error) {
      setFeedback(error.message ?? 'No se pudo guardar la informacion de la empresa.');
      setSaving(false);
      return;
    }

    setSaving(false);
  }

  return (
    <form onSubmit={handleSubmit} className="form-grid">
      <div className="field">
        <label>Nombre de la empresa</label>
        <input value={form.name} onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))} required />
      </div>

      <div className="field">
        <label>Ciudad</label>
        <input value={form.city} onChange={(event) => setForm((prev) => ({ ...prev, city: event.target.value }))} required />
      </div>

      <div className="field">
        <label>Pais</label>
        <select value={form.country} onChange={(event) => setForm((prev) => ({ ...prev, country: event.target.value }))}>
          {COUNTRY_OPTIONS.map((country) => <option key={country} value={country}>{country}</option>)}
        </select>
      </div>

      <div className="field">
        <label>Zona horaria</label>
        <select value={form.timezone} onChange={(event) => setForm((prev) => ({ ...prev, timezone: event.target.value }))}>
          {TIMEZONE_OPTIONS.map((timezone) => <option key={timezone} value={timezone}>{timezone}</option>)}
        </select>
      </div>

      <div className="field">
        <label>Contacto tecnico</label>
        <input value={form.technicalContactName} onChange={(event) => setForm((prev) => ({ ...prev, technicalContactName: event.target.value }))} placeholder="Nombre y apellidos" />
      </div>

      <div className="field">
        <label>Email tecnico</label>
        <input type="email" value={form.technicalContactEmail} onChange={(event) => setForm((prev) => ({ ...prev, technicalContactEmail: event.target.value }))} placeholder="tecnico@cliente.com" />
      </div>

      <div className="field" style={{ gridColumn: '1 / -1' }}>
        <label>Logo</label>
        <input ref={logoInputRef} type="file" accept=".png,.jpg,.jpeg,.webp,.svg,image/*" style={{ display: 'none' }} onChange={handleLogoSelected} />
        <div className="actions" style={{ marginTop: 0 }}>
          <button type="button" className="btn btn-secondary" onClick={pickLogo}>Seleccionar logo</button>
          {form.logoUrl ? <span className="status-pill info">Logo cargado</span> : <span className="status-pill muted">Sin logo todavia</span>}
        </div>
        {form.logoUrl ? <img src={form.logoUrl} alt="Logo" style={{ width: 180, borderRadius: 18, marginTop: 12 }} /> : null}
      </div>

      {feedback ? <div className={`notice ${form.logoUrl && /Logo cargado/.test(feedback) ? 'success' : 'error'}`} style={{ gridColumn: '1 / -1' }}>{feedback}</div> : null}

      <div className="actions" style={{ gridColumn: '1 / -1' }}>
        <button className="btn btn-primary" type="submit" disabled={saving}>
          {saving ? 'Guardando...' : 'Guardar y continuar →'}
        </button>
      </div>
    </form>
  );
}