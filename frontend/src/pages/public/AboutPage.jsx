import { ShieldCheck, Layers, HeartHandshake, Users } from 'lucide-react';
import Navbar from '../../components/Navbar';
import Footer from '../../components/Footer';

const TEAM = [
  { name: 'Manoj', role: 'Technical Architecture · Backend · AWS & Security' },
  { name: 'Dilli Durai', role: 'Frontend Architecture · Dashboards · UI Components' },
  { name: 'Gayathri Sri', role: 'Donor & Shelter Modules · API Integration' },
  { name: 'Deekshidha KR', role: 'Volunteer Module · Testing · Documentation' },
];

export default function AboutPage() {
  return (
    <div className="min-h-screen bg-cream-100">
      <Navbar />
      <main className="mx-auto max-w-5xl px-4 py-16 sm:px-6 lg:px-8">
        <p className="text-xs font-bold uppercase tracking-widest text-ember-600">About BlanketRun</p>
        <h1 className="mt-2 font-display text-4xl text-ink-900 sm:text-5xl">
          Built to make winter aid transparent and reliable.
        </h1>
        <p className="mt-5 max-w-3xl text-base leading-relaxed text-ink-500">
          BlanketRun is a cloud-native winter relief coordination platform created by Team CODE TITANS for AWS Winter Hacks 2026. By uniting donors, volunteers, shelters, and coordinators in a single serverless platform, BlanketRun eliminates lost spreadsheets, duplicate pickups, and untracked supply deliveries.
        </p>

        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {[
            { icon: ShieldCheck, title: 'Security First', text: 'Amazon Cognito JWT verification, server-side RBAC, private S3 uploads, and least-privilege IAM policies.' },
            { icon: Layers, title: 'Atomic Integrity', text: 'DynamoDB conditional writes and transactions prevent double-claimed volunteer tasks and inventory over-allocation.' },
            { icon: HeartHandshake, title: 'Humanitarian Focus', text: 'Designed for fast coordination during harsh winter nights across desktop and mobile devices.' },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className="card p-6">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-forest-50 text-forest-700">
                  <Icon className="h-5 w-5" />
                </div>
                <h2 className="mt-4 text-lg font-bold text-ink-900">{item.title}</h2>
                <p className="mt-2 text-sm text-ink-500">{item.text}</p>
              </div>
            );
          })}
        </div>

        <section className="mt-16">
          <div className="flex items-center gap-2.5">
            <Users className="h-5 w-5 text-ember-500" />
            <h2 className="text-2xl font-bold text-ink-900">Team CODE TITANS</h2>
          </div>
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            {TEAM.map((m) => (
              <div key={m.name} className="card flex items-center gap-4 p-5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-forest-700 text-sm font-bold text-ember-400">
                  {m.name.slice(0, 1)}
                </div>
                <div>
                  <p className="font-bold text-ink-900">{m.name}</p>
                  <p className="text-xs text-ink-500">{m.role}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
