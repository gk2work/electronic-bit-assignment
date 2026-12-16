export type Turn = {
  id: number;
  side: "founder" | "student" | "system";
  body: string;
  at: string;
};
export const scenarios = [
  "Needs help",
  "Understood",
  "More time",
  "What’s next?",
  "Completed",
  "Not interested",
  "Stop messages",
  "No reply",
  "Custom reply",
] as const;
export function scenarioText(choice: string, topic: string, step: string) {
  const task = topic || "the next module";
  switch (choice) {
    case "Needs help":
      return /adder|testbench/i.test(step)
        ? "I’m stuck on the testbench. The output doesn’t match what I expected. Can you help?"
        : "I’m stuck on " + task + ". Can you help me with an example?";
    case "Understood":
      return "Thanks, I understand. I’ll work on " + task + " next.";
    case "More time":
      return "I’m busy this week. Can I have more time for " + task + "?";
    case "What’s next?":
      return "What should I work on next?";
    case "Completed":
      return "I finished " + task + ". Can you review it?";
    case "Not interested":
      return "I’m not interested in continuing this track right now.";
    case "Stop messages":
      return "Please stop sending me updates.";
    case "No reply":
      return "No response in this scenario.";
    default:
      throw Error("Choose a response scenario.");
  }
}
export function interpret(raw: string) {
  const t = raw.toLowerCase().replaceAll("’", "'");
  if (
    /\b(stop|unsubscribe|opt[ -]?out|remove me|(?:do not|don'?t) (?:message|contact|send|text|want (?:any )?more messages)|no more messages)\b/.test(
      t,
    )
  )
    return {
      label: "Opt-out request",
      advice:
        "End the conversation. In a real chat, record the opt-out before any further outreach.",
      suggestion: "",
    };
  if (
    /not interested|quit|drop out|don.t want to continue|leav(e|ing) the/.test(
      t,
    )
  )
    return {
      label: "Wants to pause",
      advice: "Respect the decision. Avoid pressure or repeated follow-ups.",
      suggestion:
        "Thanks for letting me know. I understand you’d like to pause.",
    };
  if (
    /^(hi|hello|hey|good (morning|afternoon|evening))\b[\s!,.]*(?:sir|ayush)?[\s!,.]*$/.test(
      t.trim(),
    )
  )
    return {
      label: "Greeting",
      advice: "Invite the student to share how their work is going.",
      suggestion: "Hi! How is your learning going this week?",
    };
  if (/more time|busy|later|postpone|reschedule|extension/.test(t))
    return {
      label: "Needs more time",
      advice:
        "Ask what timing is manageable. Avoid promising a deadline change.",
      suggestion:
        "Thanks for the update. What would be a manageable next step for you this week?",
    };
  if (
    /stuck|confus|need help|please help|help me|doubt|can.t|cannot|don'?t understand|not working|error|fail|debug|struggl|not (yet )?(done|completed|finished)|haven'?t (yet )?(done|completed|finished)|^help[!. ]*$/.test(
      t,
    )
  )
    return {
      label: "Needs support",
      advice:
        "Identify one blocker and ask for a concrete example. Consider a mentor follow-up.",
      suggestion: /testbench|adder|output/.test(t)
        ? "Could you share one input, the expected output and what your testbench actually produced?"
        : /clocking/.test(t)
          ? "Which signal are you sampling, and on which clock edge?"
          : "Which part is giving you trouble? Share one example and what you tried.",
    };
  if (
    /\b(finished|completed|done)\b/.test(t) &&
    !/(not|haven't|never)\b/.test(t)
  )
    return {
      label: "Reports completion",
      advice: "Verify the work before updating progress.",
      suggestion:
        "Thanks for the update. Could you share your result so we can review it?",
    };
  if (/\?|\b(what|where|why|when|how)\b/.test(t))
    return {
      label: "Question",
      advice: "Check the roadmap and clarify the specific question.",
      suggestion:
        "Could you share the step you’re looking at so I can give you a precise answer?",
    };
  if (
    /\b(understand|thanks|okay|ok|got it|sure)\b/.test(t) &&
    !/(not|haven't|never)\b/.test(t)
  )
    return {
      label: "Acknowledged",
      advice:
        "The student may be ready to continue. Acknowledgment alone does not confirm completion.",
      suggestion: "Sounds good. Let me know if you get stuck on the next step.",
    };
  return {
    label: "Unclear",
    advice: "Ask for clarification before drawing conclusions.",
    suggestion: "Could you tell me a little more about what you need?",
  };
}

// Both the chat preview and persisted auto-reply use the same offline rules.
export function ayushReply(
  raw: string,
  topic: string,
  step: string,
  previous = "",
) {
  const intent = interpret(raw);
  const t = raw.toLowerCase();
  const focus = topic || "your current module";
  let suggestion = intent.suggestion;
  if (intent.label === "Greeting")
    suggestion =
      "Hi! How is " +
      focus +
      " going? Is there a part you’d like to work through?";
  if (
    intent.label === "Question" &&
    /next|roadmap|work on|start with/i.test(raw)
  ) {
    suggestion = topic ? "Focus on " + topic + " first. " : "";
    suggestion += step
      ? "The next roadmap step is to " +
        step[0].toLowerCase() +
        step.slice(1).replace(/[.!]+$/, "") +
        "."
      : "Let’s check your roadmap together before choosing the next task.";
  }
  if (
    intent.label === "Needs support" &&
    !/testbench|adder|output|clocking/.test(t)
  ) {
    suggestion = /fifo/i.test(t)
      ? "For the FIFO, try a single write followed by a read. What value did you write, and what came back?"
      : /sequential circuit|flip.flop/.test(t)
        ? "Try one flip-flop first. What are the input and output just before and after the clock edge?"
        : "Let’s break down " +
          focus +
          ". Which part is unclear? Share one example of what you tried.";
  }
  if (intent.label === "Needs more time" && topic)
    suggestion =
      "Thanks for letting me know. When could you try one small part of " +
      topic +
      "?";
  if (intent.label === "Acknowledged" && topic)
    suggestion =
      "Sounds good. Try one example from " +
      topic +
      " and let me know how it goes.";
  if (intent.label === "Reports completion" && topic)
    suggestion =
      "Thanks for the update. Could you share your work so we can check it together?";
  if (
    /expected.*(?:actual|got|instead)|(?:got|actual).*expected/i.test(raw) &&
    /testbench|expected output/i.test(previous) &&
    !["Opt-out request", "Wants to pause"].includes(intent.label)
  ) {
    return {
      label: "Debugging details",
      advice: "Check timing before changing the design.",
      suggestion:
        "Thanks for sharing both values. At which clock edge did you sample the output? Let’s compare it with the expected cycle.",
    };
  }
  return { ...intent, suggestion };
}

export function silenceStage(turns: Turn[]) {
  for (let i = turns.length - 1; i >= 0; i--) {
    const t = turns[i];
    if (t.side === "student") break;
    if (t.side === "system") {
      if (t.body === "No response in this scenario.") return 0;
      const stage = t.body.match(/^(24|48|72)h · /);
      if (stage && (i === turns.length - 1 || i === turns.length - 2))
        return Number(stage[1]);
      break;
    }
    if (i !== turns.length - 1) break;
  }
  return null;
}
