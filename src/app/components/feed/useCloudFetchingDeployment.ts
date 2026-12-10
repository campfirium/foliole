import { useEffect, useRef, useState } from 'react';

import type {
  CloudFetchingAction, CloudFetchingProgressEvent, CloudFetchingResponse, CloudFetchingResult, CloudFetchingSettingsView
} from '../../../../lib/platform/nativeFeedContract';
import { getFeedRepository, type FeedRepository } from '../../../shared/platform/desktop/feedRepository';

import { notifyFeedDataChanged } from './feedViewStore';

type ActiveRequest = { repository: FeedRepository; unsubscribe(): void };

export function useCloudFetchingDeployment(onChange: (view: CloudFetchingSettingsView) => void) {
  const request = useRef<ActiveRequest | null>(null);
  const [action, setAction] = useState<CloudFetchingAction | null>(null);
  const [event, setEvent] = useState<CloudFetchingProgressEvent | null>(null);
  const [result, setResult] = useState<CloudFetchingResult | null>(null);
  const [responding, setResponding] = useState(false);

  useEffect(() => () => {
    const active = request.current;
    request.current = null;
    active?.unsubscribe();
    void active?.repository.cancelCloudFetchingDeploy().catch(() => undefined);
  }, []);

  const start = async (nextAction: CloudFetchingAction) => {
    const repository = getFeedRepository();
    if (!repository || request.current) return;
    setAction(nextAction);
    setEvent(null);
    setResult(null);
    const pending = { repository, unsubscribe: repository.onCloudFetchingDeployProgress((next) => {
      setResponding(false);
      setEvent(next);
    }) };
    request.current = pending;
    try {
      const outcome = await repository.startCloudFetchingDeploy(nextAction);
      if (request.current !== pending) return;
      setResult(outcome);
      if (outcome.status === 'completed') {
        onChange(outcome.view);
        notifyFeedDataChanged();
      }
    } catch {
      if (request.current === pending) setResult({ status: 'failed', reason: 'unexpected', revocationFailed: false });
    } finally {
      if (request.current === pending) {
        pending.unsubscribe();
        request.current = null;
        setAction(null);
        setEvent(null);
        setResponding(false);
      }
    }
  };
  const respond = async (response: CloudFetchingResponse) => {
    const pending = request.current;
    if (!pending || responding) return;
    setResponding(true);
    try {
      if (await pending.repository.respondCloudFetchingDeploy(response)) return;
    } catch {
      // The user can retry the prompt or cancel the active operation.
    }
    if (request.current === pending) setResponding(false);
  };
  const cancel = () => { void request.current?.repository.cancelCloudFetchingDeploy().catch(() => undefined); };

  return { action, event, result, start, respond, cancel, responding, busy: action !== null };
}
