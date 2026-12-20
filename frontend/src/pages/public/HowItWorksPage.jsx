import { Link } from 'react-router-dom';
import { Boxes, CheckCircle2, HeartHandshake, Home, Truck } from 'lucide-react';
import Navbar from '../../components/Navbar';
import Footer from '../../components/Footer';

const WORKFLOW = [
  {
    role: 'Donors',
    icon: HeartHandshake,
    points: [
      'Register and submit winter essentials with quantity, condition, and pickup address.',
      'Optionally attach donation photos uploaded securely to a private S3 bucket.',
      'Track each donation through Approved, Pickup Assigned, Collected, In Inventory, Allocated, and Delivered.',
    ],
    cta: { label: 'Start Donating', to: '/register?role=DONOR' },
  },
  {
    role: 'Coordinators (Admin)',
    icon: Boxes,
    points: [
      'Approve or reject submissions and move verified goods atomically into inventory.',
      'Review shelter requests prioritized by urgency (Low, Medium, High, Critical).',
      'Allocate stock using DynamoDB transactions that simultaneously schedule deliveries and open volunteer tasks.',
    ],
    cta: { label: 'Coordinator Login', to: '/login' },
  },
  {
    role: 'Volunteers',
    icon: Truck,
    points: [
      'Browse available pickup and delivery runs with clear addresses and item counts.',
      'Claim a task atomically — no two volunteers can accidentally take the same run.',
      'Update status from Assigned to In Progress, Collected, and Delivered.',
    ],
    cta: { label: 'Become a Volunteer', to: '/register?role=VOLUNTEER' },
  },
  {
    role: 'Shelters',
    icon: Home,
    points: [
      'Maintain shelter location, capacity, occupancy, and contact details.',
      'Request specific categories and quantities with urgency indicators.',
      'Track allocations and confirm receipt to finalize the inventory ledger.',
    ],
    cta: { label: 'Register Your Shelter', to: '/register?role=SHELTER' },
  },
];

export default function HowItWorksPage() {
  return (
    <div className="min-h-screen bg-cream-100">
      <Navbar />
      <main className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8">
        <p className="text-xs font-bold uppercase tracking-widest text-ember-600">How It Works</p>
        <h1 className="mt-2 font-display text-4xl text-ink-900 sm:text-5xl">
          One workflow built for all four relief roles.
        </h1>

        <div className="mt-12 grid gap-6 md:grid-cols-2">
          {WORKFLOW.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.role} className="card flex flex-col justify-between p-7">
                <div>
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-forest-700 text-ember-400">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h2 className="text-xl font-bold text-ink-900">{item.role}</h2>
                  </div>
                  <ul className="mt-5 space-y-3">
                    {item.points.map((pt) => (
                      <li key={pt} className="flex items-start gap-2.5 text-sm text-ink-700">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-forest-500" />
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="mt-7">
                  <Link to={item.cta.to} className="btn-secondary">
                    {item.cta.label}
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      </main>
      <Footer />
    </div>
  );
}
