import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, MessageCircleHeart } from 'lucide-react';
import { listNotifications, markNotificationsRead } from '../api/endpoints';
import { useAuth } from '../context/AuthContext';
import { ROLES } from '../constants/domain';
import { formatDateTime } from '../utils/format';

export default function NotificationBell() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const ref = useRef(null);

  const canReceive = user?.role === ROLES.DONOR || user?.role === ROLES.SHELTER || user?.role === ROLES.ADMIN;

  const load = useCallback(async () => {
    if (!canReceive) return;
    try {
      const res = await listNotifications();
      setItems(res?.items || []);
      setUnreadCount(Number(res?.unread_count || 0));
    } catch {
      // Silent background refresh
    }
  }, [canReceive]);

  useEffect(() => {
    if (!canReceive) return;
    load();
    const timer = setInterval(load, 30000);
    return () => clearInterval(timer);
  }, [load, canReceive]);

  useEffect(() => {
    const onOutside = (e) => {
      if (ref.current && !ref.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  if (!canReceive) return null;

  const handleMarkAllRead = async () => {
    try {
      await markNotificationsRead();
      setItems((prev) => prev.map((i) => ({ ...i, unread: false })));
      setUnreadCount(0);
    } catch {
      // ignore
    }
  };

  const handleSelect = async (item) => {
    setOpen(false);
    if (unreadCount > 0) {
      handleMarkAllRead();
    }
    if (user.role === ROLES.DONOR && item.donation_id) {
      navigate(`/donor/donations/${item.donation_id}`);
    } else if (user.role === ROLES.SHELTER && item.request_id) {
      navigate(`/shelter/requests/${item.request_id}`);
    } else if (user.role === ROLES.ADMIN) {
      navigate('/admin/deliveries');
    }
  };

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) load();
        }}
        className="relative rounded-xl border border-cream-200 bg-white p-2 text-ink-700 transition hover:bg-cream-50 hover:text-forest-700"
        aria-label="Messages and notifications"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-ember-500 px-1 text-[10px] font-bold text-white shadow-sm">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="card absolute right-0 top-12 z-50 w-80 overflow-hidden shadow-elevated sm:w-96">
          <div className="flex items-center justify-between border-b border-cream-200 bg-cream-50 px-4 py-3">
            <div className="flex items-center gap-2">
              <MessageCircleHeart className="h-4 w-4 text-ember-500" />
              <h3 className="text-sm font-bold text-ink-900">Messages & Gratitude</h3>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="inline-flex items-center gap-1 text-xs font-semibold text-forest-700 hover:underline"
              >
                <CheckCheck className="h-3.5 w-3.5" /> Mark read
              </button>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-cream-100">
            {items.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-ink-500">
                No thank-you messages yet. Notes from partner shelters will appear here.
              </div>
            ) : (
              items.map((item) => (
                <button
                  key={item.message_id}
                  type="button"
                  onClick={() => handleSelect(item)}
                  className={`block w-full px-4 py-3 text-left transition hover:bg-cream-50 ${
                    item.unread ? 'bg-ember-50/60' : 'bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-forest-900">
                      {item.sender_role === 'DONOR' ? item.sender_name : item.shelter_name || item.sender_name}
                    </span>
                    <span className="text-[10px] text-ink-400">{formatDateTime(item.created_at)}</span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-ink-700">“{item.message}”</p>
                  {item.category && (
                    <p className="mt-1 text-[10px] font-medium text-forest-700">
                      {item.quantity} × {item.category}
                      {item.unread && <span className="ml-2 rounded bg-ember-500 px-1.5 py-0.5 text-[9px] font-bold text-white">NEW</span>}
                    </p>
                  )}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
