import { useState } from 'react';
import { Mail, MapPin, Phone } from 'lucide-react';
import Navbar from '../../components/Navbar';
import Footer from '../../components/Footer';
import FormInput from '../../components/FormInput';
import { useToast } from '../../context/ToastContext';

export default function ContactPage() {
  const toast = useToast();
  const [form, setForm] = useState({ name: '', email: '', subject: '', message: '' });

  const handleSubmit = (e) => {
    e.preventDefault();
    toast.success('Thank you for reaching out! Our coordination team will reply shortly.');
    setForm({ name: '', email: '', subject: '', message: '' });
  };

  return (
    <div className="min-h-screen bg-cream-100">
      <Navbar />
      <main className="mx-auto max-w-5xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid gap-10 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <p className="text-xs font-bold uppercase tracking-widest text-ember-600">Contact</p>
            <h1 className="mt-2 font-display text-4xl text-ink-900">Get in touch with BlanketRun.</h1>
            <p className="mt-4 text-sm leading-relaxed text-ink-500">
              Need help coordinating a large corporate winter drive, onboarding multiple shelters, or volunteering with your community group? Send us a note.
            </p>
            <div className="mt-8 space-y-4 text-sm text-ink-700">
              <div className="flex items-center gap-3">
                <Mail className="h-4 w-4 text-ember-500" />
                <span>coord@blanketrun.example</span>
              </div>
              <div className="flex items-center gap-3">
                <Phone className="h-4 w-4 text-ember-500" />
                <span>+91 98000 00001 (Demo Coordination Desk)</span>
              </div>
              <div className="flex items-center gap-3">
                <MapPin className="h-4 w-4 text-ember-500" />
                <span>Central Winter Hub · AWS Winter Hacks 2026</span>
              </div>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="card space-y-4 p-7 lg:col-span-7">
            <FormInput
              label="Full Name"
              name="name"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Your name"
            />
            <FormInput
              label="Email Address"
              name="email"
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="you@example.com"
            />
            <FormInput
              label="Subject"
              name="subject"
              required
              value={form.subject}
              onChange={(e) => setForm({ ...form, subject: e.target.value })}
              placeholder="Bulk donation / Shelter onboarding / Volunteering"
            />
            <FormInput
              label="Message"
              name="message"
              type="textarea"
              rows={4}
              required
              value={form.message}
              onChange={(e) => setForm({ ...form, message: e.target.value })}
              placeholder="Tell us how we can help..."
            />
            <button type="submit" className="btn-primary w-full py-3">
              Send Message
            </button>
          </form>
        </div>
      </main>
      <Footer />
    </div>
  );
}
