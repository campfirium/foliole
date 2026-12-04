import readline from 'node:readline';

import type {
  NativeAssistantFailureCategory,
  NativeAssistantSendMessageResult
} from '../../lib/platform/nativeAssistantContract.js';

import { appendAideCustomInstructions } from './aideCustomInstructions.js';
import type { AideToolSession } from './aideToolSession.js';
import { createAideThreadRequest } from './codexAppServerAidePolicy.js';
import { handleDynamicToolCall } from './codexAppServerDynamicToolCalls.js';
import type { DynamicToolCallResult, FolioleDynamicToolRequest } from './codexAppServerDynamicTools.js';
import {
  createInitializeMessage,
  mapAppServerEventError,
  mapJsonRpcError,
  parseMessage,
  sendFailure,
  type JsonRpcMessage
} from './codexAppServerProtocol.js';
import type { SpawnedCodexProcess, TurnState } from './codexAppServerSessionTypes.js';
import {
  handleThreadContinuationSequence,
  startContinuedTurn
} from './codexAppServerThreadContinuation.js';
import { CodexAppServerTurnDiagnostics } from './codexAppServerTurnDiagnostics.js';
import {
  emitCodexAppServerTurnEvent,
  handleTurnDelta,
  handleTurnItem,
  handleTurnStarted
} from './codexAppServerTurnEvents.js';
import { completeTurn, refreshTurnIdleTimeout } from './codexAppServerTurnLifecycle.js';
import { readTurnReply } from './codexAppServerTurnMessages.js';
import { createTurnState, type SendMessageArgs } from './codexAppServerTurnState.js';

const INITIALIZE_REQUEST_ID = 0;

export class CodexAppServerSession {
  private activeTurn: TurnState | null = null;
  private child: SpawnedCodexProcess | null = null;
  private initialized: Promise<void> | null = null;
  private initializedReject: ((error: Error & { category?: NativeAssistantFailureCategory }) => void) | null = null;
  private initializedResolve: (() => void) | null = null;
  private nextId = 1;
  private rl: readline.Interface | null = null;
  private readonly diagnostics = new CodexAppServerTurnDiagnostics();
  constructor(
    private readonly args: {
      appVersion: string;
      developerInstructions: string;
      executeDynamicTool: (request: FolioleDynamicToolRequest, session?: AideToolSession) => Promise<DynamicToolCallResult>;
      launcherCwd: string;
      spawn: () => SpawnedCodexProcess;
    }
  ) {}
  async sendMessage(args: SendMessageArgs): Promise<NativeAssistantSendMessageResult> {
    if (this.activeTurn) return sendFailure('busy', 'busy');
    const initializeTimeout = setTimeout(() => this.failActiveTurn('timeout', true), args.timeoutMs);
    try {
      await this.ensureInitialized();
    } finally {
      clearTimeout(initializeTimeout);
    }
    return new Promise((resolve) => {
      const threadRequestId = this.nextId++;
      this.activeTurn = createTurnState(
        args,
        threadRequestId,
        resolve,
        () => this.failActiveTurn('timeout', true)
      );
      this.write(createAideThreadRequest(
        threadRequestId,
        this.args.launcherCwd,
        appendAideCustomInstructions(this.args.developerInstructions, args.customInstructions),
        args.providerThreadId,
        this.activeTurn.dynamicToolCapabilities,
        this.activeTurn.toolSession?.disabledTools,
        Boolean(this.activeTurn.toolSession?.skills)
      ));
    });
  }

  dispose() {
    const child = this.child;
    this.activeTurn = null;
    this.initialized = null;
    this.initializedResolve = null;
    this.initializedReject = null;
    this.rl?.close();
    this.rl = null;
    this.child = null;
    child?.removeAllListeners?.();
    child?.stdin.end?.();
    child?.kill();
  }
  private ensureInitialized() {
    if (this.initialized) return this.initialized;
    this.child = this.args.spawn();
    this.diagnostics.attach(this.child, {
      onError: () => this.failActiveTurn('not_configured', true),
      onExit: (code) => {
        this.failActiveTurn(code === 0 ? 'interrupted' : 'launch_failed', false);
        this.resetSession(false);
      }
    });
    this.rl = readline.createInterface({ input: this.child.stdout });
    this.rl.on('line', (line) => this.handleLine(line));
    this.initialized = new Promise((resolve, reject) => {
      this.initializedResolve = resolve;
      this.initializedReject = reject;
      this.write(createInitializeMessage(this.args.appVersion, INITIALIZE_REQUEST_ID));
    });
    return this.initialized;
  }
  private handleLine(line: string) {
    const parsed = parseMessage(line);
    if (parsed.ok) this.handleMessage(parsed.message);
    else this.failActiveTurn('protocol_error', true);
  }
  private handleMessage(message: JsonRpcMessage) {
    if (message.error) {
      this.diagnostics.logProtocolError(message.error);
      this.failActiveTurn(mapJsonRpcError(message.error), true);
      return;
    }
    if (this.initializedResolve && message.id === INITIALIZE_REQUEST_ID && !message.method) {
      this.write({ method: 'initialized', params: {} });
      this.resolveInitialization();
      return;
    }
    const turn = this.activeTurn;
    if (!turn) return;
    refreshTurnIdleTimeout(turn, () => this.failActiveTurn('timeout', true));
    if (message.method === 'item/tool/call') {
      const child = this.child;
      void handleDynamicToolCall({
        execute: (request) => (turn.toolSession
          ? this.args.executeDynamicTool(request, turn.toolSession)
          : this.args.executeDynamicTool(request)),
        isCurrent: () => this.activeTurn === turn && this.child === child,
        message,
        onProtocolError: () => this.failActiveTurn('protocol_error', true),
        refreshTimeout: () => refreshTurnIdleTimeout(turn, () => this.failActiveTurn('timeout', true)),
        turn,
        write: (response) => this.write(response)
      });
    }
    else if (message.id === turn.threadRequestId) handleThreadContinuationSequence({
      allocateId: () => this.nextId++,
      launcherCwd: this.args.launcherCwd,
      message,
      onProtocolError: () => this.failActiveTurn('protocol_error', true),
      turn,
      write: (response) => this.write(response)
    });
    else if (turn.historyInjectRequestId !== undefined
      && message.id === turn.historyInjectRequestId) startContinuedTurn({
        allocateId: () => this.nextId++,
        launcherCwd: this.args.launcherCwd,
        onProtocolError: () => this.failActiveTurn('protocol_error', true),
        turn,
        write: (response) => this.write(response)
      });
    else if (message.method === 'turn/started') handleTurnStarted(message, turn);
    else if (message.method === 'error') {
      const category = mapAppServerEventError(message.params);
      if (category) this.failActiveTurn(category, true);
    } else if (message.method === 'item/agentMessage/delta') handleTurnDelta(message, turn);
    else if (message.method === 'item/started' || message.method === 'item/completed') handleTurnItem(message, turn);
    else if (message.method === 'turn/completed') completeTurn(
      message.params,
      turn,
      (category, dispose) => this.failActiveTurn(category, dispose),
      (result) => this.finishActiveTurn(result)
    );
  }
  private failActiveTurn(category: NativeAssistantFailureCategory, dispose: boolean) {
    if (!this.activeTurn && this.initializedReject) {
      const error = new Error(category) as Error & { category?: NativeAssistantFailureCategory };
      error.category = category;
      this.initializedReject(error);
      this.initializedReject = null;
      if (dispose) this.dispose();
      return;
    }
    const result = sendFailure('failed', category);
    if (this.activeTurn) {
      const reply = readTurnReply(this.activeTurn.segments);
      emitCodexAppServerTurnEvent(this.activeTurn, {
        failure: result.failure,
        kind: 'failed',
        progress: reply.progress,
        ...(reply.text ? { text: reply.text } : {})
      });
    }
    this.finishActiveTurn(result);
    if (dispose) this.dispose();
  }
  private finishActiveTurn(result: NativeAssistantSendMessageResult) {
    const turn = this.activeTurn;
    if (!turn) return;
    clearTimeout(turn.timeout);
    this.activeTurn = null;
    turn.finish(result);
  }
  private resetSession(kill: boolean) {
    const child = this.child;
    this.initialized = null;
    this.initializedResolve = null;
    this.initializedReject = null;
    this.rl?.close();
    this.rl = null;
    this.child = null;
    child?.removeAllListeners?.();
    if (kill) child?.kill();
  }
  private resolveInitialization() {
    this.initializedResolve?.();
    this.initializedResolve = null;
    this.initializedReject = null;
  }
  private write(message: JsonRpcMessage) {
    try {
      this.child?.stdin.write(`${JSON.stringify(message)}\n`);
    } catch {
      this.failActiveTurn('protocol_error', true);
    }
  }
}
