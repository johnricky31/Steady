// Marcus Aurelius, "Meditations", George Long translation (1862, public domain).
export const AUTHOR = "Marcus Aurelius";
export const WORK = "Meditations, tr. George Long";

export const ANCHOR = {
  text: "In the morning when thou risest unwillingly, let this thought be present: I am rising to the work of a human being.",
  source: "Book 5.1",
};

const LINES = [
  ["No longer talk at all about the kind of man that a good man ought to be, but be such.", "Book 10.16"],
  ["Do not act as if thou wert going to live ten thousand years. While thou livest, while it is in thy power, be good.", "Book 4.17"],
  ["Look within. Within is the fountain of good, and it will ever bubble up, if thou wilt ever dig.", "Book 7.59"],
  ["Such as are thy habitual thoughts, such also will be the character of thy mind; for the soul is dyed by the thoughts.", "Book 5.16"],
  ["If thou art pained by any external thing, it is not this thing that disturbs thee, but thy own judgement about it.", "Book 8.47"],
  ["Occupy thyself with few things, says the philosopher, if thou wouldst be tranquil.", "Book 4.24"],
  ["Do not disturb thyself by thinking of the whole of thy life.", "Book 8.36"],
  ["Let it make no difference to thee whether thou art cold or warm, if thou art doing thy duty.", "Book 6.2"],
  ["Be like the promontory against which the waves continually break, but it stands firm and tames the fury of the water around it.", "Book 4.49"],
  ["The best way of avenging thyself is not to become like the wrong doer.", "Book 6.6"],
  ["Since it is possible that thou mayest depart from life this very moment, regulate every act and thought accordingly.", "Book 2.11"],
  ["It is in thy power whenever thou shalt choose to retire into thyself.", "Book 4.3"],
].map(([text, source]) => ({ text, source }));

export function lineFor(date = new Date()) {
  const day = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
  return LINES[day % LINES.length];
}
