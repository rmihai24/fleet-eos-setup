import { useEffect, useState } from 'react';

import StepShell from './components/setup/StepShell.jsx';
import Company from './pages/Company.jsx';
import Connect from './pages/Connect.jsx';
import Inventory from './pages/Inventory.jsx';
import LiveView from './pages/LiveView.jsx';
import OcppGuide from './pages/OcppGuide.jsx';
import Validate from './pages/Validate.jsx';
import { setAccessToken } from './lib/api.js';

const STEPS = [
  { key: 'connect', label: 'Conectar servidor' },
  { key: 'company', label: 'Datos de la empresa' },
  { key: 'inventory', label: 'Inventario' },
  { key: 'ocpp', label: 'Guia OCPP' },
  { key: 'validate', label: 'Validacion START' },
  { key: 'live', label: 'Vista en vivo' },
];

const EMPTY_DRAFT = { chargers: [], buses: [] };

function sanitizeDraftInventory(draft) {
  const source = draft ?? EMPTY_DRAFT;

  return {
    chargers: (source.chargers ?? []).filter((row) => String(row?.chargePointId ?? '').trim()),
    buses: (source.buses ?? []).filter((row) => String(row?.busId ?? '').trim()),
  };
}

export default function App() {
  const [serverUrl, setServerUrl] = useState('');
  const [token, setToken] = useState(null);
  const [tenant, setTenant] = useState(null);
  const [setupStep, setSetupStep] = useState(0);
  const [draftInventory, setDraftInventory] = useState(EMPTY_DRAFT);

  useEffect(() => {
    let mounted = true;

    async function bootstrap() {
      const [storedUrl, storedState] = await Promise.all([
        window.electronAPI?.getStoredUrl?.() ?? '',
        window.electronAPI?.getSetupState?.() ?? { setupStep: 0, draftInventory: EMPTY_DRAFT },
      ]);

      if (!mounted) return;
      setServerUrl(storedUrl ?? '');
      setSetupStep(storedState?.setupStep ?? 0);
      setDraftInventory(sanitizeDraftInventory(storedState?.draftInventory ?? EMPTY_DRAFT));
    }

    bootstrap();
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    window.electronAPI?.setSetupState?.({ setupStep, draftInventory: sanitizeDraftInventory(draftInventory) });
  }, [setupStep, draftInventory]);

  useEffect(() => {
    setAccessToken(token);
  }, [token]);

  async function persistServerUrl(nextUrl) {
    setServerUrl(nextUrl);
    await window.electronAPI?.setStoredUrl?.(nextUrl);
  }

  function goToStep(step) {
    setSetupStep(step);
  }

  function handleConnected(payload) {
    setServerUrl(payload.serverUrl);
    setToken(payload.token);
    setTenant(payload.tenant);
    setSetupStep((previous) => (previous > 0 ? previous : 1));
  }

  const stepTitle = STEPS[token ? setupStep : 0]?.label ?? 'Conectar servidor';
  const stepSubtitle = token
    ? `Tenant activo: ${tenant?.name ?? 'sin tenant'} · servidor ${serverUrl}`
    : 'Conecta la app con tu servidor Fleet-EOS y entra con una cuenta del cliente.';

  let page = (
    <Connect storedUrl={serverUrl} onConnected={handleConnected} onUrlPersisted={persistServerUrl} />
  );

  if (token) {
    if (setupStep === 1) {
      page = (
        <Company
          serverUrl={serverUrl}
          token={token}
          tenant={tenant}
          onTenantUpdated={setTenant}
          onNext={() => goToStep(2)}
        />
      );
    } else if (setupStep === 2) {
      page = (
        <Inventory
          serverUrl={serverUrl}
          token={token}
          tenant={tenant}
          draftInventory={draftInventory}
          onDraftChange={setDraftInventory}
          onSaved={() => goToStep(3)}
        />
      );
    } else if (setupStep === 3) {
      page = <OcppGuide serverUrl={serverUrl} chargers={draftInventory.chargers} onNext={() => goToStep(4)} />;
    } else if (setupStep === 4) {
      page = (
        <Validate
          serverUrl={serverUrl}
          token={token}
          tenant={tenant}
          onTenantUpdated={setTenant}
          onValidated={() => goToStep(5)}
        />
      );
    } else if (setupStep >= 5) {
      page = <LiveView serverUrl={serverUrl} token={token} tenant={tenant} />;
    }
  }

  return (
    <StepShell
      steps={STEPS}
      currentStep={setupStep}
      tokenReady={Boolean(token)}
      title={stepTitle}
      subtitle={stepSubtitle}
    >
      {page}
    </StepShell>
  );
}