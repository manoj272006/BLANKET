import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, Loader2, MapPin, RefreshCw, RotateCcw, ShieldAlert } from 'lucide-react';

function drawRoundedWatermark(ctx, width, height, lines) {
  const padX = Math.max(16, Math.round(width * 0.025));
  const fontSize = Math.max(13, Math.round(width * 0.024));
  const lineH = Math.round(fontSize * 1.45);
  const barH = lineH * lines.length + padX * 1.1;

  // Translucent dark bottom banner for high readability
  ctx.fillStyle = 'rgba(14, 36, 27, 0.82)';
  ctx.fillRect(0, height - barH, width, barH);

  // Subtle ember accent strip
  ctx.fillStyle = '#E89242';
  ctx.fillRect(0, height - barH, width, Math.max(3, Math.round(height * 0.005)));

  ctx.textBaseline = 'top';
  lines.forEach((line, idx) => {
    ctx.font = idx === 0
      ? `700 ${fontSize}px system-ui, -apple-system, sans-serif`
      : `500 ${Math.round(fontSize * 0.92)}px ui-monospace, SFMono-Regular, monospace`;
    ctx.fillStyle = idx === 0 ? '#FAF5EC' : '#F9E0C8';
    ctx.fillText(line, padX, height - barH + padX * 0.55 + idx * lineH);
  });
}

export default function CameraGeoCapture({
  label = 'Live Camera Photo (Required)',
  contextTag = 'BlanketRun',
  privacyTip = "Capture the items or handoff — avoid showing shelter residents' faces.",
  value = null,
  onCapture,
  onClear,
}) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  const [cameraOpen, setCameraOpen] = useState(false);
  const [facingMode, setFacingMode] = useState('environment');
  const [cameraError, setCameraError] = useState('');
  const [startingCamera, setStartingCamera] = useState(false);

  const [geo, setGeo] = useState(null);
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoError, setGeoError] = useState('');
  const [capturing, setCapturing] = useState(false);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraOpen(false);
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  const acquireGps = useCallback(() => {
    if (!navigator.geolocation) {
      setGeoError('Geolocation is not supported by this browser.');
      return;
    }
    setGeoLoading(true);
    setGeoError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeo({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          accuracy_m: Number((pos.coords.accuracy || 0).toFixed(1)),
          captured_at: new Date().toISOString(),
        });
        setGeoLoading(false);
      },
      (err) => {
        const msg =
          err.code === 1
            ? 'Location permission denied. Enable GPS/Location in your browser address bar and retry.'
            : err.code === 2
            ? 'Unable to determine your location. Move near a window or enable device GPS.'
            : 'Location request timed out. Please retry.';
        setGeoError(msg);
        setGeoLoading(false);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  }, []);

  const startCamera = useCallback(
    async (mode = facingMode) => {
      setCameraError('');
      setStartingCamera(true);
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError('Live camera access requires a supported browser on HTTPS.');
        setStartingCamera(false);
        return;
      }
      try {
        if (streamRef.current) {
          streamRef.current.getTracks().forEach((t) => t.stop());
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1280 },
            height: { ideal: 960 },
          },
          audio: false,
        });
        streamRef.current = stream;
        setCameraOpen(true);
        // Attach stream once video element mounts
        requestAnimationFrame(() => {
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
            videoRef.current.play().catch(() => {});
          }
        });
        acquireGps();
      } catch (err) {
        const msg =
          err?.name === 'NotAllowedError'
            ? 'Camera permission denied. Allow camera access in your browser settings and try again.'
            : err?.name === 'NotFoundError'
            ? 'No camera detected on this device. Use a phone or laptop with a webcam.'
            : 'Could not start the camera. Close other apps using the camera and retry.';
        setCameraError(msg);
      } finally {
        setStartingCamera(false);
      }
    },
    [facingMode, acquireGps]
  );

  const switchCamera = () => {
    const next = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(next);
    startCamera(next);
  };

  const handleCapture = async () => {
    const video = videoRef.current;
    if (!video || !geo || video.videoWidth === 0) return;
    setCapturing(true);
    try {
      const maxDim = 1280;
      let w = video.videoWidth;
      let h = video.videoHeight;
      if (w > maxDim || h > maxDim) {
        const scale = maxDim / Math.max(w, h);
        w = Math.round(w * scale);
        h = Math.round(h * scale);
      }
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(video, 0, 0, w, h);

      const capturedIso = new Date().toISOString();
      const stampedGeo = { ...geo, captured_at: capturedIso };
      const localStamp = new Date(capturedIso).toLocaleString();
      drawRoundedWatermark(ctx, w, h, [
        `BlanketRun · ${contextTag} · GPS-VERIFIED CAPTURE`,
        `GPS: ${stampedGeo.lat.toFixed(6)}, ${stampedGeo.lng.toFixed(6)} (±${stampedGeo.accuracy_m}m)`,
        `Time: ${localStamp} (${capturedIso})`,
      ]);

      const blob = await new Promise((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Could not encode captured photo.'))),
          'image/jpeg',
          0.86
        );
      });
      if (blob.size > 5 * 1024 * 1024) {
        throw new Error('Captured photo exceeds 5 MB. Please retake.');
      }
      const file = new File([blob], `capture_${Date.now()}.jpg`, { type: 'image/jpeg' });
      const previewUrl = URL.createObjectURL(blob);
      stopCamera();
      onCapture?.({ file, previewUrl, geoTag: stampedGeo });
    } catch (err) {
      setCameraError(err?.message || 'Failed to capture photo.');
    } finally {
      setCapturing(false);
    }
  };

  const handleRetake = () => {
    if (value?.previewUrl) {
      try {
        URL.revokeObjectURL(value.previewUrl);
      } catch {
        // ignore
      }
    }
    onClear?.();
    startCamera(facingMode);
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="block text-sm font-semibold text-ink-900">
          {label} <span className="text-rose-600">*</span>
        </label>
        <span className="inline-flex items-center gap-1 rounded-full bg-forest-50 px-2.5 py-0.5 text-[11px] font-bold text-forest-800">
          <Camera className="h-3 w-3" /> Camera-only · GPS required
        </span>
      </div>
      <p className="text-xs text-ink-500">
        {privacyTip} Gallery uploads are disabled for authenticity; date, time, and GPS coordinates are stamped onto the photo.
      </p>

      {/* Captured preview state */}
      {value?.previewUrl && (
        <div className="overflow-hidden rounded-2xl border border-forest-300 bg-white shadow-sm">
          <img src={value.previewUrl} alt="Captured geo-tagged proof" className="max-h-80 w-full bg-ink-900/5 object-contain" />
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-cream-200 bg-forest-50/70 px-4 py-2.5 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-forest-800">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              GPS Stamped: {Number(value.geoTag.lat).toFixed(5)}, {Number(value.geoTag.lng).toFixed(5)}
              {value.geoTag.accuracy_m ? ` (±${value.geoTag.accuracy_m}m)` : ''}
            </span>
            <button type="button" onClick={handleRetake} className="btn-secondary px-3 py-1 text-xs">
              <RotateCcw className="h-3.5 w-3.5" /> Retake Photo
            </button>
          </div>
        </div>
      )}

      {/* Closed state */}
      {!value?.previewUrl && !cameraOpen && (
        <button
          type="button"
          onClick={() => startCamera(facingMode)}
          disabled={startingCamera}
          className="flex w-full items-center justify-center gap-2.5 rounded-2xl border-2 border-dashed border-forest-300 bg-forest-50/50 px-4 py-6 text-sm font-bold text-forest-800 transition hover:border-forest-500 hover:bg-forest-50 disabled:opacity-60"
        >
          {startingCamera ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin" /> Opening Camera &amp; GPS...
            </>
          ) : (
            <>
              <Camera className="h-5 w-5 text-ember-500" /> Open Live Camera &amp; Capture Geo-Tagged Photo
            </>
          )}
        </button>
      )}

      {/* Live viewfinder state */}
      {!value?.previewUrl && cameraOpen && (
        <div className="overflow-hidden rounded-2xl border border-forest-300 bg-ink-900 shadow-elevated">
          <div className="relative">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="max-h-96 w-full bg-black object-cover"
            />
            <div className="absolute left-3 right-3 top-3 flex flex-wrap items-center justify-between gap-2">
              {geoLoading ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-ink-900/80 px-3 py-1 text-[11px] font-semibold text-white backdrop-blur">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-ember-400" /> Acquiring GPS location...
                </span>
              ) : geo ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-700/90 px-3 py-1 text-[11px] font-bold text-white backdrop-blur">
                  <MapPin className="h-3.5 w-3.5" /> GPS Locked: {geo.lat.toFixed(5)}, {geo.lng.toFixed(5)} (±{geo.accuracy_m}m)
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-700/90 px-3 py-1 text-[11px] font-bold text-white backdrop-blur">
                  <ShieldAlert className="h-3.5 w-3.5" /> GPS Required
                </span>
              )}
              <button
                type="button"
                onClick={switchCamera}
                className="inline-flex items-center gap-1 rounded-full bg-ink-900/80 px-3 py-1 text-[11px] font-semibold text-white backdrop-blur hover:bg-ink-900"
              >
                <RefreshCw className="h-3 w-3" /> Flip Camera
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 bg-forest-900 px-4 py-3">
            <div className="flex items-center gap-2">
              <button type="button" onClick={stopCamera} className="rounded-xl bg-white/10 px-3 py-2 text-xs font-semibold text-white hover:bg-white/20">
                Cancel
              </button>
              <button
                type="button"
                onClick={acquireGps}
                disabled={geoLoading}
                className="inline-flex items-center gap-1 rounded-xl bg-white/10 px-3 py-2 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-50"
              >
                <MapPin className="h-3.5 w-3.5" /> Refresh GPS
              </button>
            </div>
            <button
              type="button"
              onClick={handleCapture}
              disabled={!geo || geoLoading || capturing}
              className="btn-accent py-2 text-xs"
            >
              {capturing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Stamping...
                </>
              ) : (
                <>
                  <Camera className="h-4 w-4" /> Capture Photo
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {(cameraError || geoError) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
          <span className="flex items-center gap-1.5">
            <ShieldAlert className="h-4 w-4 shrink-0" /> {cameraError || geoError}
          </span>
          {geoError && cameraOpen && (
            <button type="button" onClick={acquireGps} className="font-bold underline">
              Retry GPS
            </button>
          )}
        </div>
      )}
    </div>
  );
}
