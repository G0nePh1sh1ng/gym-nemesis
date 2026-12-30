/** The one list of what a rival sees. Raise SHARE_TERMS in store.ts when it grows. */
export function SharingTerms() {
  return (
    <>
      <p className="font-bold">What a rival sees</p>
      <ul className="mt-1 list-disc space-y-1 pl-5">
        <li>Your ring name.</li>
        <li>
          Each week you fight: your score, how many workouts and sets you did and
          usually do, the name and percentage change of your best lift, and whether you
          trained legs.
        </li>
        <li>
          Your ratings out of 99 for strength, volume, consistency, endurance, progress
          and balance, and the overall. These cover up to 12 weeks before you met.
        </li>
        <li>
          In a season you both accept: the rules and forfeit, your points each week and
          the reason for each. That means workouts done, volume as a percentage of your
          normal, sets for legs, push, pull and core, and how many sets had an RPE and
          were hard.
        </li>
      </ul>
      <p className="mt-2">
        They can save a result as an image. They never see the weights you lift, your
        workouts, your weight class or your Hevy username. You can stop sharing at any
        time.
      </p>
    </>
  );
}
