const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {test} = require('node:test');
const {JSDOM} = require('jsdom');
const ui = name => fs.readFileSync(path.join(__dirname, '../ui', name), 'utf8');

test('each connection test uses its selected model independently of the writer', async () => {
  const w = new JSDOM(ui('index.html'), {url:'http://localhost/', runScripts:'outside-only'}).window;
  const el = id => w.document.getElementById(id);
  w.eval('const $=id=>document.getElementById(id),busy=false,status=()=>{};' + ui('providers.js'));
  w.AbortSignal.timeout = () => undefined;
  const fields = {'gcp-key':'example','gcp-project':'example-project','gcp-models':'extra-gcp',
    'openai-key':'example','openai-writer-model':'writer','openai-model':'assistant',
    'openai-writer-models':'extra-openai','key':'example','gemini-models':'extra-gemini'};
  for (const [id,value] of Object.entries(fields)) el(id).value = value;
  w.updateProviderUI();
  const picker = el('test-model-picker'), writer = el('composer-model'), original = writer.value;
  assert.equal(picker.options.length, 7);
  for (const option of picker.options) {
    picker.value = option.value;
    const [provider,model] = option.value.split(':');
    w.fetch = async (url, {body}) => {
      const config = JSON.parse(body);
      assert.equal(url, '/api/models/test');
      assert.equal(config.writer_provider, provider);
      assert.equal(config[{gcp:'gcp_model',gemini:'gemini_model',openai:'openai_writer_model'}[provider]], model);
      return {ok:true, json:async () => ({ok:true,provider,model})};
    };
    await el('test-model').onclick();
    assert.match(el('model-test-result').textContent, /连接成功/);
    assert.equal(writer.value, original);
  }
  writer.value = 'gcp:claude-fable-5-2';
  writer.onchange();
  assert.equal(w.writerConfig().config.gcp_auth, 'adc');
  assert.equal(w.writerConfig().config.gcp_project, 'example-project');
  w.close();
});
