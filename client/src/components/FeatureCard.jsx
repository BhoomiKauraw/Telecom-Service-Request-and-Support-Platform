const icons = {
  request: <><path d="M7 3.75h7l4 4v12.5H7a2 2 0 0 1-2-2v-12.5a2 2 0 0 1 2-2Z" /><path d="M14 4v4h4M8.5 12h5M8.5 15.5h7" /></>,
  updates: <><path d="M19 8.5a7 7 0 0 0-12-2L5 8.5M5 4.5v4h4M5 15.5a7 7 0 0 0 12 2l2-2M19 19.5v-4h-4" /></>,
  care: <><path d="M12 20s-7-4.1-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.9-7 10-7 10Z" /><path d="M9 12h1.7l1.1-2.1 1.5 4.2 1-2.1H16" /></>,
}

function FeatureCard({ icon, title, description }) {
  return (
    <article className="feature-card">
      <span className="feature-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{icons[icon]}</svg>
      </span>
      <h3>{title}</h3>
      <p>{description}</p>
    </article>
  )
}

export default FeatureCard