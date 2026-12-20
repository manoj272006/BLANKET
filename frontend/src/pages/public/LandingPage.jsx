import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Boxes,
  CheckCircle2,
  HeartHandshake,
  Home,
  Package,
  ShieldCheck,
  Sparkles,
  Truck,
  Users,
} from 'lucide-react';
import Navbar from '../../components/Navbar';
import Footer from '../../components/Footer';
import { getPublicStats } from '../../api/endpoints';

const CATEGORIES = [
  { name: 'Blankets', desc: 'Woolen, fleece & thermal quilts for overnight warmth.', icon: Package },
  { name: 'Jackets & Coats', desc: 'Insulated outerwear for adults and children.', icon: ShieldCheck },
  { name: 'Sweaters & Thermals', desc: 'Layered knits and base thermals for cold waves.', icon: Sparkles },
  { name: 'Gloves, Caps & Socks', desc: 'Everyday cold-weather essentials in clean condition.', icon: HeartHandshake },
];

const STEPS = [
  {
    step: '01',
    title: 'Donate Winter Essentials',
    desc: 'Donors submit blankets, jackets, or sweaters with quantity, condition, pickup address, and optional photos.',
  },
  {
    step: '02',
    title: 'Verify & Stock Inventory',
    desc: 'Coordinators approve donations and move items atomically into the central inventory ledger.',
  },
  {
    step: '03',
    title: 'Match Shelter Requests',
    desc: 'Partner shelters request needed supplies by urgency. Admins allocate stock with concurrency-safe transactions.',
  },
  {
    step: '04',
    title: 'Volunteer Pickup & Delivery',
    desc: 'Volunteers claim available runs, track deliveries end-to-end, and shelters confirm final receipt.',
  },
];

export default function LandingPage() {
  const [stats, setStats] = useState(null);
  const [usingFallback, setUsingFallback] = useState(false);

  useEffect(() => {
    let active = true;
    getPublicStats()
      .then((data) => {
        if (active && data) {
          setStats(data);
          setUsingFallback(false);
        }
      })
      .catch(() => {
        if (active) {
          setStats({
            total_items_donated: 88,
            registered_shelters: 1,
            registered_volunteers: 1,
            completed_deliveries: 0,
          });
          setUsingFallback(true);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const statCards = [
    { label: 'Items Pledged', value: stats?.total_items_donated ?? '—' },
    { label: 'Partner Shelters', value: stats?.registered_shelters ?? '—' },
    { label: 'Active Volunteers', value: stats?.registered_volunteers ?? '—' },
    { label: 'Completed Deliveries', value: stats?.completed_deliveries ?? '—' },
  ];

  return (
    <div className="min-h-screen bg-cream-100">
      <Navbar />

      {/* HERO */}
      <section className="relative overflow-hidden bg-forest-900 text-white">
        <div className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-ember-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 -left-20 h-96 w-96 rounded-full bg-forest-500/30 blur-3xl" />

        <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-4 py-20 sm:px-6 lg:grid-cols-12 lg:px-8 lg:py-28">
          <div className="lg:col-span-7">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-4 py-1.5 text-xs font-semibold tracking-wide text-ember-400">
              <Sparkles className="h-3.5 w-3.5" /> AWS Winter Hacks 2026 · Team CODE TITANS
            </span>

            <h1 className="mt-6 font-display text-4xl leading-[1.08] text-white sm:text-6xl">
              Warmth Should Reach Everyone.
            </h1>

            <p className="mt-6 max-w-xl text-base leading-relaxed text-white/80 sm:text-lg">
              Connecting generous donors, dedicated volunteers, and shelters to deliver winter essentials to those who need them most.
            </p>

            <div className="mt-9 flex flex-wrap items-center gap-4">
              <Link to="/register?role=DONOR" className="btn-accent px-6 py-3 text-base">
                Donate Now <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/register?role=SHELTER"
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/25 bg-white/10 px-6 py-3 text-base font-semibold text-white backdrop-blur transition hover:bg-white/20"
              >
                Request Winter Aid
              </Link>
            </div>

            <div className="mt-10 flex flex-wrap items-center gap-6 text-xs font-medium text-white/70">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-ember-400" /> Trackable end-to-end
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-ember-400" /> Role-based security
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-ember-400" /> Conflict-free task claiming
              </span>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-3xl border border-white/15 bg-white/10 p-6 backdrop-blur-md">
              <div className="flex items-center justify-between border-b border-white/15 pb-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-ember-400">Live Coordination Flow</p>
                  <p className="mt-0.5 text-lg font-bold text-white">Every Blanket Tracked</p>
                </div>
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-ember-500 text-white">
                  <Truck className="h-5 w-5" />
                </div>
              </div>

              <div className="mt-5 space-y-3">
                {[
                  { icon: HeartHandshake, label: 'Donor submits blankets & coats', badge: 'Pending' },
                  { icon: Boxes, label: 'Coordinator verifies into inventory', badge: 'In Inventory' },
                  { icon: Home, label: 'Shelter receives allocated batch', badge: 'Allocated' },
                  { icon: Users, label: 'Volunteer confirms safe delivery', badge: 'Confirmed' },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.label} className="flex items-center justify-between gap-3 rounded-2xl bg-forest-900/60 px-4 py-3">
                      <div className="flex items-center gap-3">
                        <Icon className="h-4 w-4 shrink-0 text-ember-400" />
                        <span className="text-sm text-white/90">{item.label}</span>
                      </div>
                      <span className="whitespace-nowrap rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                        {item.badge}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* IMPACT STATS */}
      <section className="mx-auto -mt-8 max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="rounded-3xl border border-cream-300 bg-white p-6 shadow-card sm:p-8">
          <div className="grid grid-cols-2 gap-6 lg:grid-cols-4">
            {statCards.map((s) => (
              <div key={s.label} className="text-center">
                <p className="font-display text-3xl text-forest-800 sm:text-4xl">{s.value}</p>
                <p className="mt-1 text-xs font-semibold uppercase tracking-wider text-ink-500">{s.label}</p>
              </div>
            ))}
          </div>
          <p className="mt-5 text-center text-[11px] text-ink-400">
            {usingFallback
              ? 'Showing sample demonstration metrics (API server currently offline).'
              : 'Live aggregate metrics read directly from the BlanketRun database (may include dev seed records in demo environment).'}
          </p>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-widest text-ember-600">How BlanketRun Works</p>
          <h2 className="mt-2 font-display text-3xl text-ink-900 sm:text-4xl">
            From spare closet to night shelter in four transparent steps.
          </h2>
        </div>

        <div className="mt-12 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((item) => (
            <div key={item.step} className="card p-6 transition hover:-translate-y-0.5 hover:shadow-card">
              <span className="inline-block font-display text-3xl text-ember-500">{item.step}</span>
              <h3 className="mt-4 text-lg font-bold text-ink-900">{item.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-500">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* WHY IT MATTERS & CATEGORIES */}
      <section className="border-y border-cream-300/70 bg-white py-20">
        <div className="mx-auto grid max-w-7xl gap-14 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
          <div className="lg:col-span-5">
            <p className="text-xs font-bold uppercase tracking-widest text-ember-600">Why Winter Aid Matters</p>
            <h2 className="mt-2 font-display text-3xl text-ink-900 sm:text-4xl">
              Replacing manual spreadsheets with accountable care.
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-ink-500 sm:text-base">
              Every winter, well-meaning relief drives stall due to disconnected chat groups, double-booked volunteer pickups, and zero visibility into what shelters actually need. BlanketRun gives coordinators, donors, volunteers, and shelters one calm, shared source of truth.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link to="/how-it-works" className="btn-secondary">
                Explore the Workflow
              </Link>
              <Link to="/about" className="btn-primary">
                Our Mission
              </Link>
            </div>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 lg:col-span-7">
            {CATEGORIES.map((cat) => {
              const Icon = cat.icon;
              return (
                <div key={cat.name} className="rounded-2xl border border-cream-300 bg-cream-50 p-6">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-forest-700 text-white">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-4 text-base font-bold text-ink-900">{cat.name}</h3>
                  <p className="mt-1.5 text-sm text-ink-500">{cat.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* VOLUNTEER OPPORTUNITIES */}
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="grid items-center gap-10 rounded-3xl bg-ember-500 p-8 text-white shadow-elevated sm:p-12 lg:grid-cols-12">
          <div className="lg:col-span-8">
            <p className="text-xs font-bold uppercase tracking-widest text-white/85">Volunteer Opportunities</p>
            <h2 className="mt-2 font-display text-3xl sm:text-4xl">
              Have an hour this weekend? Claim a pickup or shelter run.
            </h2>
            <p className="mt-3 max-w-2xl text-sm text-white/90 sm:text-base">
              Pick from open neighborhood tasks with exact addresses and quantities. Atomic task claiming guarantees you will never overlap with another volunteer.
            </p>
          </div>
          <div className="flex lg:col-span-4 lg:justify-end">
            <Link
              to="/register?role=VOLUNTEER"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-forest-900 px-6 py-3.5 text-sm font-bold text-white shadow-lg transition hover:bg-forest-800"
            >
              Join as a Volunteer <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* FINAL CTA */}
      <section className="mx-auto max-w-4xl px-4 pb-24 text-center sm:px-6 lg:px-8">
        <h2 className="font-display text-3xl text-ink-900 sm:text-5xl">
          Every Blanket Counts. Every Delivery Matters.
        </h2>
        <p className="mx-auto mt-4 max-w-xl text-base text-ink-500">
          Whether you have a stack of clean sweaters to share or run a night shelter preparing for dropping temperatures, start coordinating today.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-4">
          <Link to="/register?role=DONOR" className="btn-primary px-6 py-3">
            Donate Essentials
          </Link>
          <Link to="/register?role=SHELTER" className="btn-secondary px-6 py-3">
            Register a Shelter
          </Link>
        </div>
      </section>

      <Footer />
    </div>
  );
}
