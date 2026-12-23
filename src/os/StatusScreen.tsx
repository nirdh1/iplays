import { modules } from './modules';
import { StatusBadge } from './StateView';
import { tx } from '../i18n';

/** "What works": the same status board the daily report uses. */
export function StatusScreen() {
  return (
    <section className="os-card">
      <p className="os-muted">{tx('os.StatusScreen.0')}</p>
      <table className="os-table">
        <thead>
          <tr>
            <th>{tx('os.StatusScreen.1')}</th>
            <th>{tx('os.StatusScreen.2')}</th>
            <th>{tx('os.StatusScreen.3')}</th>
            <th>{tx('os.StatusScreen.4')}</th>
          </tr>
        </thead>
        <tbody>
          {modules.map((m) => (
            <tr key={m.id}>
              <td>{m.label}</td>
              <td>
                <StatusBadge status={m.status} />
              </td>
              <td>{m.day}</td>
              <td>
                {m.summary}
                {m.missing && m.missing.length > 0 && <span className="os-muted">{' '}{tx('os.StatusScreen.5')}{' '}{m.missing.join(', ')}</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
