export default function StepShell({ steps, currentStep, tokenReady, title, subtitle, children }) {
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <h1>Fleet-EOS Setup</h1>
          <p>Activacion guiada y monitorizacion para clientes no tecnicos.</p>
        </div>

        <div className="steps">
          {steps.map((step, index) => {
            const isDone = tokenReady && currentStep > index;
            const isActive = (tokenReady ? currentStep : 0) === index;

            return (
              <div key={step.key} className={`step-item${isActive ? ' active' : ''}${isDone ? ' done' : ''}`}>
                <span className="step-label">Paso {index}</span>
                <p className="step-title">{step.label}</p>
              </div>
            );
          })}
        </div>
      </aside>

      <main className="content">
        <section className="page-card fade-in">
          <header className="page-header">
            <div>
              <h2>{title}</h2>
              <p>{subtitle}</p>
            </div>
          </header>
          {children}
        </section>
      </main>
    </div>
  );
}