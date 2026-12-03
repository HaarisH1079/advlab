import { enc } from '../api';
import { EmployeeModal } from '../components/modals';
import { Empty, PageHead } from '../components/ui';

import { muted } from '../utils';

export function Employees({ ctx }) {
  const { db } = ctx.state;
  const del = p => { if (confirm('Remove ' + p.name + '?')) ctx.run('DELETE', 'employees/' + enc(p.id)); };
  return <>
    <PageHead eyebrow="Reference data" title="Employees" text="Manage the people who can be assigned hardware. Locations are managed on the Locations page.">
      <button className="btn primary" onClick={() => ctx.open(<EmployeeModal ctx={ctx} />)}>＋ Add Employee</button>
    </PageHead>
    <div className="panel"><div className="panel-head"><h3>Employees</h3><small>{db.people.length} people</small></div>
      <div className="table-wrap"><table><thead><tr><th>Employee</th><th>Department</th><th>Location</th><th>Actions</th></tr></thead>
        <tbody>{db.people.length ? db.people.map(p => <tr key={p.id}><td><strong className="link" onClick={() => ctx.go('employee', p.id)}>{p.name}</strong><small style={muted}>{p.id}</small></td><td>{p.dept || '—'}</td><td>{p.location || 'No location'}</td>
          <td><button className="icon-btn" onClick={() => ctx.open(<EmployeeModal ctx={ctx} id={p.id} />)}>✎</button>{' '}<button className="icon-btn" onClick={() => del(p)}>×</button></td></tr>) : <Empty cols={4} text="No employees added." />}</tbody></table></div></div>
  </>;
}
