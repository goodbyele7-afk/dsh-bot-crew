import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CrewStore, DEFAULT_DATA_DIR, DEFAULT_WORK_ROOT } from './lib/store.js';
import { CrewEngine } from './lib/engine.js';
import { createHttpHandlers, ROUTE_PREFIX } from './lib/http.js';

export const name = 'bot-crew';
// Cordis Service proxy requires explicit inject declaration for property access (ctx.agents).
export const inject = ['webServer', 'agents', 'approval'];

const HERE = path.dirname(fileURLToPath(import.meta.url));

export function apply(ctx, config = {}) {
  const store = new CrewStore({ dataDir: config?.dataDir, workRoot: config?.workRoot });
  const engine = new CrewEngine({ ctx, store, dataDir: store.dataDir, allowOfficialDeepSeek: config?.allowOfficialDeepSeek !== false });
  engine.init();
  ctx.effect(() => () => engine.dispose(), 'bot-crew: dispose engines & agents');

  const iconDir = path.join(HERE, 'assets', 'icons');
  const h = createHttpHandlers({ store, engine, iconDir, jobs: ctx.get('jobs'), assetsDir: path.join(HERE, 'assets') });
  ctx.effect(() => () => h.closeAllStreams(), 'bot-crew: close SSE on unload');

  const routes = [
    ['snapshot', 'GET', 'snapshot'],
    ['sync', 'POST', 'sync'],
    ['models', 'GET', 'models'],
    ['events', 'GET', 'events'],
    ['bot', 'POST', 'createBot'],
    ['bot-update', 'POST', 'updateBot'],
    ['bot-delete', 'POST', 'deleteBot'],
    ['group', 'POST', 'createGroup'],
    ['group-update', 'POST', 'updateGroup'],
    ['group-delete', 'POST', 'deleteGroup'],
    ['direct', 'POST', 'openDirect'],
    ['reset-models', 'POST', 'resetModels'],
    ['send', 'POST', 'sendMessage'],
    ['stop', 'POST', 'stopRoom'],
    ['stop-bot', 'POST', 'stopBotHandler'],
    ['retry-message', 'POST', 'retryMessageHandler'],
    ['approval', 'POST', 'answerApproval'],
    ['pending-approvals', 'GET', 'pendingApprovalsList'],
    ['task-add', 'POST', 'taskAdd'],
    ['task-update', 'POST', 'taskUpdate'],
    ['export-md', 'POST', 'exportMarkdown'],
    ['group-avatar', 'POST', 'updateGroupAvatar'],
    ['file-diff', 'GET', 'fileDiff'],
    ['jobs', 'GET', 'jobsList'],
    ['jobs-kill', 'POST', 'jobsKill'],
    ['queue-prioritize', 'POST', 'queuePrioritize'],
    ['bot-memory', 'POST', 'botMemoryList'],
    ['bot-memory-delete', 'POST', 'botMemoryDelete'],
  ];
  for (const [slug, , handlerName] of routes) {
    ctx.effect(() => ctx.webServer.register({
      kind: 'exact',
      auth: 'required',
      path: `${ROUTE_PREFIX}/${slug}`,
      handler: h[handlerName],
    }), `bot-crew: ${slug}`);
  }
  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    auth: 'required',
    path: `${ROUTE_PREFIX}/icon`,
    handler: h.icon,
  }), 'bot-crew: icon prefix');
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    auth: 'required',
    path: `${ROUTE_PREFIX}/group-avatar.png`,
    handler: h.groupAvatarImage,
  }), 'bot-crew: group avatar image');
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    auth: 'required',
    path: `${ROUTE_PREFIX}/vendor/three.classic.js`,
    handler: h.threeVendorJs,
  }), 'bot-crew: local three.js vendor bundle');
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    auth: 'required',
    path: `${ROUTE_PREFIX}/vendor/office-models3d.js`,
    handler: h.threeVendorJs,
  }), 'bot-crew: 3D office models module');
  for (const [slug, handlerName] of [
    ['/vendor/office-anime-engine.js', 'threeVendorJs'],
    ['/vendor/office-furniture3d.js', 'threeVendorJs'],
    ['/vendor/office-actions3d.js', 'threeVendorJs'],
    ['/vendor/office-motion-smoother.js', 'threeVendorJs'],
    ['/vendor/office-monitor.js', 'threeVendorJs'],
    ['/vendor/gltf-loader.js', 'threeVendorJs'],
    ['/vendor/three-vrm.js', 'threeVendorJs'],
    ['/assets/anime/base.vrm', 'animeBaseModel'],
  ]) {
    ctx.effect(() => ctx.webServer.register({
      kind: 'exact',
      auth: 'required',
      path: `${ROUTE_PREFIX}${slug}`,
      handler: h[handlerName],
    }), `bot-crew: ${slug}`);
  }
}
