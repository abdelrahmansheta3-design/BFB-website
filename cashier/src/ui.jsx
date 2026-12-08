import React, { useEffect } from 'react';

export function Modal({ title, onClose, wide, children }) {
  useEffect(() => { const h = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [onClose]);
  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={'modal' + (wide ? ' wide' : '')}>
        <h2>{title}<button className="btn sm ghost x" onClick={onClose} aria-label="إغلاق">✕</button></h2>
        {children}
      </div>
    </div>
  );
}
export const Field = ({ label, req, full, children }) => (
  <label className={'f' + (full ? ' full' : '')}>{label}{req && <span className="req"> *</span>}{children}</label>
);
export const Badge = ({ kind = '', children }) => <span className={'badge ' + kind}>{children}</span>;
export const Empty = ({ children }) => <div className="empty">{children}</div>;
export function Stepper({ value, onChange, step = 1, min = 0 }) {
  return (
    <span className="stepper">
      <button type="button" onClick={() => onChange(Math.max(min, Math.round(((Number(value) || 0) - step) * 100) / 100))}>−</button>
      <input type="number" value={value} min={min} step="any" onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))} />
      <button type="button" onClick={() => onChange(Math.round(((Number(value) || 0) + step) * 100) / 100)}>+</button>
    </span>
  );
}
