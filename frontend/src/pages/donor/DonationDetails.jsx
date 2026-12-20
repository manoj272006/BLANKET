import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Award, Calendar, CheckCircle2, ExternalLink, MapPin, MessageCircleHeart, Send, ShieldCheck } from 'lucide-react';
import DashboardLayout from '../../components/DashboardLayout';
import StatusBadge from '../../components/StatusBadge';
import StatusTimeline from '../../components/StatusTimeline';
import GeoBadge from '../../components/GeoBadge';
import ImpactCertificateModal from '../../components/ImpactCertificateModal';
import LoadingSpinner from '../../components/LoadingSpinner';
import ErrorMessage from '../../components/ErrorMessage';
import { getDonation, replyToShelter } from '../../api/endpoints';
import { DONATION_FLOW_STEPS } from '../../constants/domain';
import { useToast } from '../../context/ToastContext';
import { formatDateTime, getApiErrorMessage } from '../../utils/format';

export default function DonationDetails() {
  const { id } = useParams();
  const toast = useToast();
  const [donation, setDonation] = useState(null);
  const [replyText, setReplyText] = useState('');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showCert, setShowCert] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setDonation(await getDonation(id));
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleReply = async (e) => {
    e.preventDefault();
    if (!replyText.trim()) return;
    setSending(true);
    try {
      await replyToShelter(id, { message: replyText.trim() });
      setReplyText('');
      toast.success('Reply sent to shelter!');
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setSending(false);
    }
  };

  const hasImpact =
    donation?.delivered_shelter_name ||
    donation?.pickup_proof_url ||
    donation?.delivery_proof_url;
  const messages = Array.isArray(donation?.thank_you_messages) ? donation.thank_you_messages : [];

  return (
    <DashboardLayout
      title="Donation Details"
      subtitle={`Reference ID: ${id}`}
      actions={
        <Link to="/donor/donations" className="btn-secondary py-2">
          <ArrowLeft className="h-4 w-4" /> Back
        </Link>
      }
    >
      {loading ? (
        <LoadingSpinner />
      ) : error ? (
        <ErrorMessage message={error} onRetry={load} />
      ) : (
        donation && (
          <div className="space-y-6">
            <div className="card p-6 sm:p-8">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-cream-200 pb-5">
                <div>
                  <h2 className="text-2xl font-extrabold text-forest-900">
                    {donation.quantity} × {donation.category}
                  </h2>
                  <p className="mt-1 text-sm text-ink-500">
                    Condition: {donation.condition} · Submitted {formatDateTime(donation.created_at)}
                  </p>
                </div>
                <StatusBadge status={donation.status} />
              </div>

              <div className="mt-6">
                <StatusTimeline steps={DONATION_FLOW_STEPS} currentStatus={donation.status} />
              </div>

              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl bg-cream-50 p-4">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase text-ink-500">
                    <MapPin className="h-3.5 w-3.5 text-forest-700" /> Pickup Address
                  </div>
                  <p className="mt-1 text-sm font-medium text-ink-900">{donation.pickup_address}</p>
                </div>
                <div className="rounded-xl bg-cream-50 p-4">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase text-ink-500">
                    <Calendar className="h-3.5 w-3.5 text-ember-500" /> Preferred Pickup Date
                  </div>
                  <p className="mt-1 text-sm font-medium text-ink-900">
                    {donation.preferred_pickup_date || 'Flexible'}
                  </p>
                </div>
              </div>

              {donation.description && (
                <p className="mt-4 rounded-xl bg-cream-50 p-4 text-sm text-ink-700">{donation.description}</p>
              )}

              {Array.isArray(donation.image_urls) && donation.image_urls.length > 0 && (
                <div className="mt-6">
                  <p className="mb-2 text-xs font-bold uppercase tracking-wide text-ink-500">Your Uploaded Photos</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {donation.image_urls.map((url, idx) => (
                      <a
                        key={idx}
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group relative block overflow-hidden rounded-xl border border-cream-300 bg-cream-50"
                      >
                        <img
                          src={url}
                          alt={`Donation photo ${idx + 1}`}
                          className="max-h-72 w-full bg-cream-50 object-contain"
                        />
                        <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-lg bg-ink-900/75 px-2.5 py-1 text-xs font-medium text-white opacity-90 transition group-hover:bg-ink-900">
                          <ExternalLink className="h-3 w-3" /> Open full size
                        </span>
                      </a>
                    ))}
                  </div>
                  <div className="mt-2.5">
                    <GeoBadge geo={donation.geo_tag} label="Captured GPS" />
                  </div>
                </div>
              )}
            </div>

            {hasImpact && (
              <div className="card border-forest-200/80 bg-gradient-to-br from-white to-forest-50/40 p-6 sm:p-8">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <ShieldCheck className="h-5 w-5 text-forest-700" />
                    <h3 className="text-lg font-extrabold text-forest-900">Impact &amp; Verified Proof</h3>
                  </div>
                  {donation.shelter_confirmed_at && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Confirmed by Shelter
                    </span>
                  )}
                  {donation.status === 'Delivered' && (
                    <button
                      type="button"
                      onClick={() => setShowCert(true)}
                      className="btn-accent px-3 py-1.5 text-xs"
                    >
                      <Award className="h-4 w-4" /> Impact Certificate
                    </button>
                  )}
                </div>

                {donation.delivered_shelter_name && (
                  <div className="mt-4 rounded-xl border border-forest-200/70 bg-white p-4">
                    <p className="text-xs font-bold uppercase text-forest-700">
                      {donation.status === 'Delivered' ? 'Delivered To' : 'Allocated To'}
                    </p>
                    <p className="mt-1 text-base font-bold text-ink-900">
                      {donation.delivered_shelter_name}
                      {donation.delivered_shelter_city && (
                        <span className="font-medium text-ink-500"> · {donation.delivered_shelter_city}</span>
                      )}
                    </p>
                    {donation.delivered_at && (
                      <p className="mt-0.5 text-xs text-ink-500">
                        Delivered on {formatDateTime(donation.delivered_at)}
                      </p>
                    )}
                  </div>
                )}

                {(donation.pickup_proof_url || donation.delivery_proof_url) && (
                  <div className="mt-5 grid gap-4 sm:grid-cols-2">
                    {donation.pickup_proof_url && (
                      <div className="space-y-2">
                        <a
                          href={donation.pickup_proof_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="group relative block overflow-hidden rounded-xl border border-cream-300 bg-white"
                        >
                          <div className="flex items-center justify-between bg-forest-50 px-3.5 py-2">
                            <span className="text-xs font-bold text-forest-800">Pickup Proof (from donor)</span>
                            {donation.pickup_proof_at && (
                              <span className="text-[10px] text-forest-700">{formatDateTime(donation.pickup_proof_at)}</span>
                            )}
                          </div>
                          <img
                            src={donation.pickup_proof_url}
                            alt="Volunteer pickup proof"
                            className="max-h-64 w-full bg-cream-50 object-contain"
                          />
                          <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-lg bg-ink-900/75 px-2.5 py-1 text-xs font-medium text-white">
                            <ExternalLink className="h-3 w-3" /> Open full size
                          </span>
                        </a>
                        <GeoBadge geo={donation.pickup_proof_geo} label="Pickup GPS" />
                      </div>
                    )}
                    {donation.delivery_proof_url && (
                      <div className="space-y-2">
                        <a
                          href={donation.delivery_proof_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="group relative block overflow-hidden rounded-xl border border-cream-300 bg-white"
                        >
                          <div className="flex items-center justify-between bg-ember-50 px-3.5 py-2">
                            <span className="text-xs font-bold text-ember-700">Delivery Proof (at shelter)</span>
                            {donation.delivery_proof_at && (
                              <span className="text-[10px] text-ember-600">{formatDateTime(donation.delivery_proof_at)}</span>
                            )}
                          </div>
                          <img
                            src={donation.delivery_proof_url}
                            alt="Volunteer delivery proof at shelter"
                            className="max-h-64 w-full bg-cream-50 object-contain"
                          />
                          <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-lg bg-ink-900/75 px-2.5 py-1 text-xs font-medium text-white">
                            <ExternalLink className="h-3 w-3" /> Open full size
                          </span>
                        </a>
                        <GeoBadge geo={donation.delivery_proof_geo} label="Delivery GPS" />
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {(messages.length > 0 || donation.status === 'Delivered') && (
              <div className="card p-6 sm:p-8">
                <div className="mb-4 flex items-center gap-2">
                  <MessageCircleHeart className="h-5 w-5 text-ember-500" />
                  <h3 className="text-base font-bold text-ink-900">Messages with {donation.delivered_shelter_name || 'Shelter'}</h3>
                </div>

                {messages.length === 0 ? (
                  <p className="rounded-xl bg-cream-50 p-4 text-sm text-ink-500">
                    No thank-you note yet. Once the shelter sends a message, you&apos;ll see a notification bell alert and the full conversation here.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {messages.map((m) => {
                      const isDonor = m.sender_role === 'DONOR';
                      return (
                        <div key={m.message_id} className={`flex ${isDonor ? 'justify-end' : 'justify-start'}`}>
                          <div
                            className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm shadow-sm ${
                              isDonor
                                ? 'bg-forest-700 text-white'
                                : 'border border-ember-200 bg-ember-50 text-ink-900'
                            }`}
                          >
                            <p className={`text-[11px] font-bold ${isDonor ? 'text-forest-100' : 'text-ember-700'}`}>
                              {isDonor ? 'You' : `${m.shelter_name || m.sender_name}`} · {formatDateTime(m.created_at)}
                            </p>
                            <p className="mt-1 whitespace-pre-wrap">{m.message}</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {messages.length > 0 && (
                  <form onSubmit={handleReply} className="mt-4 flex gap-2 border-t border-cream-200 pt-4">
                    <input
                      type="text"
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="Write a warm reply to the shelter..."
                      maxLength={500}
                      className="input-field flex-1"
                    />
                    <button type="submit" disabled={sending || !replyText.trim()} className="btn-primary shrink-0 px-4">
                      <Send className="h-4 w-4" /> Reply
                    </button>
                  </form>
                )}
              </div>
            )}

            {Array.isArray(donation.status_history) && donation.status_history.length > 0 && (
              <div className="card p-6">
                <h3 className="mb-4 text-base font-bold text-ink-900">Status History</h3>
                <ul className="space-y-3">
                  {donation.status_history.map((entry, idx) => (
                    <li key={idx} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-cream-50 px-4 py-3 text-sm">
                      <div>
                        <StatusBadge status={entry.status} />
                        <span className="ml-2 text-ink-700">{entry.note}</span>
                      </div>
                      <span className="text-xs text-ink-500">
                        {entry.actor} · {formatDateTime(entry.timestamp)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )
      )}

      <ImpactCertificateModal
        open={showCert}
        onClose={() => setShowCert(false)}
        donation={donation}
      />
    </DashboardLayout>
  );
}
