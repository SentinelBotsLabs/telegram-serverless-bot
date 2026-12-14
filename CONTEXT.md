# Telegram Serverless Bot Starter Kit

A community-ready, zero-server Telegram bot and Mini App starter kit built natively on Telegram Serverless (`tgcloud`) V8 JavaScript isolates.

## Language

**Starter Kit**:
A forkable template repository of source-owned V8 JavaScript modules (`tgcloud/`) that developers copy and customize directly inside their project.
_Avoid_: Framework, runtime library, npm package

**Outbox**:
Durable queue of pending outbound Bot API deliveries persisted until sent, failed permanently, or expired.
_Avoid_: Memory queue, message buffer

**Rate Gate**:
Per-chat, per-group, and global quota check executed before inline Bot API calls to decide fast-path send versus queuing.
_Avoid_: Sleep loop, in-memory limiter

**Drainer**:
Background worker that dequeues due Outbox items in priority order within Telegram API limits and reschedules on flood control.
_Avoid_: Polling daemon, background thread

**Feature Module**:
Self-contained capability slice bundling commands, callback routes, dialog steps, and optional tasks registered into the bot pipeline.
_Avoid_: Plugin, microservice

**Dialog Session**:
Per-chat conversational state tracking the active step and collected inputs across stateless update invocations.
_Avoid_: Memory session, global state


**Endpoint**:
Authenticated serverless HTTP handler invoked by the bot's Mini App with platform-verified Telegram user identity.
_Avoid_: Public webhook, unauthenticated REST route

**Mini App**:
Static web frontend hosted alongside the bot and connected to backend Endpoints via the Telegram WebApp bridge.
_Avoid_: External SPA server, standalone web app