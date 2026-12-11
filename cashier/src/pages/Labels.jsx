import React, { useEffect, useState } from 'react';
import { useApp } from '../App.jsx';
import { buildLabels } from '../lib/labels.js';
import { printHtml } from '../lib/exporter.js';
import { Modal } from '../ui.jsx';

// معاينة + طباعة ملصقات التسليم (A6) — ملصق لكل أوردر، والـQR بيفتح الخريطة
export default function LabelsModal({ orders, onClose }) {
  const { t } = useApp();
  const [html, setHtml] = useState(null);
  const key = JSON.stringify(orders);
  useEffect(() => { buildLabels(orders).then(setHtml); }, [key]); // eslint-disable-line
  return (
    <Modal wide title={`${t('ملصقات التسليم')} (${orders.length})`} onClose={onClose}>
      {!html ? <div className="empty">{t('بيجهّز الملصقات…')}</div> : <>
        <div className="row" style={{ marginBottom: 12 }}><span className="muted small">{t('مقاس A6 (10.5×14.8 سم). من نافذة الطباعة اختار "Fit to page" لو الورق مختلف.')}</span><span className="sp" /><button className="btn pri lg" onClick={() => printHtml(html.join(''), { pageSize: 'A6', cls: 'labels' })}>🖨 {t('اطبع')} {orders.length > 1 ? t('الكل') : t('الملصق')}</button></div>
        <div className="labels-grid">{html.map((h, i) => <div key={i} className="lbw" dangerouslySetInnerHTML={{ __html: h }} />)}</div>
      </>}
    </Modal>
  );
}
