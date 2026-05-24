export interface IdeaTemplate {
  id: string;
  emoji: string;
  title: string;
  prompts: string[];
}

export const IDEA_TEMPLATES: IdeaTemplate[] = [
  {
    id: 'saas',
    emoji: '💼',
    title: 'SaaS tool',
    prompts: [
      'I want a simple SaaS that helps small businesses automate appointment reminders by SMS and email.',
      'A B2B dashboard where freelancers track invoices, expenses, and tax estimates in one place.',
      'Software that lets teams collect customer feedback after every support ticket and spot trends.',
      'A subscription tool that monitors competitor pricing pages and alerts me when prices change.',
    ],
  },
  {
    id: 'marketplace',
    emoji: '🛒',
    title: 'Marketplace',
    prompts: [
      'A marketplace connecting local tutors with parents, with booking, reviews, and secure payments.',
      'A platform where homeowners hire vetted cleaners for one-off or recurring visits.',
      'Marketplace for freelance designers to sell logo packs to startups with instant download.',
      'Connect local farmers with city restaurants for weekly produce orders and simple logistics.',
    ],
  },
  {
    id: 'content',
    emoji: '📱',
    title: 'Content / app',
    prompts: [
      'A mobile-friendly app that turns long articles into 5-minute audio summaries for commuters.',
      'An app that helps people learn English through daily 10-minute speaking drills with AI feedback.',
      'A newsletter tool that writes social posts from each issue automatically.',
      'A habit app for creators: plan content, batch film, and publish across channels from one queue.',
    ],
  },
  {
    id: 'local',
    emoji: '🏪',
    title: 'Local business',
    prompts: [
      'Help a neighborhood café grow with loyalty rewards, online ordering, and Instagram-ready promos.',
      'Digital waitlist and table notifications for a busy ramen shop — no more paper lists.',
      'A booking site for a mobile dog-grooming van serving suburbs on a weekly route.',
      'QR-menu ordering for a family restaurant with upsells and happy-hour specials built in.',
    ],
  },
];

const STARTER_PROMPTS = IDEA_TEMPLATES.flatMap((t) => t.prompts);

const PLACEHOLDERS = [
  'I want to build…',
  'My idea is…',
  'Imagine an app that…',
  'I noticed a problem where…',
  'What if there was a way to…',
];

function pickRandom<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)]!;
}

export function randomPromptForTemplate(templateId: string): string {
  const template = IDEA_TEMPLATES.find((t) => t.id === templateId);
  if (!template) return randomStarterMessage();
  return pickRandom(template.prompts);
}

export function randomStarterMessage(): string {
  return pickRandom(STARTER_PROMPTS);
}

export function randomPlaceholder(): string {
  return pickRandom(PLACEHOLDERS);
}
