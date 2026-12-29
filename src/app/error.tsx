"use client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="shell py-20 text-center">
      <h1 className="display text-5xl">The bell broke</h1>
      <p className="mt-4">This page could not load. Your data is fine. Try again.</p>
      <button className="button mt-6" onClick={reset} type="button">
        Try again
      </button>
    </main>
  );
}
