import './ManagementHeader.css';

export default function ManagementHeader({ title, stats, children }) {
    return <header className="management-head">
        <div className="management-head-copy"><small>VIET RESTAURANT</small><h1>{title}</h1>
            {stats && <div className="management-totals">{stats.map(([label, value]) =>
                <span key={label}><strong>{value}</strong> {label}</span>)}</div>}
        </div>
        {children && <div className="management-actions">{children}</div>}
    </header>;
}
