import { guidance, commandHint, interruptionHint } from './worker-guidance.ts';
import { installWorkerFeatures,directFeatures,dispatch, forwardHint } from './features-worker.ts';
import { type Context,until,withTicks,agentKind, agentTool, defineFacet, lit, obj, opt, str } from '@earendil-works/pi-roam/v1';
import {
  chord,
  CODEMODE_TOOL_NAME,
  defineExtension,
  hook,
  section,
  ToolTask,
} from '@earendil-works/pi-roam/v1/worker';
import {
  HarnessPlugins,
  answered,
  defineTool,
  type CodeModeTool,thingHarness,managedPart,againWhen,
  switchesTools,
} from '@earendil-works/pi-roam/v1/worker/harness';
import { preview, Act, ActResult, names, space, Status, Tools } from './contract.ts';
// Keep the panel protocol stable; name the handover explicitly for the agent.
export function agentState<T extends { state: string }>(result: T) {
  return result.state === 'stopped' ? { ...result, state: 'manual_control' } : result;
}
const Result = obj({ state: str(), image: opt(obj({ type: lit('image'), data: str(), mimeType: str() })) });
// Only disabled means the authenticated worker is not the bound session. A stopped,
// offline or unverified VM must never turn a host tool into a fallback.
const namespace = agentKind(Tools.name);
const permitted = new Set<string>([...directFeatures.map(f=>agentTool(Tools.name,f.verb)),CODEMODE_TOOL_NAME, ...names.map((name) => agentTool(Tools.name, name))]);
const messages = guidance(namespace);
export default defineFacet((host, self) => {
  const featureActions=installWorkerFeatures(host);
  // A namespace's instructions are only returned on discovery. Render the routing
  // rule before tool selection and independently gate direct AND nested calls.
  self.contribute(HarnessPlugins, [
    defineExtension({
      name: 'pibot.space.computer-policy',
      sections: [
        section('pibot', async (_input, context) => {
          try {
            const status = await chord(async (ctx) => (await ctx.get(space, {})).status({}, ctx), context);
            if (status.state === 'unlinked') return messages.unlinked;
            return status.state === 'disabled' ? undefined : messages.direction;
          } catch {
            return undefined;
          }
        }),
      ],
      hooks: [
        hook(ToolTask, {
          beforeTool: async (call, _api, context) => {
            if (permitted.has(call.name)) return;
            let state: string;
            try {
              state = (await chord(async (ctx) => (await ctx.get(space, {})).status({}, ctx), context)).state;
            } catch {
              return { block: messages.unverified };
            }
            if (state === 'disabled') return;
            if (state === 'unlinked') return { block: messages.unlinkedBlock };
            return { block: messages.blocked };
          },
        }),
      ],
    }),
  ]);
  switchesTools(self, Tools, {
    description:
      'PiBot: open websites (e.g. “Abra o Google”), use the visible browser, desktop, files and apps in the linked Ubuntu VM. Check status first; only the linked main session can act. Never use the host.',
    instructions: messages.instructions,
    names,
    scope: 'main',
    seed: 'PiBot',
  });
  const switched = [
    defineTool({
      scope: 'main',
      name: agentTool(Tools.name, 'status'),
      description: 'Check consent, pinned identity and readiness via Cua without running a guest command.',
      parameters: obj({}),
      structuredOutputSchema: Status,
      replay: 'safe',
      execute: async (_args, _api, context) =>
        answered(agentState(await chord(async (ctx) => (await ctx.get(space, {})).status({}, ctx), context))),
    }),
    defineTool({
      scope: 'main',
      name: agentTool(Tools.name, 'screen'),
      description: 'Observe the current Cua Space desktop. Use image(result.image) if present.',
      parameters: obj({}),
      structuredOutputSchema: Result,
      execute: async (_args, _api, context) => {
        const { state, data } = await chord(
          async (ctx) => (await ctx.get(space, {})).screen({}, ctx),
          context,
        );
        if (!data) return answered(agentState({ state }));
        const image = { type: 'image' as const, mimeType: 'image/png', data };
        return { output: [image], structuredOutput: { state, image } };
      },
    }),
    defineTool({
      scope: 'main',
      name: agentTool(Tools.name, 'act'),
      description: messages.actDescription,
      parameters: Act,
      structuredOutputSchema: ActResult,
      execute: async (input, api, context) => {
        // A fresh read answers who has control now, not why the operation stopped.
        // Never rerun a command or return a stale result to obtain this information.
        async function interruption(state: string) {
          if (state !== 'revoked' && state !== 'access-unverified') return;
          let current = 'unknown';
          try {
            current = agentState(
              await chord(async (ctx) => (await ctx.get(space, {})).status({}, ctx), context),
            ).state;
          } catch {}
          return interruptionHint(state, current);
        }
        async function withCommandHint<T extends { state: string; exitCode: number }>(reply: T) {
          const result = agentState(reply);
          return {
            ...result,
            hint: (await interruption(result.state)) ?? commandHint(result.state, result.exitCode),
          };
        }
        return answered(
          await dispatch(input, {
            ...featureActions(api,context),
            browser: async (args) =>
              withCommandHint(
                await chord(async (ctx) => (await ctx.get(space, {})).browser(args, ctx), context),
              ),
            command: async (args) =>
              withCommandHint(await chord(async (ctx) => (await ctx.get(space, {})).act(args, ctx), context)),
            forward: async (args) => {
              const result = agentState(
                await chord(async (ctx) => (await ctx.get(preview, {})).forward(args, ctx), context),
              );
              const hint =
                (await interruption(result.state)) ?? forwardHint(result.state, args.action, args.port, result.links?.[0]?.httpStatus);
              return hint ? { ...result, hint } : result;
            },
          }),
        );
      },
    }),
  ] as const;
  // One shared grant check for both code-mode actions and direct results.
  let latest:string|undefined;
  thingHarness(self,Tools,things=>{
    const held=things.at(-1),token=latest=held?.thing;
    const use=held&&withTicks(held.ref,'use');
    if(!held||!use)return {};
    const {ref}=held,disabled=use.disabled.value;
    const wait=async(ctx:Context)=>{
      if(ref.state.value.kind==='loading')await until(ref.state,state=>state.kind!=='loading',ctx);
    };
    const can=(name:typeof names[number])=>{
      const live=ref.state.value.kind==='live'&&latest===token?withTicks(ref,'use'):undefined;
      return !!live&&!live.disabled.value.includes(name);
    };
    function guarded(tool:CodeModeTool,name:typeof names[number]){
      return {...tool,execute:async(...args:Parameters<typeof tool.execute>)=>{
        await wait(args[2]);
        if(!can(name))throw Error('PiBot tool no longer available');
        return tool.execute(...args);
      }};
    }
    const tools=switched.flatMap(tool=>{
      const name=names.find(key=>agentTool(Tools.name,key)===tool.name);
      if(!name)throw Error('Missing PiBot tool switch');
      return disabled.includes(name)?[]:[guarded(tool,name)];
    });
    const direct=disabled.includes('act')?[]:directFeatures.map(f=>f.build(agentTool(Tools.name,f.verb),can,wait));
    return {...managedPart(disabled),again:againWhen([use.disabled],off=>off.join(',')),tools:[...tools,...direct]};
  });
});
