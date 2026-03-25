export default function StatusPill({ tone = 'muted', children }) {
  return <span className={`status-pill ${tone}`}>{children}</span>;
}