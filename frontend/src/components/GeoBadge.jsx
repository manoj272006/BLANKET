import { MapPin } from 'lucide-react';
import { formatDateTime } from '../utils/format';

export default function GeoBadge({ geo, label = 'GPS-Verified' }) {
  if (!geo || geo.lat === undefined || geo.lng === undefined) return null;
  const lat = Number(geo.lat);
  const lng = Number(geo.lng);
  if (Number.isNaN(lat) || Number.isNaN(lng)) return null;

  const mapsUrl = `https://www.google.com/maps?q=${encodeURIComponent(`${lat},${lng}`)}`;

  return (
    <a
      href={mapsUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex flex-wrap items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 transition hover:bg-emerald-100"
      title={geo.captured_at ? `Captured ${formatDateTime(geo.captured_at)}` : 'Open location on map'}
    >
      <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
      <span>
        {label}: {lat.toFixed(5)}, {lng.toFixed(5)}
        {geo.accuracy_m !== undefined && geo.accuracy_m !== null ? ` (±${Number(geo.accuracy_m).toFixed(0)}m)` : ''}
      </span>
      <span className="underline">Map</span>
    </a>
  );
}
