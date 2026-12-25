import Link from "next/link";

export default function NotFound() {
  return (
    <section className="qg-panel mx-auto my-10 max-w-2xl p-8">
      <h1 className="qg-display text-2xl">There is no page here</h1>
      <p className="mt-2 text-sm text-muted">The address may be mistyped, or the page has moved.</p>
      <Link href="/#dashboard" className="qg-btn-signal mt-5 inline-block px-4 py-2 text-sm">
        Go to the dashboard
      </Link>
    </section>
  );
}
