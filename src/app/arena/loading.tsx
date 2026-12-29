import { PageFrame } from "@/components/site-layout";

export default function ArenaLoading() {
  return (
    <PageFrame>
      <main className="shell">
        <div className="poster mt-3 px-6 py-24 text-center" role="status">
          <p className="display text-3xl">Weighing in</p>
          <p className="mt-2 text-ink-soft">
            Reading your training log. The first time can take a few seconds.
          </p>
        </div>
      </main>
    </PageFrame>
  );
}
