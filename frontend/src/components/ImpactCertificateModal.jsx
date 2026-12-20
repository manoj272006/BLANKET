import { useRef, useState } from 'react';
import { Award, CheckCircle2, Download, MapPin, Printer, ShieldCheck, X } from 'lucide-react';
import { formatDateTime } from '../utils/format';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export default function ImpactCertificateModal({ open, onClose, donation }) {
  const [downloading, setDownloading] = useState(false);
  const printRef = useRef(null);

  if (!open || !donation) return null;

  const shelterLabel = donation.delivered_shelter_name
    ? `${donation.delivered_shelter_name}${donation.delivered_shelter_city ? ` · ${donation.delivered_shelter_city}` : ''}`
    : 'Partner Night Shelter';
  const deliveredLabel = formatDateTime(donation.delivered_at || donation.updated_at);
  const gps = donation.delivery_proof_geo || donation.pickup_proof_geo || donation.geo_tag;
  const gpsText = gps?.lat !== undefined && gps?.lng !== undefined
    ? `${Number(gps.lat).toFixed(5)}, ${Number(gps.lng).toFixed(5)}`
    : null;

  const handleDownloadPng = async () => {
    setDownloading(true);
    try {
      const W = 1600;
      const H = 1120;
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');

      // Soft cream background
      ctx.fillStyle = '#FAF5EC';
      ctx.fillRect(0, 0, W, H);

      // Outer forest border frame
      drawRoundedRect(ctx, 44, 44, W - 88, H - 88, 28);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.lineWidth = 10;
      ctx.strokeStyle = '#1B4332';
      ctx.stroke();

      // Inner subtle ember border
      drawRoundedRect(ctx, 68, 68, W - 136, H - 136, 18);
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#E89242';
      ctx.stroke();

      // Top forest header strip
      ctx.fillStyle = '#1B4332';
      drawRoundedRect(ctx, 96, 96, W - 192, 130, 14);
      ctx.fill();

      // Load logo icon safely
      await new Promise((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          ctx.save();
          drawRoundedRect(ctx, 132, 121, 80, 80, 16);
          ctx.clip();
          ctx.drawImage(img, 132, 121, 80, 80);
          ctx.restore();
          resolve();
        };
        img.onerror = () => resolve();
        img.src = '/icon-512.png';
      });

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 42px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('Blanket', 236, 174);
      const bw = ctx.measureText('Blanket').width;
      ctx.fillStyle = '#E89242';
      ctx.fillText('Run', 236 + bw, 174);

      ctx.fillStyle = '#DCE9E2';
      ctx.font = '500 20px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText('CERTIFICATE OF WINTER AID IMPACT', W - 136, 168);

      // Center content
      ctx.textAlign = 'center';
      ctx.fillStyle = '#BD6118';
      ctx.font = '700 22px system-ui, -apple-system, sans-serif';
      ctx.fillText('WITH DEEP GRATITUDE', W / 2, 315);

      ctx.fillStyle = '#0E241B';
      ctx.font = '700 58px Georgia, serif';
      ctx.fillText('Impact Certificate', W / 2, 390);

      ctx.fillStyle = '#5E6B64';
      ctx.font = '500 24px system-ui, -apple-system, sans-serif';
      ctx.fillText('This certifies that', W / 2, 465);

      ctx.fillStyle = '#1B4332';
      ctx.font = '800 52px system-ui, -apple-system, sans-serif';
      ctx.fillText(donation.donor_name || 'Generous Donor', W / 2, 540);

      // Divider line
      ctx.strokeStyle = '#E7DAC5';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(W / 2 - 260, 568);
      ctx.lineTo(W / 2 + 260, 568);
      ctx.stroke();

      ctx.fillStyle = '#37443D';
      ctx.font = '500 26px system-ui, -apple-system, sans-serif';
      ctx.fillText('donated', W / 2, 622);

      ctx.fillStyle = '#D97724';
      ctx.font = '800 44px system-ui, -apple-system, sans-serif';
      ctx.fillText(`${donation.quantity} × ${donation.category} (${donation.condition})`, W / 2, 686);

      ctx.fillStyle = '#37443D';
      ctx.font = '500 25px system-ui, -apple-system, sans-serif';
      ctx.fillText(`successfully delivered to`, W / 2, 742);

      ctx.fillStyle = '#1B4332';
      ctx.font = '700 34px system-ui, -apple-system, sans-serif';
      ctx.fillText(shelterLabel, W / 2, 795);

      // Metadata pills row
      drawRoundedRect(ctx, 160, 860, W - 320, 108, 16);
      ctx.fillStyle = '#F1F6F3';
      ctx.fill();
      ctx.strokeStyle = '#B8D3C5';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.fillStyle = '#5E6B64';
      ctx.font = '700 15px system-ui, -apple-system, sans-serif';
      ctx.fillText('REFERENCE ID', 380, 898);
      ctx.fillText('DELIVERED ON', W / 2, 898);
      ctx.fillText(gpsText ? 'GPS-VERIFIED PROOF' : 'VERIFICATION', W - 380, 898);

      ctx.fillStyle = '#0E241B';
      ctx.font = '700 21px ui-monospace, monospace';
      ctx.fillText(donation.donation_id, 380, 936);
      ctx.font = '700 20px system-ui, -apple-system, sans-serif';
      ctx.fillText(deliveredLabel, W / 2, 936);
      ctx.fillStyle = '#15803D';
      ctx.fillText(
        gpsText ? gpsText : (donation.shelter_confirmed_at ? 'Confirmed by Shelter' : 'Verified Delivery'),
        W - 380,
        936
      );

      // Footer tagline
      ctx.fillStyle = '#84918A';
      ctx.font = 'italic 20px Georgia, serif';
      ctx.fillText('Every Blanket Counts. Every Delivery Matters. · BlanketRun (AWS Winter Hacks 2026)', W / 2, 1018);

      const url = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `BlanketRun_Impact_${donation.donation_id}.png`;
      a.click();
    } finally {
      setDownloading(false);
    }
  };

  const handlePrint = () => {
    const win = window.open('', '_blank', 'width=900,height=700');
    if (!win) return;
    const safeOrigin = escapeHtml(window.location.origin);
    const safeId = escapeHtml(donation.donation_id);
    const safeDonor = escapeHtml(donation.donor_name || 'Generous Donor');
    const safeQty = escapeHtml(donation.quantity);
    const safeCategory = escapeHtml(donation.category);
    const safeCondition = escapeHtml(donation.condition);
    const safeShelter = escapeHtml(shelterLabel);
    const safeDelivered = escapeHtml(deliveredLabel);
    const safeVerification = escapeHtml(
      gpsText || (donation.shelter_confirmed_at ? 'Confirmed by Shelter' : 'Verified Delivery')
    );
    win.document.write(`<!doctype html><html><head><title>BlanketRun Impact Certificate - ${safeId}</title>
      <style>
        body { font-family: system-ui, -apple-system, sans-serif; background: #FAF5EC; margin: 0; padding: 32px; color: #1A241E; }
        .frame { max-width: 820px; margin: 0 auto; background: #fff; border: 6px solid #1B4332; border-radius: 20px; padding: 14px; }
        .inner { border: 2px solid #E89242; border-radius: 12px; padding: 36px; text-align: center; }
        .brand { display: flex; align-items: center; justify-content: center; gap: 12px; margin-bottom: 18px; }
        .brand img { width: 44px; height: 44px; border-radius: 10px; }
        .brand span { font-size: 26px; font-weight: 800; color: #1B4332; }
        .brand b { color: #D97724; }
        h1 { font-family: Georgia, serif; font-size: 40px; margin: 8px 0; color: #0E241B; }
        .kicker { font-size: 12px; font-weight: 700; letter-spacing: 0.14em; color: #BD6118; text-transform: uppercase; }
        .donor { font-size: 32px; font-weight: 800; color: #1B4332; margin: 12px 0; }
        .item { font-size: 24px; font-weight: 800; color: #D97724; margin: 10px 0; }
        .shelter { font-size: 20px; font-weight: 700; color: #1B4332; margin: 8px 0 22px; }
        .meta { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; background: #F1F6F3; border: 1px solid #B8D3C5; border-radius: 12px; padding: 14px; font-size: 12px; }
        .meta strong { display: block; color: #0E241B; margin-top: 4px; font-size: 13px; }
        .foot { margin-top: 22px; font-size: 12px; color: #84918A; font-style: italic; }
        @media print { body { background: #fff; padding: 0; } .frame { border-width: 5px; } }
      </style></head><body>
      <div class="frame"><div class="inner">
        <div class="brand"><img src="${safeOrigin}/icon-512.png" alt="BlanketRun" /><span>Blanket<b>Run</b></span></div>
        <div class="kicker">Certificate of Winter Aid Impact</div>
        <h1>Impact Certificate</h1>
        <p>This certifies that</p>
        <div class="donor">${safeDonor}</div>
        <p>donated</p>
        <div class="item">${safeQty} × ${safeCategory} (${safeCondition})</div>
        <p>delivered to</p>
        <div class="shelter">${safeShelter}</div>
        <div class="meta">
          <div>REFERENCE ID<strong>${safeId}</strong></div>
          <div>DELIVERED ON<strong>${safeDelivered}</strong></div>
          <div>VERIFICATION<strong>${safeVerification}</strong></div>
        </div>
        <div class="foot">Every Blanket Counts. Every Delivery Matters. · BlanketRun (AWS Winter Hacks 2026)</div>
      </div></div>
      <script>window.onload = () => { window.print(); };</script>
      </body></html>`);
    win.document.close();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink-900/60 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="card max-h-[92vh] w-full max-w-2xl overflow-y-auto p-6 shadow-elevated"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Award className="h-5 w-5 text-ember-500" />
            <h3 className="text-lg font-extrabold text-forest-900">Your Impact Certificate</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-ink-400 hover:bg-cream-100 hover:text-ink-900"
            aria-label="Close certificate"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div ref={printRef} className="rounded-2xl border-4 border-forest-800 bg-cream-50 p-2">
          <div className="rounded-xl border-2 border-ember-400 bg-white px-6 py-8 text-center">
            <div className="mx-auto mb-3 inline-flex items-center gap-2.5">
              <img src="/favicon-64x64.png" alt="BlanketRun" className="h-10 w-10 rounded-xl shadow-sm" />
              <span className="text-xl font-extrabold text-forest-800">
                Blanket<span className="text-ember-500">Run</span>
              </span>
            </div>
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-ember-600">
              With Deep Gratitude
            </p>
            <h4 className="mt-1 font-display text-3xl text-forest-900 sm:text-4xl">Impact Certificate</h4>
            <p className="mt-3 text-xs text-ink-500">This certifies that</p>
            <p className="mt-1 text-2xl font-extrabold text-forest-800">{donation.donor_name}</p>
            <p className="mt-2 text-xs text-ink-500">donated</p>
            <p className="mt-1 text-xl font-extrabold text-ember-600">
              {donation.quantity} × {donation.category}{' '}
              <span className="text-sm font-semibold text-ink-500">({donation.condition})</span>
            </p>
            <p className="mt-2 text-xs text-ink-500">successfully delivered to</p>
            <p className="mt-1 text-base font-bold text-forest-900">{shelterLabel}</p>

            <div className="mt-5 grid gap-2 rounded-xl border border-forest-200 bg-forest-50 p-3 text-xs sm:grid-cols-3">
              <div>
                <p className="text-[10px] font-bold uppercase text-ink-500">Reference ID</p>
                <p className="mt-0.5 font-mono font-bold text-ink-900">{donation.donation_id}</p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase text-ink-500">Delivered On</p>
                <p className="mt-0.5 font-semibold text-ink-900">{deliveredLabel}</p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase text-ink-500">Verification</p>
                <p className="mt-0.5 inline-flex items-center gap-1 font-bold text-emerald-700">
                  {gpsText ? <MapPin className="h-3 w-3" /> : <ShieldCheck className="h-3 w-3" />}
                  {gpsText || (donation.shelter_confirmed_at ? 'Shelter Confirmed' : 'Verified')}
                </p>
              </div>
            </div>

            {donation.shelter_confirmed_at && (
              <p className="mt-3 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" /> Receipt confirmed by {donation.delivered_shelter_name || 'partner shelter'}
              </p>
            )}
          </div>
        </div>

        <div className="mt-5 flex flex-wrap justify-end gap-2.5">
          <button type="button" onClick={handlePrint} className="btn-secondary py-2">
            <Printer className="h-4 w-4" /> Print / Save PDF
          </button>
          <button type="button" onClick={handleDownloadPng} disabled={downloading} className="btn-accent py-2">
            <Download className="h-4 w-4" /> {downloading ? 'Generating...' : 'Download PNG'}
          </button>
        </div>
      </div>
    </div>
  );
}
