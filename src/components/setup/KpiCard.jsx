export default function KpiCard({ label, value, footnote }) {
  return (
    <div className="mini-card">
      <h4>{label}</h4>
      <strong>{value}</strong>
      {footnote ? <div style={{ color: 'var(--muted)', marginTop: 8 }}>{footnote}</div> : null}
    </div>
  );
}