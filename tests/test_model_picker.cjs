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
    'openai-writer-models':'extra-openai','key':'example','gemini-models':'extra-gemini',
    'opencode-plan':'go','opencode-model':'go-writer','opencode-key':'example-opencode'};
  for (const [id,value] of Object.entries(fields)) el(id).value = value;
  w.updateProviderUI();
  const picker = el('test-model-picker'), writer = el('composer-model'), original = writer.value;
  assert.equal(picker.options.length, 9);
  for (const option of picker.options) {
    picker.value = option.value;
    const [provider,model] = option.value.split(':');
    w.fetch = async (url, {body}) => {
      const config = JSON.parse(body);
      assert.equal(url, '/api/models/test');
      assert.equal(config.writer_provider, provider);
      if(provider==='antigravity')assert.deepEqual(config,{writer_provider:'antigravity'});
      else if(provider==='opencode')assert.deepEqual(config,{writer_provider:'opencode',opencode_model:'go-writer',opencode_plan:'go',opencode_key:'example-opencode'});
      else assert.equal(config[{gcp:'gcp_model',gemini:'gemini_model',openai:'openai_writer_model'}[provider]], model);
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
  el('writer-provider').value='antigravity';
  el('writer-provider').dispatchEvent(new w.Event('change'));
  assert.equal(writer.value, 'antigravity:agy');
  assert.equal(el('antigravity-settings').hidden, false);
  assert.deepEqual(JSON.parse(JSON.stringify(w.writerConfig())),{provider:'antigravity',model:'agy'});
  el('writer-provider').value='opencode';
  el('writer-provider').dispatchEvent(new w.Event('change'));
  assert.equal(writer.value,'opencode:go-writer');
  assert.equal(el('opencode-settings').hidden,false);
  assert.equal(w.writerConfig().config.opencode_key,'example-opencode');
  el('opencode-key').value='';
  el('opencode-key').dispatchEvent(new w.Event('input'));
  assert.equal(writer.value,'');
  assert.throws(()=>w.writerConfig(),/OpenCode API Key/);
  el('writer-provider').value='sub2api';
  el('writer-provider').dispatchEvent(new w.Event('change'));
  el('sub2api-key').value='gateway-test';
  const row=el('sub2api-writer-model').nextElementSibling;
  w.fetch=async (url,{body})=>{
    const config=JSON.parse(body);
    assert.equal(url,'/api/models/list');
    assert.equal(config.writer_provider,'sub2api');
    assert.equal(config.sub2api_key,'gateway-test');
    assert.equal(config.openai_key,undefined);
    return {ok:true,json:async()=>({models:[{id:'gateway-model',name:'Gateway model'}]})};
  };
  await row.querySelector('button').onclick();
  const catalog=row.querySelector('select');
  assert.equal(catalog.hidden,false);
  catalog.value='gateway-model';
  catalog.onchange();
  assert.equal(el('sub2api-writer-model').value,'gateway-model');
  assert.equal(writer.value,'sub2api:gateway-model');
  w.close();
});
