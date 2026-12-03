import { PageHead } from '../components/ui';

import { STATUSES } from '../utils';

export function Reports({ ctx }) {
  const { stats } = ctx.state;
  const cards = [['assets', 'Complete Asset Register', 'All hardware with asset ID, serial number, category, purchase details, location, assignment and status.', true],
    ['assignments', 'Employee Allocation Report', 'Shows every asset currently assigned to an employee, department and office location.'],
    ['maintenance', 'Maintenance Report', 'Repair history, service vendor, cost, issue description and resolution status.'],
    ['transactions', 'Stock Transaction Report', 'Purchase entries, receipts, returns and adjustments with reference numbers.']];
  return <>
    <PageHead eyebrow="Insights" title="Reports & Export" text="Download useful inventory registers for audits and office administration." />
    <div className="report-grid">{cards.map(([k, t, d, p]) => <div className="report-card" key={k}><h3>{t}</h3><p>{d}</p><a className={'btn' + (p ? ' primary' : '')} href={'/api/export/' + k + '.csv'}>↓ Download CSV</a></div>)}</div>
    <div className="panel" style={{ marginTop: 16 }}><div className="panel-head"><h3>Inventory summary by category</h3><small>Live count</small></div>
      <div className="table-wrap"><table><thead><tr><th>Category</th><th>Type</th><th>Total units</th><th>Working</th><th>Not working</th>{STATUSES.map(s => <th key={s}>{s}</th>)}</tr></thead>
        <tbody>{stats.categorySummary.map(r => <tr key={r.category}><td>{r.category}</td><td>{r.type}</td><td>{r.total}</td><td>{r.working}</td><td>{r.notWorking}</td>{STATUSES.map(s => <td key={s}>{r[s]}</td>)}</tr>)}</tbody></table></div></div>
  </>;
}
