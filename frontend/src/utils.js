export const STATUSES = ['Available', 'Live', 'Assigned', 'Repair', 'Dead'];

export const ICONS = { Laptop: '💻', 'Desktop Computer': '🖥️', Server: '🗄️', Monitor: '🖥️', Printer: '🖨️', Scanner: '📠', Projector: '📽️', 'Network Switch': '🌐', Router: '📡', 'UPS (Power Backup)': '🔋', 'Smart TV': '📺', 'Biometric Device': '☝️', Keyboard: '⌨️', Mouse: '🖱️', RAM: '💾', SSD: '💽', HDD: '💽', CPU: '🔲', Webcam: '📷', Microphone: '🎙️', Headset: '🎧', Speakers: '🔊', 'Laptop Battery': '🔋', 'CMOS Battery': '🔋', 'Adapter / Charger': '🔌', 'USB Hub': '🔌', 'Docking Station': '🔌', 'Memory Card': '💾', 'Cooling Fan': '🌀', 'Processor Cooler': '🌀' };

export const iconFor = c => ICONS[c] || '🔧';

export const money = v => '₹' + Number(v || 0).toLocaleString('en-IN');

export const muted = { display: 'block', color: '#98a3b3', marginTop: 3 };

export function daysTo(d) { if (!d) return null; const t = new Date(); t.setHours(0, 0, 0, 0); return Math.round((new Date(d + 'T00:00:00') - t) / 86400000); }

export function addYear(d) { const x = new Date(d + 'T00:00:00'); x.setFullYear(x.getFullYear() + 1); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); }

export const TX_TYPES = ['Purchase / Stock In', 'Return to Store', 'Stock Adjustment', 'Stock Out'];

export const WIPE = [['employees', 'Employees', 'Removes every employee. Their products stay where they are and become unassigned.'],
  ['locations', 'Locations', 'Removes every location and its systems. Products at those locations move back to Inventory; employees lose their location.'],
  ['products', 'Products (assets + components)', 'Removes every product, with its repairs, shift logs and system links.'],
  ['assets', 'Assets only', 'Removes every asset (complete device), with its repairs, shift logs and system links.'],
  ['components', 'Components only', 'Removes every component (part or accessory), with its repairs, shift logs and system links.'],
  ['shiftlogs', 'Shift logs', 'Removes the whole assignment / transfer / movement history. Products stay where they are.'],
  ['all', 'All data', 'Removes every employee, location, product, system, stock transaction, repair and shift log. Only the category list is kept.']];

export const DND = 'application/x-assetdesk';

export function dragIds(e, ids) { e.dataTransfer.setData(DND, JSON.stringify(ids)); e.dataTransfer.setData('text/plain', ids.join(',')); e.dataTransfer.effectAllowed = 'move'; }

export const srcCls = (a, store) => (a.location === store && !a.employee ? ' src-inv' : ' src-out');

export const pct = (n, d) => (d ? Math.round(100 * n / d) : 0);

export const place = a => (a.employee ? a.employee + ' · ' : '') + (a.location || '');

export function trashTotals(list, life) {
  const ls = list.map(a => life[a.id]).filter(Boolean);
  const sum = k => ls.reduce((t, l) => t + (l[k] || 0), 0);
  return { n: ls.length, cost: sum('cost'), repair: sum('repairCost'), total: sum('totalCost'), avgDays: ls.length ? Math.round(sum('aliveDays') / ls.length) : 0,
    usage: ls.length ? Math.round(ls.reduce((t, l) => t + l.usagePct, 0) / ls.length) : 0 };
}

export const spanText = d => { const y = Math.floor(d / 365), m = Math.floor((d % 365) / 30), r = d % 365 % 30; return [y ? y + ' yr' : '', m ? m + ' mo' : '', r && !y ? r + ' d' : ''].filter(Boolean).join(' ') || '0 d'; };

export function downloadTrashCsv(list, life) {
  const head = ['ID', 'Product', 'Type', 'Brand', 'Model', 'Serial', 'Purchase date', 'Dead on', 'Alive (days)', 'Alive', 'Purchase cost', 'Repairs', 'Repair cost', 'Total cost', 'Cost per month', 'Days with employees', 'Days at locations', 'Days in Inventory', 'Usage %', 'Used by', 'Reason', 'Marked dead by'];
  const rows = list.map(a => { const l = life[a.id] || { days: {} }; return [a.id, a.name, a.category, a.brand, a.model, a.serial, a.purchaseDate, a.deadDate, l.aliveDays, l.alive, l.cost, l.repairs, l.repairCost, l.totalCost, l.costPerMonth, l.days.employee, l.days.location, l.days.inventory, l.usagePct, (l.employees || []).join('; '), a.deadReason, a.deadBy]; });
  const csv = '\ufeff' + [head, ...rows].map(r => r.map(v => '"' + String(v ?? '').replace(/"/g, '""') + '"').join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a'); link.href = url; link.download = 'dead-stock-report.csv'; document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
