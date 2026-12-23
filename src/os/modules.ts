import { tx } from '../i18n';
/**
 * The MVP's honest status board. Every Club OS screen reads its status from
 * here, so the app and the daily report say the same thing.
 *   live     – real data from the database
 *   partial  – works, with parts marked "בקרוב"
 *   planned  – not built yet; the screen says so and shows no numbers
 */
export type ModuleStatus = 'live' | 'partial' | 'planned';

export interface OsModule {
  id: string;
  label: string;
  icon: 'home' | 'team' | 'calendar' | 'career' | 'grid' | 'card' | 'whistle' | 'shield' | 'check' | 'flag';
  status: ModuleStatus;
  /** MVP day it is planned for (1-5) */
  day: number;
  summary: string;
  /** what is still missing, shown on the screen */
  missing?: string[];
}

export const modules: OsModule[] = [
  { id: 'teams', label: tx('os.modules.0'), icon: 'team', status: 'live', day: 1, summary: tx('os.modules.1') },
  { id: 'home', label: tx('os.modules.2'), icon: 'home', status: 'live', day: 2, summary: tx('os.modules.3') },
  { id: 'calendar', label: tx('os.modules.4'), icon: 'calendar', status: 'live', day: 2, summary: tx('os.modules.5') },
  { id: 'player', label: tx('os.modules.6'), icon: 'career', status: 'partial', day: 2, summary: tx('os.modules.7'), missing: [tx('os.modules.8'), tx('os.modules.9'), tx('os.modules.10')] },
  { id: 'library', label: tx('os.modules.11'), icon: 'grid', status: 'partial', day: 3, summary: tx('os.modules.12'), missing: [tx('os.modules.13'), tx('os.modules.14'), tx('os.modules.15')] },
  { id: 'plans', label: tx('os.modules.16'), icon: 'card', status: 'partial', day: 4, summary: tx('os.modules.17'), missing: [tx('os.modules.18'), tx('os.modules.19'), tx('os.modules.20')] },
  { id: 'day', label: tx('os.modules.21'), icon: 'whistle', status: 'live', day: 5, summary: tx('os.modules.22') },
  { id: 'dashboard', label: tx('os.modules.23'), icon: 'shield', status: 'partial', day: 5, summary: tx('os.modules.24'), missing: [tx('os.modules.25'), tx('os.modules.26'), tx('os.modules.27')] },
  { id: 'interventions', label: tx('os.modules.28'), icon: 'flag', status: 'live', day: 5, summary: tx('os.modules.29') },
  { id: 'status', label: tx('os.modules.30'), icon: 'check', status: 'live', day: 1, summary: tx('os.modules.31') },
];

export const statusLabel: Record<ModuleStatus, string> = { live: tx('os.modules.32'), partial: tx('os.modules.33'), planned: tx('os.modules.34') };

export const findModule = (id: string | undefined) => modules.find((m) => m.id === id);
