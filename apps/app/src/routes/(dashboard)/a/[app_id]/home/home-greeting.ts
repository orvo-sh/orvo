const greetings = [
  "What are we looking into?",
  "What caught your eye?",
  "Okay, what did we ship?",
  "Any suspects?",
  "Is it DNS?",
  "Seen anything weird?",
];

// No jokes while something is broken.
const incidentGreetings = ["Let's find it.", "Where should we look first?"];

/** The same seed always gives the same greeting, on the server and in the browser. */
const getHomeGreeting = (seed: number, hasOpenIncident: boolean) => {
  const options = hasOpenIncident ? incidentGreetings : greetings;
  return options[Math.abs(Math.trunc(seed)) % options.length];
};

export { getHomeGreeting, greetings, incidentGreetings };
