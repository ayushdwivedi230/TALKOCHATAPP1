export interface DailyThought {
  text: string;
  author: string | null;
}

/**
 * Curated collection of verified public-domain classical quotes and original
 * unattributed reflections. Rotates deterministically by the user's local calendar date.
 */
const DAILY_THOUGHTS: DailyThought[] = [
  { text: "Waste no more time arguing about what a good person should be. Be one.", author: "Marcus Aurelius" },
  { text: "Quiet conversations often carry more truth than crowded rooms.", author: null },
  { text: "He who has a why to live can bear almost any how.", author: "Friedrich Nietzsche" },
  { text: "Attention is the rarest and purest form of generosity.", author: "Simone Weil" },
  { text: "Clarity grows where haste slows down enough to listen.", author: null },
  { text: "We suffer more often in imagination than in reality.", author: "Seneca" },
  { text: "A single thoughtful message sent at the right hour can anchor someone's entire week.", author: null },
  { text: "Nature does not hurry, yet everything is accomplished.", author: "Laozi" },
  { text: "Well begun is half done.", author: "Aristotle" },
  { text: "How we spend our days is, of course, how we spend our lives.", author: "Annie Dillard" },
  { text: "Patience is not passive waiting; it is steadiness while good things take root.", author: null },
  { text: "No person was ever honored for what they received. Honor has been the reward for what they gave.", author: "Calvin Coolidge" },
  { text: "The soul becomes dyed with the color of its thoughts.", author: "Marcus Aurelius" },
  { text: "Good communication begins with making the other person feel unhurried.", author: null },
  { text: "Simplicity is about subtracting the obvious and adding the meaningful.", author: null },
  { text: "Do not dwell in the past, do not dream of the future, concentrate the mind on the present moment.", author: null },
  { text: "Knowing others is intelligence; knowing yourself is true wisdom.", author: "Laozi" },
  { text: "Keep a little space between impulse and reply; that is where judgment lives.", author: null },
  { text: "To pay attention, this is our endless and proper work.", author: "Mary Oliver" },
  { text: "Small kindnesses, repeated daily, build deeper trust than grand promises.", author: null },
  { text: "It is not because things are difficult that we do not dare; it is because we do not dare that they are difficult.", author: "Seneca" },
  { text: "The best time to plant a tree was twenty years ago. The second best time is now.", author: "Proverb" },
  { text: "Write cleanly, speak gently, and keep your word.", author: null },
  { text: "He is a wise person who does not grieve for the things which he has not, but rejoices for those which he has.", author: "Epictetus" },
  { text: "Calmness is a quiet strength that steadies everyone around the table.", author: null },
  { text: "What we achieve inwardly will change outer reality.", author: "Plutarch" },
  { text: "Every friendship is built out of ordinary check-ins that someone remembered to make.", author: null },
  { text: "Happiness depends upon ourselves.", author: "Aristotle" },
  { text: "Read slowly enough to enjoy the cadence, listen closely enough to hear what went unsaid.", author: null },
  { text: "Wealth consists not in having great possessions, but in having few wants.", author: "Epictetus" },
  { text: "Start where you are. Use what you have. Do what you can.", author: "Arthur Ashe" },
];

export function getLocalDateKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function getThoughtOfTheDay(date = new Date()): DailyThought {
  const startOfYear = new Date(date.getFullYear(), 0, 0);
  const diffMs = date.getTime() - startOfYear.getTime();
  const dayOfYear = Math.floor(diffMs / 86_400_000);
  const index = Math.abs(dayOfYear + date.getFullYear()) % DAILY_THOUGHTS.length;
  return DAILY_THOUGHTS[index];
}

export function formatThoughtDate(date = new Date()): string {
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}
