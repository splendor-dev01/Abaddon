import { accessToken, cwServerUrl, signedIn } from '../net/account';
import type { CampaignProgress } from './campaign-ui';

/** Never send an account token to an arbitrary ?server origin. Campaign API is same-origin only. */
export async function fetchCampaignProgress(signal?: AbortSignal): Promise<CampaignProgress> {
  if (!signedIn()) throw new Error('Sign in to load campaign progress.');
  const server = cwServerUrl();
  if (!server || new URL(server.replace(/^ws/, 'http'), location.href).origin !== location.origin)
    throw new Error('Campaign service is not available on this server.');
  const token = await accessToken();
  if (!token) throw new Error('Sign in to load campaign progress.');
  const response = await fetch('/api/campaign/progress', {headers:{authorization:`Bearer ${token}`}, signal, cache:'no-store'});
  if (response.status === 401) throw new Error('Your session has expired. Please sign in again.');
  if (!response.ok) throw new Error('Campaign progress is unavailable. Please try again later.');
  const value: unknown = await response.json();
  if (!value || typeof value !== 'object') throw new Error('Campaign service returned invalid progress.');
  const p = value as CampaignProgress;
  if (!Number.isInteger(p.highestUnlocked) || p.highestUnlocked < 1 || p.highestUnlocked > 100 || !Array.isArray(p.completed) ||
      new Set(p.completed).size !== p.completed.length || p.completed.some(n=>!Number.isInteger(n)||n<1||n>100||(n>p.highestUnlocked||(n===p.highestUnlocked&&n!==100))))
    throw new Error('Campaign service returned invalid progress.');
  return p;
}
