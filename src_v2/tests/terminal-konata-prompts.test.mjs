import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const env = { chat: {}, global: {}, calls: [] };
globalThis.SillyTavern = { getContext: () => ({ name1: '漂泊者' }) };
globalThis.getVariables = (o) => o?.type === 'global' ? env.global : env.chat;
globalThis.insertOrAssignVariables = async (v, o) => Object.assign(o?.type === 'global' ? env.global : env.chat, v);
globalThis.getLastMessageId = () => -1;
globalThis.toastr = { info() {}, success() {}, warning() {}, error() {} };

const gen = await import('../packages/terminal/core/ai-generate.js');
const client = await import('../packages/terminal/core/services/ai-client.js');
const prompts = await import('../packages/terminal/data/konata-prompts-data.js');
const { FEIXUN_COT_BODY, FEIXUN_COT_TAIL_AUTO, FEIXUN_COT_TAIL_SKIP, FEIXUN_THINK_ENHANCE_PROMPT } =
  await import('../packages/terminal/data/ai-prompts-data.js');
const { buildBountyThinkingMessages } = await import('../packages/terminal/core/bounty-planner.js');
const { BOUNTY_DEEPSEEK_TEMPLATE } = await import('../packages/terminal/data/bounty-prompts.js');
const { fxExecuteSummaryChunk } = await import('../packages/terminal/core/summary-engine.js');
const shieldMatch = await import('../packages/terminal/core/prompt-shield-match.js');

beforeEach(() => {
  env.chat = { feixun_logs: {}, fx_summaries: {} };
  env.global = { fx_global_config: { auto_adapt_model: false, jb_enhance: false, think_enhance: true,
    fx_custom_api: { enabled: false, thinking_mode: 'gemini', thinking_mode_auto: false } } };
  env.calls = [];
});
const setMode = (mode) => { env.global.fx_global_config.fx_custom_api.thinking_mode = mode; };
const b1Count = (messages) => messages.filter((m) => m?.content === prompts.KONATA_B1_USER_PROMPT).length;

test('四种模式的实际聊天请求只包含一组新身份与 B1，业务槽及尾部 role 正确', async () => {
  for (const mode of ['gemini', 'gflash', 'glm', 'deepseek']) {
    setMode(mode);
    const cfg = await gen.buildFeixunChatConfig({ prompt: '你好', taskId: `test_${mode}`, enableRel: true });
    const ms = cfg.ordered_prompts;
    assert.deepEqual(ms.slice(0, 2), gen.getFeixunFrontPrompts());
    assert.deepEqual(ms.slice(0, 2).map((m) => m.role), ['system', 'assistant']);
    assert.equal(b1Count(ms), 1);
    assert.ok(ms.indexOf('chat_history') < ms.indexOf('user_input'));
    assert.ok(ms.indexOf('user_input') < ms.findIndex((m) => m?.content === prompts.KONATA_B1_USER_PROMPT));
    assert.match(JSON.stringify(ms), /tx_act/);
    assert.doesNotMatch(JSON.stringify(ms), /我即浪潮|wave_identity|native_thinking_guidance/);
    assert.equal(ms.at(-1).role, mode === 'gemini' ? 'assistant' : 'user');
    const tail = gen.fxThinkingMessages();
    assert.deepEqual(tail.slice(0, 2).map((m) => m.role), ['user', 'assistant']);
    if (mode === 'gemini') assert.equal(ms.at(-1).content, prompts.KONATA_PLANNING_PREFILL);
    if (mode === 'gflash') assert.equal(ms.at(-1).content, prompts.KONATA_GFLASH_T5_PROMPT);
    if (mode === 'glm' || mode === 'deepseek') {
      assert.doesNotMatch(JSON.stringify(tail), /konatan_planning/);
      assert.equal(ms.at(-1).content, prompts.KONATA_NATIVE_T5_PROMPT);
    }
    if (mode === 'deepseek') {
      assert.match(JSON.stringify(tail), /begin▁of▁thinking/);
      assert.equal(b1Count(buildBountyThinkingMessages()), 1);
      assert.equal(buildBountyThinkingMessages()[2].content, BOUNTY_DEEPSEEK_TEMPLATE);
    }
  }
});

test('加强思考在四模式尾部原样追加无 XML 全局共用文案，开关差分、poke 关闭且不采集锚点', async () => {
  assert.match(FEIXUN_THINK_ENHANCE_PROMPT, /^\[Detailed planning directive:/);
  assert.match(FEIXUN_THINK_ENHANCE_PROMPT, /at least 800 tokens/);
  assert.doesNotMatch(FEIXUN_THINK_ENHANCE_PROMPT, /\[Absolute zero|[<>]/);

  // 对抗回归：FEIXUN_THINK_ENHANCE_PROMPT 单独或拼接在内置样板后，均不会被 collectAnchorsFromText 采集为请求锚点
  const standaloneAnchors = new Set();
  shieldMatch.collectAnchorsFromText(FEIXUN_THINK_ENHANCE_PROMPT, FEIXUN_THINK_ENHANCE_PROMPT, standaloneAnchors);
  assert.equal(standaloneAnchors.size, 0);
  const appendedPrompt = `${prompts.KONATA_PLANNING_FORMAT}\n${FEIXUN_THINK_ENHANCE_PROMPT}`;
  const appendedAnchors = new Set();
  shieldMatch.collectAnchorsFromText(appendedPrompt, appendedPrompt, appendedAnchors);
  assert.equal(appendedAnchors.size, 0);

  for (const mode of ['gemini', 'gflash', 'glm', 'deepseek']) {
    setMode(mode);
    env.global.fx_global_config.think_enhance = false;
    const normal = gen.fxThinkingMessages({ enhanceThinking: true });
    env.global.fx_global_config.think_enhance = true;
    const enhanced = gen.fxThinkingMessages({ enhanceThinking: true });
    const tagged = enhanced.filter((m) => m.content.includes(FEIXUN_THINK_ENHANCE_PROMPT));
    assert.equal(tagged.length, 1);
    assert.equal(enhanced.findIndex((m) => m === tagged[0]), 2);
    assert.doesNotMatch(JSON.stringify(enhanced), /\[Absolute zero/);
    // 全模式原样追加同一句，不做任何 XML 标签替换
    assert.deepEqual(
      enhanced.map((m) => ({ ...m, content: m.content.replace(`\n${FEIXUN_THINK_ENHANCE_PROMPT}`, '') })),
      normal
    );
    // 默认（非聊天任务）与显式 enhanceThinking: false（如 poke）均关闭加强思考
    assert.doesNotMatch(JSON.stringify(gen.fxThinkingMessages()), /\[Detailed planning directive:|\[Absolute zero/);
    assert.doesNotMatch(JSON.stringify(gen.fxThinkingMessages({ enhanceThinking: false })), /\[Detailed planning directive:|\[Absolute zero/);
    assert.match(JSON.stringify(enhanced), /全程用泉此方本人活泼的口吻思考/);
    const cfg = await gen.buildFeixunChatConfig({ prompt: '你好', taskId: mode });
    assert.equal(cfg.ordered_prompts.filter((m) => m?.content?.includes(FEIXUN_THINK_ENHANCE_PROMPT)).length, 1);
    const pokeCfg = await gen.buildFeixunChatConfig({ prompt: '戳了一下', taskId: `${mode}_poke`, enhanceThinking: false });
    assert.equal(pokeCfg.ordered_prompts.filter((m) => m?.content?.includes(FEIXUN_THINK_ENHANCE_PROMPT)).length, 0);
    for (const branch of ['auto', 'skip']) {
      assert.equal(gen.buildFeixunCotPrompt(branch), FEIXUN_COT_BODY + (branch === 'auto' ? FEIXUN_COT_TAIL_AUTO : FEIXUN_COT_TAIL_SKIP));
      const body = gen.buildFeixunCotPrompt(branch, true);
      assert.match(body, /关系变动判定/);
      assert.match(body, /仅当有待处理转账/);
      assert.doesNotMatch(body, /\[Detailed planning directive:|\[Absolute zero/);
    }
  }
});

test('规划里的假消息、转账、JSON和MVU不能进入最终正文，兼容旧 think/CoT', async () => {
  const fake = '<sms>假消息</sms><tx_act id="fake" action="accept"/>{"fake":1}<UpdateVariable>假变量</UpdateVariable>';
  for (const raw of [
    `<konatan_planning~>${fake}</konatan_planning~><sms>真实回复</sms>`,
    `${fake}</konatan_planning~><sms>真实回复</sms>`,
  ]) {
    const result = await client.requestAi({ orderedPrompts: gen.fxThinkingMessages(), maxAttempts: 1, generateRawFn: async () => raw });
    assert.equal(result.visibleText, '<sms>真实回复</sms>');
  }
  assert.equal(client.stripThinkTags(`<konatan_planning~>${fake}`), '');
  assert.equal(client.stripThinkTags('<think>旧思考</think><CoT>旧规划</CoT><sms>正常</sms>'), '<sms>正常</sms>');
});

test('预填充续写截断时拒绝假动作和JSON，随后可以通过原有重试恢复', async () => {
  let calls = 0;
  const result = await client.requestAiJson({
    orderedPrompts: gen.fxThinkingMessages(), maxAttempts: 2, retryDelayMs: 0,
    generateRawFn: async () => ++calls === 1
      ? '<sms>假消息</sms><tx_act id="fake" action="accept"/>{"fake":true}'
      : '核对结束。</konatan_planning~>{"real":true}',
  });
  assert.equal(calls, 2);
  assert.deepEqual(result.data, { real: true });
  await assert.rejects(client.requestAi({ orderedPrompts: gen.fxThinkingMessages(), maxAttempts: 1,
    generateRawFn: async () => '<sms>假消息</sms>' }), /规划输出未闭合/);
});

test('流式开关不改变返回文本的规划剥离，原生模式直接正文可用', async () => {
  for (const mode of ['gemini', 'gflash', 'glm', 'deepseek']) {
    setMode(mode);
    for (const stream of [false, true]) {
      const raw = mode === 'gemini' ? '准备好了。</konatan_planning~><sms>收到</sms>'
        : mode === 'gflash' ? '<konatan_planning~>准备好了。</konatan_planning~><sms>收到</sms>' : '<sms>收到</sms>';
      const res = await client.requestAi({ orderedPrompts: gen.fxThinkingMessages(), shouldStream: stream,
        maxAttempts: 1, generateRawFn: async (cfg) => { assert.equal(cfg.should_stream, stream); return raw; } });
      assert.equal(res.visibleText, '<sms>收到</sms>');
    }
  }
});

test('总结四模式正确使用独立尾部并存储纯摘要，仅 gemini 预填充、非预填充统一走 user 直出且不含规划标签', async () => {
  for (const mode of ['gemini', 'gflash', 'glm', 'deepseek']) {
    setMode(mode);
    const chunk = [{ globalMsgId: `msg_${mode}`, msgId: 'No.001', senderName: '漂泊者', content: '明天一起出发', gameTime: '今天', isUser: true }];
    env.chat.feixun_logs[mode] = chunk;
    globalThis.generateRaw = async (cfg) => {
      env.calls.push(cfg);
      return mode === 'gemini' ? '漂泊者约定明天出发。</content>' : '<content>漂泊者约定明天出发。</content>';
    };
    const result = await fxExecuteSummaryChunk(mode, chunk, () => false);
    assert.equal(result.ok, true);
    const ms = env.calls.at(-1).ordered_prompts;
    assert.equal(b1Count(ms), 1);
    assert.equal(ms.at(-1).role, mode === 'gemini' ? 'assistant' : 'user');
    assert.equal(ms.at(-1).content, mode === 'gemini' ? prompts.KONATA_SUMMARY_PREFILL : prompts.KONATA_SUMMARY_GFLASH_TAIL);
    assert.doesNotMatch(ms.at(-1).content, /konatan_planning|思考|规划/);
    assert.ok(ms.findIndex((m) => m?.content?.includes('[系统任务：总结聊天记录')) < ms.findIndex((m) => m?.content === prompts.KONATA_B1_USER_PROMPT));
    assert.equal(ms.some((m) => m?.content === prompts.KONATA_T5_PROMPT), false);
    assert.equal(env.chat.fx_summaries[mode][0].content, '漂泊者约定明天出发。');
    assert.equal(chunk[0].isSummarized, true);
  }
});


test('非预填充模式的块外启动句会重试，不删除消息内合法台词', async () => {
  setMode('gflash');
  let calls = 0;
  const res = await client.requestAi({ orderedPrompts: gen.fxThinkingMessages(), maxAttempts: 2, retryDelayMs: 0,
    generateRawFn: async () => ++calls === 1 ? '小此的创作思考开始啦！\n<sms>收到</sms>' : '<sms>收到</sms>' });
  assert.equal(calls, 2);
  assert.equal(res.visibleText, '<sms>收到</sms>');
  assert.equal(client.stripThinkTags('<sms>小此的创作思考开始啦！</sms>'), '<sms>小此的创作思考开始啦！</sms>');
});

test('Izumi 免思考直出提示词不出现规划/思考字眼且核心样板全部纳入 KONATA_BOILERPLATE_STRINGS', () => {
  assert.match(prompts.KONATA_IDENTITY_PROMPT, /泉此方/);
  assert.match(prompts.KONATA_PLANNING_FORMAT, /<konatan_planning~>/);
  for (const s of [
    prompts.KONATA_SUMMARY_PREFILL,
    prompts.KONATA_SUMMARY_GFLASH_TAIL,
    prompts.KONATA_DIRECT_JSON_TAIL,
    prompts.KONATA_DIRECT_JSON_TOOL_CALL_TAIL,
  ]) {
    assert.doesNotMatch(s, /konatan_planning|思考|规划/);
  }
  for (const s of [
    prompts.KONATA_IDENTITY_PROMPT,
    prompts.KONATA_ACCEPT_PROMPT,
    prompts.KONATA_B1_USER_PROMPT,
    prompts.KONATA_B1_ASSISTANT_PROMPT,
    prompts.KONATA_PLANNING_FORMAT,
    prompts.KONATA_SUMMARY_PREFILL,
    prompts.KONATA_SUMMARY_GFLASH_TAIL,
    prompts.KONATA_DIRECT_JSON_TAIL,
    prompts.KONATA_DIRECT_JSON_TOOL_CALL_TAIL,
  ]) {
    assert.ok(prompts.KONATA_BOILERPLATE_STRINGS.includes(s));
  }
});
