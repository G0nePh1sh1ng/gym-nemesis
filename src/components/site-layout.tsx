import Link from "next/link";

export function PageFrame({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="shell flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-4">
        <Link className="display text-2xl" href="/">
          Gym Nemesis
        </Link>
        <nav aria-label="Main" className="flex gap-5 text-sm font-bold">
          <Link className="text-link" href="/arena">
            Arena
          </Link>
          <Link className="text-link" href="/join">
            Your corner
          </Link>
          <Link className="text-link" href="/privacy">
            Privacy
          </Link>
        </nav>
      </header>
      {children}
      <footer className="shell mt-16 border-t border-rule py-6 text-sm text-ink-soft">
        An independent companion for Hevy. Not made, sponsored or endorsed by Hevy.
      </footer>
    </>
  );
}
