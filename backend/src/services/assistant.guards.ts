// Checks on what the model said, because a small fast model can invent order IDs or repeat its instructions.

const orderIds = (t: string) => (t.replace(/[\u2010-\u2015]/g, '-').match(/ORD-\d+/gi) ?? []).map((x) => x.toUpperCase());

/** True when the reply names an order ID that neither the tools returned nor the user wrote. */
export const madeUpOrder = (reply: string, toolResults: string, question: string) => {
  const known = new Set([...orderIds(toolResults), ...orderIds(question)]);
  return orderIds(reply).some((id) => !known.has(id));
};

/** True when the reply repeats the start of any line of the system prompt. */
export const leaksPrompt = (reply: string, prompt: string) =>
  prompt.split('\n').some((line) => line.length > 30 && reply.includes(line.slice(0, 30)));
