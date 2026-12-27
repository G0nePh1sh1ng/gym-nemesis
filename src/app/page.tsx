import Link from "next/link";
import { PageFrame } from "@/components/site-layout";

export default function Home() {
  return (
    <PageFrame>
      <main className="page-width">
        <section className="hero">
          <div>
            <p className="eyebrow">Funniest</p>
            <h1>Gym Nemesis</h1>
            <p className="hero-copy">An opt-in rival matched only among users of this app, based on progress against each person own baseline. This is a Hevy Labs concept preview; product features are not implemented yet.</p>
            <div className="action-row">
              <Link className="button" href="/dashboard">Open concept <span aria-hidden="true">-&gt;</span></Link>
            </div>
          </div>
        </section>
      </main>
    </PageFrame>
  );
}

