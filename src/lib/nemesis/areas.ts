export const AREAS = ["legs", "push", "pull", "core"] as const;
export type Area = (typeof AREAS)[number];

/** First match wins, so names that hold two clues ("leg curl") are settled by order. */
const RULES: Array<[RegExp, Area[]]> = [
  // Cardio and mobility train no area here, but they are known, not a mystery.
  [
    /rowing|treadmill|running|\brun\b|jog|^walking\b(?!.*lunge)|hiking|cycling|\bbike\b|spinning|elliptical|stair ?(machine|master)|climbing|swimming|jump(ing)? rope|jumping jack|battle ropes|boxing|\bhiit\b|aerobics|skating|skiing|ski ?erg|snowboarding|stretch|yoga|pilates|warm ?up|foam roll|\bneck (curl|extension)/i,
    [],
  ],
  [/thruster|wall ball/i, ["legs", "push"]],
  [
    /clean and (jerk|press)|clean & (jerk|press)|snatch|get ?up/i,
    ["legs", "push", "pull"],
  ],
  [/\b(power |hang )?cleans?\b|high pull/i, ["legs", "pull"]],
  [/burpee/i, ["legs", "push"]],
  [/(farmer|suitcase)s?'?s? (walk|carry)/i, ["pull", "core"]],
  [/upright row|squat row/i, ["pull"]],
  [
    /(leg|knee)s? raise|crunch|plank|sit[- ]?up|\babs?\b|ab (wheel|roller)|russian twist|wood ?chop|cable twist|torso rotation|side bend|hollow|dead bug|bird dog|mountain climber|flutter kick|scissor|toes?[- ]to[- ]bar|toe touch|heel taps?|jack ?knife|v[- ]?up|dragon flag|\bl[- ]sit|pallof|\bcore\b|oblique|spiderman|knees? to elbow/i,
    ["core"],
  ],
  [
    /squat|leg press|dead ?lift|\brdl\b|lunge|leg curl|hamstring|nordic|leg extension|\bcalf|\bcalves|hip (thrust|abduction|adduction|extension)|abduct|adduct|glute|bridge|step[- ]?up|hack|good morning|kettlebell swing|box jump|jump|kickback.*(leg|glute)|(leg|glute|rear).*kick ?back|reverse hyper|sled|wall sit|clam ?shell|fire hydrant|donkey kick|rear kick|lateral band walk|pistol|tibialis|pendulum|frog pump|cable pull through|pull through/i,
    ["legs"],
  ],
  [
    /\brows?\b|pull[- ]?ups?|chin[- ]?ups?|muscle[- ]?up|pull[- ]?downs?|pull[- ]?overs?|\bcurls?\b|face pull|shrug|rear delt|reverse (fly|flye|pec|peck)|band pullaparts?|pull[- ]?aparts?|dead hang|\bwrist\b|rack pull|back extension|hyperextension|superman|front lever|gorilla/i,
    ["pull"],
  ],
  [
    /press|push[- ]?ups?|\bdips?\b|\bfl(y|ye|ys|yes|ies)\b|crossover|tricep|skull|lateral raise|front raise|shoulder raise|pec deck|butterfly|around the world|handstand|planche|kick ?back/i,
    ["push"],
  ],
];

/**
 * Areas an exercise trains, read from its name, because the app only asks Hevy for
 * workouts and those carry no muscle groups. An empty list is known to train none of
 * them. Null means the name says nothing, which is common for custom exercises.
 */
export function areasOf(title: string): readonly Area[] | null {
  return RULES.find(([pattern]) => pattern.test(title))?.[1] ?? null;
}
