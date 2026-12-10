import FeatureCard from '../components/FeatureCard.jsx'
import Navbar from '../components/Navbar.jsx'

const features = [
  { icon: 'request', title: 'One place for service requests', description: 'Bring service questions and support requests into a clear, organised experience.' },
  { icon: 'updates', title: 'Clear progress at every step', description: 'Keep customers informed with straightforward updates from first contact to resolution.' },
  { icon: 'care', title: 'Support that feels personal', description: 'Give every conversation the context and attention it needs to move forward.' },
]
const currentYear = new Date().getFullYear()

function HomePage() {
  return (
    <div className="site-shell min-h-screen">
      <Navbar />
      <main>
        <section className="hero" aria-labelledby="hero-title">
          <div className="hero-inner mx-auto w-full">
            <div className="hero-copy">
              <p className="eyebrow">Telecom service, made simpler</p>
              <h1 id="hero-title">Support that keeps every connection <span>moving.</span></h1>
              <p className="hero-description">A clearer way to request help, follow service updates, and get back to what matters.</p>
              <div className="hero-actions">
                <a className="button-primary" href="#features">Explore the platform <span className="button-arrow" aria-hidden="true">&rarr;</span></a>
                <a className="button-light" href="#experience">See how it works</a>
              </div>
            </div>
          </div>
        </section>

        <section className="service-strip grid" id="experience" aria-label="Support experience highlights">
          <div className="service-point">
            <span className="service-point-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M5 5.5h14v10H9l-4 3v-13Z" /><path d="M8.5 9h7M8.5 12h4" /></svg></span>
            <div><strong>Easy to reach</strong><span>A more direct support journey</span></div>
          </div>
          <div className="service-point">
            <span className="service-point-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="8.5" /><path d="M12 7v5l3 2" /></svg></span>
            <div><strong>Always in the loop</strong><span>Updates without the guesswork</span></div>
          </div>
          <div className="service-point">
            <span className="service-point-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 18V9m5 9V5m5 13v-6m5 6V7" /></svg></span>
            <div><strong>Built around resolution</strong><span>Focused on getting you moving</span></div>
          </div>
        </section>

        <section className="features-section" id="features" aria-labelledby="features-title">
          <div className="section-wrap mx-auto w-full">
            <div className="section-heading">
              <div><p className="eyebrow">A better support experience</p><h2 id="features-title">Less chasing. More clarity.</h2></div>
              <p>From the first question to the final update, find the essentials of telecom support in one considered place.</p>
            </div>
            <div className="feature-grid grid md:grid-cols-3">
              {features.map((feature) => <FeatureCard key={feature.title} {...feature} />)}
            </div>
            <div className="support-band" id="contact">
              <div><h2>Support starts with a clear next step.</h2><p>See how the platform is designed to keep service requests moving.</p></div>
              <a className="button-light" href="#experience">How it works <span className="button-arrow" aria-hidden="true">&rarr;</span></a>
            </div>
          </div>
        </section>
      </main>
      <footer className="site-footer">
        <span className="footer-brand">Telecom Support</span>
        <span>Service requests, made simpler.</span>
        <span>&copy; {currentYear} Telecom Support</span>
      </footer>
    </div>
  )
}

export default HomePage